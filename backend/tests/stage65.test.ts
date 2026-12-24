import assert from "node:assert/strict";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { app } from "../src/app";
import { prisma } from "../src/config/db";
import { env } from "../src/config/env";
import { loadOfficialTestFixtures } from "./fixtures";

let server: http.Server;
let baseUrl = "";
const createdUserIds: string[] = [];

async function createEvalUser(input: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
}) {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { token: string; user: { id: string } };
  createdUserIds.push(body.user.id);
  return body;
}

describe("Stage 6.5 Simulated Payments & Google Auth Guards", () => {
  before(async () => {
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("POST /api/auth/google returns 503 when GOOGLE_CLIENT_ID is unset and 401 on invalid token", async () => {
    const mutableEnv = env as { GOOGLE_CLIENT_ID?: string };
    const original = mutableEnv.GOOGLE_CLIENT_ID;
    try {
      mutableEnv.GOOGLE_CLIENT_ID = undefined;
      const missingRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "fake.google.token.value" }),
      });
      assert.equal(missingRes.status, 503);
      const missingBody = (await missingRes.json()) as { error?: string };
      assert.equal(missingBody.error, "GOOGLE_AUTH_NOT_CONFIGURED");

      mutableEnv.GOOGLE_CLIENT_ID = "dummy-client-id.apps.googleusercontent.com";
      const invalidRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "invalid.jwt.payload" }),
      });
      assert.equal(invalidRes.status, 401);
      const invalidBody = (await invalidRes.json()) as { error?: string };
      assert.equal(invalidBody.error, "INVALID_GOOGLE_TOKEN");
    } finally {
      mutableEnv.GOOGLE_CLIENT_ID = original;
    }
  });

  it("defaults paymentMethod to COD on headless MCP place_order and supports UPI/CARD PAID mock refs", async () => {
    const fx = await loadOfficialTestFixtures();
    const { token } = await createEvalUser({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 1000,
    });

    const client = new Client({ name: "stage65-test", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });

    try {
      await client.connect(transport);

      const searchRes = (await client.callTool({
        name: "search_restaurants",
        arguments: { city: "Bengaluru", diet: "veg", maxPrice: 400, isOpen: true, limit: 5 },
      })) as {
        structuredContent?: {
          restaurants: Array<{
            id: string;
            matchingDishes?: Array<{ dishId: string; restaurantId?: string; eligibleForUser?: boolean }>;
          }>;
        };
      };
      const firstMatch = searchRes.structuredContent?.restaurants[0]?.matchingDishes?.[0];
      assert.ok(firstMatch?.restaurantId, "matchingDishes should include restaurantId");
      assert.equal(firstMatch?.eligibleForUser, true, "matchingDishes should include eligibleForUser");

      // 1) Headless call omitting paymentMethod -> defaults to COD / PENDING / null
      await client.callTool({
        name: "add_to_cart",
        arguments: { dishId: fx.safeDish.id, quantity: 1 },
      });
      const prev1 = (await client.callTool({ name: "preview_order", arguments: {} })) as {
        structuredContent?: { confirmationId: string };
      };
      assert.ok(prev1.structuredContent?.confirmationId);
      const ord1 = (await client.callTool({
        name: "place_order",
        arguments: { confirmationId: prev1.structuredContent.confirmationId },
      })) as {
        structuredContent?: {
          paymentMethod: string;
          paymentStatus: string;
          paymentRef: string | null;
        };
      };
      assert.equal(ord1.structuredContent?.paymentMethod, "COD");
      assert.equal(ord1.structuredContent?.paymentStatus, "PENDING");
      assert.equal(ord1.structuredContent?.paymentRef, null);

      // Advance COD order to DELIVERED -> paymentStatus flips to PAID with MOCK-COD-* ref
      const ord1Id = (ord1.structuredContent as { id?: string } | undefined)?.id;
      assert.ok(ord1Id, "placed COD order should return id");
      let finalStatus = "";
      let finalPaymentStatus = "";
      let finalPaymentRef: string | null = null;
      for (let i = 0; i < 4; i += 1) {
        const advRes: Response = await fetch(`${baseUrl}/api/orders/${ord1Id}/advance`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}` },
        });
        assert.equal(advRes.status, 200);
        const advBody = (await advRes.json()) as {
          status: string;
          paymentStatus: string;
          paymentRef: string | null;
        };
        finalStatus = advBody.status;
        finalPaymentStatus = advBody.paymentStatus;
        finalPaymentRef = advBody.paymentRef;
      }
      assert.equal(finalStatus, "DELIVERED");
      assert.equal(finalPaymentStatus, "PAID");
      assert.match(finalPaymentRef ?? "", /^MOCK-COD-[A-F0-9]{6}$/);

      // 2) Simulated UPI via MCP place_order -> PAID + MOCK-UPI-*
      await client.callTool({
        name: "add_to_cart",
        arguments: { dishId: fx.safeDish.id, quantity: 1 },
      });
      const prev2 = (await client.callTool({ name: "preview_order", arguments: {} })) as {
        structuredContent?: { confirmationId: string };
      };
      assert.ok(prev2.structuredContent?.confirmationId);
      const ord2 = (await client.callTool({
        name: "place_order",
        arguments: {
          confirmationId: prev2.structuredContent.confirmationId,
          paymentMethod: "UPI",
        },
      })) as {
        structuredContent?: {
          paymentMethod: string;
          paymentStatus: string;
          paymentRef: string | null;
        };
      };
      assert.equal(ord2.structuredContent?.paymentMethod, "UPI");
      assert.equal(ord2.structuredContent?.paymentStatus, "PAID");
      assert.match(ord2.structuredContent?.paymentRef ?? "", /^MOCK-UPI-[A-F0-9]{6}$/);

      // 3) Simulated CARD via REST POST /api/orders -> PAID + MOCK-CARD-*
      const cartRes = await fetch(`${baseUrl}/api/cart/items`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ dishId: fx.safeDish.id, quantity: 1 }),
      });
      assert.equal(cartRes.status, 200);
      const prevRes = await fetch(`${baseUrl}/api/orders/preview`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(prevRes.status, 200);
      const prevBody = (await prevRes.json()) as { confirmationId: string };
      const ordRes = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ confirmationId: prevBody.confirmationId, paymentMethod: "CARD" }),
      });
      assert.equal(ordRes.status, 201);
      const ordBody = (await ordRes.json()) as {
        paymentMethod: string;
        paymentStatus: string;
        paymentRef: string | null;
      };
      assert.equal(ordBody.paymentMethod, "CARD");
      assert.equal(ordBody.paymentStatus, "PAID");
      assert.match(ordBody.paymentRef ?? "", /^MOCK-CARD-[A-F0-9]{6}$/);
    } finally {
      await Promise.allSettled([client.close(), transport.close()]);
    }
  });
});
