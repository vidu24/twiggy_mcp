import {
  AlertCircle,
  CheckCircle2,
  FastForward,
  Loader2,
  Package,
  RefreshCw,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useRef } from "react";
import type { Order, OrderStatus } from "../../types";

interface OrderStatusTrackerProps {
  orders: Order[];
  highlightedOrderId?: string | null;
  loading: boolean;
  busyOrderId: string | null;
  error: string | null;
  onDismissError: () => void;
  onRefresh: () => void;
  onAdvance: (orderId: string) => void;
  onCancel: (orderId: string) => void;
}

const STEPS: readonly OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

const STEP_LABELS: Record<OrderStatus, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export function OrderStatusTracker({
  orders,
  highlightedOrderId,
  loading,
  busyOrderId,
  error,
  onDismissError,
  onRefresh,
  onAdvance,
  onCancel,
}: OrderStatusTrackerProps) {
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!highlightedOrderId) return;
    cardRefs.current[highlightedOrderId]?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, [highlightedOrderId, orders]);
  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex items-center justify-between border-b border-stone-200 px-3.5 py-2.5">
        <span className="text-xs font-semibold text-stone-600">
          Live SSE Tracking · {orders.length} order{orders.length === 1 ? "" : "s"}
        </span>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={onDismissError}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="scroll-pane flex-1 overflow-y-auto p-3.5">
        {loading && orders.length === 0 ? (
          <div className="py-10 text-center text-xs text-stone-400">Loading orders...</div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-stone-400">
              <Package className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-stone-700">No orders yet</p>
            <p className="mt-1 max-w-[220px] text-xs text-stone-400">
              Placed orders appear here with live SSE status updates pushed into chat.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => {
              const isCancelled = order.status === "CANCELLED";
              const isDelivered = order.status === "DELIVERED";
              const canCancel = order.status === "PLACED" || order.status === "ACCEPTED";
              const canAdvance = !isCancelled && !isDelivered;
              const currentIdx = STEPS.indexOf(order.status);
              const busy = busyOrderId === order.id;

              return (
                <div
                  key={order.id}
                  ref={(el) => {
                    cardRefs.current[order.id] = el;
                  }}
                  className={`rounded-xl border p-3 transition-shadow ${
                    highlightedOrderId === order.id
                      ? "border-orange-400 bg-orange-50/40 ring-2 ring-orange-300"
                      : "border-stone-200 bg-stone-50/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-stone-900">
                        {order.restaurant.name}
                      </div>
                      <div className="mt-0.5 text-[10px] text-stone-500">
                        #{order.id.slice(0, 8)} · ₹{order.totalAmount}
                        {!isCancelled && !isDelivered ? ` · ETA ${order.etaMinutes}m` : ""}
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        isCancelled
                          ? "bg-rose-100 text-rose-800"
                          : isDelivered
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-orange-100 text-orange-800"
                      }`}
                    >
                      {isCancelled ? (
                        <XCircle className="h-3 w-3" />
                      ) : isDelivered ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-orange-600" />
                      )}
                      {STEP_LABELS[order.status]}
                    </span>
                  </div>

                  {!isCancelled && (
                    <div className="mt-3">
                      <div className="grid grid-cols-5 gap-1">
                        {STEPS.map((step, idx) => {
                          const done = idx <= currentIdx;
                          return (
                            <div key={step} className="space-y-1">
                              <div
                                className={`h-1.5 rounded-full transition-colors ${
                                  done ? "bg-orange-600" : "bg-stone-200"
                                }`}
                              />
                              <div
                                className={`truncate text-center text-[9px] font-medium ${
                                  idx === currentIdx
                                    ? "font-bold text-orange-700"
                                    : done
                                      ? "text-stone-700"
                                      : "text-stone-400"
                                }`}
                              >
                                {STEP_LABELS[step]}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <ul className="mt-2.5 space-y-0.5 border-t border-stone-200/80 pt-2 text-[11px] text-stone-600">
                    {order.items.map((item) => (
                      <li key={item.dishId} className="flex justify-between gap-2">
                        <span className="truncate">
                          {item.quantity}x {item.dishName}
                        </span>
                        <span className="shrink-0 font-medium text-stone-800">
                          ₹{item.lineTotal}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {(canAdvance || canCancel) && (
                    <div className="mt-2.5 flex gap-2">
                      {canAdvance && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onAdvance(order.id)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-stone-800 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-stone-900 disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <FastForward className="h-3 w-3" />
                          )}
                          Advance Step
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onCancel(order.id)}
                          className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                        >
                          Cancel Order
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
