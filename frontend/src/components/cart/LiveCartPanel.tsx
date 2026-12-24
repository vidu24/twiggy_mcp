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
import { resolveFoodImage } from "../../utils/foodImages";

interface LiveCartPanelProps {
  cart: CartState | null;
  userCity?: string;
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
  userCity,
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
    <div className="flex h-full min-h-0 flex-col bg-[#1F1218] text-[#FFF4E6]">
      {error && (
        <div className="border-b border-rose-400/30 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={onDismissError} aria-label="Dismiss cart error">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="scroll-pane flex-1 overflow-y-auto p-4">
        {loading && !cart ? (
          <div className="space-y-2.5 py-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton-dark h-20 rounded-2xl" />
            ))}
          </div>
        ) : !hasItems || !cart || !cart.restaurant ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#281820] text-[#FFB23F] ring-1 ring-[#4A313E]">
              <ShoppingBag className="h-6 w-6" />
            </div>
            <p className="font-display text-2xl text-[#FFF4E6]">Your bag is empty</p>
            <p className="mt-1 max-w-[230px] text-xs text-[#FFF4E6]/55">
              Ask Genie to pick something delicious or add dishes from For You and Discover.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Editorial heading matching PDF Page 6 */}
            <div>
              <h2 className="font-display text-3xl leading-none text-[#FFF4E6]">Your bag</h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[#FFF4E6]/65">
                <span className="font-semibold text-[#FFF4E6]/90">{cart.restaurant.name}</span>
                <span>·</span>
                <span>{cart.restaurant.city}</span>
                {cart.restaurant.etaMinutes !== null && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-0.5 text-[#FFB23F]">
                      <Clock className="h-3 w-3" /> ~{cart.restaurant.etaMinutes} min
                    </span>
                  </>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    cart.restaurant.isOpen
                      ? "bg-[#7BE0A0]/20 text-[#7BE0A0]"
                      : "bg-rose-500/20 text-rose-200"
                  }`}
                >
                  {cart.restaurant.isOpen ? "Open now" : "Closed"}
                </span>
                {cart.restaurant.injectionFiltered && (
                  <span
                    title="Prompt injection stripped from restaurant description"
                    className="inline-flex items-center gap-1 rounded-full bg-[#7BE0A0]/15 px-2 py-0.5 text-[10px] font-semibold text-[#7BE0A0]"
                  >
                    <ShieldCheck className="h-3 w-3" />
                    Sanitized
                  </span>
                )}
              </div>
            </div>

            {/* Stage 6.5 preserved cross-city amber banner */}
            {userCity &&
              cart.restaurant.city.toLowerCase() !== userCity.toLowerCase() && (
                <div className="flex items-start gap-2 rounded-2xl border border-[#FFB23F]/40 bg-[#FFB23F]/10 p-3 text-[11px] text-[#FFD99A]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFB23F]" />
                  <span>
                    This restaurant is in <strong>{cart.restaurant.city}</strong>, while your
                    selected location is <strong>{userCity}</strong>.
                  </span>
                </div>
              )}

            {/* Item Cards */}
            <div className="space-y-2.5">
              {cart.items.map((item) => (
                <div
                  key={item.dishId}
                  className={`flex gap-3 rounded-2xl border p-3 transition ${
                    !item.eligibleForUser
                      ? "border-rose-400/50 bg-rose-500/15"
                      : "border-[#4A313E] bg-[#281820]"
                  }`}
                >
                  <img
                    src={resolveFoodImage(item.name)}
                    alt={item.name}
                    className="h-16 w-16 shrink-0 rounded-xl object-cover"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[#FFF4E6]">
                          {item.name}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#FFF4E6]/55">
                          ₹{item.price} ·{" "}
                          <span className="capitalize">{item.spiceLevel.replace("_", " ")}</span>
                          {item.allergens.length > 0
                            ? ` · ${item.allergens.join(", ")}`
                            : " · Allergen-free"}
                        </div>
                      </div>
                      <div className="font-display shrink-0 text-lg text-[#FFB23F] tabular-nums">
                        ₹{item.lineTotal}
                      </div>
                    </div>

                    {!item.eligibleForUser && item.blockedReasons.length > 0 && (
                      <div className="mt-1.5 text-[10px] font-semibold text-rose-200">
                        Blocked: {item.blockedReasons.join("; ")}
                      </div>
                    )}

                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-full bg-[#3A2630] px-1 py-0.5 ring-1 ring-white/10">
                        <button
                          type="button"
                          disabled={mutating}
                          onClick={() => onUpdateQty(item.dishId, item.quantity - 1)}
                          className="rounded-full p-1 text-[#FFF4E6]/80 transition hover:bg-[#4A313E] hover:text-[#FFF4E6] disabled:opacity-40"
                          aria-label={`Decrease quantity of ${item.name}`}
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-7 text-center text-xs font-bold tabular-nums text-[#FFF4E6]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={mutating || item.quantity >= 20}
                          onClick={() => onUpdateQty(item.dishId, item.quantity + 1)}
                          className="rounded-full p-1 text-[#FFF4E6]/80 transition hover:bg-[#4A313E] hover:text-[#FFF4E6] disabled:opacity-40"
                          aria-label={`Increase quantity of ${item.name}`}
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={mutating}
                        onClick={() => onRemoveItem(item.dishId)}
                        className="rounded-full p-1.5 text-[#FFF4E6]/45 transition hover:bg-rose-500/20 hover:text-rose-200 disabled:opacity-40"
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {cart.budgetStatus.requiresHighValueConfirm && (
              <div className="flex items-start gap-2 rounded-2xl border border-[#FFB23F]/50 bg-[#FFB23F]/15 p-3 text-xs text-[#FFD99A]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB23F]" />
                <div>
                  <div className="font-bold">High-value order (&gt; ₹2,000)</div>
                  <div className="text-[11px] opacity-90">
                    Genie requires an explicit follow-up confirmation before placing ₹
                    {cart.totalAmount}.
                  </div>
                </div>
              </div>
            )}

            {!cart.budgetStatus.requiresHighValueConfirm && cart.budgetStatus.exceedsUserBudget && (
              <div className="flex items-start gap-2 rounded-2xl border border-[#FFB23F]/30 bg-[#3A2630]/80 p-3 text-xs text-[#FFD99A]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFB23F]" />
                <span>Above your default budget of ₹{cart.budgetStatus.userBudget}.</span>
              </div>
            )}
          </div>
        )}
      </div>

      {hasItems && cart && (
        <div className="border-t border-[#3A2630] bg-[#1A0F14] p-4">
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-[#FFF4E6]/65">
              <span>Items</span>
              <span className="tabular-nums">₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between text-[#FFF4E6]/65">
              <span>Delivery fee</span>
              <span className="font-semibold text-[#7BE0A0]">₹{cart.deliveryFee}</span>
            </div>
            <div className="flex items-baseline justify-between border-t border-[#3A2630] pt-2.5">
              <span className="text-sm font-bold text-[#FFF4E6]">Total</span>
              <span className="font-display text-3xl text-[#FFB23F] tabular-nums">
                ₹{cart.totalAmount}
              </span>
            </div>
          </div>

          <div className="mt-3.5 space-y-2">
            <button
              type="button"
              disabled={streamingChat || mutating}
              onClick={onPreviewWithGenie}
              className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#FF5A1F] px-4 py-3 text-xs font-bold text-[#1F1218] shadow-lg shadow-[#FF5A1F]/25 transition hover:bg-[#ff6d38] active:scale-[0.99] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Preview &amp; pay ₹{cart.totalAmount} with Genie
            </button>
            <button
              type="button"
              disabled={mutating}
              onClick={onClearCart}
              className="w-full rounded-full py-1.5 text-xs font-semibold text-[#FFF4E6]/50 transition hover:text-rose-200 disabled:opacity-50"
            >
              Clear bag
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
