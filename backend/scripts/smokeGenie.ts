import "dotenv/config";
import type { AddressInfo } from "node:net";
import { app } from "../src/app";
import { prisma } from "../src/config/db";
import { env } from "../src/config/env";

async function consumeSse(
  url: string,
  token: string,
  body: Record<string, unknown>,
): Promise<{ sessionId?: string; events: Array<{ event: string; data: Record<string, unknown> }> }> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${await response.text()}`);
  }

  const raw = await response.text();
  const blocks = raw.split("\n\n").map((block) => block.trim()).filter(Boolean);
  const events: Array<{ event: string; data: Record<string, unknown> }> = [];
  let sessionId: string | undefined;

  for (const block of blocks) {
    const lines = block.split("\n");
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) continue;
    const data = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
    events.push({ event: eventName, data });
    if (eventName === "session" && typeof data.sessionId === "string") {
      sessionId = data.sessionId;
    }
  }

  return { sessionId, events };
}

async function main(): Promise<void> {
  const hasGemini = env.LLM_PROVIDER === "gemini" && Boolean(env.GEMINI_API_KEY);
  const hasOpenAiCompat =
    env.LLM_PROVIDER === "openai_compatible" &&
    Boolean(env.LLM_API_KEY && env.LLM_BASE_URL && env.LLM_MODEL);

  if (!hasGemini && !hasOpenAiCompat) {
    console.log(
      `Skipping smoke:genie — set ${env.LLM_PROVIDER === "gemini" ? "GEMINI_API_KEY" : "LLM_API_KEY, LLM_BASE_URL, LLM_MODEL"} in backend/.env to test live LLM tool calling.`,
    );
    return;
  }

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const s = app.listen(0, () => resolve(s));
    s.on("error", reject);
  });

  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const previousMcpUrl = env.MCP_INTERNAL_BASE_URL;
  (env as { MCP_INTERNAL_BASE_URL?: string }).MCP_INTERNAL_BASE_URL = baseUrl;

  let evalUserId: string | undefined;

  try {
    const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["Peanuts"],
        city: "Bengaluru",
        budget: 500,
      }),
    });
    if (!tokenRes.ok) {
      throw new Error(`POST /api/eval/token failed (${tokenRes.status}): ${await tokenRes.text()}`);
    }
    const tokenBody = (await tokenRes.json()) as { token: string; user: { id: string } };
    evalUserId = tokenBody.user.id;

    console.log(`Turn 1 (${env.LLM_PROVIDER} / ${env.LLM_PROVIDER === "gemini" ? env.GEMINI_MODEL : env.LLM_MODEL}):`);
    const turn1 = await consumeSse(`${baseUrl}/api/chat`, tokenBody.token, {
      message: "order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian",
    });

    for (const ev of turn1.events) {
      if (ev.event === "tool_call") {
        console.log(`  [tool_call] ${String(ev.data.name)} ${JSON.stringify(ev.data.args)}`);
      } else if (ev.event === "tool_result") {
        console.log(`  [tool_result] ${String(ev.data.name)} ok=${String(ev.data.ok)} ${String(ev.data.summary)}`);
      } else if (ev.event === "done") {
        console.log(`  [reply] ${String(ev.data.reply)}`);
        console.log(`  [usage] ${JSON.stringify(ev.data.usage)}`);
      } else if (ev.event === "error") {
        console.error(`  [error] ${JSON.stringify(ev.data)}`);
      }
    }

    if (turn1.sessionId) {
      console.log("\nTurn 2 (multi-turn + thoughtSignature replay check):");
      const turn2 = await consumeSse(`${baseUrl}/api/chat`, tokenBody.token, {
        sessionId: turn1.sessionId,
        message: "make it two",
      });

      for (const ev of turn2.events) {
        if (ev.event === "tool_call") {
          console.log(`  [tool_call] ${String(ev.data.name)} ${JSON.stringify(ev.data.args)}`);
        } else if (ev.event === "tool_result") {
          console.log(`  [tool_result] ${String(ev.data.name)} ok=${String(ev.data.ok)} ${String(ev.data.summary)}`);
        } else if (ev.event === "done") {
          console.log(`  [reply] ${String(ev.data.reply)}`);
          console.log(`  [usage] ${JSON.stringify(ev.data.usage)}`);
        } else if (ev.event === "error") {
          console.error(`  [error] ${JSON.stringify(ev.data)}`);
        }
      }
    }
  } finally {
    (env as { MCP_INTERNAL_BASE_URL?: string }).MCP_INTERNAL_BASE_URL = previousMcpUrl;
    if (evalUserId) {
      await prisma.user.deleteMany({ where: { id: evalUserId } });
    }
    await prisma.$disconnect();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
