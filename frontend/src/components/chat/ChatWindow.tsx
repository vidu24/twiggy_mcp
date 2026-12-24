import {
  AlertCircle,
  History,
  Send,
  Square,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AddCartResult } from "../../hooks/useCart";
import type {
  PaymentMethod,
  PreferenceMemory,
  SafeUser,
  TimelineMessage,
} from "../../types";
import { GenieEmblem } from "../layout/GenieEmblem";
import { MessageBubble } from "./MessageBubble";

interface ChatWindowProps {
  user: SafeUser;
  memory: PreferenceMemory | null;
  messages: TimelineMessage[];
  streaming: boolean;
  liveStatusText: string | null;
  error: string | null;
  onDismissError: () => void;
  onSendMessage: (text: string, options?: { paymentMethod?: PaymentMethod }) => void;
  onStopStreaming: () => void;
  onOpenOrders?: (orderId?: string) => void;
  onAddDish?: (dishId: string) => Promise<AddCartResult>;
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
    `Something filling under ₹${Math.min(user.budget, 400)}`,
    "Track my latest order",
  ];
}

const FOLLOW_UP_CHIPS = [
  "Cheaper options",
  "Less spicy",
  "Add dessert",
  "Track my order",
] as const;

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
  onAddDish,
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
    <div className="flex h-full min-h-0 flex-col bg-[#1F1218] text-[#FFF4E6]">
      {/* Subtle Genie Context Bar (PDF Page 4) */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#3A2630] bg-[#1F1218]/90 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#3A2630] to-[#281820] ring-1 ring-[#FFB23F]/45">
            <GenieEmblem className="h-6 w-6" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-lg text-[#FFF4E6]">Genie</div>
            <div className="text-[11px] text-[#FFF4E6]/55">
              Knows you: {user.diet} · ₹{user.budget}
              {user.allergens.length > 0 ? ` · No ${user.allergens.join(", ")}` : ""}
            </div>
          </div>
        </div>

        <span className="hidden rounded-full bg-[#3A2630] px-3 py-1 text-[11px] font-bold capitalize text-[#7BE0A0] ring-1 ring-[#7BE0A0]/30 sm:inline-flex">
          Diet: {user.diet}
        </span>
      </div>

      {/* Chat Thread */}
      <div className="scroll-pane flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-2">
          {messages.length === 0 ? (
            <div className="animate-fade-up py-6 sm:py-10">
              <div className="mb-7 flex flex-col items-center text-center">
                <div className="animate-float mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-[#3A2630] to-[#281820] shadow-2xl shadow-[#FF5A1F]/25 ring-2 ring-[#FFB23F]/50">
                  <GenieEmblem className="h-14 w-14" />
                </div>
                <h1 className="font-display text-3xl text-[#FFF4E6] sm:text-4xl">
                  What are you craving, {user.name.split(" ")[0]}?
                </h1>
                <p className="mt-2 max-w-md text-sm text-[#FFF4E6]/60">
                  Every search, diet check, allergen guard, and order confirmation runs live over{" "}
                  <code className="rounded bg-[#3A2630] px-1.5 py-0.5 font-mono text-xs text-[#FFB23F]">
                    /mcp
                  </code>
                  .
                </p>
              </div>

              {memory && memory.totalOrders > 0 && memory.usualSuggestionText && (
                <div className="mb-5 rounded-3xl border border-[#FFB23F]/30 bg-gradient-to-br from-[#3A2630] to-[#281820] p-5 shadow-xl">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#FFB23F]">
                        <History className="h-3.5 w-3.5" />
                        <span>Order again · Safe favorite</span>
                      </div>
                      <p className="font-display mt-1 text-xl text-[#FFF4E6]">
                        {memory.usualSuggestionText}
                      </p>
                      {memory.favoriteDishes.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {memory.favoriteDishes.slice(0, 3).map((dish) => (
                            <span
                              key={dish.dishId}
                              className="rounded-full bg-[#1F1218]/75 px-3 py-0.5 text-[11px] font-medium text-[#FFF4E6]/85 ring-1 ring-white/10"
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
                      className="shrink-0 self-start rounded-full bg-[#FF5A1F] px-4 py-2 text-xs font-bold text-[#1F1218] shadow-md transition hover:bg-[#ff6d38] disabled:opacity-50 sm:self-center"
                    >
                      Order usual
                    </button>
                  </div>
                </div>
              )}

              <div className="grid gap-2.5 sm:grid-cols-2">
                {starters.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={streaming}
                    onClick={() => onSendMessage(prompt)}
                    className="rounded-2xl border border-[#4A313E] bg-[#281820] px-4 py-3.5 text-left text-xs font-medium leading-relaxed text-[#FFF4E6]/85 transition hover:border-[#FFB23F]/60 hover:bg-[#3A2630] hover:text-[#FFF4E6] disabled:opacity-50"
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
                onQuickConfirm={(text, paymentMethod) =>
                  onSendMessage(text, paymentMethod ? { paymentMethod } : undefined)
                }
                onRequestChange={() => {
                  inputRef.current?.focus();
                  setDraft("Wait, I'd like to change something: ");
                }}
                onOpenOrders={onOpenOrders}
                onAddDish={onAddDish}
              />
            ))
          )}

          {streaming && liveStatusText && (
            <div className="flex items-center gap-2 pl-11 text-xs font-medium text-[#FFB23F]/85">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#FF5A1F]" />
              <span>{liveStatusText}</span>
            </div>
          )}

          <div ref={endRef} />
        </div>
      </div>

      {/* Error Bar */}
      {error && (
        <div className="border-t border-rose-400/30 bg-rose-500/15 px-4 py-2.5">
          <div className="mx-auto flex max-w-3xl items-center gap-2 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" />
            <span className="flex-1">{error}</span>
            <button
              type="button"
              onClick={onDismissError}
              className="rounded-full p-0.5 hover:bg-white/10"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Quick Follow-Up Chips (PDF Page 4) + Pill Composer */}
      <div className="border-t border-[#3A2630] bg-[#1A0F14] px-4 pb-20 pt-2.5 sm:px-6 md:pb-3.5">
        <div className="mx-auto max-w-3xl">
          {messages.length > 0 && !streaming && (
            <div className="no-scrollbar mb-2.5 flex gap-2 overflow-x-auto pb-0.5">
              {FOLLOW_UP_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => onSendMessage(chip)}
                  className="shrink-0 rounded-full border border-[#4A313E] bg-[#281820] px-3.5 py-1.5 text-[11px] font-semibold text-[#FFF4E6]/80 transition hover:border-[#FFB23F]/60 hover:bg-[#3A2630] hover:text-[#FFF4E6]"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 rounded-full border border-[#4A313E] bg-[#281820] p-1.5 pl-4 transition focus-within:border-[#FF5A1F] focus-within:ring-2 focus-within:ring-[#FF5A1F]/25"
          >
            <textarea
              ref={inputRef}
              rows={1}
              value={draft}
              disabled={streaming}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={streaming ? "Genie is working..." : "Ask Genie anything..."}
              className="max-h-24 flex-1 resize-none bg-transparent py-1.5 text-sm text-[#FFF4E6] placeholder:text-[#FFF4E6]/40 focus:outline-none disabled:opacity-60"
            />

            {streaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#3A2630] px-4 text-xs font-bold text-[#FFF4E6] transition hover:bg-[#4A313E]"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim()}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#FF5A1F] px-5 text-xs font-bold text-[#1F1218] shadow-md shadow-[#FF5A1F]/25 transition hover:bg-[#ff6d38] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                Send
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
