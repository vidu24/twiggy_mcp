import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Prisma } from "@prisma/client";
import { prisma } from "../config/db";
import { env } from "../config/env";
import { HIGH_VALUE_ORDER_THRESHOLD } from "../guardrails/budget";
import { getUserPreferenceMemory } from "../services/memoryService";
import { HttpError, type SafeUser } from "../utils/auth";
import { checkPlaceOrderGate, isExplicitYesConfirmation } from "./confirmationGate";
import {
  type AgentMessage,
  type AgentToolDef,
  type AgentUsage,
  createDefaultLlmClient,
  estimateUsageCost,
  type LlmClient,
} from "./llmClient";
import { buildGenieSystemPrompt } from "./prompts";

export interface ToolTraceEntry {
  id: string;
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  durationMs: number;
  summary: string;
  data: Record<string, unknown>;
}

export interface GenieTurnUsage extends AgentUsage {
  latencyMs: number;
  provider: "gemini" | "openai_compatible";
  model: string;
}

export type SupportedPaymentMethod = "UPI" | "CARD" | "COD";

export interface RunGenieTurnParams {
  user: SafeUser;
  authHeader: string;
  sessionId?: string;
  message: string;
  paymentMethod?: SupportedPaymentMethod;
  mcpBaseUrl?: string;
  llmClient?: LlmClient;
  emit?: (event: string, data: Record<string, unknown>) => void;
}

export interface RunGenieTurnResult {
  sessionId: string;
  title: string;
  reply: string;
  toolCalls: ToolTraceEntry[];
  usage: GenieTurnUsage;
}

interface ParsedMcpToolResult {
  ok: boolean;
  data: Record<string, unknown>;
}

const MAX_TOOL_PAYLOAD_CHARS = 12_000;

function parseMcpToolResult(raw: unknown): ParsedMcpToolResult {
  const result = raw as {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content?: Array<{ type?: string; text?: string }>;
  };

  let parsed: Record<string, unknown> = {};
  if (result.structuredContent && typeof result.structuredContent === "object") {
    parsed = result.structuredContent;
  } else {
    const textBlock = result.content?.find(
      (part) => part.type === "text" && typeof part.text === "string",
    );
    if (textBlock?.text) {
      try {
        const json = JSON.parse(textBlock.text) as unknown;
        if (typeof json === "object" && json !== null && !Array.isArray(json)) {
          parsed = json as Record<string, unknown>;
        } else {
          parsed = { value: json };
        }
      } catch {
        parsed = { text: textBlock.text };
      }
    }
  }

  return { ok: !result.isError, data: parsed };
}

function summarizeToolResult(name: string, ok: boolean, data: Record<string, unknown>): string {
  if (!ok) {
    const code = typeof data.code === "string" ? data.code : "ERROR";
    const msg = typeof data.message === "string" ? data.message : "Tool call failed";
    return `${code}: ${msg}`;
  }

  switch (name) {
    case "search_restaurants":
      return `Found ${String(data.count ?? 0)} restaurant(s)`;
    case "get_menu":
      return `Loaded ${String(data.dishCount ?? 0)} dish(es)`;
    case "add_to_cart":
    case "view_cart": {
      const items = Array.isArray(data.items) ? data.items.length : 0;
      return `${items} line item(s), total ₹${String(data.totalAmount ?? 0)}`;
    }
    case "preview_order":
      return `Preview ready: ₹${String(data.totalAmount ?? 0)}, ETA ${String(data.etaMinutes ?? "?")} min`;
    case "place_order":
      return `Order placed (${String(data.status ?? "PLACED")}), ₹${String(data.totalAmount ?? 0)}`;
    case "track_order": {
      const ord = (data.order ?? data.latestOrder) as Record<string, unknown> | undefined;
      return ord ? `Status: ${String(ord.status ?? "unknown")}` : "No orders found";
    }
    case "cancel_order":
      return `Order status: ${String(data.status ?? "CANCELLED")}`;
    default:
      return "Completed";
  }
}

function compactToolDataForLlm(data: Record<string, unknown>): Record<string, unknown> {
  const serialized = JSON.stringify(data);
  if (serialized.length <= MAX_TOOL_PAYLOAD_CHARS) {
    return data;
  }

  const clone: Record<string, unknown> = { ...data };
  if (Array.isArray(clone.dishes)) {
    clone.dishes = (clone.dishes as Array<Record<string, unknown>>).slice(0, 20).map((dish) => ({
      ...dish,
      description:
        typeof dish.description === "string" ? dish.description.slice(0, 120) : dish.description,
    }));
    clone.truncated = true;
  }
  if (Array.isArray(clone.restaurants)) {
    clone.restaurants = (clone.restaurants as Array<Record<string, unknown>>)
      .slice(0, 10)
      .map((restaurant) => ({
        ...restaurant,
        description:
          typeof restaurant.description === "string"
            ? restaurant.description.slice(0, 140)
            : restaurant.description,
      }));
    clone.truncated = true;
  }
  return clone;
}

