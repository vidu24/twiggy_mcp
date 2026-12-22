import {
  AlertCircle,
  History,
  Send,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PreferenceMemory, SafeUser, TimelineMessage } from "../../types";
import { MessageBubble } from "./MessageBubble";

interface ChatWindowProps {
  user: SafeUser;
  memory: PreferenceMemory | null;
  messages: TimelineMessage[];
  streaming: boolean;
  liveStatusText: string | null;
  error: string | null;
  onDismissError: () => void;
  onSendMessage: (text: string) => void;
  onStopStreaming: () => void;
  onOpenOrders?: (orderId?: string) => void;
}

function buildStarterPrompts(user: SafeUser): string[] {
  const allergyText =
    user.allergens.length > 0 ? `, no ${user.allergens.join(" or ")}` : "";
  const dietLabel =
    user.diet === "veg"
      ? "vegetarian"
      : user.diet === "jain"
        ? "Jain"
        : user.diet === "eggetarian"
          ? "eggetarian"
          : "non-veg";

  return [
    `Order something spicy under ₹300 that arrives in 30 minutes${allergyText}, I'm ${dietLabel}`,
    "I'm hungry",
    `Kuch tasty ${user.diet === "nonveg" ? "biryani" : "veg"} under ₹350 order karo`,
    "Track my latest order",
  ];
}

export function ChatWindow({
  user,
  memory,
  messages,
  streaming,
  liveStatusText,
  error,
  onDismissError,
  onSendMessage,
  onStopStreaming,
  onOpenOrders,
}: ChatWindowProps) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, liveStatusText]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || streaming) return;
    setDraft("");
    onSendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const starters = buildStarterPrompts(user);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#FAFAF9]">
      <div className="scroll-pane flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
          {messages.length === 0 ? (
            <div className="py-6 sm:py-10">
              <div className="mb-6 flex flex-col items-center text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-100 text-orange-600 ring-1 ring-orange-200">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h1 className="text-xl font-bold tracking-tight text-stone-900 sm:text-2xl">
                  What are you craving, {user.name.split(" ")[0]}?
                </h1>
                <p className="mt-1 max-w-md text-sm text-stone-500">
                  Genie orders through <code className="rounded bg-stone-200/70 px-1 font-mono text-xs">/mcp</code> with live diet, allergen, closed-restaurant, and confirmation guardrails.
                </p>
              </div>

              {memory && memory.totalOrders > 0 && memory.usualSuggestionText && (
                <div className="mb-5 rounded-2xl border border-orange-200 bg-gradient-to-br from-orange-50 to-amber-50/70 p-4 shadow-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-orange-800">
                        <History className="h-3.5 w-3.5" />
                        <span>Order Again? · Safe Favorites</span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-stone-900">
                        {memory.usualSuggestionText}
                      </p>
                      {memory.favoriteDishes.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {memory.favoriteDishes.slice(0, 3).map((dish) => (
                            <span
                              key={dish.dishId}
                              className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-stone-700 ring-1 ring-orange-200/80"
                            >
                              {dish.dishName} · ₹{dish.price}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={streaming}
                      onClick={() => onSendMessage(memory.usualSuggestionText!)}
                      className="shrink-0 rounded-xl bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-50"
                    >
                      Order usual
                    </button>
                  </div>
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                {starters.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={streaming}
                    onClick={() => onSendMessage(prompt)}
                    className="rounded-xl border border-stone-200 bg-white px-3.5 py-3 text-left text-xs font-medium text-stone-700 shadow-xs transition hover:border-orange-300 hover:bg-orange-50/40 disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                disabledActions={streaming}
                onQuickConfirm={(text) => onSendMessage(text)}
                onRequestChange={() => {
                  inputRef.current?.focus();
                  setDraft("Wait, I'd like to change something: ");
                }}
                onOpenOrders={onOpenOrders}
              />
            ))
          )}

          {streaming && liveStatusText && (
            <div className="flex items-center gap-2 pl-10 text-xs font-medium text-stone-500">
              <span className="h-2 w-2 animate-pulse rounded-full bg-orange-500" />
              <span>{liveStatusText}</span>
            </div>
          )}

          <div ref={endRef} />
        </div>
      </div>

      {error && (
        <div className="border-t border-rose-200 bg-rose-50 px-4 py-2">
          <div className="mx-auto flex max-w-3xl items-center gap-2 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <button
              type="button"
              onClick={onDismissError}
              className="rounded p-0.5 hover:bg-rose-100"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="border-t border-stone-200 bg-white px-4 py-3 sm:px-6"
      >
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            disabled={streaming}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              streaming
                ? "Genie is working..."
                : "Ask Genie to find food, edit cart, preview, or track orders..."
            }
            className="max-h-32 min-h-[42px] flex-1 resize-none rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100 disabled:opacity-60"
          />

          {streaming ? (
            <button
              type="button"
              onClick={onStopStreaming}
              className="inline-flex h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-stone-800 px-3.5 text-xs font-semibold text-white transition hover:bg-stone-900"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              className="inline-flex h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-orange-600 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
