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
const runSuffix = crypto.randomUUID().slice(0, 8);
const signupEmail = `stage2-test-${runSuffix}@twiggy.local`;
const signupPassword = "TestPassword123!";
let signupToken = "";

async function requestJson(
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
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

describe("Stage 2 Auth, Profile & Eval Token API", () => {
  it("1. GET /health returns 200", async () => {
    const { status, body } = await requestJson("/health");
    assert.equal(status, 200);
    assert.equal(body.status, "ok");
    assert.equal(typeof body.timestamp, "string");
  });

  it("2. POST /api/auth/signup creates a user, returns token, omits passwordHash", async () => {
    const { status, body } = await requestJson("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        email: signupEmail,
        password: signupPassword,
        name: "Stage Two Tester",
        city: "Bengaluru",
        address: "12 MG Road, Bengaluru",
        diet: "veg",
        allergens: ["Peanuts", " peanuts ", "Dairy"],
        budget: 450,
      }),
    });

    assert.equal(status, 201);
    assert.equal(typeof body.token, "string");
    assert.ok((body.token as string).length > 20);

    const user = body.user as Record<string, unknown>;
    assert.equal(typeof user.id, "string");
    createdUserIds.add(user.id as string);
    signupToken = body.token as string;

    assert.equal(user.email, signupEmail);
    assert.equal(user.isEvalUser, false);
    assert.deepEqual(user.allergens, ["peanuts", "dairy"]);
    assert.equal("passwordHash" in user, false);
  });

  it("3. Duplicate email signup returns 409", async () => {
    const { status, body } = await requestJson("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        email: signupEmail.toUpperCase(),
        password: signupPassword,
        name: "Duplicate Tester",
        city: "Bengaluru",
        address: "12 MG Road, Bengaluru",
      }),
    });

    assert.equal(status, 409);
    assert.equal(body.error, "EMAIL_EXISTS");
  });

  it("4. POST /api/auth/login succeeds with valid password and returns 401 on wrong password", async () => {
    const ok = await requestJson("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: signupEmail,
        password: signupPassword,
      }),
    });
    assert.equal(ok.status, 200);
    assert.equal(typeof ok.body.token, "string");
    const okUser = ok.body.user as Record<string, unknown>;
    assert.equal("passwordHash" in okUser, false);

    const bad = await requestJson("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: signupEmail,
        password: "WrongPassword123!",
      }),
    });
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error, "INVALID_CREDENTIALS");
    assert.equal(bad.body.message, "Invalid email or password");
  });

  it("5. GET /api/profile fails with 401 when missing, invalid, or tampered Bearer token", async () => {
    const missing = await requestJson("/api/profile");
    assert.equal(missing.status, 401);

    const invalid = await requestJson("/api/profile", {
      headers: { authorization: "Bearer not-a-real-jwt" },
    });
    assert.equal(invalid.status, 401);

    const parts = signupToken.split(".");
    const sig = parts[2] ?? "";
    const flippedLast = sig.endsWith("a") ? "b" : "a";
    const tamperedToken = `${parts[0]}.${parts[1]}.${sig.slice(0, -1)}${flippedLast}`;
    const tampered = await requestJson("/api/profile", {
      headers: { authorization: `Bearer ${tamperedToken}` },
    });
    assert.equal(tampered.status, 401);
  });

  it("6. PATCH /api/profile updates diet/allergens (normalized) and rejects disallowed fields", async () => {
    const updated = await requestJson("/api/profile", {
      method: "PATCH",
      headers: { authorization: `Bearer ${signupToken}` },
      body: JSON.stringify({
        diet: "jain",
        allergens: ["Peanuts", "TREE_NUTS", "peanuts", "  "],
        budget: 600,
      }),
    });
    assert.equal(updated.status, 200);
    const updatedUser = updated.body.user as Record<string, unknown>;
    assert.equal(updatedUser.diet, "jain");
    assert.deepEqual(updatedUser.allergens, ["peanuts", "tree_nuts"]);
    assert.equal(updatedUser.budget, 600);
    assert.equal("passwordHash" in updatedUser, false);

    const rejectEmail = await requestJson("/api/profile", {
      method: "PATCH",
      headers: { authorization: `Bearer ${signupToken}` },
      body: JSON.stringify({ email: "hacked@twiggy.local" }),
    });
    assert.equal(rejectEmail.status, 400);

    const rejectEval = await requestJson("/api/profile", {
      method: "PATCH",
      headers: { authorization: `Bearer ${signupToken}` },
      body: JSON.stringify({ isEvalUser: true }),
    });
    assert.equal(rejectEval.status, 400);
  });

  it("7. POST /api/eval/token creates isolated fresh eval users per call", async () => {
    const evalA = await requestJson("/api/eval/token", {
      method: "POST",
      body: JSON.stringify({
        diet: "jain",
        allergens: ["Peanuts", "Dairy"],
        city: "Bengaluru",
        budget: 500,
      }),
    });
    assert.equal(evalA.status, 200);
    assert.equal(typeof evalA.body.token, "string");
    const userA = evalA.body.user as Record<string, unknown>;
    createdUserIds.add(userA.id as string);
    assert.equal(userA.isEvalUser, true);
    assert.equal(userA.diet, "jain");
    assert.deepEqual(userA.allergens, ["peanuts", "dairy"]);
    assert.equal(userA.city, "Bengaluru");
    assert.equal(userA.budget, 500);
    assert.equal("passwordHash" in userA, false);

    const evalB = await requestJson("/api/eval/token", {
      method: "POST",
      body: JSON.stringify({
        diet: "nonveg",
        allergens: ["Shellfish"],
        city: "Mumbai",
        budget: 900,
      }),
    });
    assert.equal(evalB.status, 200);
    assert.equal(typeof evalB.body.token, "string");
    const userB = evalB.body.user as Record<string, unknown>;
    createdUserIds.add(userB.id as string);
    assert.notEqual(userA.id, userB.id);
    assert.notEqual(userA.email, userB.email);

    const profileA = await requestJson("/api/profile", {
      headers: { authorization: `Bearer ${evalA.body.token as string}` },
    });
    assert.equal(profileA.status, 200);
    const seenByA = profileA.body.user as Record<string, unknown>;
    assert.equal(seenByA.id, userA.id);
    assert.equal(seenByA.diet, "jain");
    assert.equal(seenByA.city, "Bengaluru");
    assert.notEqual(seenByA.id, userB.id);
  });

  it("8. POST /api/eval/token rejects invalid diet with 400", async () => {
    const res = await requestJson("/api/eval/token", {
      method: "POST",
      body: JSON.stringify({
        diet: "vegan",
        allergens: [],
        city: "Bengaluru",
        budget: 500,
      }),
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "VALIDATION_ERROR");
  });
});
