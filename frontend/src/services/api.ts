export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "")
  .trim()
  .replace(/\/+$/, "");

export function buildApiUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

let unauthorizedListener: ((message: string) => void) | null = null;

export function setUnauthorizedHandler(handler: ((message: string) => void) | null): void {
  unauthorizedListener = handler;
}

export function notifyUnauthorized(message = "Session expired. Please log in again."): void {
  if (unauthorizedListener) {
    unauthorizedListener(message);
  }
}

export async function parseErrorResponse(response: Response): Promise<ApiError> {
  let code = `HTTP_${response.status}`;
  let message = response.statusText || "Request failed";

  try {
    const body = (await response.json()) as {
      error?: string;
      code?: string;
      message?: string;
      formErrors?: string[];
      details?: Record<string, string[] | undefined>;
    };
    if (typeof body.error === "string") {
      code = body.error;
    } else if (typeof body.code === "string") {
      code = body.code;
    }
    if (typeof body.message === "string" && body.message.trim()) {
      message = body.message;
    }
    if (code === "VALIDATION_ERROR") {
      const detailMsgs = Object.entries(body.details ?? {})
        .flatMap(([field, errs]) => (errs ?? []).map((e) => `${field}: ${e}`));
      const extra = [...(body.formErrors ?? []), ...detailMsgs];
      if (extra.length > 0) {
        message = extra.slice(0, 2).join(" · ");
      }
    }
  } catch {
    // Fallback to HTTP status message
  }

  return new ApiError(response.status, code, message);
}

export function friendlyErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "LLM_NOT_CONFIGURED" || error.status === 503) {
      return "Genie's AI model isn't configured on the backend yet. Add GEMINI_API_KEY in backend/.env and restart.";
    }
    if (error.status === 429 || /rate limit|RESOURCE_EXHAUSTED/i.test(error.message)) {
      return "Genie is temporarily rate-limited. Wait a few seconds and try again.";
    }
    return error.message;
  }
  if (error instanceof TypeError) {
    return "Cannot reach the Twiggy backend right now. It may be starting up (Render free-tier cold start) or offline.";
  }
  return error instanceof Error ? error.message : "Something went wrong.";
}

interface ApiFetchOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  token?: string | null;
  body?: unknown;
  signal?: AbortSignal;
  skipUnauthorizedRedirect?: boolean;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const response = await fetch(buildApiUrl(path), {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  if (!response.ok) {
    const apiError = await parseErrorResponse(response);
    if (response.status === 401 && options.token && !options.skipUnauthorizedRedirect) {
      notifyUnauthorized();
    }
    throw apiError;
  }

  return (await response.json()) as T;
}
