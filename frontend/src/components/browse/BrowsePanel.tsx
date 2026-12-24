import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Flame,
  Plus,
  Search,
  ShieldCheck,
  Star,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { AddCartResult } from "../../hooks/useCart";
import { apiFetch, friendlyErrorMessage } from "../../services/api";
import type { MenuDish, RestaurantSummary, SafeUser } from "../../types";
import { resolveFoodImage } from "../../utils/foodImages";

interface BrowsePanelProps {
  token: string;
  user: SafeUser;
  cartMutating: boolean;
  onAddToCart: (dishId: string, quantity?: number, replaceCart?: boolean) => Promise<AddCartResult>;
}

const CUISINE_FILTERS = [
  "All",
  "South Indian",
  "Biryani",
  "North Indian",
  "Chinese",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
] as const;

const PRICE_PRESETS = [
  { label: "Any price", value: "" },
  { label: "Under ₹200", value: "200" },
  { label: "Under ₹350", value: "350" },
  { label: "Under ₹500", value: "500" },
] as const;

const DIET_BADGE: Record<string, string> = {
  veg: "bg-[#7BE0A0]/35 text-[#1F1218]",
  jain: "bg-[#7BE0A0]/45 text-[#1F1218]",
  eggetarian: "bg-[#FFB23F]/40 text-[#1F1218]",
  nonveg: "bg-[#FF5A1F]/20 text-[#992C06]",
};

