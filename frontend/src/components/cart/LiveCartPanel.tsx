import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { CartState } from "../../types";

interface LiveCartPanelProps {
  cart: CartState | null;
  loading: boolean;
  mutating: boolean;
  error: string | null;
  streamingChat: boolean;
  onDismissError: () => void;
  onUpdateQty: (dishId: string, qty: number) => void;
  onRemoveItem: (dishId: string) => void;
  onClearCart: () => void;
  onPreviewWithGenie: () => void;
}

export function LiveCartPanel({
  cart,
  loading,
  mutating,
  error,
  streamingChat,
  onDismissError,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onPreviewWithGenie,
}: LiveCartPanelProps) {
  const hasItems = Boolean(cart && cart.items.length > 0 && cart.restaurant);

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {error && (
        <div className="border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={onDismissError}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="scroll-pane flex-1 overflow-y-auto p-3.5">
        {loading && !cart ? (
          <div className="py-10 text-center text-xs text-stone-400">Loading cart...</div>
        ) : !hasItems || !cart || !cart.restaurant ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-stone-400">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-stone-700">Your cart is empty</p>
            <p className="mt-1 max-w-[220px] text-xs text-stone-400">
              Ask Genie to pick something tasty or add dishes from the Browse tab.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-stone-900">
                    {cart.restaurant.name}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                    <span>{cart.restaurant.city}</span>
                    {cart.restaurant.etaMinutes !== null && (
                      <span className="inline-flex items-center gap-0.5">
                        · <Clock className="h-3 w-3" /> {cart.restaurant.etaMinutes} min
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {cart.restaurant.injectionFiltered && (
                    <span
                      title="Prompt injection stripped from restaurant description"
                      className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200"
                    >
                      <ShieldCheck className="h-3 w-3" />
                      Filtered
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      cart.restaurant.isOpen
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    {cart.restaurant.isOpen ? "Open" : "Closed"}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {cart.items.map((item) => (
                <div
                  key={item.dishId}
                  className={`rounded-xl border p-2.5 ${
                    !item.eligibleForUser
                      ? "border-rose-200 bg-rose-50/70"
                      : "border-stone-200 bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-stone-900">
                        {item.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-stone-500">
                        ₹{item.price} each ·{" "}
                        <span className="capitalize">{item.spiceLevel.replace("_", " ")}</span>
                      </div>
                      {!item.eligibleForUser && item.blockedReasons.length > 0 && (
                        <div className="mt-1 text-[10px] font-semibold text-rose-700">
                          Blocked: {item.blockedReasons.join("; ")}
                        </div>
                      )}
                    </div>
                    <div className="text-xs font-bold text-stone-900">₹{item.lineTotal}</div>
                  </div>

                  <div className="mt-2 flex items-center justify-between">
                    <div className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50">
                      <button
                        type="button"
                        disabled={mutating}
                        onClick={() => onUpdateQty(item.dishId, item.quantity - 1)}
                        className="p-1 text-stone-600 hover:bg-stone-200/70 disabled:opacity-40"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-7 text-center text-xs font-semibold text-stone-900">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={mutating || item.quantity >= 20}
                        onClick={() => onUpdateQty(item.dishId, item.quantity + 1)}
                        className="p-1 text-stone-600 hover:bg-stone-200/70 disabled:opacity-40"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={mutating}
                      onClick={() => onRemoveItem(item.dishId)}
                      className="rounded-lg p-1 text-stone-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {cart.budgetStatus.requiresHighValueConfirm && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <div className="font-bold">High-value order (&gt; ₹2,000)</div>
                  <div className="text-[11px]">
                    Genie will require an explicit confirmation step before placing this ₹
                    {cart.totalAmount} order.
                  </div>
                </div>
              </div>
            )}

            {!cart.budgetStatus.requiresHighValueConfirm && cart.budgetStatus.exceedsUserBudget && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  Above your default budget of ₹{cart.budgetStatus.userBudget}.
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {hasItems && cart && (
        <div className="border-t border-stone-200 bg-stone-50/80 p-3.5">
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-stone-500">
              <span>Subtotal</span>
              <span>₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between text-stone-500">
              <span>Delivery fee</span>
              <span className="font-medium text-emerald-700">₹{cart.deliveryFee}</span>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-1.5 text-sm font-bold text-stone-900">
              <span>Total</span>
              <span>₹{cart.totalAmount}</span>
            </div>
          </div>

          <div className="mt-3 space-y-2">
            <button
              type="button"
              disabled={streamingChat || mutating}
              onClick={onPreviewWithGenie}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Preview &amp; Checkout with Genie
            </button>
            <button
              type="button"
              disabled={mutating}
              onClick={onClearCart}
              className="w-full rounded-xl border border-stone-200 bg-white py-1.5 text-xs font-medium text-stone-600 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
            >
              Clear cart
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
