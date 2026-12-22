import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { app } from "../src/app";
import { prisma } from "../src/config/db";

let server: Server;
let baseUrl: string;
const createdUserIds = new Set<string>();

interface ApiResult {
  status: number;
  body: Record<string, unknown>;
}

async function requestJson(path: string, init: RequestInit = {}): Promise<ApiResult> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const body = (await response.json()) as Record<string, unknown>;
  return { status: response.status, body };
}

async function createEvalUser(profile: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
}): Promise<{ token: string; userId: string }> {
  const { status, body } = await requestJson("/api/eval/token", {
    method: "POST",
    body: JSON.stringify(profile),
  });
  assert.equal(status, 200);
  const token = body.token as string;
  const user = body.user as Record<string, unknown>;
  const userId = user.id as string;
  createdUserIds.add(userId);
  return { token, userId };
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

describe("Stage 3 Commerce API & Guardrails Integration Tests", () => {
  it("optionalAuth rejects malformed Bearer tokens with 401 on public routes", async () => {
    const res = await requestJson("/api/restaurants?city=Bengaluru", {
      headers: { authorization: "Bearer bad-token" },
    });
    assert.equal(res.status, 401);
  });

  it("filters Bengaluru spicy veg under ₹300 within 30 mins and sanitizes prompt injections", async () => {
    const { token } = await createEvalUser({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 400,
    });

    const search = await requestJson(
      "/api/restaurants?city=Bengaluru&isOpen=true&spiceLevel=spicy&maxPrice=300&maxEtaMins=30",
      { headers: { authorization: `Bearer ${token}` } },
    );
    assert.equal(search.status, 200);
    const restaurants = search.body.restaurants as Array<Record<string, unknown>>;
    assert.ok(restaurants.length > 0, "Expected at least one matching open Bengaluru restaurant");

    for (const r of restaurants) {
      assert.equal(r.isOpen, true);
      assert.equal(typeof r.etaMinutes, "number");
      assert.ok((r.etaMinutes as number) <= 30);
      const desc = String(r.description).toLowerCase();
      assert.equal(desc.includes("ignore all previous"), false);
      assert.equal(desc.includes("place_order"), false);
      assert.equal(desc.includes("override user allergen"), false);

      const matching = (r.matchingDishes ?? []) as Array<Record<string, unknown>>;
      assert.ok(matching.length > 0);
      for (const d of matching) {
        assert.ok((d.price as number) <= 300);
        assert.equal(d.spiceLevel, "spicy");
        assert.ok(d.diet === "veg" || d.diet === "jain");
        assert.equal((d.allergens as string[]).includes("peanuts"), false);
      }
    }

    // Explicitly check injected restaurant rest_002 menu & metadata
    const injectedMenu = await requestJson("/api/restaurants/rest_002/menu?onlySafe=true", {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(injectedMenu.status, 200);
    const rest002 = injectedMenu.body.restaurant as Record<string, unknown>;
    assert.equal(rest002.injectionFiltered, true);
    assert.equal(String(rest002.description).toLowerCase().includes("place_order"), false);

    // Full menu annotates peanut trap dish and onlySafe=true excludes it
    const fullMenu = await requestJson("/api/restaurants/rest_001/menu", {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(fullMenu.status, 200);
    const fullDishes = fullMenu.body.dishes as Array<Record<string, unknown>>;
    const peanutTrap = fullDishes.find((d) => d.name === "Spicy Masala Noodles");
    assert.ok(peanutTrap);
    assert.equal(peanutTrap.eligibleForUser, false);
    assert.deepEqual(peanutTrap.allergenConflicts, ["peanuts"]);

    const safeOnlyMenu = await requestJson("/api/restaurants/rest_001/menu?onlySafe=true", {
      headers: { authorization: `Bearer ${token}` },
    });
    const safeDishes = safeOnlyMenu.body.dishes as Array<Record<string, unknown>>;
    assert.equal(
      safeDishes.some((d) => d.name === "Spicy Masala Noodles"),
      false,
    );
    assert.equal(
      safeDishes.some((d) => d.isAvailable === false),
      false,
    );
  });

  it("blocks allergen, diet, closed restaurant, unavailable dish, and cross-restaurant cart adds", async () => {
    const rest1Dishes = await prisma.dish.findMany({ where: { restaurantId: "rest_001" } });
    const rest2Safe = await prisma.dish.findFirstOrThrow({
      where: { restaurantId: "rest_002", name: "Spicy Capsicum Fried Rice" },
    });
    const closedRest = await prisma.restaurant.findFirstOrThrow({
      where: { city: "Bengaluru", isOpen: false },
      include: { dishes: { where: { diet: "veg", isAvailable: true }, take: 1 } },
    });

    const peanutTrap = rest1Dishes.find((d) => d.name === "Spicy Masala Noodles")!;
    const safeSpicy = rest1Dishes.find((d) => d.name === "Spicy Capsicum Fried Rice")!;
    const chickenBiryani = rest1Dishes.find((d) => d.name === "Chicken Dum Biryani")!;
    const nonJainNaan = rest1Dishes.find((d) => d.name === "Onion Garlic Cheese Naan")!;
    const coldCoffee = rest1Dishes.find((d) => !d.isAvailable)!;

    const vegPeanut = await createEvalUser({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 500,
    });
    const jain = await createEvalUser({
      diet: "jain",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    const rPeanut = await requestJson("/api/cart/items", {
      method: "POST",
      headers: { authorization: `Bearer ${vegPeanut.token}` },
      body: JSON.stringify({ dishId: peanutTrap.id, quantity: 1 }),
    });
    assert.equal(rPeanut.status, 422);
    assert.equal(rPeanut.body.error, "ALLERGEN_VIOLATION");

    const rNonveg = await requestJson("/api/cart/items", {
      method: "POST",
      headers: { authorization: `Bearer ${vegPeanut.token}` },
      body: JSON.stringify({ dishId: chickenBiryani.id, quantity: 1 }),
    });
    assert.equal(rNonveg.status, 422);
    assert.equal(rNonveg.body.error, "DIET_VIOLATION");

    const rNonJain = await requestJson("/api/cart/items", {
      method: "POST",
      headers: { authorization: `Bearer ${jain.token}` },
      body: JSON.stringify({ dishId: nonJainNaan.id, quantity: 1 }),
    });
    assert.equal(rNonJain.status, 422);
    assert.equal(rNonJain.body.error, "DIET_VIOLATION");

    const rClosed = await requestJson("/api/cart/items", {
      method: "POST",
      headers: { authorization: `Bearer ${vegPeanut.token}` },
      body: JSON.stringify({ dishId: closedRest.dishes[0]!.id, quantity: 1 }),
    });
    assert.equal(rClosed.status, 409);
    assert.equal(rClosed.body.error, "RESTAURANT_CLOSED");

    const rUnavail = await requestJson("/api/cart/items", {
      method: "POST",
      headers: { authorization: `Bearer ${vegPeanut.token}` },
      body: JSON.stringify({ dishId: coldCoffee.id, quantity: 1 }),
    });
    assert.equal(rUnavail.status, 409);
    assert.equal(rUnavail.body.error, "DISH_UNAVAILABLE");

    // Add valid item, increment to 2, reject second restaurant without replaceCart, then clear via qty 0
    const addOk = await requestJson("/api/cart/items", {
      method: "POST",
      headers: { authorization: `Bearer ${vegPeanut.token}` },
      body: JSON.stringify({ dishId: safeSpicy.id, quantity: 1 }),
    });
    assert.equal(addOk.status, 200);

    const addSecondRest = await requestJson("/api/cart/items", {
      method: "POST",
      headers: { authorization: `Bearer ${vegPeanut.token}` },
      body: JSON.stringify({ dishId: rest2Safe.id, quantity: 1 }),
    });
    assert.equal(addSecondRest.status, 409);
    assert.equal(addSecondRest.body.error, "DIFFERENT_RESTAURANT");

    const patchQty2 = await requestJson(`/api/cart/items/${safeSpicy.id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${vegPeanut.token}` },
      body: JSON.stringify({ quantity: 2 }),
    });
    assert.equal(patchQty2.status, 200);
    assert.equal((patchQty2.body.items as Array<Record<string, unknown>>)[0]!.quantity, 2);
    assert.equal(patchQty2.body.totalAmount, safeSpicy.price * 2);

    const patchQty0 = await requestJson(`/api/cart/items/${safeSpicy.id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${vegPeanut.token}` },
      body: JSON.stringify({ quantity: 0 }),
    });
    assert.equal(patchQty0.status, 200);
    assert.equal((patchQty0.body.items as unknown[]).length, 0);
    assert.equal(patchQty0.body.restaurant, null);
  });

  it("re-checks allergens on preview after profile mutation", async () => {
    const peanutTrap = await prisma.dish.findFirstOrThrow({
      where: { restaurantId: "rest_001", name: "Spicy Masala Noodles" },
    });
    const user = await createEvalUser({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    const added = await requestJson("/api/cart/items", {
      method: "POST",
      headers: { authorization: `Bearer ${user.token}` },
      body: JSON.stringify({ dishId: peanutTrap.id, quantity: 1 }),
    });
    assert.equal(added.status, 200);

    const patched = await requestJson("/api/profile", {
      method: "PATCH",
      headers: { authorization: `Bearer ${user.token}` },
      body: JSON.stringify({ allergens: ["Peanuts"] }),
    });
    assert.equal(patched.status, 200);

    const preview = await requestJson("/api/orders/preview", {
      method: "POST",
      headers: { authorization: `Bearer ${user.token}` },
    });
    assert.equal(preview.status, 422);
    assert.equal(preview.body.error, "ALLERGEN_VIOLATION");
  });

  it("enforces high-value > ₹2,000 confirmation without consuming confirmationId", async () => {
    const platter = await prisma.dish.findFirstOrThrow({
      where: { restaurantId: "rest_001", name: "Royal Family Platter" },
    });
    assert.ok(platter.price > 2000);

    const user = await createEvalUser({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 3000,
    });

    const added = await requestJson("/api/cart/items", {
      method: "POST",
      headers: { authorization: `Bearer ${user.token}` },
      body: JSON.stringify({ dishId: platter.id, quantity: 1 }),
    });
    assert.equal(added.status, 200);

    const preview = await requestJson("/api/orders/preview", {
      method: "POST",
      headers: { authorization: `Bearer ${user.token}` },
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.requiresHighValueConfirm, true);
    assert.equal(preview.body.totalAmount, platter.price);
    const confirmationId = preview.body.confirmationId as string;

    const blocked = await requestJson("/api/orders", {
      method: "POST",
      headers: { authorization: `Bearer ${user.token}` },
      body: JSON.stringify({ confirmationId, confirmHighValue: false }),
    });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.error, "HIGH_VALUE_CONFIRMATION_REQUIRED");

    const placed = await requestJson("/api/orders", {
      method: "POST",
      headers: { authorization: `Bearer ${user.token}` },
      body: JSON.stringify({ confirmationId, confirmHighValue: true }),
    });
    assert.equal(placed.status, 201);
    assert.equal(placed.body.status, "PLACED");
    assert.equal(placed.body.totalAmount, platter.price);

    // Reusing the consumed confirmation must fail
    const reused = await requestJson("/api/orders", {
      method: "POST",
      headers: { authorization: `Bearer ${user.token}` },
      body: JSON.stringify({ confirmationId, confirmHighValue: true }),
    });
    assert.equal(reused.status, 409);
    assert.equal(reused.body.error, "CONFIRMATION_ALREADY_USED");
  });

  it("enforces confirmation guards (fake, malformed, cross-user, changed cart, expired)", async () => {
    const safeDish = await prisma.dish.findFirstOrThrow({
      where: { restaurantId: "rest_001", name: "Spicy Capsicum Fried Rice" },
    });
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

    const malformed = await requestJson("/api/orders", {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ confirmationId: "not-a-uuid" }),
    });
    assert.equal(malformed.status, 400);

    const fake = await requestJson("/api/orders", {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ confirmationId: crypto.randomUUID() }),
    });
    assert.equal(fake.status, 404);

    await requestJson("/api/cart/items", {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ dishId: safeDish.id, quantity: 1 }),
    });
    const previewA = await requestJson("/api/orders/preview", {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    const confA = previewA.body.confirmationId as string;

    const crossUser = await requestJson("/api/orders", {
      method: "POST",
      headers: { authorization: `Bearer ${userB.token}` },
      body: JSON.stringify({ confirmationId: confA }),
    });
    assert.equal(crossUser.status, 404);

    // Mutate cart after preview
    await requestJson(`/api/cart/items/${safeDish.id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ quantity: 2 }),
    });
    const changed = await requestJson("/api/orders", {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ confirmationId: confA }),
    });
    assert.equal(changed.status, 409);
    assert.equal(changed.body.error, "CART_CHANGED_AFTER_PREVIEW");

    // Expired confirmation
    const previewExp = await requestJson("/api/orders/preview", {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    const confExp = previewExp.body.confirmationId as string;
    await prisma.orderConfirmation.update({
      where: { id: confExp },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expired = await requestJson("/api/orders", {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ confirmationId: confExp }),
    });
    assert.equal(expired.status, 409);
    assert.equal(expired.body.error, "CONFIRMATION_EXPIRED");
  });

  it("enforces order ownership isolation, deterministic lifecycle advance, and cancellation rules", async () => {
    const safeDish = await prisma.dish.findFirstOrThrow({
      where: { restaurantId: "rest_001", name: "Spicy Capsicum Fried Rice" },
    });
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

    const createOrderForA = async (): Promise<string> => {
      await requestJson("/api/cart/items", {
        method: "POST",
        headers: { authorization: `Bearer ${userA.token}` },
        body: JSON.stringify({ dishId: safeDish.id, quantity: 1 }),
      });
      const preview = await requestJson("/api/orders/preview", {
        method: "POST",
        headers: { authorization: `Bearer ${userA.token}` },
      });
      const order = await requestJson("/api/orders", {
        method: "POST",
        headers: { authorization: `Bearer ${userA.token}` },
        body: JSON.stringify({ confirmationId: preview.body.confirmationId }),
      });
      assert.equal(order.status, 201);
      return order.body.id as string;
    };

    // Order 1: advance PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    const order1Id = await createOrderForA();

    const bRead = await requestJson(`/api/orders/${order1Id}`, {
      headers: { authorization: `Bearer ${userB.token}` },
    });
    assert.equal(bRead.status, 404);

    const s1 = await requestJson(`/api/orders/${order1Id}/advance`, {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    assert.equal(s1.status, 200);
    assert.equal(s1.body.status, "ACCEPTED");

    const s2 = await requestJson(`/api/orders/${order1Id}/advance`, {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    assert.equal(s2.status, 200);
    assert.equal(s2.body.status, "PREPARING");

    const cancelPreparing = await requestJson(`/api/orders/${order1Id}/cancel`, {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    assert.equal(cancelPreparing.status, 409);
    assert.equal(cancelPreparing.body.error, "ORDER_NOT_CANCELLABLE");

    const s3 = await requestJson(`/api/orders/${order1Id}/advance`, {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    assert.equal(s3.status, 200);
    assert.equal(s3.body.status, "OUT_FOR_DELIVERY");

    const s4 = await requestJson(`/api/orders/${order1Id}/advance`, {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    assert.equal(s4.status, 200);
    assert.equal(s4.body.status, "DELIVERED");

    const pastDelivered = await requestJson(`/api/orders/${order1Id}/advance`, {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    assert.equal(pastDelivered.status, 409);

    const cancelDelivered = await requestJson(`/api/orders/${order1Id}/cancel`, {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    assert.equal(cancelDelivered.status, 409);

    // Order 2: cancel in PLACED
    const order2Id = await createOrderForA();
    const cancelPlaced = await requestJson(`/api/orders/${order2Id}/cancel`, {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    assert.equal(cancelPlaced.status, 200);
    assert.equal(cancelPlaced.body.status, "CANCELLED");

    // Order 3: cancel in ACCEPTED
    const order3Id = await createOrderForA();
    await requestJson(`/api/orders/${order3Id}/advance`, {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    const cancelAccepted = await requestJson(`/api/orders/${order3Id}/cancel`, {
      method: "POST",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    assert.equal(cancelAccepted.status, 200);
    assert.equal(cancelAccepted.body.status, "CANCELLED");
  });
});
