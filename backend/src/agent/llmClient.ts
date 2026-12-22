import { GoogleGenAI, type Content, type FunctionDeclaration, type Part } from "@google/genai";
import { env } from "../config/env";
import { HttpError } from "../utils/auth";

export interface AgentToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface AgentToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface AgentToolResultMessage {
  id: string;
  name: string;
  response: Record<string, unknown>;
}

export interface AgentUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  isFreeTierEstimate: boolean;
}

export type AgentMessage =
  | { role: "user"; text: string }
  | {
      role: "assistant";
      text?: string;
      toolCalls?: AgentToolCall[];
      /** Exact provider Content object (e.g. Gemini parts incl. thoughtSignature). */
      rawContent?: unknown;
    }
  | { role: "tool_results"; results: AgentToolResultMessage[] };

export interface LlmTurnResult {
  text: string;
  toolCalls: AgentToolCall[];
  rawContent?: unknown;
  usage: AgentUsage;
  streamedText: boolean;
}

export interface LlmClient {
  readonly provider: "gemini" | "openai_compatible";
  readonly model: string;
  generateTurn(params: {
    systemPrompt: string;
    messages: AgentMessage[];
    tools: AgentToolDef[];
    onTextDelta?: (delta: string) => void;
  }): Promise<LlmTurnResult>;
}

interface ModelRate {
  inputPer1M: number;
  outputPer1M: number;
  isFreeTierEstimate: boolean;
}

/**
 * Transparent paid-equivalent USD rates per 1M tokens.
 * Note: `gemini-3.8-flash` uses the pre-2027 promo rate ($0.75 / $3.75 per 1M);
 * double-check pricing after Dec 31, 2026. AI Studio free tier bills $0.
 */
const MODEL_RATES: Record<string, ModelRate> = {
  "gemini-3.8-flash": { inputPer1M: 0.75, outputPer1M: 3.75, isFreeTierEstimate: true },
  "gemini-3.5-flash-lite": { inputPer1M: 0.1, outputPer1M: 0.4, isFreeTierEstimate: true },
  "gemini-4-hydrogen": { inputPer1M: 1.0, outputPer1M: 5.0, isFreeTierEstimate: true },
};

const DEFAULT_RATE: ModelRate = {
  inputPer1M: 0.5,
  outputPer1M: 2.0,
  isFreeTierEstimate: true,
};

export function estimateUsageCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
): { estimatedCostUsd: number; isFreeTierEstimate: boolean } {
  const rate = MODEL_RATES[model] ?? DEFAULT_RATE;
  const cost =
    (inputTokens / 1_000_000) * rate.inputPer1M +
    (outputTokens / 1_000_000) * rate.outputPer1M;
  return {
    estimatedCostUsd: Number(cost.toFixed(6)),
    isFreeTierEstimate: rate.isFreeTierEstimate,
  };
}

function sanitizeKeyText(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]");
}

function isTransientError(error: unknown): boolean {
  const status =
    typeof error === "object" && error !== null
      ? ((error as { status?: number; statusCode?: number }).status ??
        (error as { status?: number; statusCode?: number }).statusCode)
      : undefined;
  if (status === 429 || status === 503) {
    return true;
  }
  const msg = error instanceof Error ? error.message : String(error);
  return /\b(?:429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|rate limit|overloaded)\b/i.test(msg);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTransientRetry<T>(
  fn: () => Promise<T>,
  canRetry: () => boolean = () => true,
): Promise<T> {
  const delays = [500, 1500];
  let attempt = 0;

  while (true) {
    try {
      return await fn();
    } catch (error) {
      const delay = delays[attempt];
      if (delay === undefined || !isTransientError(error) || !canRetry()) {
        throw error;
      }
      attempt += 1;
      await sleep(delay);
    }
  }
}

/**
 * Strips JSON Schema keywords rejected by Gemini function declarations while
 * preserving types, descriptions, enums, required fields, bounds, and defaults.
 */
function sanitizeJsonSchemaForGemini(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeJsonSchemaForGemini);
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (key === "$schema" || key === "additionalProperties" || key === "$id") {
      continue;
    }
    output[key] = sanitizeJsonSchemaForGemini(entry);
  }
  return output;
}

function toGeminiFunctionDeclarations(tools: AgentToolDef[]): FunctionDeclaration[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parametersJsonSchema: sanitizeJsonSchemaForGemini(tool.inputSchema),
  }));
}