export function BrowsePanel({
  token,
  user,
  cartMutating,
  onAddToCart,
}: BrowsePanelProps) {
  const [query, setQuery] = useState("");
  const [selectedCuisine, setSelectedCuisine] = useState<string>("All");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxEtaMins, setMaxEtaMins] = useState("");
  const [openOnly, setOpenOnly] = useState(true);
  const [vegOnly, setVegOnly] = useState(user.diet === "veg" || user.diet === "jain");
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menuRestaurant, setMenuRestaurant] = useState<RestaurantSummary | null>(null);
  const [dishes, setDishes] = useState<MenuDish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuOnlySafe, setMenuOnlySafe] = useState(false);
  const [addedDishId, setAddedDishId] = useState<string | null>(null);

  const [replacePrompt, setReplacePrompt] = useState<{
    dishId: string;
    dishName: string;
    message: string;
  } | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const fetchRestaurants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("city", user.city);
      if (query.trim()) params.set("query", query.trim());
      if (selectedCuisine !== "All") params.set("cuisine", selectedCuisine);
      if (maxPrice.trim()) params.set("maxPrice", maxPrice.trim());
      if (maxEtaMins.trim()) params.set("maxEtaMins", maxEtaMins.trim());
      if (openOnly) params.set("isOpen", "true");
      if (vegOnly) params.set("veg", "true");
      params.set("limit", "30");

      const res = await apiFetch<{
        count: number;
        totalMatched: number;
        restaurants: RestaurantSummary[];
      }>(`/api/restaurants?${params.toString()}`, { token });
      setRestaurants(res.restaurants);
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [token, user.city, query, selectedCuisine, maxPrice, maxEtaMins, openOnly, vegOnly]);

  // Clear stale city results immediately when user switches city
  useEffect(() => {
    setRestaurants([]);
    setSelectedId(null);
    setMenuRestaurant(null);
    setDishes([]);
    setReplacePrompt(null);
  }, [user.city]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchRestaurants();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchRestaurants]);

  const fetchMenu = useCallback(
    async (restaurantId: string, onlySafe: boolean) => {
      setMenuLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (onlySafe) params.set("onlySafe", "true");
        const res = await apiFetch<{
          restaurant: RestaurantSummary;
          dishCount: number;
          dishes: MenuDish[];
        }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu?${params.toString()}`, {
          token,
        });
        setMenuRestaurant(res.restaurant);
        setDishes(res.dishes);
      } catch (err) {
        setError(friendlyErrorMessage(err));
      } finally {
        setMenuLoading(false);
      }
    },
    [token],
  );

  // Refresh open menu automatically when user profile (diet/allergens) or onlySafe changes
  useEffect(() => {
    if (!selectedId) return;
    void fetchMenu(selectedId, menuOnlySafe);
  }, [selectedId, menuOnlySafe, user.diet, user.allergens, fetchMenu]);

  const handleAdd = async (dish: MenuDish, replaceCart = false) => {
    setActionNotice(null);
    setReplacePrompt(null);
    const result = await onAddToCart(dish.dishId, 1, replaceCart);
    if (result.ok) {
      setAddedDishId(dish.dishId);
      setActionNotice(`Added ${dish.name} to your bag`);
      setTimeout(() => {
        setActionNotice(null);
        setAddedDishId((curr) => (curr === dish.dishId ? null : curr));
      }, 2200);
    } else if (result.code === "DIFFERENT_RESTAURANT") {
      setReplacePrompt({
        dishId: dish.dishId,
        dishName: dish.name,
        message: result.message ?? "Switch restaurants and replace your current bag?",
      });
    } else if (result.message) {
      setError(result.message);
    }
  };

  if (selectedId && menuRestaurant) {
    return (
      <div className="scroll-pane-light h-full overflow-y-auto bg-[#FFF4E6] text-[#1F1218]">
        <div className="animate-fade-up mx-auto max-w-5xl pb-28 md:pb-14">
          {/* Menu Hero Banner */}
          <div className="relative h-56 overflow-hidden sm:h-72">
            <img
              src={resolveFoodImage(menuRestaurant.name, menuRestaurant.cuisines)}
              alt={menuRestaurant.name}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#1F1218] via-[#1F1218]/45 to-[#1F1218]/30" />

            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setMenuRestaurant(null);
                setReplacePrompt(null);
              }}
              className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-[#1F1218]/80 px-3.5 py-2 text-xs font-bold text-[#FFF4E6] backdrop-blur-md transition hover:bg-[#1F1218]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to {user.city}
            </button>

            <span
              className={`absolute right-4 top-4 rounded-full px-3 py-1 text-xs font-bold ${
                menuRestaurant.isOpen
                  ? "bg-[#7BE0A0] text-[#1F1218]"
                  : "bg-rose-500 text-white"
              }`}
            >
              {menuRestaurant.isOpen ? "Open now" : "Closed"}
            </span>

            <div className="absolute bottom-5 left-5 right-5 text-[#FFF4E6] sm:left-8">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#FFB23F]">
                <span className="inline-flex items-center gap-1 font-bold">
                  <Star className="h-3.5 w-3.5 fill-[#FFB23F]" />
                  {menuRestaurant.rating.toFixed(1)}
                </span>
                {menuRestaurant.etaMinutes !== null && (
                  <>
                    <span>·</span>
                    <span className="text-[#FFF4E6]/90">{menuRestaurant.etaMinutes} min</span>
                  </>
                )}
                <span>·</span>
                <span className="text-[#FFF4E6]/90">{menuRestaurant.cuisines.join(", ")}</span>
              </div>
              <h1 className="font-display mt-1 text-3xl sm:text-4xl">{menuRestaurant.name}</h1>
              <p className="mt-1 max-w-2xl text-xs text-[#FFF4E6]/80 sm:text-sm">
                {menuRestaurant.description}
              </p>
            </div>
          </div>

          <div className="px-5 pt-5 sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {menuRestaurant.injectionFiltered && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#7BE0A0]/40 px-3 py-1 text-xs font-bold text-[#1F1218]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Prompt injection sanitized
                  </span>
                )}
                <span className="text-xs font-semibold text-[#3A2630]/65">
                  {dishes.length} dish{dishes.length === 1 ? "" : "es"}
                </span>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#1F1218] ring-1 ring-[#E6D4BC]">
                <input
                  type="checkbox"
                  checked={menuOnlySafe}
                  onChange={(e) => setMenuOnlySafe(e.target.checked)}
                  className="rounded border-stone-300 text-[#FF5A1F] focus:ring-[#FF5A1F]"
                />
                Safe for my profile only
              </label>
            </div>

            {actionNotice && (
              <div className="mt-4 flex items-center gap-2 rounded-2xl bg-[#7BE0A0]/35 px-4 py-2.5 text-xs font-bold text-[#1F1218]">
                <Check className="h-4 w-4" />
                <span>{actionNotice}</span>
              </div>
            )}

            {error && (
              <div className="mt-4 flex items-center gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {replacePrompt && (
              <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                <div className="font-bold">Switch restaurant in your bag?</div>
                <p className="mt-0.5">{replacePrompt.message}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={cartMutating}
                    onClick={() => {
                      const target = dishes.find((d) => d.dishId === replacePrompt.dishId);
                      if (target) void handleAdd(target, true);
                    }}
                    className="rounded-full bg-[#FF5A1F] px-4 py-1.5 text-xs font-bold text-[#FFF4E6] hover:bg-[#e04810]"
                  >
                    Replace bag &amp; add
                  </button>
                  <button
                    type="button"
                    onClick={() => setReplacePrompt(null)}
                    className="rounded-full border border-amber-300 bg-white px-4 py-1.5 text-xs font-semibold text-amber-900"
                  >
                    Keep current
                  </button>
                </div>
              </div>
            )}

            {menuLoading ? (
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="skeleton-cream h-32 rounded-3xl" />
                ))}
              </div>
            ) : (
              <div className="mt-5 grid gap-3.5 sm:grid-cols-2">
                {dishes.map((dish) => {
                  const blocked = dish.eligibleForUser === false;
                  const unavailable = !dish.isAvailable || !menuRestaurant.isOpen;

                  return (
                    <div
                      key={dish.dishId}
                      className={`flex gap-3.5 rounded-3xl p-3.5 transition ${
                        blocked
                          ? "bg-rose-50/90 ring-1 ring-rose-300"
                          : "bg-white shadow-sm ring-1 ring-[#E6D4BC] hover:shadow-md hover:shadow-[#3A2630]/8"
                      }`}
                    >
                      <img
                        src={resolveFoodImage(dish.name, menuRestaurant.cuisines)}
                        alt={dish.name}
                        className={`h-24 w-24 shrink-0 rounded-2xl object-cover ${
                          blocked ? "grayscale-[35%]" : ""
                        }`}
                      />

                      <div className="flex min-w-0 flex-1 flex-col justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-[#1F1218]">{dish.name}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${DIET_BADGE[dish.diet] ?? ""}`}
                            >
                              {dish.diet}
                            </span>
                          </div>
                          {dish.description && (
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-[#3A2630]/65">
                              {dish.description}
                            </p>
                          )}
                          <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] font-semibold">
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF4E6] px-2 py-0.5 text-[#3A2630]">
                              <Flame className="h-2.5 w-2.5 text-[#FF5A1F]" />
                              {dish.spiceLevel.replace("_", " ")}
                            </span>
                            <span className="rounded-full bg-[#FFF4E6] px-2 py-0.5 text-[#3A2630]">
                              {dish.prepTimeMins}m
                            </span>
                            {dish.allergens.map((allergen) => (
                              <span
                                key={allergen}
                                className={`rounded-full px-2 py-0.5 capitalize ${
                                  dish.allergenConflicts?.includes(allergen)
                                    ? "bg-rose-200 text-rose-900"
                                    : "bg-amber-100 text-amber-900"
                                }`}
                              >
                                {allergen.replace("_", " ")}
                              </span>
                            ))}
                          </div>
                          {blocked && dish.blockedReasons && dish.blockedReasons.length > 0 && (
                            <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-rose-200/80 px-2 py-0.5 text-[10px] font-bold text-rose-900">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              <span className="truncate">{dish.blockedReasons.join(" · ")}</span>
                            </div>
                          )}
                        </div>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <span className="font-display text-xl text-[#1F1218] tabular-nums">
                            ₹{dish.price}
                          </span>
                          <button
                            type="button"
                            disabled={cartMutating || blocked || unavailable}
                            onClick={() => void handleAdd(dish)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#FF5A1F] px-3.5 py-1.5 text-[11px] font-bold text-[#FFF4E6] transition hover:bg-[#e04810] disabled:cursor-not-allowed disabled:bg-[#E6D4BC] disabled:text-[#3A2630]/60"
                          >
                            {addedDishId === dish.dishId ? (
                              <>
                                <Check className="h-3 w-3" />
                                Added
                              </>
                            ) : (
                              <>
                                {!blocked && !unavailable && <Plus className="h-3 w-3" />}
                                {blocked
                                  ? "Blocked"
                                  : !dish.isAvailable
                                    ? "Sold out"
                                    : !menuRestaurant.isOpen
                                      ? "Closed"
                                      : "Add"}
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const featured = restaurants[0] ?? null;
  const gridRestaurants = restaurants.slice(1);

  return (
    <div className="scroll-pane-light h-full overflow-y-auto bg-[#FFF4E6] text-[#1F1218]">
      <div className="animate-fade-up mx-auto max-w-5xl px-5 py-7 pb-28 sm:px-8 md:py-10 md:pb-14">
        {/* Heading (PDF Page 8) */}
        <h1 className="font-display text-4xl leading-[1.06] text-[#1F1218] sm:text-5xl">
          Eat near {user.city}
        </h1>
        <p className="mt-1.5 text-sm text-[#3A2630]/70">
          Restaurants picked for your taste, allergies and budget
        </p>

        {/* Pill Search Bar */}
        <div className="relative mt-5">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3A2630]/45" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Dosa, biryani, anything spicy..."
            aria-label={`Search restaurants in ${user.city}`}
            className="w-full rounded-full border border-[#E6D4BC] bg-white py-3.5 pl-11 pr-5 text-sm font-medium text-[#1F1218] placeholder:text-[#3A2630]/45 shadow-sm transition focus:border-[#FF5A1F] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/20"
          />
        </div>

        {/* Cuisine Filter Pills */}
        <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1">
          {CUISINE_FILTERS.map((cuisine) => {
            const active = selectedCuisine === cuisine;
            return (
              <button
                key={cuisine}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCuisine(cuisine)}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-[#1F1218] text-[#FFF4E6] shadow-sm"
                    : "bg-[#F3E4D0] text-[#3A2630] hover:bg-[#EAD4B8]"
                }`}
              >
                {cuisine}
              </button>
            );
          })}
        </div>

        {/* Price + Open/Veg toggles */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRICE_PRESETS.map((preset) => {
              const active = maxPrice === preset.value;
              return (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMaxPrice(preset.value)}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    active
                      ? "bg-[#FF5A1F] text-[#FFF4E6]"
                      : "bg-white text-[#3A2630]/80 ring-1 ring-[#E6D4BC] hover:ring-[#FF5A1F]/50"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            <input
              type="number"
              min={10}
              value={maxEtaMins}
              onChange={(e) => setMaxEtaMins(e.target.value)}
              placeholder="Max ETA min"
              aria-label="Max ETA minutes"
              className="w-28 rounded-full border border-[#E6D4BC] bg-white px-3 py-1 text-[11px] font-medium focus:border-[#FF5A1F] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3 text-xs font-bold text-[#3A2630]">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => setOpenOnly(e.target.checked)}
                className="rounded border-stone-300 text-[#FF5A1F] focus:ring-[#FF5A1F]"
              />
              Open only
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={vegOnly}
                onChange={(e) => setVegOnly(e.target.checked)}
                className="rounded border-stone-300 text-[#FF5A1F] focus:ring-[#FF5A1F]"
              />
              Veg/Jain only
            </label>
          </div>
        </div>

        <div className="mt-3 text-[11px] font-semibold text-[#3A2630]/55">
          Restaurants in {user.city} · {restaurants.length} found
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading && restaurants.length === 0 ? (
          <div className="mt-4 space-y-4">
            <div className="skeleton-cream h-72 rounded-3xl" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton-cream h-56 rounded-3xl" />
              ))}
            </div>
          </div>
        ) : !featured ? (
          <div className="mt-6 rounded-3xl border border-dashed border-[#D8C2A6] bg-white/70 px-6 py-14 text-center">
            <p className="font-display text-2xl text-[#1F1218]">
              No matching restaurants in {user.city}
            </p>
            <p className="mt-1 text-sm text-[#3A2630]/65">
              Try clearing a cuisine or price filter, or switching cities above.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            {/* Featured Editor's Pick Hero Card */}
            <button
              type="button"
              onClick={() => {
                setSelectedId(featured.id);
                setMenuRestaurant(featured);
                setMenuOnlySafe(false);
              }}
              className="group block w-full overflow-hidden rounded-3xl bg-white text-left shadow-md ring-1 ring-[#E6D4BC] transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-[#3A2630]/12"
            >
              <div className="relative h-56 overflow-hidden sm:h-72">
                <img
                  src={resolveFoodImage(featured.name, featured.cuisines)}
                  alt={featured.name}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                {featured.injectionFiltered && (
                  <span
                    title="Prompt injection stripped"
                    className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-full bg-[#1F1218]/80 px-2.5 py-1 text-[10px] font-bold text-[#7BE0A0] backdrop-blur-xs"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Sanitized
                  </span>
                )}
              </div>
              <div className="p-5 sm:p-6">
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FF5A1F]">
                  Top Pick in {featured.city}
                </div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-2xl text-[#1F1218] sm:text-3xl">
                    {featured.name}
                  </h2>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      featured.isOpen
                        ? "bg-[#7BE0A0]/45 text-[#1F1218]"
                        : "bg-stone-200 text-stone-600"
                    }`}
                  >
                    {featured.isOpen ? "Open now" : "Closed"}
                  </span>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#3A2630]/70 sm:text-sm">
                  <span>{featured.cuisines.join(" · ")}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5 font-bold text-[#1F1218]">
                    <Star className="h-3.5 w-3.5 fill-[#FFB23F] text-[#FFB23F]" />
                    {featured.rating.toFixed(1)}
                  </span>
                  {featured.etaMinutes !== null && (
                    <>
                      <span>·</span>
                      <span>{featured.etaMinutes} min</span>
                    </>
                  )}
                  {featured.distanceKm !== null && (
                    <>
                      <span>·</span>
                      <span>{featured.distanceKm.toFixed(1)} km</span>
                    </>
                  )}
                </p>
              </div>
            </button>

            {/* 2/3-Column Photo Grid */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {gridRestaurants.map((rest) => (
                <button
                  key={rest.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(rest.id);
                    setMenuRestaurant(rest);
                    setMenuOnlySafe(false);
                  }}
                  className="group flex flex-col overflow-hidden rounded-3xl bg-white text-left shadow-sm ring-1 ring-[#E6D4BC] transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#3A2630]/10"
                >
                  <div className="relative h-36 overflow-hidden">
                    <img
                      src={resolveFoodImage(rest.name, rest.cuisines)}
                      alt={rest.name}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    {rest.injectionFiltered && (
                      <span
                        title="Prompt injection stripped"
                        className="absolute right-2.5 top-2.5 rounded-full bg-[#1F1218]/80 p-1.5 text-[#7BE0A0]"
                      >
                        <ShieldCheck className="h-3 w-3" />
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="truncate text-sm font-bold text-[#1F1218]">{rest.name}</div>
                      <div className="mt-0.5 truncate text-xs text-[#3A2630]/60">
                        {rest.cuisines.join(" · ")}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] font-semibold text-[#3A2630]/75">
                        <span className="inline-flex items-center gap-0.5 text-[#1F1218]">
                          <Star className="h-3 w-3 fill-[#FFB23F] text-[#FFB23F]" />
                          {rest.rating.toFixed(1)}
                        </span>
                        {rest.etaMinutes !== null && (
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="h-3 w-3" />
                            {rest.etaMinutes}m
                          </span>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          rest.isOpen
                            ? "bg-[#7BE0A0]/45 text-[#1F1218]"
                            : "bg-stone-200 text-stone-600"
                        }`}
                      >
                        {rest.isOpen ? "Open now" : "Closed"}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
