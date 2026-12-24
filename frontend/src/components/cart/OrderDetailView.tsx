import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  Clock,
  CreditCard,
  FastForward,
  Loader2,
  MapPin,
  Receipt,
  ShieldCheck,
  Smartphone,
  X,
  XCircle,
} from "lucide-react";
import type { Order, OrderStatus } from "../../types";
import { resolveFoodImage } from "../../utils/foodImages";

interface OrderDetailViewProps {
  order: Order | null;
  loading: boolean;
  busy: boolean;
  error: string | null;
  onDismissError: () => void;
  onBack: () => void;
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
  PREPARING: "Freshly cooking right now — live updates stream automatically.",
  OUT_FOR_DELIVERY: "Sealed, packed, and on the move to your doorstep.",
  DELIVERED: "Delivered! Payment settled and order complete. Enjoy your meal!",
  CANCELLED: "This order was cancelled cleanly. Payment was not collected.",
};

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function OrderDetailView({
  order,
  loading,
  busy,
  error,
  onDismissError,
  onBack,
  onAdvance,
  onCancel,
}: OrderDetailViewProps) {
  if (loading && !order) {
    return (
      <div className="scroll-pane h-full overflow-y-auto bg-[#1F1218] p-5 sm:p-8">
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="skeleton-dark h-8 w-28 rounded-full" />
          <div className="skeleton-dark h-52 rounded-3xl" />
          <div className="skeleton-dark h-48 rounded-3xl" />
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#1F1218] p-6 text-center text-[#FFF4E6]">
        <AlertCircle className="h-8 w-8 text-[#FFB23F]" />
        <h1 className="font-display mt-3 text-3xl">Order not found</h1>
        <p className="mt-1 text-sm text-[#FFF4E6]/60">
          This order may belong to another account or is no longer available.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#FF5A1F] px-5 py-2.5 text-xs font-bold text-[#1F1218] hover:bg-[#ff6d38]"
        >
          <ArrowLeft className="h-4 w-4" />
          Go back
        </button>
      </div>
    );
  }

  const isCancelled = order.status === "CANCELLED";
  const isDelivered = order.status === "DELIVERED";
  const canCancel = order.status === "PLACED" || order.status === "ACCEPTED";
  const canAdvance = !isCancelled && !isDelivered;
  const currentIdx = Math.max(0, STEPS.indexOf(order.status));
  const PaymentIcon =
    order.paymentMethod === "UPI"
      ? Smartphone
      : order.paymentMethod === "CARD"
        ? CreditCard
        : Banknote;
  const paymentLabel =
    order.paymentMethod === "COD"
      ? "Cash on Delivery"
      : order.paymentMethod === "CARD"
        ? "Card (Demo)"
        : "UPI (Demo)";

  return (
    <div className="scroll-pane h-full overflow-y-auto bg-[#1F1218] text-[#FFF4E6]">
      <div className="animate-fade-up mx-auto max-w-3xl px-4 py-6 pb-28 sm:px-8 sm:py-8 md:pb-14">
        <button
          type="button"
          onClick={onBack}
          className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-[#4A313E] bg-[#281820] px-3.5 py-1.5 text-xs font-semibold text-[#FFF4E6]/85 transition hover:border-[#FFB23F]/50 hover:bg-[#3A2630] hover:text-[#FFF4E6]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl border border-rose-400/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={onDismissError} aria-label="Dismiss error">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Hero Banner */}
        <div className="relative overflow-hidden rounded-3xl border border-[#4A313E] bg-[#281820] shadow-xl">
          <div className="relative h-44 overflow-hidden sm:h-52">
            <img
              src={resolveFoodImage(order.items[0]?.dishName ?? order.restaurant.name)}
              alt={order.restaurant.name}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#281820] via-[#1F1218]/45 to-[#1F1218]/30" />

            <span
              className={`absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold shadow ${
                isCancelled
                  ? "bg-rose-500 text-white"
                  : isDelivered
                    ? "bg-[#7BE0A0] text-[#1F1218]"
                    : "bg-[#FFB23F] text-[#1F1218]"
              }`}
            >
              {isCancelled ? (
                <XCircle className="h-3.5 w-3.5" />
              ) : isDelivered ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Clock className="h-3.5 w-3.5" />
              )}
              {STEP_LABELS[order.status]}
            </span>

            <div className="absolute bottom-4 left-5 right-5">
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFB23F]">
                ORDER #{order.id.slice(0, 8)} · {formatDateTime(order.createdAt)}
              </div>
              <h1 className="font-display mt-1 text-3xl leading-tight text-[#FFF4E6] sm:text-4xl">
                {isCancelled
                  ? "Order cancelled."
                  : isDelivered
                    ? "Order delivered!"
                    : `Arriving in ${order.etaMinutes} minutes.`}
              </h1>
            </div>
          </div>

          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-base font-bold text-[#FFF4E6]">{order.restaurant.name}</div>
                <div className="text-xs text-[#FFF4E6]/60">{order.restaurant.address}</div>
              </div>
              {order.restaurant.injectionFiltered && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#7BE0A0]/15 px-2.5 py-1 text-[10px] font-bold text-[#7BE0A0]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Sanitized
                </span>
              )}
            </div>

            {!isCancelled && (
              <div className="mt-5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#3A2630]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#FF5A1F] via-[#FFB23F] to-[#7BE0A0] transition-all duration-500"
                    style={{ width: `${(currentIdx / (STEPS.length - 1)) * 100}%` }}
                  />
                </div>
                <div className="mt-4 space-y-2.5 border-l border-[#4A313E] pl-4">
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
                            {isDelivered ? "completed" : "now"}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-5 rounded-2xl border border-[#FFB23F]/20 bg-[#3A2630]/55 p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#FFB23F]">
                Genie says
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#FFF4E6]/85">
                {GENIE_NOTES[order.status]}
              </p>
            </div>

            {(canAdvance || canCancel) && (
              <div className="mt-4 flex flex-wrap gap-2">
                {canAdvance && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onAdvance(order.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#FF5A1F] px-4 py-2.5 text-xs font-bold text-[#1F1218] transition hover:bg-[#ff6d38] disabled:opacity-50"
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
                    className="inline-flex items-center justify-center rounded-full border border-rose-400/40 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    Cancel Order
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Itemized Receipt */}
        <div className="mt-5 rounded-3xl border border-[#4A313E] bg-[#281820] p-5 sm:p-6">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFB23F]">
            <Receipt className="h-3.5 w-3.5" />
            <span>Items ordered ({order.items.length})</span>
          </div>

          <div className="space-y-3">
            {order.items.map((item) => (
              <div
                key={item.dishId}
                className="flex items-center gap-3 rounded-2xl border border-[#3A2630] bg-[#1F1218]/65 p-3"
              >
                <img
                  src={resolveFoodImage(item.dishName)}
                  alt={item.dishName}
                  className="h-14 w-14 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-[#FFF4E6]">{item.dishName}</div>
                  <div className="mt-0.5 text-xs text-[#FFF4E6]/55">
                    Qty {item.quantity} × ₹{item.unitPrice}
                  </div>
                </div>
                <div className="font-display shrink-0 text-xl text-[#FFB23F] tabular-nums">
                  ₹{item.lineTotal}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 space-y-1.5 border-t border-[#3A2630] pt-4 text-xs">
            <div className="flex justify-between text-[#FFF4E6]/65">
              <span>Items subtotal</span>
              <span className="tabular-nums">₹{order.totalAmount}</span>
            </div>
            <div className="flex justify-between text-[#FFF4E6]/65">
              <span>Delivery fee</span>
              <span className="font-semibold text-[#7BE0A0]">₹0</span>
            </div>
            <div className="flex items-baseline justify-between border-t border-[#3A2630] pt-2.5">
              <span className="text-sm font-bold text-[#FFF4E6]">Total</span>
              <span className="font-display text-3xl text-[#FFB23F] tabular-nums">
                ₹{order.totalAmount}
              </span>
            </div>
          </div>
        </div>

        {/* Delivery & Payment Details */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-3xl border border-[#4A313E] bg-[#281820] p-5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#FFB23F]">
              <MapPin className="h-3.5 w-3.5 text-[#FF5A1F]" />
              <span>Delivery Address</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#FFF4E6]/90">
              {order.deliveryAddress}
            </p>
            <p className="mt-1 text-xs text-[#FFF4E6]/45">{order.restaurant.city}</p>
          </div>

          <div className="rounded-3xl border border-[#4A313E] bg-[#281820] p-5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#FFB23F]">
              <PaymentIcon className="h-3.5 w-3.5 text-[#FF5A1F]" />
              <span>Payment</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-[#FFF4E6]">{paymentLabel}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  order.paymentStatus === "PAID"
                    ? "bg-[#7BE0A0]/20 text-[#7BE0A0]"
                    : "bg-[#FFB23F]/20 text-[#FFB23F]"
                }`}
              >
                {order.paymentStatus === "PAID" ? "Paid" : "Pending"}
              </span>
            </div>
            {order.paymentRef ? (
              <p className="mt-1.5 font-mono text-[11px] text-[#FFF4E6]/55">
                Ref: {order.paymentRef}
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-[#FFF4E6]/50">
                {isCancelled
                  ? "No payment due on cancelled order."
                  : "Collects automatically on delivery."}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