function toGeminiContents(messages: AgentMessage[]): Content[] {
  const contents: Content[] = [];

  for (const msg of messages) {
    if (msg.role === "user") {
      contents.push({
        role: "user",
        parts: [{ text: msg.text }],
      });
    } else if (msg.role === "assistant") {
      if (msg.rawContent && typeof msg.rawContent === "object") {
        // Replay exact model Content untouched so thoughtSignature survives verbatim.
        contents.push(msg.rawContent as Content);
      } else {
        const parts: Part[] = [];
        if (msg.text) {
          parts.push({ text: msg.text });
        }
        if (msg.toolCalls) {
          for (const call of msg.toolCalls) {
            parts.push({
              functionCall: {
                ...(call.id ? { id: call.id } : {}),
                name: call.name,
                args: call.args,
              },
            });
          }
        }
        if (parts.length > 0) {
          contents.push({ role: "model", parts });
        }
      }
    } else if (msg.role === "tool_results") {
      // Single user Content carrying all matching functionResponse parts in order.
      contents.push({
        role: "user",
        parts: msg.results.map((result) => ({
          functionResponse: {
            ...(result.id ? { id: result.id } : {}),
            name: result.name,
            response: result.response,
          },
        })),
      });
    }
  }

  return contents;
}

export class GeminiLlmClient implements LlmClient {
  public readonly provider = "gemini" as const;
  public readonly model: string;
  private readonly ai: GoogleGenAI;

  constructor(apiKey: string, model: string) {
    this.model = model;
    this.ai = new GoogleGenAI({ apiKey });
  }

  async generateTurn(params: {
    systemPrompt: string;
    messages: AgentMessage[];
    tools: AgentToolDef[];
    onTextDelta?: (delta: string) => void;
  }): Promise<LlmTurnResult> {
    let emittedAnyDelta = false;
    const contents = toGeminiContents(params.messages);
    const functionDeclarations = toGeminiFunctionDeclarations(params.tools);

    try {
      const response = await withTransientRetry(
        async () => {
          const stream = await this.ai.models.generateContentStream({
            model: this.model,
            contents,
            config: {
              systemInstruction: params.systemPrompt,
              ...(functionDeclarations.length > 0
                ? { tools: [{ functionDeclarations }] }
                : {}),
            },
          });

          const collectedParts: Part[] = [];
          const toolCalls: AgentToolCall[] = [];
          let accumulatedText = "";
          let inputTokens = 0;
          let outputTokens = 0;
          let totalTokens = 0;

          for await (const chunk of stream) {
            const candidateParts = chunk.candidates?.[0]?.content?.parts ?? [];
            for (const part of candidateParts) {
              // Keep parts with thought, thoughtSignature, or functionCall untouched.
              if (
                part.functionCall ||
                part.thought ||
                part.thoughtSignature ||
                typeof part.text !== "string"
              ) {
                collectedParts.push(part);
              } else if (part.text.length > 0) {
                const prev = collectedParts[collectedParts.length - 1];
                if (
                  prev &&
                  typeof prev.text === "string" &&
                  !prev.thought &&
                  !prev.thoughtSignature &&
                  !prev.functionCall
                ) {
                  collectedParts[collectedParts.length - 1] = {
                    ...prev,
                    text: `${prev.text}${part.text}`,
                  };
                } else {
                  collectedParts.push({ text: part.text });
                }
              }

              if (part.functionCall?.name) {
                const callId =
                  part.functionCall.id ||
                  `call_${toolCalls.length + 1}_${part.functionCall.name}`;
                toolCalls.push({
                  id: callId,
                  name: part.functionCall.name,
                  args:
                    part.functionCall.args &&
                    typeof part.functionCall.args === "object" &&
                    !Array.isArray(part.functionCall.args)
                      ? part.functionCall.args
                      : {},
                });
              } else if (typeof part.text === "string" && part.text.length > 0 && !part.thought) {
                accumulatedText += part.text;
                if (params.onTextDelta) {
                  emittedAnyDelta = true;
                  params.onTextDelta(part.text);
                }
              }
            }

            if (chunk.usageMetadata) {
              inputTokens = chunk.usageMetadata.promptTokenCount ?? inputTokens;
              const outCount =
                chunk.usageMetadata.candidatesTokenCount ??
                (chunk.usageMetadata as { responseTokenCount?: number }).responseTokenCount;
              if (outCount !== undefined) {
                outputTokens = outCount;
              }
              totalTokens =
                chunk.usageMetadata.totalTokenCount ?? inputTokens + outputTokens;
            }
          }

          const { estimatedCostUsd, isFreeTierEstimate } = estimateUsageCost(
            this.model,
            inputTokens,
            outputTokens,
          );

          return {
            text: accumulatedText,
            toolCalls,
            rawContent: collectedParts.length > 0 ? { role: "model", parts: collectedParts } : undefined,
            usage: {
              inputTokens,
              outputTokens,
              totalTokens: totalTokens || inputTokens + outputTokens,
              estimatedCostUsd,
              isFreeTierEstimate,
            },
            streamedText: emittedAnyDelta,
          };
        },
        () => !emittedAnyDelta,
      );

      return response;
    } catch (error) {
      const msg = sanitizeKeyText(error instanceof Error ? error.message : String(error));
      throw new HttpError(502, "LLM_ERROR", `Gemini request failed: ${msg}`);
    }
  }
}

