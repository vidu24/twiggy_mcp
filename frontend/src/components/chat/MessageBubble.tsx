import {
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  PencilLine,
  Plus,
  Smartphone,
  Sparkles,
  Star,
  Truck,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { AddCartResult } from "../../hooks/useCart";
import type {
  OrderStatus,
  PaymentMethod,
  TimelineMessage,
  ToolCallTraceEntry,
} from "../../types";
import { resolveFoodImage } from "../../utils/foodImages";
import { SafeText } from "./SafeText";
import { ToolCallTrace } from "./ToolCallTrace";

interface MessageBubbleProps {
  message: TimelineMessage;
  disabledActions: boolean;
  onQuickConfirm: (text: string, paymentMethod?: PaymentMethod) => void;
  onRequestChange: () => void;
  onOpenOrders?: (orderId?: string) => void;
  onAddDish?: (dishId: string) => Promise<AddCartResult>;
}

interface ExtractedDishCard {
  dishId: string;
  name: string;
  restaurantName: string;
  cuisines: string[];
  rating?: number;
  etaMinutes?: number | null;
  price: number;
  diet: string;
  spiceLevel: string;
  allergens: string[];
  eligible: boolean;
}

function extractRecommendationCards(toolCalls: ToolCallTraceEntry[]): ExtractedDishCard[] {
  const seen = new Set<string>();
  const cards: ExtractedDishCard[] = [];

  for (const call of toolCalls) {
    if (call.status !== "ok" || !call.data) continue;

    if (call.name === "search_restaurants" && Array.isArray(call.data.restaurants)) {
      for (const rawRest of call.data.restaurants as Array<Record<string, unknown>>) {
        if (!Array.isArray(rawRest.matchingDishes)) continue;
        const restaurantName = String(rawRest.name ?? "");
        const cuisines = Array.isArray(rawRest.cuisines)
          ? (rawRest.cuisines as string[])
          : [];
        const rating = typeof rawRest.rating === "number" ? rawRest.rating : undefined;
        const etaMinutes =
          typeof rawRest.etaMinutes === "number" ? rawRest.etaMinutes : null;

        for (const rawDish of rawRest.matchingDishes as Array<Record<string, unknown>>) {
          const dishId = typeof rawDish.dishId === "string" ? rawDish.dishId : "";
          if (!dishId || seen.has(dishId)) continue;
          seen.add(dishId);
          cards.push({
            dishId,
            name: String(rawDish.name ?? dishId),
            restaurantName,
            cuisines,
            rating,
            etaMinutes,
            price: Number(rawDish.price ?? 0),
            diet: String(rawDish.diet ?? ""),
            spiceLevel: String(rawDish.spiceLevel ?? ""),
            allergens: Array.isArray(rawDish.allergens)
              ? (rawDish.allergens as string[])
              : [],
            eligible: rawDish.eligibleForUser !== false,
          });
          if (cards.length >= 3) return cards;
        }
      }
    }

    if (call.name === "get_menu" && Array.isArray(call.data.dishes)) {
      const rest = (call.data.restaurant ?? {}) as Record<string, unknown>;
      const restaurantName = String(rest.name ?? "");
      const cuisines = Array.isArray(rest.cuisines) ? (rest.cuisines as string[]) : [];
      const rating = typeof rest.rating === "number" ? rest.rating : undefined;
      const etaMinutes = typeof rest.etaMinutes === "number" ? rest.etaMinutes : null;

      for (const rawDish of call.data.dishes as Array<Record<string, unknown>>) {
        if (rawDish.eligibleForUser === false || rawDish.isAvailable === false) continue;
        const dishId = typeof rawDish.dishId === "string" ? rawDish.dishId : "";
        if (!dishId || seen.has(dishId)) continue;
        seen.add(dishId);
        cards.push({
          dishId,
          name: String(rawDish.name ?? dishId),
          restaurantName,
          cuisines,
          rating,
          etaMinutes,
          price: Number(rawDish.price ?? 0),
          diet: String(rawDish.diet ?? ""),
          spiceLevel: String(rawDish.spiceLevel ?? ""),
          allergens: Array.isArray(rawDish.allergens)
            ? (rawDish.allergens as string[])
            : [],
          eligible: true,
        });
        if (cards.length >= 3) return cards;
      }
    }
  }

  return cards;
}

const STATUS_META: Record<OrderStatus, { label: string; style: string }> = {
  PLACED: {
    label: "Order Placed",
    style: "border-[#FF5A1F]/40 bg-[#FF5A1F]/15 text-[#FFB23F]",
  },
  ACCEPTED: {
    label: "Confirmed",
    style: "border-[#FFB23F]/40 bg-[#FFB23F]/15 text-[#FFD99A]",
  },
  PREPARING: {
    label: "Chef is cooking",
    style: "border-[#FFB23F]/50 bg-[#3A2630] text-[#FFB23F]",
  },
  OUT_FOR_DELIVERY: {
    label: "On the way",
    style: "border-[#7BE0A0]/40 bg-[#3A2630] text-[#7BE0A0]",
  },
  DELIVERED: {
    label: "Delivered",
    style: "border-[#7BE0A0]/50 bg-[#7BE0A0]/15 text-[#7BE0A0]",
  },
  CANCELLED: {
    label: "Cancelled",
    style: "border-rose-400/40 bg-rose-500/15 text-rose-200",
  },
};

export function MessageBubble({
  message,
  disabledActions,
  onQuickConfirm,
  onRequestChange,
  onOpenOrders,
  onAddDish,
}: MessageBubbleProps) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("UPI");
  const [upiId, setUpiId] = useState("demo@oktwiggy");
  const [addedDishId, setAddedDishId] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);

  const recommendedCards = useMemo(
    () => (message.role === "assistant" ? extractRecommendationCards(message.toolCalls) : []),
    [message.role, message.toolCalls],
  );

  if (message.role === "order_update" && message.orderUpdate) {
    const update = message.orderUpdate;
    const meta = STATUS_META[update.status];
    const isCancelled = update.status === "CANCELLED";
    const isDelivered = update.status === "DELIVERED";

    return (
      <div className="animate-fade-up flex justify-center">
        <div
          className={`flex w-full max-w-xl items-center gap-3 rounded-2xl border px-4 py-3 shadow-lg ${meta.style}`}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1F1218]/70">
            {isCancelled ? (
              <XCircle className="h-4 w-4 text-rose-300" />
            ) : isDelivered ? (
              <CheckCircle2 className="h-4 w-4 text-[#7BE0A0]" />
            ) : (
              <Truck className="h-4 w-4 text-[#FFB23F]" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
              <span>Live Update · {meta.label}</span>
              <span className="font-normal opacity-65">({update.orderId.slice(0, 8)})</span>
            </div>
            <div className="truncate text-xs opacity-85">
              {update.restaurantName} · ₹{update.totalAmount}
              {!isCancelled && !isDelivered ? ` · ETA ${update.etaMinutes} min` : ""}
            </div>
          </div>
          {onOpenOrders && (
            <button
              type="button"
              onClick={() => onOpenOrders(update.orderId)}
              className="shrink-0 rounded-full bg-[#FFF4E6] px-3.5 py-1.5 text-[11px] font-bold text-[#1F1218] transition hover:bg-[#FFB23F]"
            >
              Track
            </button>
          )}
        </div>
      </div>
    );
  }

  if (message.role === "user") {
    return (
      <div className="animate-fade-up flex justify-end">
        <div className="max-w-[85%] rounded-3xl rounded-br-md bg-[#FF5A1F] px-4 py-3 text-sm font-semibold text-[#1F1218] shadow-lg shadow-[#FF5A1F]/15 sm:max-w-[72%]">
          <p className="whitespace-pre-wrap break-words leading-relaxed">{message.content}</p>
        </div>
      </div>
    );
  }

  const preview = message.previewMeta;
  const isHighValue = Boolean(preview && preview.requiresHighValueConfirm);

  const handleCardAdd = async (dishId: string) => {
    if (!onAddDish) return;
    setAddError(null);
    const res = await onAddDish(dishId);
    if (res.ok) {
      setAddedDishId(dishId);
      setTimeout(() => setAddedDishId((curr) => (curr === dishId ? null : curr)), 2000);
    } else if (res.message) {
      setAddError(res.message);
    }
  };

  return (
    <div className="animate-fade-up flex items-start gap-3">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#3A2630] text-[#FFB23F] ring-1 ring-[#FFB23F]/30">
        <Sparkles className="h-4 w-4" />
      </div>

      <div className="min-w-0 max-w-[92%] flex-1 sm:max-w-[84%]">
        <ToolCallTrace toolCalls={message.toolCalls} variant="dark" />

        {(message.content || message.isStreaming) && (
          <div
            className={`rounded-3xl rounded-tl-md border px-4 py-3 text-sm ${
              message.isError
                ? "border-rose-400/40 bg-rose-500/15 text-rose-100"
                : "border-[#3A2630] bg-[#281820]/90 text-[#FFF4E6]/95"
            }`}
          >
            {message.content ? (
              <SafeText text={message.content} variant="dark" />
            ) : (
              <div className="flex items-center gap-2 text-xs text-[#FFF4E6]/60">
                <Clock className="h-3.5 w-3.5 animate-pulse text-[#FFB23F]" />
                <span>Waiting for Genie...</span>
              </div>
            )}
            {message.isStreaming && message.content && (
              <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-xs bg-[#FF5A1F] align-middle" />
            )}
          </div>
        )}

        {/* Live Food Recommendation Cards pulled directly from MCP tool output (PDF Page 4) */}
        {recommendedCards.length > 0 && !message.isStreaming && !preview && (
          <div className="mt-2.5 space-y-2">
            {recommendedCards.map((card) => (
              <div
                key={card.dishId}
                className="group flex items-center gap-3 rounded-2xl border border-[#4A313E] bg-[#281820] p-2.5 transition hover:border-[#FFB23F]/50 hover:bg-[#3A2630]"
              >
                <img
                  src={resolveFoodImage(card.name, card.cuisines)}
                  alt={card.name}
                  className="h-16 w-16 shrink-0 rounded-xl object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-[#FFF4E6]">{card.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-[#FFF4E6]/60">
                    <span className="truncate">{card.restaurantName}</span>
                    {card.rating !== undefined && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-0.5 text-[#FFB23F]">
                          <Star className="h-2.5 w-2.5 fill-[#FFB23F]" />
                          {card.rating.toFixed(1)}
                        </span>
                      </>
                    )}
                    {card.etaMinutes !== null && card.etaMinutes !== undefined && (
                      <>
                        <span>·</span>
                        <span>{card.etaMinutes}m</span>
                      </>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <span className="rounded-full bg-[#7BE0A0]/20 px-2 py-0.5 text-[10px] font-bold capitalize text-[#7BE0A0]">
                      {card.allergens.length === 0 ? "Allergen-free" : card.diet}
                    </span>
                    {card.spiceLevel && (
                      <span className="rounded-full bg-[#3A2630] px-2 py-0.5 text-[10px] font-semibold capitalize text-[#FFB23F]">
                        {card.spiceLevel.replace("_", " ")}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <span className="font-display text-lg text-[#FFB23F] tabular-nums">
                    ₹{card.price}
                  </span>
                  {onAddDish && card.eligible && (
                    <button
                      type="button"
                      disabled={disabledActions}
                      onClick={() => void handleCardAdd(card.dishId)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#FF5A1F] px-2.5 py-1 text-[10px] font-bold text-[#1F1218] transition hover:bg-[#ff6d38] disabled:opacity-50"
                    >
                      {addedDishId === card.dishId ? (
                        <>
                          <Check className="h-3 w-3" />
                          Added
                        </>
                      ) : (
                        <>
                          <Plus className="h-3 w-3" />
                          Add
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {addError && (
              <div className="rounded-xl bg-rose-500/15 px-3 py-1.5 text-[11px] text-rose-200 ring-1 ring-rose-400/30">
                {addError}
              </div>
            )}
          </div>
        )}

        {/* Simulated Checkout Card (Stage 6.5 Point 6 preserved!) */}
        {preview && !message.isStreaming && (
          <div className="mt-2.5 rounded-3xl border border-[#4A313E] bg-[#281820] p-4 shadow-xl shadow-black/25">
            {isHighValue && (
              <div className="mb-3 flex items-center gap-2 rounded-2xl border border-[#FFB23F]/50 bg-[#FFB23F]/15 px-3 py-2 text-xs font-medium text-[#FFD99A]">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#FFB23F]" />
                <span>
                  High-value order: <strong>₹{preview.totalAmount}</strong> (over ₹2,000) —
                  explicit confirmation required.
                </span>
              </div>
            )}

            <div className="mb-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#FFB23F]">
                  Payment Method
                </span>
                <span className="text-[10px] text-[#FFF4E6]/45">
                  Simulated demo payment — no real charge
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "UPI", label: "UPI (Demo)", icon: Smartphone },
                    { id: "CARD", label: "Card (Demo)", icon: CreditCard },
                    { id: "COD", label: "Cash on Delivery", icon: Banknote },
                  ] as const
                ).map((option) => {
                  const Icon = option.icon;
                  const active = paymentMethod === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPaymentMethod(option.id)}
                      className={`inline-flex items-center justify-center gap-1 rounded-full border px-2 py-2 text-[11px] font-semibold transition ${
                        active
                          ? "border-[#FF5A1F] bg-[#FF5A1F]/20 text-[#FFF4E6]"
                          : "border-[#4A313E] bg-[#1F1218]/60 text-[#FFF4E6]/65 hover:border-[#FFB23F]/40 hover:text-[#FFF4E6]"
                      }`}
                    >
                      <Icon className="h-3 w-3 shrink-0" />
                      <span className="truncate">{option.label}</span>
                    </button>
                  );
                })}
              </div>

              {paymentMethod === "UPI" && (
                <div className="mt-2.5">
                  <input
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="demo@oktwiggy"
                    aria-label="Mock UPI ID"
                    className="w-full rounded-full border border-[#4A313E] bg-[#1F1218] px-3.5 py-2 text-xs text-[#FFF4E6] placeholder:text-[#FFF4E6]/35 focus:border-[#FF5A1F] focus:outline-none"
                  />
                </div>
              )}

              {paymentMethod === "CARD" && (
                <div className="mt-2.5 flex items-center justify-between rounded-full border border-[#4A313E] bg-[#1F1218] px-4 py-2 text-xs text-[#FFF4E6]/75">
                  <span className="font-mono font-semibold text-[#FFF4E6]">
                    •••• •••• •••• 4242
                  </span>
                  <span className="text-[10px] text-[#FFB23F]">Demo card</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={disabledActions}
                onClick={() =>
                  onQuickConfirm(`Yes, place my order via ${paymentMethod}`, paymentMethod)
                }
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  isHighValue
                    ? "bg-[#FFB23F] text-[#1F1218] hover:bg-[#ffc161]"
                    : "bg-[#FF5A1F] text-[#1F1218] shadow-lg shadow-[#FF5A1F]/25 hover:bg-[#ff6d38]"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {paymentMethod === "COD"
                  ? "Place Order (COD)"
                  : `Pay ₹${preview.totalAmount} & Place Order`}
              </button>
              <button
                type="button"
                disabled={disabledActions}
                onClick={onRequestChange}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#4A313E] bg-[#3A2630] px-4 py-2.5 text-xs font-semibold text-[#FFF4E6] transition hover:bg-[#4A313E] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <PencilLine className="h-3.5 w-3.5" />
                Change
              </button>
            </div>
          </div>
        )}

        {message.usage && !message.isStreaming && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 px-1 text-[10px] text-[#FFF4E6]/35">
            <span>{message.usage.model}</span>
            <span>·</span>
            <span>{message.usage.totalTokens.toLocaleString()} tok</span>
            <span>·</span>
            <span>{(message.usage.latencyMs / 1000).toFixed(1)}s</span>
          </div>
        )}
      </div>
    </div>
  );
}
