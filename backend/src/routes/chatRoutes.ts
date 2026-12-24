import { Router, type Response } from "express";
import { z } from "zod";
import { resolveOrCreateSession, runGenieTurn } from "../agent/genie";
import { createDefaultLlmClient } from "../agent/llmClient";
import { prisma } from "../config/db";
import { env } from "../config/env";
import { requireAuth } from "../middleware/auth";
import { getUserPreferenceMemory } from "../services/memoryService";
import { getOrderById } from "../services/orderService";
import { asyncHandler, HttpError } from "../utils/auth";

const chatBodySchema = z
  .object({
    message: z.string().trim().min(1).max(2000),
    sessionId: z.string().uuid().optional(),
    paymentMethod: z.enum(["UPI", "CARD", "COD"]).optional(),
  })
  .strict();

const uuidParamsSchema = z.object({
  id: z.string().uuid(),
});

const ORDER_STREAM_MAX_TTL_MS = 10 * 60 * 1000;
const TERMINAL_ORDER_STATUSES = new Set(["DELIVERED", "CANCELLED"]);

function writeSseEvent(res: Response, event: string, data: Record<string, unknown>): void {
  if (res.writableEnded) {
    return;
  }
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function initSseHeaders(res: Response): void {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
}

function requireUser(user: Express.Request["user"]) {
  if (!user) {
    throw new HttpError(401, "UNAUTHORIZED", "Missing authenticated user");
  }
  return user;
}

const router = Router();

router.post(
  "/api/chat",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req.user);
    const input = chatBodySchema.parse(req.body);
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      throw new HttpError(401, "UNAUTHORIZED", "Missing Authorization header");
    }

    // Validate LLM config and session ownership BEFORE flushing SSE headers.
    const llmClient = createDefaultLlmClient();
    const session = await resolveOrCreateSession(user.id, input.sessionId);

    initSseHeaders(res);

    let clientClosed = false;
    res.on("close", () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    try {
      await runGenieTurn({
        user,
        authHeader,
        sessionId: session.id,
        message: input.message,
        paymentMethod: input.paymentMethod,
        llmClient,
        emit: (event, data) => {
          if (!clientClosed) {
            writeSseEvent(res, event, data);
          }
        },
      });
    } catch (error) {
      if (!clientClosed) {
        const code = error instanceof HttpError ? error.code : "INTERNAL_ERROR";
        const statusCode = error instanceof HttpError ? error.statusCode : 500;
        const message =
          error instanceof HttpError ? error.message : "Failed to complete Genie turn";
        writeSseEvent(res, "error", { code, statusCode, message });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  }),
);

router.get(
  "/api/chat/sessions",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req.user);
    const sessions = await prisma.chatSession.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        pendingConfirmationId: true,
        pendingTotalAmount: true,
        pendingHighValueWarned: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { messages: true } },
      },
    });
    res.status(200).json({ sessions });
  }),
);

router.get(
  "/api/chat/sessions/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req.user);
    const { id } = uuidParamsSchema.parse(req.params);

    const session = await prisma.chatSession.findFirst({
      where: { id, userId: user.id },
      select: {
        id: true,
        title: true,
        pendingConfirmationId: true,
        pendingTotalAmount: true,
        pendingHighValueWarned: true,
        pendingCreatedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!session) {
      throw new HttpError(404, "SESSION_NOT_FOUND", "Chat session not found");
    }

    const messages = await prisma.chatMessage.findMany({
      where: { sessionId: session.id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        role: true,
        content: true,
        toolCallsJson: true,
        usageJson: true,
        createdAt: true,
      },
    });

    res.status(200).json({ session, messages });
  }),
);

router.delete(
  "/api/chat/sessions/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req.user);
    const { id } = uuidParamsSchema.parse(req.params);

    const deleted = await prisma.chatSession.deleteMany({
      where: { id, userId: user.id },
    });

    if (deleted.count === 0) {
      throw new HttpError(404, "SESSION_NOT_FOUND", "Chat session not found");
    }

    res.status(200).json({ deleted: true });
  }),
);

router.get(
  "/api/profile/memory",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req.user);
    const memory = await getUserPreferenceMemory(user);
    res.status(200).json({ memory });
  }),
);

/**
 * G3 live order tracking SSE stream. Uses Authorization Bearer header (never query-string JWT).
 */
router.get(
  "/api/orders/:id/stream",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req.user);
    const { id } = uuidParamsSchema.parse(req.params);

    const initialOrder = await getOrderById(user, id);
    initSseHeaders(res);

    let lastStatus = initialOrder.status;
    writeSseEvent(res, "order_status", {
      order: {
        ...initialOrder,
        createdAt: initialOrder.createdAt.toISOString(),
        updatedAt: initialOrder.updatedAt.toISOString(),
      },
    });

    if (TERMINAL_ORDER_STATUSES.has(lastStatus)) {
      res.end();
      return;
    }

    const pollIntervalMs = Math.max(250, Math.min(env.ORDER_STEP_INTERVAL_MS, 5000));
    let closed = false;

    const cleanup = () => {
      if (closed) {
        return;
      }
      closed = true;
      clearInterval(interval);
      clearTimeout(maxTimer);
    };

    const interval = setInterval(() => {
      if (closed || res.writableEnded) {
        cleanup();
        return;
      }
      void (async () => {
        try {
          const order = await getOrderById(user, id);
          if (closed || res.writableEnded) {
            return;
          }
          if (order.status !== lastStatus) {
            lastStatus = order.status;
            writeSseEvent(res, "order_status", {
              order: {
                ...order,
                createdAt: order.createdAt.toISOString(),
                updatedAt: order.updatedAt.toISOString(),
              },
            });
          } else {
            res.write(": keepalive\n\n");
          }
          if (TERMINAL_ORDER_STATUSES.has(order.status)) {
            cleanup();
            res.end();
          }
        } catch (error) {
          if (!closed && !res.writableEnded) {
            const message =
              error instanceof HttpError ? error.message : "Order stream polling failed";
            writeSseEvent(res, "error", { code: "STREAM_ERROR", message });
            cleanup();
            res.end();
          }
        }
      })();
    }, pollIntervalMs);

    const maxTimer = setTimeout(() => {
      cleanup();
      if (!res.writableEnded) {
        res.end();
      }
    }, ORDER_STREAM_MAX_TTL_MS);

    res.on("close", cleanup);
  }),
);

export const chatRoutes = router;
