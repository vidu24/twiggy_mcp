import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, friendlyErrorMessage } from "../services/api";
import { streamSse } from "../services/sse";
import type {
  CartState,
  ChatSessionDetail,
  ChatSessionSummary,
  ChatUsage,
  OrderUpdateEvent,
  PaymentMethod,
  PersistedChatMessage,
  PreferenceMemory,
  TimelineMessage,
  ToolCallTraceEntry,
} from "../types";

interface UseChatStreamOptions {
  token: string | null;
  onCartUpdated: (cart: CartState) => void;
  onOrderPlaced: () => void;
}

function makeTempId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toTimelineMessage(
  msg: PersistedChatMessage,
  pendingPreview: TimelineMessage["previewMeta"] = null,
): TimelineMessage {
  const toolCalls: ToolCallTraceEntry[] = (msg.toolCallsJson ?? []).map((call) => ({
    id: call.id,
    name: call.name,
    args: call.args,
    status: call.ok ? "ok" : "error",
    ok: call.ok,
    durationMs: call.durationMs,
    summary: call.summary,
    data: call.data,
  }));

  return {
    id: msg.id,
    role: msg.role,
    content: msg.content,
    toolCalls,
    usage: msg.usageJson,
    createdAt: msg.createdAt,
    previewMeta: pendingPreview,
  };
}

