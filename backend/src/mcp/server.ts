import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Router, type Request, type Response } from "express";
import { authenticateBearerHeader } from "../middleware/auth";
import { HttpError, type SafeUser } from "../utils/auth";
import { createTwiggyMcpServer } from "./tools";

function sendUnauthorized(res: Response): void {
  res.setHeader("WWW-Authenticate", 'Bearer realm="twiggy-mcp"');
  res.status(401).json({
    jsonrpc: "2.0",
    error: {
      code: -32001,
      message: "Unauthorized: valid Bearer token required",
    },
    id: null,
  });
}

function redactConnectionString(message: string): string {
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgresql://***");
}

async function requireMcpAuth(req: Request, res: Response): Promise<SafeUser | null> {
  try {
    return await authenticateBearerHeader(req.headers.authorization);
  } catch (error) {
    if (error instanceof HttpError && error.statusCode === 401) {
      sendUnauthorized(res);
      return null;
    }
    throw error;
  }
}

export const mcpRouter = Router();

/**
 * Stateless Streamable HTTP MCP endpoint.
 * Creates an isolated McpServer + transport per request bound to the Bearer token's user.
 */
mcpRouter.post("/", async (req: Request, res: Response) => {
  try {
    const user = await requireMcpAuth(req, res);
    if (!user) {
      return;
    }

    const server = createTwiggyMcpServer(user);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    let closed = false;
    const cleanup = () => {
      if (closed) {
        return;
      }
      closed = true;
      void transport.close();
      void server.close();
    };

    res.on("close", cleanup);

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      cleanup();
      throw error;
    }
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    console.error("MCP HTTP handler error:", redactConnectionString(rawMessage));
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal server error",
        },
        id: null,
      });
    }
  }
});

mcpRouter.get("/", async (req: Request, res: Response) => {
  try {
    const user = await requireMcpAuth(req, res);
    if (!user) {
      return;
    }
    res.setHeader("Allow", "POST");
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed in stateless MCP mode. Use POST /mcp.",
      },
      id: null,
    });
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    console.error("MCP GET handler error:", redactConnectionString(rawMessage));
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
});

mcpRouter.delete("/", async (req: Request, res: Response) => {
  try {
    const user = await requireMcpAuth(req, res);
    if (!user) {
      return;
    }
    res.setHeader("Allow", "POST");
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed in stateless MCP mode. Use POST /mcp.",
      },
      id: null,
    });
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    console.error("MCP DELETE handler error:", redactConnectionString(rawMessage));
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
});
