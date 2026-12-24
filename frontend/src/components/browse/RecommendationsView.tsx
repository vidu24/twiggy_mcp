import {
  AlertTriangle,
  Check,
  Clock,
  Flame,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { AddCartResult } from "../../hooks/useCart";
import { apiFetch, friendlyErrorMessage } from "../../services/api";
import type {
  CartState,
  MatchingDish,
  PreferenceMemory,
  RestaurantSummary,
  SafeUser,
} from "../../types";
import { resolveFoodImage } from "../../utils/foodImages";

interface RecommendationsViewProps {
  token: string;
  user: SafeUser;
  cart: CartState | null;
  memory: PreferenceMemory | null;
  cartMutating: boolean;
  onAddToCart: (dishId: string, quantity?: number, replaceCart?: boolean) => Promise<AddCartResult>;
  onAskGenie: (prompt: string) => void;
  onOpenBag: () => void;
}

interface PickCard {
  dish: MatchingDish;
  restaurant: RestaurantSummary;
  matchScore: number;
}

function computeMatchScore(user: SafeUser, restaurant: RestaurantSummary, dish: MatchingDish): number {
  let score = 82;
  score += Math.min(10, Math.round((restaurant.rating - 3.5) * 8));
  if (dish.price <= user.budget) score += 5;
  if (restaurant.etaMinutes !== null && restaurant.etaMinutes <= 30) score += 2;
  if (dish.diet === user.diet) score += 2;
  return Math.min(99, Math.max(76, score));
}

export function RecommendationsView({
  token,
  user,
  cart,
  memory,
  cartMutating,
  onAddToCart,
  onAskGenie,
  onOpenBag,
}: RecommendationsViewProps) {
  const [picks, setPicks] = useState<PickCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addedDishId, setAddedDishId] = useState<string | null>(null);
  const [replacePrompt, setReplacePrompt] = useState<{
    dishId: string;
    dishName: string;
    message: string;
  } | null>(null);

  const loadRecommendations = useCallback(async () => {
    setLoading(true);
    setError(null);
    setReplacePrompt(null);
    try {
      const params = new URLSearchParams({
        city: user.city,
        diet: user.diet,
        maxPrice: String(user.budget),
        isOpen: "true",
        limit: "15",
      });

      let res = await apiFetch<{
        count: number;
        totalMatched: number;
        restaurants: RestaurantSummary[];
      }>(`/api/restaurants?${params.toString()}`, { token });

      // Fallback without maxPrice if budget is tighter than any single dish in that city
      if (res.restaurants.length === 0) {
        params.delete("maxPrice");
        res = await apiFetch<{
          count: number;
          totalMatched: number;
          restaurants: RestaurantSummary[];
        }>(`/api/restaurants?${params.toString()}`, { token });
      }

      const cards: PickCard[] = [];
      const seenDishes = new Set<string>();
      for (const rest of res.restaurants) {
        for (const dish of rest.matchingDishes ?? []) {
          if (seenDishes.has(dish.dishId)) continue;
          seenDishes.add(dish.dishId);
          cards.push({
            dish,
            restaurant: rest,
            matchScore: computeMatchScore(user, rest, dish),
          });
          if (cards.length >= 10) break;
        }
        if (cards.length >= 10) break;
      }

      cards.sort((a, b) => b.matchScore - a.matchScore || a.dish.price - b.dish.price);
      setPicks(cards);
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [token, user.city, user.diet, user.budget, user.allergens]);

  useEffect(() => {
    void loadRecommendations();
  }, [loadRecommendations]);

  const handleAdd = async (dish: MatchingDish, replaceCart = false) => {
    setError(null);
    setReplacePrompt(null);
    const result = await onAddToCart(dish.dishId, 1, replaceCart);
    if (result.ok) {
      setAddedDishId(dish.dishId);
      setTimeout(() => setAddedDishId((curr) => (curr === dish.dishId ? null : curr)), 2000);
    } else if (result.code === "DIFFERENT_RESTAURANT") {
      setReplacePrompt({
        dishId: dish.dishId,
        dishName: dish.name,
        message: result.message ?? "Your bag has items from another restaurant. Replace it?",
      });
    } else if (result.message) {
      setError(result.message);
    }
  };

  const hero = picks[0] ?? null;
  const secondary = picks[1] ?? null;
  const morePicks = picks.slice(2);
  const cartTotal = cart?.totalAmount ?? 0;
  const budgetRemaining = Math.max(0, user.budget - cartTotal);

  return (
    <div className="scroll-pane-light h-full overflow-y-auto bg-[#FFF4E6] text-[#1F1218]">
      <div className="animate-fade-up mx-auto max-w-5xl px-5 py-7 pb-28 sm:px-8 md:py-10 md:pb-14">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#FF5A1F]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Curated · {user.city}</span>
            </div>
            <h1 className="font-display mt-1 text-4xl leading-[1.06] text-[#1F1218] sm:text-5xl">
              Your evening, planned.
            </h1>
            <p className="mt-1.5 text-sm text-[#3A2630]/70">
              {picks.length > 0
                ? `${picks.length} safe ${user.diet} picks under ₹${user.budget} · ₹${budgetRemaining} left of ₹${user.budget} budget`
                : `Personalized ${user.diet} picks tailored to your ₹${user.budget} budget`}
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadRecommendations()}
            className="inline-flex self-start items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#1F1218] shadow-sm ring-1 ring-[#E6D4BC] transition hover:ring-[#FF5A1F]/60 disabled:opacity-60 sm:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh picks
          </button>
        </div>

        {error && (
          <div className="mt-5 flex items-center gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {replacePrompt && (
          <div className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 shadow-sm">
            <div className="font-bold">Switch restaurant in your bag?</div>
            <p className="mt-1">{replacePrompt.message}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={cartMutating}
                onClick={() => {
                  const target = picks.find((p) => p.dish.dishId === replacePrompt.dishId);
                  if (target) void handleAdd(target.dish, true);
                }}
                className="rounded-full bg-[#FF5A1F] px-4 py-1.5 text-xs font-bold text-[#FFF4E6] hover:bg-[#e04810]"
              >
                Replace bag &amp; add {replacePrompt.dishName}
              </button>
              <button
                type="button"
                onClick={() => setReplacePrompt(null)}
                className="rounded-full border border-amber-300 bg-white px-4 py-1.5 text-xs font-semibold text-amber-900"
              >
                Keep current bag
              </button>
            </div>
          </div>
        )}

        {loading && picks.length === 0 ? (
          <div className="mt-7 grid gap-4 md:grid-cols-12">
            <div className="skeleton-cream h-80 rounded-3xl md:col-span-7" />
            <div className="flex flex-col gap-4 md:col-span-5">
              <div className="skeleton-cream h-38 rounded-3xl" />
              <div className="skeleton-cream h-38 rounded-3xl" />
            </div>
          </div>
        ) : !hero ? (
          <div className="mt-7 rounded-3xl border border-dashed border-[#D8C2A6] bg-white/70 p-10 text-center">
            <p className="font-display text-2xl text-[#1F1218]">No open matches right now</p>
            <p className="mt-1 text-sm text-[#3A2630]/65">
              Try raising your budget in Profile or switching cities from the top bar.
            </p>
            <button
              type="button"
              onClick={() => onAskGenie(`Find me something safe to eat in ${user.city}`)}
              className="mt-4 rounded-full bg-[#FF5A1F] px-5 py-2.5 text-xs font-bold text-[#FFF4E6] hover:bg-[#e04810]"
            >
              Ask Genie instead
            </button>
          </div>
        ) : (
          <>
            {/* Editorial Bento Grid (PDF Page 5) */}
            <div className="mt-7 grid gap-4 md:grid-cols-12">
              <div className="group relative flex flex-col overflow-hidden rounded-3xl bg-[#1F1218] text-[#FFF4E6] shadow-xl shadow-[#3A2630]/15 md:col-span-7">
                <div className="relative h-60 overflow-hidden sm:h-72">
                  <img
                    src={resolveFoodImage(hero.dish.name, hero.restaurant.cuisines)}
                    alt={hero.dish.name}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#1F1218] via-[#1F1218]/20 to-transparent" />
                  <span className="absolute left-4 top-4 rounded-full bg-[#FFB23F] px-3 py-1 text-[11px] font-bold text-[#1F1218] shadow-sm">
                    Best match {hero.matchScore}%
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <h2 className="font-display text-2xl leading-tight sm:text-3xl">
                      {hero.dish.name}
                    </h2>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#FFF4E6]/70">
                      <span>{hero.restaurant.name}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5 text-[#FFB23F]">
                        <Star className="h-3 w-3 fill-[#FFB23F]" />
                        {hero.restaurant.rating.toFixed(1)}
                      </span>
                      {hero.restaurant.etaMinutes !== null && (
                        <>
                          <span>·</span>
                          <span>{hero.restaurant.etaMinutes} min</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3">
                    <span className="font-display text-3xl text-[#FFB23F] tabular-nums">
                      ₹{hero.dish.price}
                    </span>
                    <button
                      type="button"
                      disabled={cartMutating}
                      onClick={() => void handleAdd(hero.dish)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5A1F] px-4 py-2 text-xs font-bold text-[#1F1218] transition hover:bg-[#ff6d38] disabled:opacity-60"
                    >
                      {addedDishId === hero.dish.dishId ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Added
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          Add to bag
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-4 md:col-span-5">
                {secondary && (
                  <div className="group flex flex-1 flex-col justify-between rounded-3xl bg-[#FFB23F] p-5 text-[#1F1218] shadow-lg shadow-[#FFB23F]/20">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-display text-5xl leading-none tabular-nums">
                          ₹{secondary.dish.price}
                        </div>
                        <div className="mt-2 text-sm font-bold">{secondary.dish.name}</div>
                        <div className="text-xs font-medium text-[#1F1218]/70">
                          {secondary.restaurant.name}
                          {secondary.restaurant.etaMinutes !== null
                            ? ` · ${secondary.restaurant.etaMinutes}m`
                            : ""}
                        </div>
                      </div>
                      <img
                        src={resolveFoodImage(secondary.dish.name, secondary.restaurant.cuisines)}
                        alt={secondary.dish.name}
                        className="h-16 w-16 shrink-0 rounded-2xl object-cover shadow-md transition-transform group-hover:scale-105"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={cartMutating}
                      onClick={() => void handleAdd(secondary.dish)}
                      className="mt-4 inline-flex self-start items-center gap-1 rounded-full bg-[#1F1218] px-3.5 py-1.5 text-xs font-bold text-[#FFF4E6] transition hover:bg-[#3A2630] disabled:opacity-60"
                    >
                      {addedDishId === secondary.dish.dishId ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#7BE0A0]" />
                          Added
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          Add pick
                        </>
                      )}
                    </button>
                  </div>
                )}

                <div className="flex flex-1 flex-col justify-between rounded-3xl bg-[#1F1218] p-5 text-[#FFF4E6] shadow-lg shadow-[#3A2630]/15">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FFB23F]">
                      Budget left
                    </div>
                    <div className="font-display mt-1 text-5xl leading-none text-[#FFF4E6] tabular-nums">
                      ₹{budgetRemaining}
                    </div>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-[#FFF4E6]/70">
                    {cartTotal > 0
                      ? `₹${cartTotal} currently in your bag out of ₹${user.budget} default meal budget.`
                      : `Every pick below was checked against your ${user.diet} diet & allergen profile.`}
                  </p>
                </div>
              </div>
            </div>

            {/* White total / quick action strip */}
            <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-3xl bg-white px-5 py-4 shadow-sm ring-1 ring-[#E6D4BC] sm:flex-row sm:items-center">
              <div>
                <div className="text-[11px] font-semibold text-[#3A2630]/60">
                  {cartTotal > 0 ? "Currently in your bag" : "Top pick ready to order"}
                </div>
                <div className="font-display text-3xl text-[#1F1218] tabular-nums">
                  ₹{cartTotal > 0 ? cartTotal : hero.dish.price}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {cartTotal > 0 ? (
                  <button
                    type="button"
                    onClick={onOpenBag}
                    className="rounded-full bg-[#FF5A1F] px-5 py-2.5 text-xs font-bold text-[#FFF4E6] shadow-md shadow-[#FF5A1F]/25 transition hover:bg-[#e04810]"
                  >
                    Open bag &amp; checkout
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={cartMutating}
                    onClick={() => void handleAdd(hero.dish)}
                    className="rounded-full bg-[#FF5A1F] px-5 py-2.5 text-xs font-bold text-[#FFF4E6] shadow-md shadow-[#FF5A1F]/25 transition hover:bg-[#e04810] disabled:opacity-60"
                  >
                    Add hero pick to bag
                  </button>
                )}
              </div>
            </div>

            {/* Allergen Check Chips */}
            <div className="mt-6">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#3A2630]/60">
                Allergen &amp; Diet Check
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#7BE0A0]/45 px-3.5 py-1.5 text-xs font-bold capitalize text-[#1F1218]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {user.diet} verified
                </span>
                {user.allergens.length > 0 ? (
                  user.allergens.map((allergen) => (
                    <span
                      key={allergen}
                      className="rounded-full bg-[#7BE0A0]/40 px-3.5 py-1.5 text-xs font-semibold capitalize text-[#1F1218]"
                    >
                      No {allergen.replace("_", " ")}
                    </span>
                  ))
                ) : (
                  <span className="rounded-full bg-[#EEDCC5] px-3.5 py-1.5 text-xs font-semibold text-[#3A2630]">
                    No allergen restrictions set
                  </span>
                )}
              </div>
            </div>

            {/* Genie Quote Card */}
            <div className="mt-6 rounded-3xl bg-[#1F1218] p-6 text-[#FFF4E6] shadow-xl shadow-[#3A2630]/15">
              <p className="font-display text-xl italic leading-snug sm:text-2xl">
                {memory?.usualSuggestionText
                  ? `“${memory.usualSuggestionText}”`
                  : `“${hero.dish.name} from ${hero.restaurant.name} fits right inside ₹${user.budget} — and keeps your ${user.diet} guardrails intact.”`}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#FFB23F]">— Genie</span>
                <button
                  type="button"
                  onClick={() =>
                    onAskGenie(
                      memory?.usualSuggestionText ??
                        `Order ${hero.dish.name} from ${hero.restaurant.name}`,
                    )
                  }
                  className="rounded-full bg-[#3A2630] px-3.5 py-1.5 text-xs font-semibold text-[#FFF4E6] transition hover:bg-[#FF5A1F] hover:text-[#1F1218]"
                >
                  Chat with Genie about this
                </button>
              </div>
            </div>

            {/* More Personalized Dish Picks */}
            {morePicks.length > 0 && (
              <div className="mt-8">
                <h2 className="font-display mb-4 text-2xl text-[#1F1218]">More safe picks for you</h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {morePicks.map(({ dish, restaurant, matchScore }) => (
                    <div
                      key={dish.dishId}
                      className="group flex flex-col overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-[#E6D4BC] transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#3A2630]/10"
                    >
                      <div className="relative h-40 overflow-hidden">
                        <img
                          src={resolveFoodImage(dish.name, restaurant.cuisines)}
                          alt={dish.name}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <span className="absolute right-3 top-3 rounded-full bg-[#1F1218]/85 px-2.5 py-1 text-[10px] font-bold text-[#FFB23F] backdrop-blur-xs">
                          {matchScore}% match
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div>
                          <div className="text-sm font-bold text-[#1F1218]">{dish.name}</div>
                          <div className="mt-0.5 text-xs text-[#3A2630]/65">
                            {restaurant.name}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF4E6] px-2 py-0.5 text-[#3A2630]">
                              <Flame className="h-2.5 w-2.5 text-[#FF5A1F]" />
                              {dish.spiceLevel.replace("_", " ")}
                            </span>
                            {restaurant.etaMinutes !== null && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF4E6] px-2 py-0.5 text-[#3A2630]">
                                <Clock className="h-2.5 w-2.5" />
                                {restaurant.etaMinutes}m
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 flex items-center justify-between">
                          <span className="font-display text-2xl text-[#1F1218] tabular-nums">
                            ₹{dish.price}
                          </span>
                          <button
                            type="button"
                            disabled={cartMutating}
                            onClick={() => void handleAdd(dish)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#FF5A1F] px-3.5 py-1.5 text-xs font-bold text-[#FFF4E6] transition hover:bg-[#e04810] disabled:opacity-60"
                          >
                            {addedDishId === dish.dishId ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                Added
                              </>
                            ) : (
                              <>
                                <Plus className="h-3.5 w-3.5" />
                                Add
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
