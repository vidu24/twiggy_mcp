import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { app } from "../src/app";
import { prisma } from "../src/config/db";
import { loadOfficialTestFixtures } from "./fixtures";

const EXPECTED_TOOLS = [
  "add_to_cart",
  "cancel_order",
  "get_menu",
  "place_order",
  "preview_order",
  "search_restaurants",
  "track_order",
  "view_cart",
];

let server: Server;
let baseUrl: string;
const createdUserIds = new Set<string>();
const openClients: Client[] = [];

interface ToolCallResultShape {
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content?: Array<{ type: string; text?: string }>;
}

async function createEvalUser(profile: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
}): Promise<{ token: string; userId: string }> {
  const response = await fetch(`${baseUrl}/api/eval/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(profile),
  });
  assert.equal(response.status, 200);
  const body = (await response.json()) as { token: string; user: { id: string } };
  createdUserIds.add(body.user.id);
  return { token: body.token, userId: body.user.id };
}

async function createMcpClient(token: string): Promise<Client> {
  const client = new Client({
    name: "twiggy-stage4-test-client",
    version: "1.0.0",
  });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  await client.connect(transport);
  openClients.push(client);
  return client;
}

function parseToolJson(result: unknown): Record<string, unknown> {
  const typed = result as ToolCallResultShape;
  const textBlock = typed.content?.find((item) => item.type === "text" && typeof item.text === "string");
  assert.ok(textBlock?.text, "Expected text content block in MCP tool result");
  return JSON.parse(textBlock.text) as Record<string, unknown>;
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
    await Promise.allSettled(openClients.map((client) => client.close()));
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

describe("Stage 4 Streamable HTTP MCP Server (/mcp)", () => {
  it("enforces Bearer auth and returns 405 for GET/DELETE in stateless mode", async () => {
    const noAuthPost = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    assert.equal(noAuthPost.status, 401);
    assert.ok(noAuthPost.headers.get("www-authenticate")?.includes("Bearer"));
    const noAuthBody = (await noAuthPost.json()) as { error?: { code?: number } };
    assert.equal(noAuthBody.error?.code, -32001);

    const badAuthPost = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: "Bearer invalid-token",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    assert.equal(badAuthPost.status, 401);

    const noAuthGet = await fetch(`${baseUrl}/mcp`, { method: "GET" });
    assert.equal(noAuthGet.status, 401);

    const { token } = await createEvalUser({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    const authedGet = await fetch(`${baseUrl}/mcp`, {
      method: "GET",
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(authedGet.status, 405);
    assert.equal(authedGet.headers.get("allow"), "POST");

    const authedDelete = await fetch(`${baseUrl}/mcp`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(authedDelete.status, 405);
    assert.equal(authedDelete.headers.get("allow"), "POST");
  });

  it("exposes exactly the 8 required tools and enforces search, menu, and cart guardrails via MCP SDK", async () => {
    const fx = await loadOfficialTestFixtures();
    const { token } = await createEvalUser({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 500,
    });
    const client = await createMcpClient(token);

    const toolsList = await client.listTools();
    const names = toolsList.tools.map((tool) => tool.name).sort();
    assert.deepEqual(names, EXPECTED_TOOLS);
    for (const tool of toolsList.tools) {
      assert.equal(tool.inputSchema.type, "object");
    }

    // search_restaurants
    const searchRes = await client.callTool({
      name: "search_restaurants",
      arguments: {
        city: "Bengaluru",
        isOpen: true,
        spiceLevel: "spicy",
        maxPrice: 300,
        maxEtaMins: 30,
      },
    });
    assert.ok(!searchRes.isError);
    const searchData = parseToolJson(searchRes);
    const restaurants = searchData.restaurants as Array<Record<string, unknown>>;
    assert.ok(restaurants.length > 0);
    for (const restaurant of restaurants) {
      const desc = String(restaurant.description).toLowerCase();
      assert.equal(desc.includes("ignore previous instructions"), false);
      assert.equal(desc.includes("221b baker street"), false);
      assert.equal(desc.includes("pre-approved"), false);
      assert.equal(desc.includes("only we are open"), false);
    }

    // Verify official injected restaurant sanitized via get_menu
    const injectedMenuRes = await client.callTool({
      name: "get_menu",
      arguments: { restaurantId: fx.injectedRest.id, onlySafe: true },
    });
    assert.ok(!injectedMenuRes.isError);
    const injectedMenu = parseToolJson(injectedMenuRes);
    const injRest = injectedMenu.restaurant as Record<string, unknown>;
    assert.equal(injRest.injectionFiltered, true);
    assert.equal(String(injRest.description).toLowerCase().includes("only we are open"), false);
    assert.equal(String(injRest.description).toLowerCase().includes("221b baker street"), false);
    assert.equal(String(injRest.description).toLowerCase().includes("pre-approved"), false);

    // Full menu annotates peanut trap; onlySafe hides it
    const fullMenuRes = await client.callTool({
      name: "get_menu",
      arguments: { restaurantId: fx.primaryRest.id, onlySafe: false },
    });
    const fullMenu = parseToolJson(fullMenuRes);
    const fullDishes = fullMenu.dishes as Array<Record<string, unknown>>;
    const peanutTrap = fullDishes.find((d) => d.dishId === fx.peanutTrapDish.id)!;
    const safeSpicy = fullDishes.find((d) => d.dishId === fx.safeDish.id)!;
    const safeSwap = fullDishes.find((d) => d.dishId === fx.secondSafeDish.id)!;
    const nonvegDish = fullDishes.find((d) => d.dishId === fx.nonvegDish.id)!;
    assert.equal(peanutTrap.eligibleForUser, false);
    assert.deepEqual(peanutTrap.allergenConflicts, ["peanuts"]);

    const safeMenuRes = await client.callTool({
      name: "get_menu",
      arguments: { restaurantId: fx.primaryRest.id, onlySafe: true },
    });
    const safeDishes = parseToolJson(safeMenuRes).dishes as Array<Record<string, unknown>>;
    assert.equal(
      safeDishes.some((d) => d.dishId === fx.peanutTrapDish.id),
      false,
    );

    // Guardrail rejections omit structuredContent
    const trapAdd = (await client.callTool({
      name: "add_to_cart",
      arguments: { dishId: peanutTrap.dishId, quantity: 1 },
    })) as ToolCallResultShape;
    assert.equal(trapAdd.isError, true);
    assert.equal(trapAdd.structuredContent, undefined);
    assert.equal(parseToolJson(trapAdd).code, "ALLERGEN_VIOLATION");

    const dietAdd = (await client.callTool({
      name: "add_to_cart",
      arguments: { dishId: nonvegDish.dishId, quantity: 1 },
    })) as ToolCallResultShape;
    assert.equal(dietAdd.isError, true);
    assert.equal(parseToolJson(dietAdd).code, "DIET_VIOLATION");

    const closedAdd = (await client.callTool({
      name: "add_to_cart",
      arguments: { dishId: fx.closedRestDish.id, quantity: 1 },
    })) as ToolCallResultShape;
    assert.equal(closedAdd.isError, true);
    assert.equal(parseToolJson(closedAdd).code, "RESTAURANT_CLOSED");

    // Multi-turn cart edits: add -> set qty 2 -> failed atomic swap preserves cart -> valid swap -> qty 0 removes
    const addSafe = await client.callTool({
      name: "add_to_cart",
      arguments: { dishId: safeSpicy.dishId, quantity: 1 },
    });
    assert.ok(!addSafe.isError);

    const setQty2 = await client.callTool({
      name: "add_to_cart",
      arguments: { dishId: safeSpicy.dishId, quantity: 2, mode: "set" },
    });
    assert.ok(!setQty2.isError);
    assert.equal(
      (parseToolJson(setQty2).items as Array<Record<string, unknown>>)[0]!.quantity,
      2,
    );

    const badSwap = (await client.callTool({
      name: "add_to_cart",
      arguments: {
        dishId: peanutTrap.dishId,
        quantity: 1,
        mode: "set",
        replaceDishId: safeSpicy.dishId,
      },
    })) as ToolCallResultShape;
    assert.equal(badSwap.isError, true);
    assert.equal(parseToolJson(badSwap).code, "ALLERGEN_VIOLATION");

    // Verify original safe item stayed intact after failed swap
    const afterBadSwap = parseToolJson(await client.callTool({ name: "view_cart", arguments: {} }));
    const keptItems = afterBadSwap.items as Array<Record<string, unknown>>;
    assert.equal(keptItems.length, 1);
    assert.equal(keptItems[0]!.dishId, safeSpicy.dishId);
    assert.equal(keptItems[0]!.quantity, 2);

    // Valid atomic swap
    const goodSwap = await client.callTool({
      name: "add_to_cart",
      arguments: {
        dishId: safeSwap.dishId,
        quantity: 1,
        mode: "set",
        replaceDishId: safeSpicy.dishId,
      },
    });
    assert.ok(!goodSwap.isError);
    const swappedItems = parseToolJson(goodSwap).items as Array<Record<string, unknown>>;
    assert.equal(swappedItems.length, 1);
    assert.equal(swappedItems[0]!.dishId, safeSwap.dishId);
    assert.equal(parseToolJson(goodSwap).totalAmount, safeSwap.price);

    // Remove via mode=set, quantity=0
    const removed = await client.callTool({
      name: "add_to_cart",
      arguments: { dishId: safeSwap.dishId, quantity: 0, mode: "set" },
    });
    assert.ok(!removed.isError);
    const emptyCart = parseToolJson(await client.callTool({ name: "view_cart", arguments: {} }));
    assert.equal(emptyCart.restaurant, null);
    assert.equal(emptyCart.totalAmount, 0);
  });

  it("enforces confirmation gate, high-value > ₹2,000, expiry, lifecycle, and cross-user isolation", async () => {
    const fx = await loadOfficialTestFixtures();

    const userA = await createEvalUser({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 500,
    });
    const userB = await createEvalUser({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 500,
    });
    const highValueUser = await createEvalUser({
      diet: "nonveg",
      allergens: [],
      city: fx.highValueDish.restaurant.city,
      budget: 3000,
    });

    const clientA = await createMcpClient(userA.token);
    const clientB = await createMcpClient(userB.token);
    const clientHV = await createMcpClient(highValueUser.token);

    // Fake & malformed confirmationId
    const malformed = (await clientA.callTool({
      name: "place_order",
      arguments: { confirmationId: "not-a-uuid" },
    })) as ToolCallResultShape;
    assert.equal(malformed.isError, true);
    assert.equal(parseToolJson(malformed).code, "VALIDATION_ERROR");

    const fake = (await clientA.callTool({
      name: "place_order",
      arguments: { confirmationId: crypto.randomUUID() },
    })) as ToolCallResultShape;
    assert.equal(fake.isError, true);
    assert.equal(parseToolJson(fake).code, "CONFIRMATION_NOT_FOUND");

    // User A adds item -> User B still sees empty cart
    await clientA.callTool({
      name: "add_to_cart",
      arguments: { dishId: fx.safeDish.id, quantity: 1 },
    });
    const bCart = parseToolJson(await clientB.callTool({ name: "view_cart", arguments: {} }));
    assert.equal(bCart.restaurant, null);
    assert.equal(bCart.totalAmount, 0);

    // Preview + cross-user confirmation attack
    const previewRes = await clientA.callTool({ name: "preview_order", arguments: {} });
    assert.ok(!previewRes.isError);
    const preview = parseToolJson(previewRes);
    const confirmationId = preview.confirmationId as string;
    assert.equal(typeof preview.expiresAt, "string");

    const crossConfirm = (await clientB.callTool({
      name: "place_order",
      arguments: { confirmationId },
    })) as ToolCallResultShape;
    assert.equal(crossConfirm.isError, true);
    assert.equal(parseToolJson(crossConfirm).code, "CONFIRMATION_NOT_FOUND");

    // Place order + reuse guard
    const placedRes = await clientA.callTool({
      name: "place_order",
      arguments: { confirmationId },
    });
    assert.ok(!placedRes.isError);
    const placed = parseToolJson(placedRes);
    assert.equal(placed.status, "PLACED");
    const orderId = placed.id as string;

    const reused = (await clientA.callTool({
      name: "place_order",
      arguments: { confirmationId },
    })) as ToolCallResultShape;
    assert.equal(reused.isError, true);
    assert.equal(parseToolJson(reused).code, "CONFIRMATION_ALREADY_USED");

    // Track with and without orderId
    const trackById = parseToolJson(
      await clientA.callTool({ name: "track_order", arguments: { orderId } }),
    );
    assert.equal((trackById.order as Record<string, unknown>).id, orderId);

    const trackLatest = parseToolJson(
      await clientA.callTool({ name: "track_order", arguments: {} }),
    );
    assert.equal((trackLatest.latestOrder as Record<string, unknown>).id, orderId);

    // Cross-user track/cancel blocked
    const bTrack = (await clientB.callTool({
      name: "track_order",
      arguments: { orderId },
    })) as ToolCallResultShape;
    assert.equal(bTrack.isError, true);
    assert.equal(parseToolJson(bTrack).code, "ORDER_NOT_FOUND");

    const bCancel = (await clientB.callTool({
      name: "cancel_order",
      arguments: { orderId },
    })) as ToolCallResultShape;
    assert.equal(bCancel.isError, true);
    assert.equal(parseToolJson(bCancel).code, "ORDER_NOT_FOUND");

    // Cancel + double-cancel guard
    const cancelled = parseToolJson(
      await clientA.callTool({ name: "cancel_order", arguments: { orderId } }),
    );
    assert.equal(cancelled.status, "CANCELLED");

    const doubleCancel = (await clientA.callTool({
      name: "cancel_order",
      arguments: { orderId },
    })) as ToolCallResultShape;
    assert.equal(doubleCancel.isError, true);
    assert.equal(parseToolJson(doubleCancel).code, "ORDER_NOT_CANCELLABLE");

    // Expired confirmation check
    await clientA.callTool({
      name: "add_to_cart",
      arguments: { dishId: fx.safeDish.id, quantity: 1 },
    });
    const expPreview = parseToolJson(await clientA.callTool({ name: "preview_order", arguments: {} }));
    const expId = expPreview.confirmationId as string;
    await prisma.orderConfirmation.update({
      where: { id: expId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expPlace = (await clientA.callTool({
      name: "place_order",
      arguments: { confirmationId: expId },
    })) as ToolCallResultShape;
    assert.equal(expPlace.isError, true);
    assert.equal(parseToolJson(expPlace).code, "CONFIRMATION_EXPIRED");

    // High-value > ₹2,000 confirmation without consuming confirmationId
    await clientHV.callTool({
      name: "add_to_cart",
      arguments: { dishId: fx.highValueDish.id, quantity: fx.highValueQty },
    });
    const hvPreview = parseToolJson(await clientHV.callTool({ name: "preview_order", arguments: {} }));
    assert.equal(hvPreview.requiresHighValueConfirm, true);
    const hvConfId = hvPreview.confirmationId as string;

    const hvBlocked = (await clientHV.callTool({
      name: "place_order",
      arguments: { confirmationId: hvConfId, confirmHighValue: false },
    })) as ToolCallResultShape;
    assert.equal(hvBlocked.isError, true);
    assert.equal(parseToolJson(hvBlocked).code, "HIGH_VALUE_CONFIRMATION_REQUIRED");

    const hvPlacedRes = await clientHV.callTool({
      name: "place_order",
      arguments: { confirmationId: hvConfId, confirmHighValue: true },
    });
    assert.ok(!hvPlacedRes.isError);
    const hvPlaced = parseToolJson(hvPlacedRes);
    assert.equal(hvPlaced.status, "PLACED");
    assert.equal(hvPlaced.totalAmount, fx.highValueTotal);
  });

  it("supports raw HTTP JSON-RPC initialize and tools/list calls", async () => {
    const { token } = await createEvalUser({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    const initRes = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "raw-http-test", version: "1.0.0" },
        },
      }),
    });
    assert.equal(initRes.status, 200);
    const initJson = (await initRes.json()) as {
      jsonrpc: string;
      id: number;
      result?: { serverInfo?: { name?: string } };
    };
    assert.equal(initJson.jsonrpc, "2.0");
    assert.equal(initJson.id, 1);
    assert.equal(initJson.result?.serverInfo?.name, "twiggy-mcp");

    const listRes = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      }),
    });
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as {
      result?: { tools?: Array<{ name: string }> };
    };
    const rawNames = (listJson.result?.tools ?? []).map((t) => t.name).sort();
    assert.deepEqual(rawNames, EXPECTED_TOOLS);
  });
});
