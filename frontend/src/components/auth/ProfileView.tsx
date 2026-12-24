import {
  CheckCircle2,
  LogOut,
  MapPin,
  PencilLine,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { Order, PreferenceMemory, SafeUser } from "../../types";
import { getInitials, resolveFoodImage } from "../../utils/foodImages";

interface ProfileViewProps {
  user: SafeUser;
  orders: Order[];
  memory: PreferenceMemory | null;
  savedNotice: boolean;
  onDismissSavedNotice: () => void;
  onEditProfile: () => void;
  onOpenOrder: (orderId: string) => void;
  onOpenGenie: () => void;
  onLogout: () => void;
}

const DIET_LABELS: Record<SafeUser["diet"], string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-Veg",
};

export function ProfileView({
  user,
  orders,
  memory,
  savedNotice,
  onDismissSavedNotice,
  onEditProfile,
  onOpenOrder,
  onOpenGenie,
  onLogout,
}: ProfileViewProps) {
  const memberYear = (() => {
    try {
      return new Date(user.createdAt).getFullYear();
    } catch {
      return 2026;
    }
  })();

  const totalOrders = memory?.totalOrders ?? orders.filter((o) => o.status !== "CANCELLED").length;
  const avgSpend = memory?.averageOrderAmount ?? 0;
  const favCount = memory?.favoriteDishes.length ?? 0;

  return (
    <div className="scroll-pane relative h-full overflow-y-auto bg-[#1F1218] text-[#FFF4E6]">
      {/* Subtle warm editorial orb matching reference deck */}
      <div className="pointer-events-none fixed right-[-120px] top-[-60px] h-80 w-80 rounded-full bg-[#FF5A1F]/12 blur-3xl" />

      <div className="animate-fade-up relative mx-auto max-w-4xl px-5 py-8 pb-24 sm:px-8 md:py-10 md:pb-12">
        {savedNotice && (
          <div className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-[#7BE0A0]/40 bg-[#7BE0A0]/15 px-4 py-3 text-sm font-medium text-[#B8F2CC]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#7BE0A0]" />
              <span>Profile updated — guardrails and recommendations refreshed.</span>
            </div>
            <button
              type="button"
              onClick={onDismissSavedNotice}
              aria-label="Dismiss message"
              className="rounded-full p-1 hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="font-display flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[#FFB23F] text-3xl text-[#1F1218] shadow-xl shadow-[#FFB23F]/20">
              {getInitials(user.name)}
            </div>
            <div className="min-w-0">
              <h1 className="font-display truncate text-3xl text-[#FFF4E6] sm:text-4xl">
                {user.name}
              </h1>
              <p className="mt-1 truncate text-sm text-[#FFF4E6]/65">
                {user.city} · Member since {memberYear}
              </p>
              <p className="truncate text-xs text-[#FFF4E6]/45">{user.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onEditProfile}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#3A2630] px-4 py-2 text-xs font-semibold text-[#FFF4E6] ring-1 ring-[#4A313E] transition hover:bg-[#4A313E] hover:ring-[#FFB23F]/50"
            >
              <PencilLine className="h-3.5 w-3.5 text-[#FFB23F]" />
              Edit profile
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#4A313E] px-4 py-2 text-xs font-semibold text-[#FFF4E6]/75 transition hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log out
            </button>
          </div>
        </div>

        {/* Bento Stats */}
        <div className="mt-8 grid gap-4 sm:grid-cols-12">
          <div className="rounded-3xl bg-[#FF5A1F] p-6 text-[#1F1218] shadow-xl shadow-[#FF5A1F]/15 sm:col-span-6">
            <div className="font-display text-6xl leading-none tabular-nums">
              {totalOrders}
            </div>
            <div className="mt-3 text-sm font-bold">
              meal{totalOrders === 1 ? "" : "s"} ordered with Genie
            </div>
            <p className="mt-1 text-xs font-medium text-[#1F1218]/75">
              Every order re-checked for allergens &amp; open status.
            </p>
          </div>

          <div className="flex flex-col gap-4 sm:col-span-6">
            <div className="flex-1 rounded-3xl border border-[#4A313E] bg-[#281820] p-5">
              <div className="font-display text-3xl text-[#FFF4E6] tabular-nums">
                ₹{avgSpend > 0 ? avgSpend : user.budget}
              </div>
              <div className="mt-1 text-xs text-[#FFF4E6]/60">
                {avgSpend > 0
                  ? `average order · default budget ₹${user.budget}`
                  : "your default meal budget per order"}
              </div>
            </div>
            <div className="flex-1 rounded-3xl border border-[#4A313E] bg-[#281820] p-5">
              <div className="font-display text-3xl text-[#FFB23F] tabular-nums">
                {favCount}
              </div>
              <div className="mt-1 text-xs text-[#FFF4E6]/60">
                safe favorite dish{favCount === 1 ? "" : "es"} in memory
              </div>
            </div>
          </div>
        </div>

        {/* Dietary & Allergens + Location */}
        <div className="mt-7 grid gap-4 md:grid-cols-5">
          <div className="rounded-3xl border border-[#3A2630] bg-[#281820]/80 p-5 md:col-span-3">
            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFB23F]">
              Dietary &amp; Allergens
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#7BE0A0] px-3.5 py-1.5 text-xs font-bold text-[#1F1218]">
                <ShieldCheck className="h-3.5 w-3.5" />
                {DIET_LABELS[user.diet]}
              </span>
              {user.allergens.length > 0 ? (
                user.allergens.map((allergen) => (
                  <span
                    key={allergen}
                    className="rounded-full bg-[#3A2630] px-3.5 py-1.5 text-xs font-semibold capitalize text-[#FFF4E6] ring-1 ring-[#4A313E]"
                  >
                    No {allergen.replace("_", " ")}
                  </span>
                ))
              ) : (
                <span className="rounded-full bg-[#3A2630] px-3.5 py-1.5 text-xs font-medium text-[#FFF4E6]/65">
                  No restricted allergens
                </span>
              )}
              <span className="rounded-full bg-[#3A2630] px-3.5 py-1.5 text-xs font-semibold text-[#FFB23F] ring-1 ring-[#FFB23F]/25">
                Budget ₹{user.budget}
              </span>
            </div>
          </div>

          <div className="rounded-3xl border border-[#3A2630] bg-[#281820]/80 p-5 md:col-span-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFB23F]">
              <MapPin className="h-3.5 w-3.5 text-[#FF5A1F]" />
              <span>Current Location</span>
            </div>
            <div className="mt-2.5 text-sm font-bold text-[#FFF4E6]">{user.city}</div>
            <div className="mt-0.5 text-xs text-[#FFF4E6]/65">{user.address}</div>
            <p className="mt-2 text-[11px] text-[#FFF4E6]/45">
              Change location anytime from the city selector in the top bar.
            </p>
          </div>
        </div>

        {/* Recent Real Orders */}
        <div className="mt-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFB23F]">
              Recent Orders
            </h2>
            {orders.length > 0 && (
              <span className="text-xs text-[#FFF4E6]/45">
                Showing {Math.min(orders.length, 5)} of {orders.length}
              </span>
            )}
          </div>

          {orders.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#4A313E] bg-[#281820]/50 px-6 py-10 text-center">
              <Sparkles className="h-6 w-6 text-[#FFB23F]" />
              <p className="mt-2 text-sm font-semibold text-[#FFF4E6]">No orders yet</p>
              <p className="mt-1 max-w-xs text-xs text-[#FFF4E6]/55">
                Ask Genie for a meal matching your ₹{user.budget} budget and it will appear right
                here.
              </p>
              <button
                type="button"
                onClick={onOpenGenie}
                className="mt-4 rounded-full bg-[#FF5A1F] px-5 py-2 text-xs font-bold text-[#1F1218] transition hover:bg-[#ff6d38]"
              >
                Ask Genie
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {orders.slice(0, 5).map((order) => {
                const leadDish = order.items[0]?.dishName ?? order.restaurant.name;
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => onOpenOrder(order.id)}
                    className="flex w-full items-center gap-3.5 rounded-2xl border border-[#3A2630] bg-[#281820] p-3 text-left transition hover:border-[#FFB23F]/45 hover:bg-[#3A2630]"
                  >
                    <img
                      src={resolveFoodImage(leadDish)}
                      alt={leadDish}
                      className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-[#FFF4E6]">
                        {leadDish}
                        {order.items.length > 1 ? ` +${order.items.length - 1} more` : ""}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-[#FFF4E6]/55">
                        {order.restaurant.name} · {order.status.replace(/_/g, " ")}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-display text-lg text-[#FFB23F] tabular-nums">
                        ₹{order.totalAmount}
                      </div>
                      {order.paymentMethod && (
                        <div className="text-[10px] font-medium text-[#FFF4E6]/45">
                          {order.paymentMethod}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