export function useChatStream({ token, onCartUpdated, onOrderPlaced }: UseChatStreamOptions) {
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TimelineMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [liveStatusText, setLiveStatusText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [memory, setMemory] = useState<PreferenceMemory | null>(null);
  const [memoryLoading, setMemoryLoading] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const seenOrderUpdatesRef = useRef<Set<string>>(new Set());
  const tokenRef = useRef<string | null>(token);
  tokenRef.current = token;
  const onCartUpdatedRef = useRef(onCartUpdated);
  onCartUpdatedRef.current = onCartUpdated;
  const onOrderPlacedRef = useRef(onOrderPlaced);
  onOrderPlacedRef.current = onOrderPlaced;

  const refreshSessions = useCallback(async () => {
    const reqToken = token;
    if (!reqToken) {
      setSessions([]);
      return;
    }
    setSessionsLoading(true);
    try {
      const res = await apiFetch<{ sessions: ChatSessionSummary[] }>("/api/chat/sessions", {
        token: reqToken,
      });
      if (tokenRef.current !== reqToken) return;
      setSessions(res.sessions);
    } catch (err) {
      if (tokenRef.current !== reqToken) return;
      setError(friendlyErrorMessage(err));
    } finally {
      if (tokenRef.current === reqToken) {
        setSessionsLoading(false);
      }
    }
  }, [token]);

  const refreshMemory = useCallback(async () => {
    const reqToken = token;
    if (!reqToken) {
      setMemory(null);
      return;
    }
    setMemoryLoading(true);
    try {
      const res = await apiFetch<{ memory: PreferenceMemory }>("/api/profile/memory", {
        token: reqToken,
      });
      if (tokenRef.current !== reqToken) return;
      setMemory(res.memory);
    } catch {
      // Memory card is optional; fail softly without blocking chat.
    } finally {
      if (tokenRef.current === reqToken) {
        setMemoryLoading(false);
      }
    }
  }, [token]);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    seenOrderUpdatesRef.current.clear();
    setSessions([]);
    setActiveSessionId(null);
    setMessages([]);
    setStreaming(false);
    setLiveStatusText(null);
    setError(null);
    setMemory(null);
    if (!token) {
      return;
    }
    void refreshSessions();
    void refreshMemory();
  }, [token, refreshSessions, refreshMemory]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setLiveStatusText(null);
    setMessages((prev) =>
      prev.map((m) =>
        m.isStreaming
          ? {
              ...m,
              isStreaming: false,
              toolCalls: m.toolCalls.map((tc) =>
                tc.status === "running"
                  ? { ...tc, status: "error", ok: false, summary: "Stopped" }
                  : tc,
              ),
            }
          : m,
      ),
    );
  }, []);

  const startNewChat = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    seenOrderUpdatesRef.current.clear();
    setActiveSessionId(null);
    setMessages([]);
    setStreaming(false);
    setLiveStatusText(null);
    setError(null);
    void refreshMemory();
  }, [refreshMemory]);

  const loadSession = useCallback(
    async (sessionId: string) => {
      if (!token) return;
      abortRef.current?.abort();
      abortRef.current = null;
      seenOrderUpdatesRef.current.clear();
      setStreaming(false);
      setLiveStatusText(null);
      setError(null);

      const reqToken = token;
      try {
        const res = await apiFetch<{
          session: ChatSessionDetail;
          messages: PersistedChatMessage[];
        }>(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, { token: reqToken });
        if (tokenRef.current !== reqToken) return;

        setActiveSessionId(res.session.id);

        const lastAssistantIdx = (() => {
          for (let i = res.messages.length - 1; i >= 0; i -= 1) {
            if (res.messages[i]?.role === "assistant") return i;
          }
          return -1;
        })();

        const pendingPreview =
          res.session.pendingConfirmationId && res.session.pendingTotalAmount !== null
            ? {
                confirmationId: res.session.pendingConfirmationId,
                totalAmount: res.session.pendingTotalAmount,
                requiresHighValueConfirm: res.session.pendingTotalAmount > 2000,
              }
            : null;

        setMessages(
          res.messages.map((msg, idx) =>
            toTimelineMessage(msg, idx === lastAssistantIdx ? pendingPreview : null),
          ),
        );
      } catch (err) {
        setError(friendlyErrorMessage(err));
      }
    },
    [token],
  );

  const deleteSession = useCallback(
    async (sessionId: string) => {
      if (!token) return;
      try {
        await apiFetch<{ deleted: boolean }>(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, {
          method: "DELETE",
          token,
        });
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
        if (activeSessionId === sessionId) {
          startNewChat();
        }
      } catch (err) {
        setError(friendlyErrorMessage(err));
      }
    },
    [token, activeSessionId, startNewChat],
  );

  const appendOrderUpdateCard = useCallback((event: OrderUpdateEvent) => {
    const key = `${event.orderId}:${event.status}`;
    if (seenOrderUpdatesRef.current.has(key)) {
      return;
    }
    seenOrderUpdatesRef.current.add(key);

    setMessages((prev) => [
      ...prev,
      {
        id: makeTempId("ord-upd"),
        role: "order_update",
        content: `Order from ${event.restaurantName} is now ${event.status.replace(/_/g, " ")}`,
        toolCalls: [],
        createdAt: event.timestamp,
        orderUpdate: event,
      },
    ]);
  }, []);

  const sendMessage = useCallback(
    async (rawText: string, options?: { paymentMethod?: PaymentMethod }) => {
      const text = rawText.trim();
      if (!token || !text || streaming) return;

      setError(null);
      setStreaming(true);
      setLiveStatusText("Thinking...");

      const userMsgId = makeTempId("user");
      const assistantMsgId = makeTempId("asst");
      const nowIso = new Date().toISOString();

      // Clear quick-reply preview buttons on older messages while keeping history clean
      setMessages((prev) => [
        ...prev.map((m) => (m.previewMeta ? { ...m, previewMeta: null } : m)),
        {
          id: userMsgId,
          role: "user",
          content: text,
          toolCalls: [],
          createdAt: nowIso,
        },
        {
          id: assistantMsgId,
          role: "assistant",
          content: "",
          toolCalls: [],
          createdAt: nowIso,
          isStreaming: true,
        },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;

      let pendingPreviewInTurn: TimelineMessage["previewMeta"] = null;
      let orderPlacedInTurn = false;
      let cartMutatedAfterPreview = false;

      try {
        await streamSse({
          path: "/api/chat",
          method: "POST",
          token,
          body: {
            message: text,
            ...(activeSessionId ? { sessionId: activeSessionId } : {}),
            ...(options?.paymentMethod ? { paymentMethod: options.paymentMethod } : {}),
          },
          signal: controller.signal,
          onEvent: (frame) => {
            let data: Record<string, unknown>;
            try {
              data = JSON.parse(frame.data) as Record<string, unknown>;
            } catch {
              return;
            }

            switch (frame.event) {
              case "session": {
                if (typeof data.sessionId === "string") {
                  setActiveSessionId(data.sessionId);
                }
                break;
              }
              case "status": {
                if (typeof data.message === "string") {
                  setLiveStatusText(data.message);
                }
                break;
              }
              case "tool_call": {
                const callId = typeof data.id === "string" ? data.id : makeTempId("tc");
                const name = typeof data.name === "string" ? data.name : "tool";
                const args =
                  data.args && typeof data.args === "object"
                    ? (data.args as Record<string, unknown>)
                    : {};
                setLiveStatusText(`Calling ${name}...`);
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          toolCalls: [
                            ...m.toolCalls,
                            { id: callId, name, args, status: "running" },
                          ],
                        }
                      : m,
                  ),
                );
                break;
              }
              case "tool_result": {
                const callId = typeof data.id === "string" ? data.id : "";
                const name = typeof data.name === "string" ? data.name : "tool";
                const ok = Boolean(data.ok);
                const durationMs =
                  typeof data.durationMs === "number" ? data.durationMs : undefined;
                const summary = typeof data.summary === "string" ? data.summary : undefined;
                const payload =
                  data.data && typeof data.data === "object"
                    ? (data.data as Record<string, unknown>)
                    : {};

                if (name === "preview_order" && ok && typeof payload.confirmationId === "string") {
                  pendingPreviewInTurn = {
                    confirmationId: payload.confirmationId,
                    totalAmount: Number(payload.totalAmount ?? 0),
                    requiresHighValueConfirm: Boolean(payload.requiresHighValueConfirm),
                  };
                  cartMutatedAfterPreview = false;
                }
                if (name === "add_to_cart" && ok && pendingPreviewInTurn) {
                  cartMutatedAfterPreview = true;
                }
                if (name === "place_order" && ok) {
                  orderPlacedInTurn = true;
                  pendingPreviewInTurn = null;
                  onOrderPlacedRef.current();
                  void refreshMemory();
                }

                setMessages((prev) =>
                  prev.map((m) => {
                    if (m.id !== assistantMsgId) return m;
                    const idx = m.toolCalls.findIndex((tc) => tc.id === callId);
                    const updatedEntry: ToolCallTraceEntry = {
                      id: callId || makeTempId("tc"),
                      name,
                      args: idx >= 0 ? m.toolCalls[idx]!.args : {},
                      status: ok ? "ok" : "error",
                      ok,
                      durationMs,
                      summary,
                      data: payload,
                    };
                    if (idx === -1) {
                      return { ...m, toolCalls: [...m.toolCalls, updatedEntry] };
                    }
                    const nextTools = [...m.toolCalls];
                    nextTools[idx] = updatedEntry;
                    return { ...m, toolCalls: nextTools };
                  }),
                );
                break;
              }
              case "cart_updated": {
                onCartUpdatedRef.current(data as unknown as CartState);
                break;
              }
              case "token": {
                if (typeof data.text === "string") {
                  setLiveStatusText(null);
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsgId ? { ...m, content: `${m.content}${data.text}` } : m,
                    ),
                  );
                }
                break;
              }
              case "done": {
                const finalReply = typeof data.reply === "string" ? data.reply : undefined;
                const usage = data.usage as ChatUsage | undefined;
                const showPreviewActions =
                  !orderPlacedInTurn && !cartMutatedAfterPreview ? pendingPreviewInTurn : null;

                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          content: finalReply ?? m.content,
                          usage: usage ?? m.usage,
                          isStreaming: false,
                          previewMeta: showPreviewActions,
                        }
                      : m,
                  ),
                );
                void refreshSessions();
                break;
              }
              case "error": {
                const message =
                  typeof data.message === "string" ? data.message : "Genie encountered an error.";
                setError(message);
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          content: m.content || message,
                          isStreaming: false,
                          isError: true,
                        }
                      : m,
                  ),
                );
                break;
              }
            }
          },
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const message = friendlyErrorMessage(err);
        setError(message);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: message,
                  isStreaming: false,
                  isError: true,
                }
              : m,
          ),
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setStreaming(false);
        setLiveStatusText(null);
      }
    },
    [token, activeSessionId, streaming, refreshSessions, refreshMemory],
  );

  return {
    sessions,
    sessionsLoading,
    activeSessionId,
    messages,
    streaming,
    liveStatusText,
    error,
    memory,
    memoryLoading,
    clearError: () => setError(null),
    refreshSessions,
    refreshMemory,
    startNewChat,
    loadSession,
    deleteSession,
    sendMessage,
    stopStreaming,
    appendOrderUpdateCard,
  };
}