interface OpenAIChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        id?: string;
        function?: {
          name?: string;
          arguments?: string;
        };
      }>;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

export class OpenAICompatibleLlmClient implements LlmClient {
  public readonly provider = "openai_compatible" as const;
  public readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, baseUrl: string, model: string) {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.model = model;
  }

  async generateTurn(params: {
    systemPrompt: string;
    messages: AgentMessage[];
    tools: AgentToolDef[];
    onTextDelta?: (delta: string) => void;
  }): Promise<LlmTurnResult> {
    const oaiMessages: Array<Record<string, unknown>> = [
      { role: "system", content: params.systemPrompt },
    ];

    for (const msg of params.messages) {
      if (msg.role === "user") {
        oaiMessages.push({ role: "user", content: msg.text });
      } else if (msg.role === "assistant") {
        oaiMessages.push({
          role: "assistant",
          content: msg.text ?? null,
          ...(msg.toolCalls && msg.toolCalls.length > 0
            ? {
                tool_calls: msg.toolCalls.map((call) => ({
                  id: call.id,
                  type: "function",
                  function: {
                    name: call.name,
                    arguments: JSON.stringify(call.args),
                  },
                })),
              }
            : {}),
        });
      } else if (msg.role === "tool_results") {
        for (const result of msg.results) {
          oaiMessages.push({
            role: "tool",
            tool_call_id: result.id,
            content: JSON.stringify(result.response),
          });
        }
      }
    }

    const bodyPayload: Record<string, unknown> = {
      model: this.model,
      messages: oaiMessages,
      ...(params.tools.length > 0
        ? {
            tools: params.tools.map((tool) => ({
              type: "function",
              function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.inputSchema,
              },
            })),
            tool_choice: "auto",
          }
        : {}),
    };

    try {
      const data = await withTransientRetry(async () => {
        const res = await fetch(`${this.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify(bodyPayload),
        });

        if (!res.ok) {
          const text = sanitizeKeyText(await res.text());
          const err = new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`) as Error & {
            status?: number;
          };
          err.status = res.status;
          throw err;
        }

        return (await res.json()) as OpenAIChatCompletionResponse;
      });

      const message = data.choices?.[0]?.message;
      const text = typeof message?.content === "string" ? message.content : "";
      const toolCalls: AgentToolCall[] = (message?.tool_calls ?? []).map((call, idx) => {
        let parsedArgs: Record<string, unknown> = {};
        if (typeof call.function?.arguments === "string" && call.function.arguments.trim()) {
          try {
            const parsed = JSON.parse(call.function.arguments) as unknown;
            if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
              parsedArgs = parsed as Record<string, unknown>;
            }
          } catch {
            parsedArgs = {};
          }
        }
        return {
          id: call.id || `call_${idx + 1}`,
          name: call.function?.name ?? "",
          args: parsedArgs,
        };
      });

      const inputTokens = data.usage?.prompt_tokens ?? 0;
      const outputTokens = data.usage?.completion_tokens ?? 0;
      const totalTokens = data.usage?.total_tokens ?? inputTokens + outputTokens;
      const { estimatedCostUsd, isFreeTierEstimate } = estimateUsageCost(
        this.model,
        inputTokens,
        outputTokens,
      );

      let streamedText = false;
      if (toolCalls.length === 0 && text && params.onTextDelta) {
        streamedText = true;
        params.onTextDelta(text);
      }

      return {
        text,
        toolCalls: toolCalls.filter((call) => call.name.length > 0),
        usage: {
          inputTokens,
          outputTokens,
          totalTokens,
          estimatedCostUsd,
          isFreeTierEstimate,
        },
        streamedText,
      };
    } catch (error) {
      const msg = sanitizeKeyText(error instanceof Error ? error.message : String(error));
      throw new HttpError(502, "LLM_ERROR", `LLM request failed: ${msg}`);
    }
  }
}

export function createDefaultLlmClient(): LlmClient {
  if (env.LLM_PROVIDER === "openai_compatible") {
    if (!env.LLM_API_KEY || !env.LLM_BASE_URL || !env.LLM_MODEL) {
      throw new HttpError(
        503,
        "LLM_NOT_CONFIGURED",
        "OpenAI-compatible LLM requires LLM_API_KEY, LLM_BASE_URL, and LLM_MODEL in backend/.env.",
      );
    }
    return new OpenAICompatibleLlmClient(env.LLM_API_KEY, env.LLM_BASE_URL, env.LLM_MODEL);
  }

  if (!env.GEMINI_API_KEY) {
    throw new HttpError(
      503,
      "LLM_NOT_CONFIGURED",
      "GEMINI_API_KEY is not configured in backend/.env.",
    );
  }
  return new GeminiLlmClient(env.GEMINI_API_KEY, env.GEMINI_MODEL);
}
