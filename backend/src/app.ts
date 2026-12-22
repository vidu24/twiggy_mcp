import { Prisma } from "@prisma/client";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { mcpRouter } from "./mcp/server";
import { authRoutes } from "./routes/authRoutes";
import { chatRoutes } from "./routes/chatRoutes";
import { commerceRoutes } from "./routes/commerceRoutes";
import { evalRoutes } from "./routes/evalRoutes";
import { HttpError } from "./utils/auth";

export const app = express();

app.use(
  cors({
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Mcp-Session-Id",
      "MCP-Protocol-Version",
      "Last-Event-ID",
    ],
    exposedHeaders: ["Mcp-Session-Id", "MCP-Protocol-Version"],
  }),
);
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    timestamp: new Date().toISOString(),
  });
});

app.use(authRoutes);
app.use(commerceRoutes);
app.use(chatRoutes);
app.use(evalRoutes);
app.use("/mcp", mcpRouter);

app.use((_req, res) => {
  res.status(404).json({
    error: "NOT_FOUND",
    message: "Route not found",
  });
});

function isMalformedJsonError(error: unknown): boolean {
  if (!(error instanceof SyntaxError)) {
    return false;
  }
  const candidate = error as SyntaxError & { status?: number; type?: string };
  return candidate.type === "entity.parse.failed" || (candidate.status === 400 && "body" in candidate);
}

function isPayloadTooLargeError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  return (error as { type?: string }).type === "entity.too.large";
}

function redactConnectionString(message: string): string {
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgresql://***");
}

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (isMalformedJsonError(err)) {
    res.status(400).json({
      error: "BAD_REQUEST",
      message: "Malformed JSON payload",
    });
    return;
  }

  if (isPayloadTooLargeError(err)) {
    res.status(413).json({
      error: "PAYLOAD_TOO_LARGE",
      message: "Request body exceeds 1mb limit",
    });
    return;
  }

  if (err instanceof ZodError) {
    const flattened = err.flatten();
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: "Invalid request payload",
      details: flattened.fieldErrors,
      ...(flattened.formErrors.length > 0 ? { formErrors: flattened.formErrors } : {}),
    });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({
        error: "CONFLICT",
        message: "Resource already exists",
      });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({
        error: "NOT_FOUND",
        message: "Resource not found",
      });
      return;
    }
  }

  const rawMessage = err instanceof Error ? err.message : String(err);
  console.error("Unhandled error:", redactConnectionString(rawMessage));

  res.status(500).json({
    error: "INTERNAL_ERROR",
    message: "Internal server error",
  });
};

app.use(errorHandler);
