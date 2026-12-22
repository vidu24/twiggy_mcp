import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  PencilLine,
  Sparkles,
  Truck,
  XCircle,
} from "lucide-react";
import type { OrderStatus, TimelineMessage } from "../../types";
import { SafeText } from "./SafeText";
import { ToolCallTrace } from "./ToolCallTrace";

interface MessageBubbleProps {
  message: TimelineMessage;
  disabledActions: boolean;
  onQuickConfirm: (text: string) => void;
  onRequestChange: () => void;
  onOpenOrders?: (orderId?: string) => void;
}

const STATUS_META: Record<
  OrderStatus,
  { label: string; badge: string; bar: string }
> = {
  PLACED: {
    label: "Order Placed",
    badge: "bg-orange-100 text-orange-800 border-orange-200",
    bar: "bg-orange-500",
  },
  ACCEPTED: {
    label: "Accepted by Kitchen",
    badge: "bg-amber-100 text-amber-800 border-amber-200",
    bar: "bg-amber-500",
  },
  PREPARING: {
    label: "Preparing",
    badge: "bg-sky-100 text-sky-800 border-sky-200",
    bar: "bg-sky-500",
  },
  OUT_FOR_DELIVERY: {
    label: "Out for Delivery",
    badge: "bg-indigo-100 text-indigo-800 border-indigo-200",
    bar: "bg-indigo-500",
  },
  DELIVERED: {
    label: "Delivered",
    badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
    bar: "bg-emerald-600",
  },
  CANCELLED: {
    label: "Cancelled",
    badge: "bg-rose-100 text-rose-800 border-rose-200",
    bar: "bg-rose-500",
  },
};

export function MessageBubble({
  message,
  disabledActions,
  onQuickConfirm,
  onRequestChange,
  onOpenOrders,
}: MessageBubbleProps) {
  if (message.role === "order_update" && message.orderUpdate) {
    const update = message.orderUpdate;
    const meta = STATUS_META[update.status];
    const isCancelled = update.status === "CANCELLED";
    const isDelivered = update.status === "DELIVERED";

    return (
      <div className="flex justify-center">
        <div
          className={`flex w-full max-w-xl items-center gap-3 rounded-xl border px-3.5 py-2.5 shadow-sm ${meta.badge}`}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/80">
            {isCancelled ? (
              <XCircle className="h-4 w-4 text-rose-600" />
            ) : isDelivered ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <Truck className="h-4 w-4 text-stone-800" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
              <span>Live Update · {meta.label}</span>
              <span className="font-normal opacity-75">
                ({update.orderId.slice(0, 8)})
              </span>
            </div>
            <div className="truncate text-xs opacity-90">
              {update.restaurantName} · ₹{update.totalAmount}
              {!isCancelled && !isDelivered ? ` · ETA ${update.etaMinutes} min` : ""}
            </div>
          </div>
          {onOpenOrders && (
            <button
              type="button"
              onClick={() => onOpenOrders(update.orderId)}
              className="shrink-0 rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-stone-800 shadow-xs transition hover:bg-white"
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
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-orange-600 px-4 py-2.5 text-sm text-white shadow-sm sm:max-w-[75%]">
          <p className="whitespace-pre-wrap break-words leading-relaxed">{message.content}</p>
        </div>
      </div>
    );
  }

  const preview = message.previewMeta;
  const isHighValue = Boolean(preview && preview.requiresHighValueConfirm);

  return (
    <div className="flex items-start gap-2.5">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-700 ring-1 ring-orange-200">
        <Sparkles className="h-4 w-4" />
      </div>

      <div className="min-w-0 max-w-[90%] flex-1 sm:max-w-[82%]">
        <ToolCallTrace toolCalls={message.toolCalls} />

        {(message.content || message.isStreaming) && (
          <div
            className={`rounded-2xl rounded-tl-sm border px-4 py-3 text-sm shadow-sm ${
              message.isError
                ? "border-rose-200 bg-rose-50 text-rose-900"
                : "border-stone-200 bg-white text-stone-800"
            }`}
          >
            {message.content ? (
              <SafeText text={message.content} />
            ) : (
              <div className="flex items-center gap-2 text-xs text-stone-500">
                <Clock className="h-3.5 w-3.5 animate-pulse" />
                <span>Waiting for Genie...</span>
              </div>
            )}
            {message.isStreaming && message.content && (
              <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-xs bg-orange-500 align-middle" />
            )}
          </div>
        )}

        {preview && !message.isStreaming && (
          <div className="mt-2 rounded-xl border border-stone-200 bg-white p-2.5 shadow-xs">
            {isHighValue && (
              <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  High-value order: <strong>₹{preview.totalAmount}</strong> (over ₹2,000) — explicit confirmation required.
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={disabledActions}
                onClick={() => onQuickConfirm("Yes, please place the order")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  isHighValue
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {isHighValue
                  ? `Confirm ₹${preview.totalAmount} order`
                  : "Yes, place order"}
              </button>
              <button
                type="button"
                disabled={disabledActions}
                onClick={onRequestChange}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <PencilLine className="h-3.5 w-3.5" />
                Make a change
              </button>
            </div>
          </div>
        )}

        {message.usage && !message.isStreaming && (
          <div className="mt-1 flex flex-wrap items-center gap-2 px-1 text-[10px] text-stone-400">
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