function formatCartSummaryForPrompt(cart: Record<string, unknown>): string {
  const restaurant = cart.restaurant as { id?: string; name?: string; isOpen?: boolean } | null;
  const items = Array.isArray(cart.items)
    ? (cart.items as Array<Record<string, unknown>>)
    : [];

  if (!restaurant || items.length === 0) {
    return "empty";
  }

  const itemLines = items
    .map(
      (item) =>
        `${String(item.quantity)}x ${String(item.name)} [dishId=${String(item.dishId)}, ₹${String(item.price)}, spice=${String(item.spiceLevel)}]`,
    )
    .join("; ");
  return `${restaurant.name ?? restaurant.id} [restaurantId=${String(restaurant.id)}] — ${itemLines}. Total ₹${String(cart.totalAmount ?? 0)}.`;
}

function formatHistoryMessage(msg: {
  role: string;
  content: string;
  toolCallsJson: Prisma.JsonValue | null;
}): AgentMessage {
  if (msg.role !== "assistant") {
    return { role: "user", text: msg.content };
  }

  let suffix = "";
  if (Array.isArray(msg.toolCallsJson) && msg.toolCallsJson.length > 0) {
    const compact = (msg.toolCallsJson as Array<Record<string, unknown>>)
      .slice(-8)
      .map((call) => {
        const name = String(call.name ?? "tool");
        const ok = call.ok === false ? "error" : "ok";
        const summary = typeof call.summary === "string" ? call.summary : "";
        const data =
          call.data && typeof call.data === "object"
            ? (call.data as Record<string, unknown>)
            : {};
        if (name === "add_to_cart" && Array.isArray(data.items) && ok === "ok") {
          const itemIds = (data.items as Array<Record<string, unknown>>)
            .map((item) => `${String(item.dishId)}:${String(item.name)}x${String(item.quantity)}`)
            .join(",");
          return `${name}(${ok}: ${itemIds})`;
        }
        if (name === "preview_order" && ok === "ok" && typeof data.confirmationId === "string") {
          return `${name}(${ok}: confirmationId=${data.confirmationId}, total=₹${String(data.totalAmount ?? 0)})`;
        }
        return `${name}(${ok}${summary ? `: ${summary}` : ""})`;
      })
      .join("; ");
    suffix = `\n[Previous tool trace: ${compact}]`;
  }

  return {
    role: "assistant",
    text: `${msg.content}${suffix}`,
  };
}

function autoTitleFromMessage(message: string): string {
  const oneLine = message.trim().replace(/\s+/g, " ");
  if (oneLine.length <= 48) {
    return oneLine;
  }
  return `${oneLine.slice(0, 45).trimEnd()}...`;
}

function parsePaymentMethod(value: unknown): SupportedPaymentMethod | undefined {
  if (value === "UPI" || value === "CARD" || value === "COD") {
    return value;
  }
  return undefined;
}

function formatDeterministicPreviewReply(preview: Record<string, unknown>): string {
  const restaurant = preview.restaurant as { name?: string } | undefined;
  const items = Array.isArray(preview.items)
    ? (preview.items as Array<Record<string, unknown>>)
    : [];
  const totalAmount = Number(preview.totalAmount ?? 0);
  const etaMinutes = String(preview.etaMinutes ?? "?");
  const deliveryAddress =
    typeof preview.deliveryAddress === "string" ? preview.deliveryAddress : "";
  const requiresHighValue =
    Boolean(preview.requiresHighValueConfirm) || totalAmount > HIGH_VALUE_ORDER_THRESHOLD;

  const lines: string[] = [
    `Here is your order summary from **${restaurant?.name ?? "the restaurant"}**:`,
    ...items.map(
      (item) =>
        `- **${String(item.quantity)}x ${String(item.dishName)}** — ₹${String(item.lineTotal ?? Number(item.unitPrice ?? 0) * Number(item.quantity ?? 1))}`,
    ),
    `- **Total:** ₹${totalAmount}`,
    `- **Estimated Delivery:** ${etaMinutes} min`,
  ];
  if (deliveryAddress) {
    lines.push(`- **Delivery Address:** ${deliveryAddress}`);
  }
  if (requiresHighValue) {
    lines.push(
      `- **High-value order notice:** This total exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD}.`,
    );
  }
  lines.push("Would you like me to place this order? Say yes, do it, or go ahead to confirm.");
  return lines.join("\n");
}

