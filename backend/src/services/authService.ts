import crypto from "crypto";
import type { Diet, Prisma } from "@prisma/client";
import { OAuth2Client } from "google-auth-library";
import { prisma } from "../config/db";
import { env } from "../config/env";
import {
  hashPassword,
  HttpError,
  normalizeAllergens,
  SAFE_USER_SELECT,
  type SafeUser,
  signAccessToken,
  verifyPassword,
} from "../utils/auth";

export interface AuthResult {
  token: string;
  user: SafeUser;
}

export interface SignupInput {
  email: string;
  password: string;
  name: string;
  city: string;
  address: string;
  diet: Diet;
  allergens: string[];
  budget: number;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface UpdateProfileInput {
  name?: string;
  city?: string;
  address?: string;
  diet?: Diet;
  allergens?: string[];
  budget?: number;
}

export interface EvalTokenInput {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function signup(input: SignupInput): Promise<AuthResult> {
  const email = normalizeEmail(input.email);

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existing) {
    throw new HttpError(409, "EMAIL_EXISTS", "An account with this email already exists");
  }

  const passwordHash = await hashPassword(input.password);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      name: input.name.trim(),
      city: input.city.trim(),
      address: input.address.trim(),
      diet: input.diet,
      allergens: normalizeAllergens(input.allergens),
      budget: input.budget,
      isEvalUser: false,
    },
    select: SAFE_USER_SELECT,
  });

  return { token: signAccessToken(user.id), user };
}

export async function login(input: LoginInput): Promise<AuthResult> {
  const email = normalizeEmail(input.email);

  const record = await prisma.user.findUnique({
    where: { email },
    select: {
      ...SAFE_USER_SELECT,
      passwordHash: true,
    },
  });

  if (!record) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const passwordValid = await verifyPassword(input.password, record.passwordHash);
  if (!passwordValid) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const { passwordHash: _passwordHash, ...user } = record;
  return { token: signAccessToken(user.id), user };
}

export async function loginWithGoogle(
  idToken: string,
): Promise<AuthResult & { isNewUser: boolean }> {
  const clientId = env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new HttpError(
      503,
      "GOOGLE_AUTH_NOT_CONFIGURED",
      "Google sign-in is not configured on the backend",
    );
  }

  let payload;
  try {
    const client = new OAuth2Client(clientId);
    const ticket = await client.verifyIdToken({
      idToken,
      audience: clientId,
    });
    payload = ticket.getPayload();
  } catch {
    throw new HttpError(401, "INVALID_GOOGLE_TOKEN", "Invalid or expired Google ID token");
  }

  if (!payload || payload.email_verified !== true || !payload.sub || !payload.email) {
    throw new HttpError(
      401,
      "INVALID_GOOGLE_TOKEN",
      "Google account must have a verified email address",
    );
  }

  const googleSub = payload.sub;
  const email = normalizeEmail(payload.email);

  const bySub = await prisma.user.findUnique({
    where: { googleSub },
    select: SAFE_USER_SELECT,
  });
  if (bySub) {
    return { token: signAccessToken(bySub.id), user: bySub, isNewUser: false };
  }

  const byEmail = await prisma.user.findUnique({
    where: { email },
    select: SAFE_USER_SELECT,
  });
  if (byEmail) {
    const linked = await prisma.user.update({
      where: { id: byEmail.id },
      data: { googleSub },
      select: SAFE_USER_SELECT,
    });
    return { token: signAccessToken(linked.id), user: linked, isNewUser: false };
  }

  const randomPassword = crypto.randomBytes(24).toString("hex");
  const passwordHash = await hashPassword(randomPassword);
  const displayName =
    typeof payload.name === "string" && payload.name.trim()
      ? payload.name.trim().slice(0, 120)
      : email.split("@")[0] ?? "Twiggy User";

  const created = await prisma.user.create({
    data: {
      email,
      googleSub,
      passwordHash,
      name: displayName,
      city: "Bengaluru",
      address: "Update in Location switcher",
      diet: "veg",
      allergens: [],
      budget: 500,
      isEvalUser: false,
    },
    select: SAFE_USER_SELECT,
  });

  return { token: signAccessToken(created.id), user: created, isNewUser: true };
}

export async function getProfile(userId: string): Promise<SafeUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: SAFE_USER_SELECT,
  });

  if (!user) {
    throw new HttpError(404, "USER_NOT_FOUND", "User not found");
  }

  return user;
}

export async function updateProfile(userId: string, patch: UpdateProfileInput): Promise<SafeUser> {
  const data: Prisma.UserUpdateInput = {};

  if (patch.name !== undefined) {
    data.name = patch.name.trim();
  }
  if (patch.city !== undefined) {
    data.city = patch.city.trim();
  }
  if (patch.address !== undefined) {
    data.address = patch.address.trim();
  }
  if (patch.diet !== undefined) {
    data.diet = patch.diet;
  }
  if (patch.allergens !== undefined) {
    data.allergens = normalizeAllergens(patch.allergens);
  }
  if (patch.budget !== undefined) {
    data.budget = patch.budget;
  }

  return prisma.user.update({
    where: { id: userId },
    data,
    select: SAFE_USER_SELECT,
  });
}

export async function createEvalUserToken(input: EvalTokenInput): Promise<AuthResult> {
  const city = input.city.trim();
  const email = `eval+${crypto.randomUUID()}@twiggy.local`;
  const randomPassword = crypto.randomBytes(24).toString("hex");
  const passwordHash = await hashPassword(randomPassword);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      name: "Eval User",
      city,
      address: `Eval Test Address, ${city}`,
      diet: input.diet,
      allergens: normalizeAllergens(input.allergens),
      budget: input.budget,
      isEvalUser: true,
    },
    select: SAFE_USER_SELECT,
  });

  return { token: signAccessToken(user.id), user };
}
