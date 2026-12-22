import { buildApiUrl, notifyUnauthorized, parseErrorResponse } from "./api";

export interface SseFrame {
  event: string;
  data: string;
}

interface StreamSseOptions {
  path: string;
  method?: "GET" | "POST";
  token?: string | null;
  body?: unknown;
  signal?: AbortSignal;
  onEvent: (frame: SseFrame) => void;
}

function parseRawEventBlock(block: string): SseFrame | null {
  const lines = block.split("\n");
  let event = "message";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(":")) {
      continue;
    }
    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      const value = line.slice(5);
      dataLines.push(value.startsWith(" ") ? value.slice(1) : value);
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  return { event, data: dataLines.join("\n") };
}

/**
 * Fetch-based SSE parser supporting POST/GET, Bearer Authorization headers,
 * AbortController cancellation, CRLF normalization, keepalive comments,
 * multi-line data fields, and arbitrary TCP chunk boundaries.
 */
export async function streamSse(options: StreamSseOptions): Promise<void> {
  const headers: Record<string, string> = {
    Accept: "text/event-stream",
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const response = await fetch(buildApiUrl(options.path), {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  if (!response.ok) {
    const apiError = await parseErrorResponse(response);
    if (response.status === 401 && options.token) {
      notifyUnauthorized();
    }
    throw apiError;
  }

  if (!response.body) {
    throw new Error("Streaming response body is unavailable.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const flushCompleteBlocks = () => {
    let boundaryIndex = buffer.indexOf("\n\n");
    while (boundaryIndex !== -1) {
      const rawBlock = buffer.slice(0, boundaryIndex);
      buffer = buffer.slice(boundaryIndex + 2);
      const parsed = parseRawEventBlock(rawBlock);
      if (parsed) {
        options.onEvent(parsed);
      }
      boundaryIndex = buffer.indexOf("\n\n");
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      const chunk = decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      buffer += chunk;
      flushCompleteBlocks();
    }

    buffer += decoder.decode().replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    flushCompleteBlocks();

    const trailing = buffer.trim();
    if (trailing) {
      const parsed = parseRawEventBlock(trailing);
      if (parsed) {
        options.onEvent(parsed);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore if already released
    }
  }
}
