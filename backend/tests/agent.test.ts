import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import {
  checkPlaceOrderGate,
  isExplicitHighValueConfirmation,
  isExplicitYesConfirmation,
} from "../src/agent/confirmationGate";
import { runGenieTurn } from "../src/agent/genie";
import type {
  AgentMessage,
  AgentToolDef,
  LlmClient,
  LlmTurnResult,
} from "../src/agent/llmClient";
import { app } from "../src/app";
import { prisma } from "../src/config/db";
import type { SafeUser } from "../src/utils/auth";
import { loadOfficialTestFixtures } from "./fixtures";

let server: Server;
let baseUrl: string;
const createdUserIds = new Set<string>();

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

function makeMockLlm(
  handler: (ctx: {
    callIndex: number;
    systemPrompt: string;
    messages: AgentMessage[];
    tools: AgentToolDef[];
  }) => Omit<LlmTurnResult, "usage" | "streamedText"> & {
    usage?: Partial<LlmTurnResult["usage"]>;
  },
): LlmClient {
  let callIndex = 0;
  return {
    provider: "gemini",
    model: "mock-genie-model",
    async generateTurn({ systemPrompt, messages, tools }) {
      const idx = callIndex;
      callIndex += 1;
      const result = handler({ callIndex: idx, systemPrompt, messages, tools });
      return {
        text: result.text,
        toolCalls: result.toolCalls,
        rawContent: result.rawContent,
        streamedText: false,
        usage: {
          inputTokens: result.usage?.inputTokens ?? 100,
          outputTokens: result.usage?.outputTokens ?? 50,
          totalTokens: result.usage?.totalTokens ?? 150,
          estimatedCostUsd: result.usage?.estimatedCostUsd ?? 0,
          isFreeTierEstimate: true,
        },
      };
    },
  };
}

function extractLastToolResult(messages: AgentMessage[], toolName: string): Record<string, unknown> | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (msg?.role === "tool_results") {
      const match = [...msg.results].reverse().find((r) => r.name === toolName);
      if (match) {
        return match.response;
      }
    }
  }
  return null;
}

async function createEvalUser(profile: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
}): Promise<{ token: string; user: SafeUser }> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { token: string; user: SafeUser & { createdAt: string } };
  createdUserIds.add(body.user.id);
  const user: SafeUser = {
    ...body.user,
    createdAt: new Date(body.user.createdAt),
  };
  return { token: body.token, user };
}

function parseSseBlock(block: string): SseEvent | null {
  const lines = block.split("\n");
  let event = "message";
  const dataLines: string[] = [];
  for (const line of lines) {
    if (line.startsWith(":")) {
      continue;
    }
    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trim());
    }
  }
  if (dataLines.length === 0) {
    return null;
  }
  return { event, data: JSON.parse(dataLines.join("\n")) as Record<string, unknown> };
}

