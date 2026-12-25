import bcrypt from "bcryptjs";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import type { Prisma } from "@prisma/client";
import { env } from "../config/env";

const BCRYPT_ROUNDS = 10;
const BCRYPT_MAX_BYTES = 72;

export const SAFE_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  city: true,
  address: true,
  diet: true,
  allergens: true,
  budget: true,
  isEvalUser: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

export type SafeUser = Prisma.UserGetPayload<{ select: typeof SAFE_USER_SELECT }>;

export class HttpError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.code = code;
    Object.setPrototypeOf(this, HttpError.prototype);
  }
}

export function normalizeAllergens(items: string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const item of items) {
    const value = item.trim().toLowerCase();
    if (value.length > 0 && !seen.has(value)) {
      seen.add(value);
      normalized.push(value);
    }
  }
  return normalized;
}

export function isPasswordTooLong(password: string): boolean {
  return Buffer.byteLength(password, "utf8") > BCRYPT_MAX_BYTES || bcrypt.truncates(password);
}

export async function hashPassword(password: string): Promise<string> {
  if (isPasswordTooLong(password)) {
    throw new HttpError(400, "PASSWORD_TOO_LONG", "Password must not exceed 72 UTF-8 bytes");
  }
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  if (isPasswordTooLong(password)) {
    return false;
  }
  return bcrypt.compare(password, passwordHash);
}

export function signAccessToken(userId: string): string {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: "7d",
  });
}

export function verifyAccessToken(token: string): { sub: string } {
  const payload = jwt.verify(token, env.JWT_SECRET, {
    algorithms: ["HS256"],
  });

  if (
    typeof payload !== "object" ||
    payload === null ||
    typeof payload.sub !== "string" ||
    payload.sub.length === 0
  ) {
    throw new HttpError(401, "INVALID_TOKEN", "Invalid access token");
  }

  return { sub: payload.sub };
}

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function redactConnectionString(message: string): string {
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgresql://***");
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
