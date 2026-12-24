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
  onSelectOrder?: (orderId: string) => void;
}

const STEPS: readonly OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

const STEP_LABELS: Record<OrderStatus, string> = {
  PLACED: "Order placed",
  ACCEPTED: "Confirmed",
  PREPARING: "Chef is cooking",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

const GENIE_NOTES: Record<OrderStatus, string> = {
  PLACED: "Genie sent your order straight to the kitchen. Waiting for acceptance.",
  ACCEPTED: "Kitchen confirmed! Prep is about to start.",
  PREPARING: "Freshly cooking right now — we'll ping you live as soon as it's packed.",
  OUT_FOR_DELIVERY: "Sealed, packed, and on the move to your doorstep.",
  DELIVERED: "Delivered! Enjoy your meal — rate or reorder anytime from Profile.",
  CANCELLED: "This order was cancelled cleanly. Ready whenever you want to reorder.",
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
  onSelectOrder,
}: OrderStatusTrackerProps) {
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!highlightedOrderId) return;
    cardRefs.current[highlightedOrderId]?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, [highlightedOrderId, orders]);

  const featuredOrder =
    orders.find((o) => o.id === highlightedOrderId) ??
    orders.find((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED") ??
    orders[0] ??
    null;

  const otherOrders = orders.filter((o) => o.id !== featuredOrder?.id);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#1F1218] text-[#FFF4E6]">
      <div className="flex items-center justify-between border-b border-[#3A2630] px-4 py-3">
        <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FFB23F]">
          Live SSE Tracking · {orders.length}
        </span>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-full bg-[#281820] px-3 py-1 text-[11px] font-semibold text-[#FFF4E6]/85 ring-1 ring-[#4A313E] transition hover:bg-[#3A2630] disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="border-b border-rose-400/30 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-300" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={onDismissError} aria-label="Dismiss order error">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="scroll-pane flex-1 overflow-y-auto p-4">
        {loading && orders.length === 0 ? (
          <div className="space-y-3">
            <div className="skeleton-dark h-64 rounded-3xl" />
            <div className="skeleton-dark h-24 rounded-2xl" />
          </div>
        ) : !featuredOrder ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#281820] text-[#FFB23F] ring-1 ring-[#4A313E]">
              <Package className="h-6 w-6" />
            </div>
            <p className="font-display text-2xl text-[#FFF4E6]">No orders yet</p>
            <p className="mt-1 max-w-[230px] text-xs text-[#FFF4E6]/55">
              Placed orders appear here with live SSE status updates pushed straight into Genie.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Hero Live Tracker Card (PDF Page 7) */}
            {(() => {
              const order = featuredOrder;
              const isCancelled = order.status === "CANCELLED";
              const isDelivered = order.status === "DELIVERED";
              const canCancel = order.status === "PLACED" || order.status === "ACCEPTED";
              const canAdvance = !isCancelled && !isDelivered;
              const currentIdx = Math.max(0, STEPS.indexOf(order.status));
              const busy = busyOrderId === order.id;

              return (
                <div
                  ref={(el) => {
                    cardRefs.current[order.id] = el;
                  }}
                  className={`relative overflow-hidden rounded-3xl border p-5 transition-all ${
                    highlightedOrderId === order.id
                      ? "border-[#FF5A1F] bg-[#281820] ring-2 ring-[#FF5A1F]/40"
                      : "border-[#4A313E] bg-[#281820]"
                  }`}
                >
                  <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-[#FF5A1F]/15 blur-2xl" />

                  <div className="relative">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#FFB23F]">
                        ORDER #{order.id.slice(0, 8)} · {isCancelled ? "CLOSED" : isDelivered ? "DONE" : "LIVE"}
                      </span>
                      {order.paymentMethod && (
                        <span
                          title={order.paymentRef ?? "Pay on delivery"}
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            order.paymentStatus === "PAID"
                              ? "bg-[#7BE0A0]/20 text-[#7BE0A0]"
                              : "bg-[#3A2630] text-[#FFF4E6]/80"
                          }`}
                        >
                          {order.paymentMethod} ·{" "}
                          {order.paymentStatus === "PAID" ? "Paid" : "Pending"}
                        </span>
                      )}
                    </div>

                    <h2 className="font-display mt-2 text-3xl leading-[1.08] text-[#FFF4E6]">
                      {isCancelled
                        ? "Order cancelled."
                        : isDelivered
                          ? "Delivered!"
                          : `Arriving in ${order.etaMinutes} minutes.`}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-[#FFF4E6]/65">
                        {order.restaurant.name} · ₹{order.totalAmount}
                      </p>
                      {onSelectOrder && (
                        <button
                          type="button"
                          onClick={() => onSelectOrder(order.id)}
                          className="rounded-full bg-[#3A2630] px-3 py-1 text-[11px] font-semibold text-[#FFB23F] transition hover:bg-[#4A313E]"
                        >
                          View details →
                        </button>
                      )}
                    </div>

                    {/* Route Progress Bar */}
                    {!isCancelled && (
                      <div className="mt-5">
                        <div className="relative flex items-center justify-between">
                          <div className="h-1 flex-1 rounded-full bg-[#3A2630]">
                            <div
                              className="h-1 rounded-full bg-gradient-to-r from-[#FF5A1F] via-[#FFB23F] to-[#7BE0A0] transition-all duration-500"
                              style={{
                                width: `${(currentIdx / (STEPS.length - 1)) * 100}%`,
                              }}
                            />
                          </div>
                        </div>
                        <div className="mt-2 flex justify-between text-[10px] font-semibold text-[#FFF4E6]/60">
                          <span>Kitchen</span>
                          <span className="text-[#FFB23F]">{STEP_LABELS[order.status]}</span>
                          <span className={isDelivered ? "text-[#7BE0A0]" : ""}>You</span>
                        </div>
                      </div>
                    )}

                    {/* Vertical Timeline */}
                    {!isCancelled && (
                      <div className="mt-5 space-y-2.5 border-l border-[#4A313E] pl-4">
                        {STEPS.map((step, idx) => {
                          const done = idx < currentIdx;
                          const active = idx === currentIdx;
                          return (
                            <div key={step} className="relative flex items-center justify-between">
                              <span
                                className={`absolute -left-[21px] h-2.5 w-2.5 rounded-full transition ${
                                  active
                                    ? "scale-125 bg-[#FF5A1F] ring-4 ring-[#FF5A1F]/25"
                                    : done
                                      ? "bg-[#7BE0A0]"
                                      : "bg-[#4A313E]"
                                }`}
                              />
                              <span
                                className={`text-xs ${
                                  active
                                    ? "font-bold text-[#FFF4E6]"
                                    : done
                                      ? "font-medium text-[#FFF4E6]/85"
                                      : "text-[#FFF4E6]/35"
                                }`}
                              >
                                {STEP_LABELS[step]}
                              </span>
                              {active && (
                                <span className="text-[10px] font-semibold text-[#FF5A1F]">
                                  now
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Genie Says Note */}
                    <div className="mt-5 rounded-2xl border border-[#FFB23F]/20 bg-[#3A2630]/55 p-3">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#FFB23F]">
                        Genie says
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#FFF4E6]/85">
                        {GENIE_NOTES[order.status]}
                      </p>
                    </div>

                    {/* Items */}
                    <ul className="mt-4 space-y-1 border-t border-[#3A2630] pt-3 text-xs text-[#FFF4E6]/75">
                      {order.items.map((item) => (
                        <li key={item.dishId} className="flex justify-between gap-2">
                          <span className="truncate">
                            {item.quantity}x {item.dishName}
                          </span>
                          <span className="shrink-0 font-semibold text-[#FFB23F] tabular-nums">
                            ₹{item.lineTotal}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {/* Actions (Advance Demo Step label preserved!) */}
                    {(canAdvance || canCancel) && (
                      <div className="mt-4 flex gap-2">
                        {canAdvance && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onAdvance(order.id)}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#FF5A1F] px-3 py-2 text-xs font-bold text-[#1F1218] transition hover:bg-[#ff6d38] disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <FastForward className="h-3.5 w-3.5" />
                            )}
                            Advance Demo Step
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onCancel(order.id)}
                            className="inline-flex items-center justify-center rounded-full border border-rose-400/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                          >
                            Cancel Order
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Other Orders */}
            {otherOrders.length > 0 && (
              <div className="space-y-2.5">
                <div className="px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#FFF4E6]/45">
                  Earlier orders
                </div>
                {otherOrders.map((order) => {
                  const isCancelled = order.status === "CANCELLED";
                  const isDelivered = order.status === "DELIVERED";
                  const canCancel = order.status === "PLACED" || order.status === "ACCEPTED";
                  const canAdvance = !isCancelled && !isDelivered;
                  const busy = busyOrderId === order.id;

                  return (
                    <div
                      key={order.id}
                      ref={(el) => {
                        cardRefs.current[order.id] = el;
                      }}
                      className={`rounded-2xl border p-3.5 transition ${
                        highlightedOrderId === order.id
                          ? "border-[#FF5A1F] bg-[#3A2630]/80 ring-2 ring-[#FF5A1F]/40"
                          : "border-[#3A2630] bg-[#281820]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectOrder?.(order.id)}
                          className="min-w-0 flex-1 text-left transition hover:opacity-85"
                        >
                          <div className="truncate text-xs font-bold text-[#FFF4E6]">
                            {order.restaurant.name}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#FFF4E6]/55">
                            <span>
                              #{order.id.slice(0, 8)} · ₹{order.totalAmount}
                            </span>
                            {order.paymentMethod && (
                              <span
                                title={order.paymentRef ?? "Pay on delivery"}
                                className={`rounded-full px-1.5 font-semibold ${
                                  order.paymentStatus === "PAID"
                                    ? "bg-[#7BE0A0]/15 text-[#7BE0A0]"
                                    : "bg-[#3A2630] text-[#FFF4E6]/70"
                                }`}
                              >
                                {order.paymentMethod} ·{" "}
                                {order.paymentStatus === "PAID" ? "Paid" : "Pending"}
                              </span>
                            )}
                          </div>
                        </button>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isCancelled
                              ? "bg-rose-500/20 text-rose-200"
                              : isDelivered
                                ? "bg-[#7BE0A0]/20 text-[#7BE0A0]"
                                : "bg-[#FFB23F]/20 text-[#FFB23F]"
                          }`}
                        >
                          {isCancelled ? (
                            <XCircle className="h-3 w-3" />
                          ) : isDelivered ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#FFB23F]" />
                          )}
                          {STEP_LABELS[order.status]}
                        </span>
                      </div>

                      {(canAdvance || canCancel) && (
                        <div className="mt-2.5 flex gap-2">
                          {canAdvance && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onAdvance(order.id)}
                              className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-[#3A2630] px-2.5 py-1.5 text-[11px] font-semibold text-[#FFF4E6] transition hover:bg-[#FF5A1F] hover:text-[#1F1218] disabled:opacity-50"
                            >
                              {busy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <FastForward className="h-3 w-3" />
                              )}
                              Advance Demo Step
                            </button>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onCancel(order.id)}
                              className="rounded-full border border-rose-400/40 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/15 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          )}
                          {onSelectOrder && (
                            <button
                              type="button"
                              onClick={() => onSelectOrder(order.id)}
                              className="rounded-full border border-[#4A313E] px-2.5 py-1.5 text-[11px] font-semibold text-[#FFB23F] hover:bg-[#3A2630]"
                            >
                              Details
                            </button>
                          )}
                        </div>
                      )}
                      {!canAdvance && !canCancel && onSelectOrder && (
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => onSelectOrder(order.id)}
                            className="text-[11px] font-semibold text-[#FFB23F] hover:underline"
                          >
                            View details →
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