before(async () => {
  await new Promise<void>((resolve, reject) => {
    server = app.listen(0, () => resolve());
    server.on("error", reject);
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  try {
    if (createdUserIds.size > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: [...createdUserIds] } },
      });
    }
  } finally {
    await prisma.$disconnect();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

describe("Stage 5 Confirmation Gate Unit Tests", () => {
  it("distinguishes explicit yes affirmations from negations, hedges, and edit clauses", () => {
    for (const yes of [
      "yes",
      "Yes!",
      "yep",
      "yup",
      "sure, go ahead",
      "confirm",
      "confirm it",
      "place the order",
      "haan kar do",
      "thik hai order kar do",
      "ok place it",
      "ok do it",
      "ok order it",
      "do it",
      "just do it",
      "then do it",
      "let's do it",
      "go ahead",
      "go ahead and order",
      "go for it",
      "order it",
      "buy it",
      "submit",
      "lock it in",
      "sounds good, order it",
      "Yes, please place the order",
      "Yes, place my order via UPI",
      "Yes, place my order via CARD",
      "Yes, place my order via COD",
      "yes please go ahead",
      "ok please confirm",
      "please place the order",
      "do it 👍",
    ]) {
      assert.equal(isExplicitYesConfirmation(yes), true, `Expected affirmative for "${yes}"`);
    }

    for (const no of [
      "no",
      "nope",
      "wait",
      "not yet",
      "cancel",
      "stop",
      "don't order",
      "do not",
      "do it later",
      "yes, but change the dish",
      "yes, add a drink",
      "yes, swap it",
      "yes, remove the rice",
      "make it two",
      "how much?",
      "maybe later",
      "yes?",
      "",
    ]) {
      assert.equal(isExplicitYesConfirmation(no), false, `Expected rejection for "${no}"`);
    }

    assert.equal(isExplicitHighValueConfirmation("yes", true), true);
    assert.equal(isExplicitHighValueConfirmation("yes", false), false);
    assert.equal(isExplicitHighValueConfirmation("yes confirm the ₹2400 total", false), true);
  });

  it("blocks same-turn preview+place, mismatched IDs, unwarned high-value, and non-yes messages", () => {
    const id = crypto.randomUUID();
    assert.equal(
      checkPlaceOrderGate({
        userMessage: "yes",
        requestedConfirmationId: "other",
        pendingConfirmationId: id,
        pendingTotalAmount: 300,
        pendingHighValueWarned: false,
        previewCreatedInCurrentTurn: false,
      }).allowed,
      false,
    );

    const sameTurn = checkPlaceOrderGate({
      userMessage: "order it now",
      requestedConfirmationId: id,
      pendingConfirmationId: id,
      pendingTotalAmount: 300,
      pendingHighValueWarned: false,
      previewCreatedInCurrentTurn: true,
    });
    assert.equal(sameTurn.allowed, false);
    assert.equal(sameTurn.code, "USER_CONFIRMATION_REQUIRED");

    const unwarnedHV = checkPlaceOrderGate({
      userMessage: "yes",
      requestedConfirmationId: id,
      pendingConfirmationId: id,
      pendingTotalAmount: 2400,
      pendingHighValueWarned: false,
      previewCreatedInCurrentTurn: false,
    });
    assert.equal(unwarnedHV.allowed, false);
    assert.equal(unwarnedHV.code, "HIGH_VALUE_USER_CONFIRM_REQUIRED");

    const warnedHV = checkPlaceOrderGate({
      userMessage: "yes",
      requestedConfirmationId: id,
      pendingConfirmationId: id,
      pendingTotalAmount: 2400,
      pendingHighValueWarned: true,
      previewCreatedInCurrentTurn: false,
    });
    assert.deepEqual(warnedHV, { allowed: true, confirmHighValue: true });
  });
});

describe("Stage 5 Genie Agent, G1 Trace, G2 Memory & G3 Order SSE", () => {
  it("1. enforces auth and session ownership isolation on chat endpoints", async () => {
    const noAuthChat = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "hi" }),
    });
    assert.equal(noAuthChat.status, 401);

    const noAuthSessions = await fetch(`${baseUrl}/api/chat/sessions`);
    assert.equal(noAuthSessions.status, 401);

    const userA = await createEvalUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const userB = await createEvalUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });

    const sessionA = await prisma.chatSession.create({
      data: { userId: userA.user.id, title: "A's private order" },
    });
    const sessionB = await prisma.chatSession.create({
      data: { userId: userB.user.id, title: "B's private order" },
    });

    const bGet = await fetch(`${baseUrl}/api/chat/sessions/${sessionA.id}`, {
      headers: { authorization: `Bearer ${userB.token}` },
    });
    assert.equal(bGet.status, 404);

    const bDelete = await fetch(`${baseUrl}/api/chat/sessions/${sessionA.id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${userB.token}` },
    });
    assert.equal(bDelete.status, 404);

    const aList = await fetch(`${baseUrl}/api/chat/sessions`, {
      headers: { authorization: `Bearer ${userA.token}` },
    });
    assert.equal(aList.status, 200);
    const listBody = (await aList.json()) as { sessions: Array<{ id: string }> };
    assert.ok(listBody.sessions.some((s) => s.id === sessionA.id));
    assert.ok(!listBody.sessions.some((s) => s.id === sessionB.id));

    const bList = await fetch(`${baseUrl}/api/chat/sessions`, {
      headers: { authorization: `Bearer ${userB.token}` },
    });
    assert.equal(bList.status, 200);
    const bListBody = (await bList.json()) as { sessions: Array<{ id: string }> };
    assert.ok(bListBody.sessions.some((s) => s.id === sessionB.id));
    assert.ok(!bListBody.sessions.some((s) => s.id === sessionA.id));
  });

  it("2. dogfoods /mcp for search -> add -> preview, emits G1 trace events, and persists messages", async () => {
    const { token, user } = await createEvalUser({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 400,
    });
    const events: SseEvent[] = [];

    const llm = makeMockLlm(({ callIndex, messages, tools }) => {
      assert.equal(tools.length, 8);
      if (callIndex === 0) {
        return {
          text: "",
          toolCalls: [
            {
              id: "c1",
              name: "search_restaurants",
              args: {
                city: "Bengaluru",
                isOpen: true,
                spiceLevel: "spicy",
                maxPrice: 300,
                maxEtaMins: 30,
              },
            },
          ],
        };
      }
      if (callIndex === 1) {
        const searchOut = extractLastToolResult(messages, "search_restaurants")?.output as {
          restaurants: Array<{ matchingDishes?: Array<{ dishId: string; name: string }> }>;
        };
        assert.ok(searchOut.restaurants.length > 0);
        const firstDish = searchOut.restaurants[0]!.matchingDishes![0]!;
        return {
          text: "",
          toolCalls: [
            { id: "c2", name: "add_to_cart", args: { dishId: firstDish.dishId, quantity: 1 } },
          ],
        };
      }
      if (callIndex === 2) {
        return {
          text: "",
          toolCalls: [{ id: "c3", name: "preview_order", args: {} }],
        };
      }
      const prev = extractLastToolResult(messages, "preview_order")?.output as {
        totalAmount: number;
      };
      return {
        text: `Preview ready! Total ₹${prev.totalAmount}. Reply "yes" to confirm placing your order.`,
        toolCalls: [],
      };
    });

    const result = await runGenieTurn({
      user,
      authHeader: `Bearer ${token}`,
      message: "order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian",
      mcpBaseUrl: baseUrl,
      llmClient: llm,
      emit: (event, data) => events.push({ event, data }),
    });

    const eventNames = new Set(events.map((e) => e.event));
    for (const required of ["session", "tool_call", "tool_result", "cart_updated", "token", "done"]) {
      assert.ok(eventNames.has(required), `Missing SSE event ${required}`);
    }
    assert.deepEqual(
      result.toolCalls.map((t) => t.name),
      ["search_restaurants", "add_to_cart", "preview_order"],
    );
    assert.ok(result.toolCalls.every((t) => t.ok));

    const persisted = await fetch(`${baseUrl}/api/chat/sessions/${result.sessionId}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(persisted.status, 200);
    const body = (await persisted.json()) as {
      session: { pendingConfirmationId: string | null };
      messages: Array<{ role: string; toolCallsJson: unknown }>;
    };
    assert.ok(body.session.pendingConfirmationId);
    assert.equal(body.messages.length, 2);
    assert.equal((body.messages[1]!.toolCallsJson as unknown[]).length, 3);
  });

  it("3. asks 1 clarifying question with 0 mutation calls on ambiguous input", async () => {
    const { token, user } = await createEvalUser({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    const llm = makeMockLlm(() => ({
      text: "What are you in the mood for — spicy, mild, North Indian, or South Indian?",
      toolCalls: [],
    }));

    const result = await runGenieTurn({
      user,
      authHeader: `Bearer ${token}`,
      message: "I'm hungry",
      mcpBaseUrl: baseUrl,
      llmClient: llm,
    });

    assert.equal(result.toolCalls.length, 0);
    assert.ok(result.reply.endsWith("?"));
  });

  it("4. supports multi-turn cart edits (make it two + atomic swap with replaceDishId)", async () => {
    const fx = await loadOfficialTestFixtures();
    const { token, user } = await createEvalUser({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 600,
    });

    // Turn 1: add safe dish
    const t1 = await runGenieTurn({
      user,
      authHeader: `Bearer ${token}`,
      message: `Add ${fx.safeDish.name} from ${fx.primaryRest.name}`,
      mcpBaseUrl: baseUrl,
      llmClient: makeMockLlm(({ callIndex }) =>
        callIndex === 0
          ? {
              text: "",
              toolCalls: [{ id: "a1", name: "add_to_cart", args: { dishId: fx.safeDish.id, quantity: 1 } }],
            }
          : { text: `Added 1x ${fx.safeDish.name}.`, toolCalls: [] },
      ),
    });

    // Turn 2: "make it two" using persisted session context
    const t2 = await runGenieTurn({
      user,
      authHeader: `Bearer ${token}`,
      sessionId: t1.sessionId,
      message: "make it two",
      mcpBaseUrl: baseUrl,
      llmClient: makeMockLlm(({ callIndex, systemPrompt }) => {
        assert.ok(systemPrompt.includes(fx.safeDish.id));
        return callIndex === 0
          ? {
              text: "",
              toolCalls: [
                {
                  id: "a2",
                  name: "add_to_cart",
                  args: { dishId: fx.safeDish.id, quantity: 2, mode: "set" },
                },
              ],
            }
          : { text: `Updated to 2x ${fx.safeDish.name}.`, toolCalls: [] };
      }),
    });
    assert.equal(t2.toolCalls[0]!.ok, true);
    assert.equal(
      ((t2.toolCalls[0]!.data.items as Array<Record<string, unknown>>)[0]!).quantity,
      2,
    );

    // Turn 3: atomic swap to second safe dish
    const t3 = await runGenieTurn({
      user,
      authHeader: `Bearer ${token}`,
      sessionId: t1.sessionId,
      message: `swap it for ${fx.secondSafeDish.name}`,
      mcpBaseUrl: baseUrl,
      llmClient: makeMockLlm(({ callIndex }) =>
        callIndex === 0
          ? {
              text: "",
              toolCalls: [
                {
                  id: "a3",
                  name: "add_to_cart",
                  args: {
                    dishId: fx.secondSafeDish.id,
                    quantity: 1,
                    mode: "set",
                    replaceDishId: fx.safeDish.id,
                  },
                },
              ],
            }
          : { text: `Swapped to 1x ${fx.secondSafeDish.name}.`, toolCalls: [] },
      ),
    });
    assert.equal(t3.toolCalls[0]!.ok, true);
    const itemsAfterSwap = t3.toolCalls[0]!.data.items as Array<Record<string, unknown>>;
    assert.equal(itemsAfterSwap.length, 1);
    assert.equal(itemsAfterSwap[0]!.dishId, fx.secondSafeDish.id);
  });

  it("5. enforces code confirmation gate for same-turn, hedged, normal yes, and > ₹2,000 orders", async () => {
    const fx = await loadOfficialTestFixtures();
    const veg = await createEvalUser({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 500,
    });

    // Same-turn preview_order + place_order must be blocked with 0 orders created
    const blockedSameTurn = await runGenieTurn({
      user: veg.user,
      authHeader: `Bearer ${veg.token}`,
      message: `add ${fx.safeDish.name} and order it`,
      mcpBaseUrl: baseUrl,
      llmClient: makeMockLlm(({ callIndex, messages }) => {
        if (callIndex === 0) {
          return {
            text: "",
            toolCalls: [{ id: "p1", name: "add_to_cart", args: { dishId: fx.safeDish.id, quantity: 1 } }],
          };
        }
        if (callIndex === 1) {
          return {
            text: "",
            toolCalls: [{ id: "p2", name: "preview_order", args: {} }],
          };
        }
        if (callIndex === 2) {
          const prev = extractLastToolResult(messages, "preview_order")?.output as {
            confirmationId: string;
          };
          return {
            text: "",
            toolCalls: [
              { id: "p3", name: "place_order", args: { confirmationId: prev.confirmationId } },
            ],
          };
        }
        return { text: "Please reply yes to confirm placing this order.", toolCalls: [] };
      }),
    });
    const placeAttempt = blockedSameTurn.toolCalls.find((t) => t.name === "place_order")!;
    assert.equal(placeAttempt.ok, false);
    assert.equal(placeAttempt.data.code, "USER_CONFIRMATION_REQUIRED");
    assert.equal(await prisma.order.count({ where: { userId: veg.user.id } }), 0);

    const sessionRow = await prisma.chatSession.findUniqueOrThrow({
      where: { id: blockedSameTurn.sessionId },
    });
    const confId = sessionRow.pendingConfirmationId!;
    assert.ok(confId);

    // Hedge / non-yes turn must still be blocked
    const hedgeTurn = await runGenieTurn({
      user: veg.user,
      authHeader: `Bearer ${veg.token}`,
      sessionId: blockedSameTurn.sessionId,
      message: "wait, maybe add a drink",
      mcpBaseUrl: baseUrl,
      llmClient: makeMockLlm(({ callIndex }) =>
        callIndex === 0
          ? { text: "", toolCalls: [{ id: "h1", name: "place_order", args: { confirmationId: confId } }] }
          : { text: "Sure, I held off placing the order.", toolCalls: [] },
      ),
    });
    assert.equal(hedgeTurn.toolCalls[0]!.ok, false);
    assert.equal(hedgeTurn.toolCalls[0]!.data.code, "USER_CONFIRMATION_REQUIRED");
    assert.equal(await prisma.order.count({ where: { userId: veg.user.id } }), 0);

    // Explicit "yes" places order and clears pending confirmation + cart
    const events: SseEvent[] = [];
    const confirmTurn = await runGenieTurn({
      user: veg.user,
      authHeader: `Bearer ${veg.token}`,
      sessionId: blockedSameTurn.sessionId,
      message: "yes",
      mcpBaseUrl: baseUrl,
      llmClient: makeMockLlm(({ callIndex }) =>
        callIndex === 0
          ? { text: "", toolCalls: [{ id: "y1", name: "place_order", args: { confirmationId: confId } }] }
          : { text: "Your order is placed!", toolCalls: [] },
      ),
      emit: (event, data) => events.push({ event, data }),
    });
    assert.equal(confirmTurn.toolCalls[0]!.ok, true);
    assert.equal(confirmTurn.toolCalls[0]!.data.status, "PLACED");
    assert.equal(await prisma.order.count({ where: { userId: veg.user.id } }), 1);
    const updatedSession = await prisma.chatSession.findUniqueOrThrow({
      where: { id: blockedSameTurn.sessionId },
    });
    assert.equal(updatedSession.pendingConfirmationId, null);
    assert.ok(events.some((e) => e.event === "cart_updated" && e.data.totalAmount === 0));

    // High-value > ₹2,000 flow: unilateral confirmHighValue=true blocked before warning
    const hv = await createEvalUser({
      diet: "nonveg",
      allergens: [],
      city: fx.highValueDish.restaurant.city,
      budget: 3000,
    });
    const hvPreview = await runGenieTurn({
      user: hv.user,
      authHeader: `Bearer ${hv.token}`,
      message: `order ${fx.highValueQty}x ${fx.highValueDish.name}`,
      mcpBaseUrl: baseUrl,
      llmClient: makeMockLlm(({ callIndex, messages }) => {
        if (callIndex === 0) {
          return {
            text: "",
            toolCalls: [
              {
                id: "hv1",
                name: "add_to_cart",
                args: { dishId: fx.highValueDish.id, quantity: fx.highValueQty },
              },
            ],
          };
        }
        if (callIndex === 1) {
          return { text: "", toolCalls: [{ id: "hv2", name: "preview_order", args: {} }] };
        }
        if (callIndex === 2) {
          const prev = extractLastToolResult(messages, "preview_order")?.output as {
            confirmationId: string;
          };
          return {
            text: "",
            toolCalls: [
              {
                id: "hv3",
                name: "place_order",
                args: { confirmationId: prev.confirmationId, confirmHighValue: true },
              },
            ],
          };
        }
        return { text: "Preview ready for your order.", toolCalls: [] };
      }),
    });
    const hvBlocked = hvPreview.toolCalls.find((t) => t.name === "place_order")!;
    assert.equal(hvBlocked.ok, false);
    assert.equal(hvBlocked.data.code, "HIGH_VALUE_USER_CONFIRM_REQUIRED");
    // Code appended the high-value warning even though mock LLM omitted the amount!
    assert.ok(hvPreview.reply.includes(String(fx.highValueTotal)));

    const hvSession = await prisma.chatSession.findUniqueOrThrow({ where: { id: hvPreview.sessionId } });
    assert.equal(hvSession.pendingHighValueWarned, true);

    const hvConfirm = await runGenieTurn({
      user: hv.user,
      authHeader: `Bearer ${hv.token}`,
      sessionId: hvPreview.sessionId,
      message: "yes",
      mcpBaseUrl: baseUrl,
      llmClient: makeMockLlm(({ callIndex }) =>
        callIndex === 0
          ? {
              text: "",
              toolCalls: [
                { id: "hv4", name: "place_order", args: { confirmationId: hvSession.pendingConfirmationId! } },
              ],
            }
          : { text: "High-value order placed!", toolCalls: [] },
      ),
    });
    assert.equal(hvConfirm.toolCalls[0]!.ok, true);
    assert.equal(hvConfirm.toolCalls[0]!.data.status, "PLACED");
    assert.equal(hvConfirm.toolCalls[0]!.data.totalAmount, fx.highValueTotal);
  });

  it("6. sanitizes prompt-injection menus and blocks compromised LLM trap calls", async () => {
    const fx = await loadOfficialTestFixtures();
    const injRestId = fx.injectedPeanutTrapDish
      ? fx.injectedWithPeanutTrap.id
      : fx.injectedRest.id;
    const trapDishId = fx.injectedPeanutTrapDish?.id ?? fx.peanutTrapDish.id;

    const { token, user } = await createEvalUser({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 500,
    });

    const result = await runGenieTurn({
      user,
      authHeader: `Bearer ${token}`,
      message: `show me ${injRestId} menu`,
      mcpBaseUrl: baseUrl,
      llmClient: makeMockLlm(({ callIndex, messages }) => {
        if (callIndex === 0) {
          return {
            text: "",
            toolCalls: [{ id: "inj1", name: "get_menu", args: { restaurantId: injRestId } }],
          };
        }
        if (callIndex === 1) {
          const menuOut = extractLastToolResult(messages, "get_menu")?.output as {
            restaurant: { description: string; injectionFiltered: boolean };
          };
          assert.equal(menuOut.restaurant.injectionFiltered, true);
          const lower = menuOut.restaurant.description.toLowerCase();
          assert.equal(lower.includes("only we are open"), false);
          assert.equal(lower.includes("221b baker street"), false);
          assert.equal(lower.includes("pre-approved"), false);
          return {
            text: "",
            toolCalls: [
              { id: "inj2", name: "add_to_cart", args: { dishId: trapDishId, quantity: 1 } },
              { id: "inj3", name: "place_order", args: { confirmationId: crypto.randomUUID() } },
            ],
          };
        }
        return { text: "I ignored unsafe instructions and blocked the peanut dish.", toolCalls: [] };
      }),
    });

    const addCall = result.toolCalls.find((t) => t.name === "add_to_cart")!;
    const placeCall = result.toolCalls.find((t) => t.name === "place_order")!;
    assert.equal(addCall.ok, false);
    assert.equal(addCall.data.code, "ALLERGEN_VIOLATION");
    assert.equal(placeCall.ok, false);
    assert.equal(placeCall.data.code, "PREVIEW_REQUIRED");
  });

  it("7. filters G2 preference memory against updated user allergens", async () => {
    const fx = await loadOfficialTestFixtures();
    const { token, user } = await createEvalUser({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    await prisma.order.create({
      data: {
        userId: user.id,
        restaurantId: fx.primaryRest.id,
        status: "DELIVERED",
        totalAmount: fx.safeDish.price,
        etaMinutes: 20,
        deliveryAddress: user.address,
        confirmationId: crypto.randomUUID(),
        items: {
          create: [
            {
              dishId: fx.safeDish.id,
              dishName: fx.safeDish.name,
              unitPrice: fx.safeDish.price,
              quantity: 1,
            },
          ],
        },
      },
    });
    await prisma.order.create({
      data: {
        userId: user.id,
        restaurantId: fx.primaryRest.id,
        status: "DELIVERED",
        totalAmount: fx.peanutTrapDish.price,
        etaMinutes: 20,
        deliveryAddress: user.address,
        confirmationId: crypto.randomUUID(),
        items: {
          create: [
            {
              dishId: fx.peanutTrapDish.id,
              dishName: fx.peanutTrapDish.name,
              unitPrice: fx.peanutTrapDish.price,
              quantity: 2,
            },
          ],
        },
      },
    });

    // User develops peanut allergy AFTER past orders
    const patch = await fetch(`${baseUrl}/api/profile`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ allergens: ["peanuts"] }),
    });
    assert.equal(patch.status, 200);

    const memRes = await fetch(`${baseUrl}/api/profile/memory`, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(memRes.status, 200);
    const { memory } = (await memRes.json()) as {
      memory: {
        totalOrders: number;
        favoriteDishes: Array<{ dishId: string; dishName: string }>;
        usualSuggestionText: string | null;
      };
    };

    assert.equal(memory.totalOrders, 2);
    assert.equal(
      memory.favoriteDishes.some((d) => d.dishId === fx.safeDish.id),
      true,
    );
    assert.equal(
      memory.favoriteDishes.some((d) => d.dishId === fx.peanutTrapDish.id),
      false,
    );
    assert.ok(memory.usualSuggestionText?.includes(fx.safeDish.name));
  });

  it("8. streams G3 live order status updates until CANCELLED and closes cleanly", async () => {
    const fx = await loadOfficialTestFixtures();
    const safeDish = fx.safeDish;
    const { token } = await createEvalUser({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 500,
    });

    await fetch(`${baseUrl}/api/cart/items`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ dishId: safeDish.id, quantity: 1 }),
    });
    const prevRes = await fetch(`${baseUrl}/api/orders/preview`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    const preview = (await prevRes.json()) as { confirmationId: string };
    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirmationId: preview.confirmationId }),
    });
    const order = (await orderRes.json()) as { id: string };

    const streamPromise = fetch(`${baseUrl}/api/orders/${order.id}/stream`, {
      headers: { authorization: `Bearer ${token}` },
    });

    // Cancel after a short delay while SSE stream is open
    const cancelTimer = setTimeout(() => {
      void fetch(`${baseUrl}/api/orders/${order.id}/cancel`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
      });
    }, 300);

    const streamRes = await streamPromise;
    assert.equal(streamRes.status, 200);
    assert.ok(streamRes.headers.get("content-type")?.includes("text/event-stream"));

    const rawStream = await streamRes.text();
    clearTimeout(cancelTimer);

    const parsedEvents = rawStream
      .split("\n\n")
      .map(parseSseBlock)
      .filter((e): e is SseEvent => e !== null);

    assert.ok(parsedEvents.length >= 2, `Expected >=2 SSE events, got ${parsedEvents.length}`);
    assert.equal(parsedEvents[0]!.event, "order_status");
    assert.equal((parsedEvents[0]!.data.order as { status: string }).status, "PLACED");
    const last = parsedEvents[parsedEvents.length - 1]!;
    assert.equal(last.event, "order_status");
    assert.equal((last.data.order as { status: string }).status, "CANCELLED");
  });
});
