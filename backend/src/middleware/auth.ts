import type { NextFunction, Request, Response } from "express";
import { prisma } from "../config/db";
import {
  HttpError,
  SAFE_USER_SELECT,
  type SafeUser,
  UUID_REGEX,
  verifyAccessToken,
} from "../utils/auth";

const BEARER_HEADER_REGEX = /^Bearer\s+(\S+)$/i;

export function requireUser(user: Express.Request["user"]): SafeUser {
  if (!user) {
    throw new HttpError(401, "UNAUTHORIZED", "Missing authenticated user");
  }
  return user;
}

/**
 * Reusable Bearer token authenticator for HTTP routes and the Stage 4 MCP server.
 * Always fetches the user from PostgreSQL so profile changes apply immediately.
 */
export async function authenticateBearerHeader(authHeader?: string): Promise<SafeUser> {
  if (!authHeader) {
    throw new HttpError(401, "UNAUTHORIZED", "Missing Authorization header");
  }

  const match = BEARER_HEADER_REGEX.exec(authHeader.trim());
  const token = match?.[1];
  if (!token) {
    throw new HttpError(401, "UNAUTHORIZED", "Authorization header must use Bearer <token>");
  }

  let sub: string;
  try {
    ({ sub } = verifyAccessToken(token));
  } catch {
    throw new HttpError(401, "UNAUTHORIZED", "Invalid or expired token");
  }

  if (!UUID_REGEX.test(sub)) {
    throw new HttpError(401, "UNAUTHORIZED", "Invalid token subject");
  }

  const user = await prisma.user.findUnique({
    where: { id: sub },
    select: SAFE_USER_SELECT,
  });

  if (!user) {
    throw new HttpError(401, "UNAUTHORIZED", "User not found");
  }

  return user;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    req.user = await authenticateBearerHeader(req.headers.authorization);
    next();
  } catch (error) {
    if (error instanceof HttpError && error.statusCode === 401) {
      res.status(401).json({
        error: "Unauthorized",
        message: error.message,
      });
      return;
    }
    next(error);
  }
}

/**
 * Validates Authorization if provided (rejecting invalid/malformed tokens with 401),
 * otherwise proceeds unauthenticated with req.user undefined.
 */
export async function optionalAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (req.headers.authorization === undefined) {
    next();
    return;
  }
  await requireAuth(req, res, next);
}