function chunkTextForStreaming(text: string): string[] {
  const chunks: string[] = [];
  const step = 24;
  for (let i = 0; i < text.length; i += step) {
    chunks.push(text.slice(i, i + step));
  }
  return chunks.length > 0 ? chunks : [""];
}

export async function resolveOrCreateSession(userId: string, sessionId?: string) {
  if (sessionId) {
    const existing = await prisma.chatSession.findFirst({
      where: { id: sessionId, userId },
    });
    if (!existing) {
      throw new HttpError(404, "SESSION_NOT_FOUND", "Chat session not found");
    }
    return existing;
  }

  return prisma.chatSession.create({
    data: {
      userId,
      title: "New Order",
    },
  });
}

export async function runGenieTurn(params: RunGenieTurnParams): Promise<RunGenieTurnResult> {
  const startedAt = Date.now();
  const emit = params.emit ?? (() => {});
  const llmClient = params.llmClient ?? createDefaultLlmClient();
  const session = await resolveOrCreateSession(params.user.id, params.sessionId);

  emit("session", { sessionId: session.id, title: session.title });
  emit("status", { state: "thinking", message: "Checking your profile and kitchen..." });

  const priorRows = await prisma.chatMessage.findMany({
    where: { sessionId: session.id },
    orderBy: { createdAt: "desc" },
    take: 16,
  });
  priorRows.reverse();

  const mcpBaseUrl = (
    params.mcpBaseUrl ??
    env.MCP_INTERNAL_BASE_URL ??
    `http://127.0.0.1:${env.PORT}`
  ).replace(/\/+$/, "");

  const mcpClient = new Client({
    name: "twiggy-genie-agent",
    version: "1.0.0",
  });
  const transport = new StreamableHTTPClientTransport(new URL(`${mcpBaseUrl}/mcp`), {
    requestInit: {
      headers: {
        Authorization: params.authHeader,
      },
    },
  });

  const toolCallsTrace: ToolTraceEntry[] = [];
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalTokens = 0;

  let pendingConfirmationId = session.pendingConfirmationId;
  let pendingTotalAmount = session.pendingTotalAmount;
  let pendingHighValueWarned = session.pendingHighValueWarned;
  let pendingCreatedAt = session.pendingCreatedAt;
  let previewCreatedInCurrentTurn = false;
  let lastPreviewResult: Record<string, unknown> | null = null;
  let highValueBlockedInCurrentTurn = false;
  let finalReply = "";
  let streamedFinalText = false;

  try {
    await mcpClient.connect(transport);

    const listedTools = await mcpClient.listTools();
    const agentTools: AgentToolDef[] = listedTools.tools.map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      inputSchema: (tool.inputSchema ?? { type: "object", properties: {} }) as Record<
        string,
        unknown
      >,
    }));

    const [memory, initialCartRaw] = await Promise.all([
      getUserPreferenceMemory(params.user),
      mcpClient.callTool({ name: "view_cart", arguments: {} }),
    ]);

    const initialCart = parseMcpToolResult(initialCartRaw).data;
    const activeCartSummary = formatCartSummaryForPrompt(initialCart);
    const userConfirmsPending =
      pendingConfirmationId !== null &&
      pendingTotalAmount !== null &&
      isExplicitYesConfirmation(params.message) &&
      (pendingTotalAmount <= HIGH_VALUE_ORDER_THRESHOLD || pendingHighValueWarned);

    const pendingPreviewSummary =
      pendingConfirmationId && pendingTotalAmount !== null
        ? `confirmationId=${pendingConfirmationId}, totalAmount=₹${pendingTotalAmount}, highValueWarned=${String(pendingHighValueWarned)} (already shown in previous turn — call place_order directly if user confirms)${
            userConfirmsPending
              ? ` | The user's latest message ("${params.message}") confirms this pending preview. Do NOT call search_restaurants, get_menu, add_to_cart, or preview_order — call place_order({ confirmationId: "${pendingConfirmationId}" }) immediately.`
              : ""
          }`
        : null;

    const systemPrompt = buildGenieSystemPrompt(
      params.user,
      memory,
      activeCartSummary,
      pendingPreviewSummary,
    );

    const conversation: AgentMessage[] = [
      ...priorRows.map(formatHistoryMessage),
      { role: "user", text: params.message },
    ];

    const maxSteps = env.AGENT_MAX_STEPS;

    for (let step = 0; step < maxSteps; step += 1) {
      const turn = await llmClient.generateTurn({
        systemPrompt,
        messages: conversation,
        tools: agentTools,
        onTextDelta: (delta) => {
          emit("token", { text: delta });
        },
      });

      totalInputTokens += turn.usage.inputTokens;
      totalOutputTokens += turn.usage.outputTokens;
      totalTokens += turn.usage.totalTokens;

      if (turn.toolCalls.length === 0) {
        finalReply = turn.text.trim();
        streamedFinalText = turn.streamedText;
        break;
      }

      conversation.push({
        role: "assistant",
        ...(turn.text ? { text: turn.text } : {}),
        toolCalls: turn.toolCalls,
        ...(turn.rawContent !== undefined ? { rawContent: turn.rawContent } : {}),
      });

      const toolResultMessages: Array<{
        id: string;
        name: string;
        response: Record<string, unknown>;
      }> = [];

      for (const call of turn.toolCalls) {
        const callStart = Date.now();
        emit("tool_call", { id: call.id, name: call.name, args: call.args });

        if (call.name === "place_order") {
          const requestedConfirmationId =
            typeof call.args.confirmationId === "string" ? call.args.confirmationId.trim() : "";

          const gate = checkPlaceOrderGate({
            userMessage: params.message,
            requestedConfirmationId,
            pendingConfirmationId,
            pendingTotalAmount,
            pendingHighValueWarned,
            previewCreatedInCurrentTurn,
          });

          if (!gate.allowed) {
            if (gate.code === "HIGH_VALUE_USER_CONFIRM_REQUIRED") {
              highValueBlockedInCurrentTurn = true;
            }
            const blockedData: Record<string, unknown> = {
              error: true,
              code: gate.code,
              statusCode: 409,
              message: gate.message,
            };
            const durationMs = Date.now() - callStart;
            const summary = summarizeToolResult(call.name, false, blockedData);
            const trace: ToolTraceEntry = {
              id: call.id,
              name: call.name,
              args: call.args,
              ok: false,
              durationMs,
              summary,
              data: blockedData,
            };
            toolCallsTrace.push(trace);
            emit("tool_result", {
              id: trace.id,
              name: trace.name,
              ok: trace.ok,
              durationMs: trace.durationMs,
              summary: trace.summary,
              data: trace.data,
            });
            toolResultMessages.push({
              id: call.id,
              name: call.name,
              response: { error: blockedData },
            });
            continue;
          }

          // Code gate decides confirmHighValue — never blindly trust LLM args.
          const resolvedPaymentMethod =
            params.paymentMethod ?? parsePaymentMethod(call.args.paymentMethod) ?? "COD";
          const forwardArgs: Record<string, unknown> = {
            confirmationId: pendingConfirmationId,
            confirmHighValue: gate.confirmHighValue,
            paymentMethod: resolvedPaymentMethod,
          };

          const rawResult = await mcpClient.callTool({
            name: "place_order",
            arguments: forwardArgs,
          });
          const parsed = parseMcpToolResult(rawResult);
          const durationMs = Date.now() - callStart;
          const summary = summarizeToolResult(call.name, parsed.ok, parsed.data);

          const trace: ToolTraceEntry = {
            id: call.id,
            name: call.name,
            args: forwardArgs,
            ok: parsed.ok,
            durationMs,
            summary,
            data: parsed.data,
          };
          toolCallsTrace.push(trace);
          emit("tool_result", {
            id: trace.id,
            name: trace.name,
            ok: trace.ok,
            durationMs: trace.durationMs,
            summary: trace.summary,
            data: trace.data,
          });

          if (parsed.ok) {
            pendingConfirmationId = null;
            pendingTotalAmount = null;
            pendingHighValueWarned = false;
            pendingCreatedAt = null;
            lastPreviewResult = null;
            const updatedCartRaw = await mcpClient.callTool({ name: "view_cart", arguments: {} });
            emit("cart_updated", parseMcpToolResult(updatedCartRaw).data);
          }

          toolResultMessages.push({
            id: call.id,
            name: call.name,
            response: parsed.ok
              ? { output: compactToolDataForLlm(parsed.data) }
              : { error: parsed.data },
          });
          continue;
        }

        const rawResult = await mcpClient.callTool({
          name: call.name,
          arguments: call.args,
        });
        const parsed = parseMcpToolResult(rawResult);
        const durationMs = Date.now() - callStart;
        const summary = summarizeToolResult(call.name, parsed.ok, parsed.data);

        const trace: ToolTraceEntry = {
          id: call.id,
          name: call.name,
          args: call.args,
          ok: parsed.ok,
          durationMs,
          summary,
          data: parsed.data,
        };
        toolCallsTrace.push(trace);
        emit("tool_result", {
          id: trace.id,
          name: trace.name,
          ok: trace.ok,
          durationMs: trace.durationMs,
          summary: trace.summary,
          data: trace.data,
        });

        if (call.name === "add_to_cart" && parsed.ok) {
          // Cart changed — invalidate any older preview confirmation.
          pendingConfirmationId = null;
          pendingTotalAmount = null;
          pendingHighValueWarned = false;
          pendingCreatedAt = null;
          lastPreviewResult = null;
          const updatedCartRaw = await mcpClient.callTool({ name: "view_cart", arguments: {} });
          emit("cart_updated", parseMcpToolResult(updatedCartRaw).data);
        }

        if (call.name === "preview_order" && parsed.ok) {
          pendingConfirmationId =
            typeof parsed.data.confirmationId === "string" ? parsed.data.confirmationId : null;
          pendingTotalAmount =
            typeof parsed.data.totalAmount === "number" ? parsed.data.totalAmount : null;
          pendingHighValueWarned = false;
          pendingCreatedAt = new Date();
          previewCreatedInCurrentTurn = true;
          lastPreviewResult = parsed.data;
        }

        toolResultMessages.push({
          id: call.id,
          name: call.name,
          response: parsed.ok
            ? { output: compactToolDataForLlm(parsed.data) }
            : { error: parsed.data },
        });
      }

      conversation.push({
        role: "tool_results",
        results: toolResultMessages,
      });
    }

    if (!finalReply) {
      if (pendingConfirmationId && lastPreviewResult) {
        finalReply = formatDeterministicPreviewReply(lastPreviewResult);
      } else {
        finalReply =
          "I checked that for you, but reached the step limit before wrapping up. Please tell me how you'd like to proceed.";
      }
      streamedFinalText = false;
    }

    // Ensure high-value (> ₹2,000) preview always visibly warns before next turn's "yes" confirms.
    const isPendingHighValue =
      pendingConfirmationId !== null &&
      pendingTotalAmount !== null &&
      pendingTotalAmount > HIGH_VALUE_ORDER_THRESHOLD;

    if (isPendingHighValue && (previewCreatedInCurrentTurn || highValueBlockedInCurrentTurn)) {
      const mentionsAmount =
        finalReply.includes(String(pendingTotalAmount)) ||
        /2,?000|high[- ]value/i.test(finalReply);
      if (!mentionsAmount) {
        const warningLine = `\n\nHigh-value order notice: this order totals ₹${pendingTotalAmount} (above ₹${HIGH_VALUE_ORDER_THRESHOLD}). Reply "yes" to confirm placing it.`;
        finalReply = `${finalReply}${warningLine}`;
        if (streamedFinalText) {
          emit("token", { text: warningLine });
        }
      }
      pendingHighValueWarned = true;
    }

    if (!streamedFinalText) {
      for (const chunk of chunkTextForStreaming(finalReply)) {
        emit("token", { text: chunk });
      }
    }

    const { estimatedCostUsd, isFreeTierEstimate } = estimateUsageCost(
      llmClient.model,
      totalInputTokens,
      totalOutputTokens,
    );
    const usage: GenieTurnUsage = {
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens: totalTokens || totalInputTokens + totalOutputTokens,
      estimatedCostUsd,
      isFreeTierEstimate,
      latencyMs: Date.now() - startedAt,
      provider: llmClient.provider,
      model: llmClient.model,
    };

    const nextTitle =
      priorRows.length === 0 && session.title === "New Order"
        ? autoTitleFromMessage(params.message)
        : session.title;

    await prisma.$transaction([
      prisma.chatMessage.create({
        data: {
          sessionId: session.id,
          role: "user",
          content: params.message,
        },
      }),
      prisma.chatMessage.create({
        data: {
          sessionId: session.id,
          role: "assistant",
          content: finalReply,
          toolCallsJson: toolCallsTrace as unknown as Prisma.InputJsonValue,
          usageJson: usage as unknown as Prisma.InputJsonValue,
        },
      }),
      prisma.chatSession.update({
        where: { id: session.id },
        data: {
          title: nextTitle,
          pendingConfirmationId,
          pendingTotalAmount,
          pendingHighValueWarned,
          pendingCreatedAt,
        },
      }),
    ]);

    emit("done", {
      sessionId: session.id,
      title: nextTitle,
      reply: finalReply,
      usage,
    });

    return {
      sessionId: session.id,
      title: nextTitle,
      reply: finalReply,
      toolCalls: toolCallsTrace,
      usage,
    };
  } finally {
    await Promise.allSettled([mcpClient.close(), transport.close()]);
  }
}
