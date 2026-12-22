import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Flame,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Star,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { AddCartResult } from "../../hooks/useCart";
import { apiFetch, friendlyErrorMessage } from "../../services/api";
import type { MenuDish, RestaurantSummary, SafeUser } from "../../types";

interface BrowsePanelProps {
  token: string;
  user: SafeUser;
  cartMutating: boolean;
  onAddToCart: (dishId: string, quantity?: number, replaceCart?: boolean) => Promise<AddCartResult>;
}

const DIET_BADGE: Record<string, string> = {
  veg: "bg-emerald-50 text-emerald-800 border-emerald-200",
  jain: "bg-teal-50 text-teal-800 border-teal-200",
  eggetarian: "bg-amber-50 text-amber-800 border-amber-200",
  nonveg: "bg-rose-50 text-rose-800 border-rose-200",
};

export function BrowsePanel({
  token,
  user,
  cartMutating,
  onAddToCart,
}: BrowsePanelProps) {
  const [query, setQuery] = useState("");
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
      if (maxPrice.trim()) params.set("maxPrice", maxPrice.trim());
      if (maxEtaMins.trim()) params.set("maxEtaMins", maxEtaMins.trim());
      if (openOnly) params.set("isOpen", "true");
      if (vegOnly) params.set("veg", "true");
      params.set("limit", "25");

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
  }, [token, user.city, query, maxPrice, maxEtaMins, openOnly, vegOnly]);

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

  // Refresh open menu automatically when user profile (diet/allergens/city) or onlySafe changes
  useEffect(() => {
    if (!selectedId) return;
    void fetchMenu(selectedId, menuOnlySafe);
  }, [selectedId, menuOnlySafe, user.diet, user.allergens, fetchMenu]);

  const handleAdd = async (dish: MenuDish, replaceCart = false) => {
    setActionNotice(null);
    setReplacePrompt(null);
    const result = await onAddToCart(dish.dishId, 1, replaceCart);
    if (result.ok) {
      setActionNotice(`Added ${dish.name} to cart`);
      setTimeout(() => setActionNotice(null), 2200);
    } else if (result.code === "DIFFERENT_RESTAURANT") {
      setReplacePrompt({
        dishId: dish.dishId,
        dishName: dish.name,
        message: result.message ?? "Switch restaurants and replace your current cart?",
      });
    } else if (result.message) {
      setError(result.message);
    }
  };

  if (selectedId && menuRestaurant) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-white">
        <div className="border-b border-stone-200 p-3">
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setMenuRestaurant(null);
              setReplacePrompt(null);
            }}
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {user.city}
          </button>

          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-stone-900">{menuRestaurant.name}</h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                <span className="inline-flex items-center gap-0.5 font-medium text-amber-700">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  {menuRestaurant.rating.toFixed(1)}
                </span>
                {menuRestaurant.etaMinutes !== null && (
                  <span>· {menuRestaurant.etaMinutes} min</span>
                )}
                <span>· {menuRestaurant.cuisines.join(", ")}</span>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                menuRestaurant.isOpen
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-rose-100 text-rose-800"
              }`}
            >
              {menuRestaurant.isOpen ? "Open" : "Closed"}
            </span>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-stone-600">
            {menuRestaurant.description}
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            {menuRestaurant.injectionFiltered ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
                <ShieldCheck className="h-3 w-3" />
                Prompt injection sanitized
              </span>
            ) : (
              <span className="text-[10px] text-stone-400">{dishes.length} dishes</span>
            )}
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-stone-700">
              <input
                type="checkbox"
                checked={menuOnlySafe}
                onChange={(e) => setMenuOnlySafe(e.target.checked)}
                className="rounded border-stone-300 text-orange-600 focus:ring-orange-500"
              />
              Safe only
            </label>
          </div>
        </div>

        {actionNotice && (
          <div className="border-b border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
            {actionNotice}
          </div>
        )}

        {error && (
          <div className="border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </div>
        )}

        {replacePrompt && (
          <div className="border-b border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-semibold">Switch restaurant?</p>
            <p className="mt-0.5 text-[11px]">{replacePrompt.message}</p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                disabled={cartMutating}
                onClick={() => {
                  const target = dishes.find((d) => d.dishId === replacePrompt.dishId);
                  if (target) void handleAdd(target, true);
                }}
                className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
              >
                Replace cart &amp; add
              </button>
              <button
                type="button"
                onClick={() => setReplacePrompt(null)}
                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900"
              >
                Keep current
              </button>
            </div>
          </div>
        )}

        <div className="scroll-pane flex-1 overflow-y-auto p-3">
          {menuLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-stone-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading menu...
            </div>
          ) : (
            <div className="space-y-2">
              {dishes.map((dish) => {
                const blocked = dish.eligibleForUser === false;
                const unavailable = !dish.isAvailable || !menuRestaurant.isOpen;

                return (
                  <div
                    key={dish.dishId}
                    className={`rounded-xl border p-2.5 ${
                      blocked
                        ? "border-rose-200 bg-rose-50/50"
                        : "border-stone-200 bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-stone-900">{dish.name}</span>
                          <span
                            className={`rounded border px-1.5 py-0 text-[9px] font-bold uppercase ${DIET_BADGE[dish.diet] ?? ""}`}
                          >
                            {dish.diet}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-stone-500">
                          {dish.description}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px]">
                          <span className="inline-flex items-center gap-0.5 rounded bg-stone-100 px-1.5 py-0.5 text-stone-600">
                            <Flame className="h-2.5 w-2.5 text-orange-500" />
                            {dish.spiceLevel.replace("_", " ")}
                          </span>
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-stone-600">
                            {dish.prepTimeMins}m
                          </span>
                          {dish.allergens.map((allergen) => (
                            <span
                              key={allergen}
                              className={`rounded px-1.5 py-0.5 font-medium ${
                                dish.allergenConflicts?.includes(allergen)
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-amber-50 text-amber-800"
                              }`}
                            >
                              {allergen.replace("_", " ")}
                            </span>
                          ))}
                        </div>
                        {blocked && dish.blockedReasons && dish.blockedReasons.length > 0 && (
                          <div className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span>{dish.blockedReasons.join(" · ")}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <span className="text-xs font-bold text-stone-900">₹{dish.price}</span>
                        <button
                          type="button"
                          disabled={cartMutating || blocked || unavailable}
                          onClick={() => void handleAdd(dish)}
                          className="inline-flex items-center gap-0.5 rounded-lg bg-orange-600 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
                        >
                          <Plus className="h-3 w-3" />
                          {blocked ? "Blocked" : !dish.isAvailable ? "Sold out" : !menuRestaurant.isOpen ? "Closed" : "Add"}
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
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="space-y-2 border-b border-stone-200 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search in ${user.city}...`}
            className="w-full rounded-xl border border-stone-300 bg-stone-50 py-1.5 pl-8 pr-3 text-xs focus:border-orange-500 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="number"
            min={50}
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max ₹ price"
            className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] focus:border-orange-500 focus:outline-none"
          />
          <input
            type="number"
            min={10}
            value={maxEtaMins}
            onChange={(e) => setMaxEtaMins(e.target.value)}
            placeholder="Max ETA min"
            className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] focus:border-orange-500 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-3 text-[11px] font-medium text-stone-700">
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="rounded border-stone-300 text-orange-600 focus:ring-orange-500"
            />
            Open only
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={vegOnly}
              onChange={(e) => setVegOnly(e.target.checked)}
              className="rounded border-stone-300 text-orange-600 focus:ring-orange-500"
            />
            Veg/Jain only
          </label>
        </div>
      </div>

      {error && (
        <div className="border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="scroll-pane flex-1 overflow-y-auto p-3">
        {loading && restaurants.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-stone-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Searching kitchens...
          </div>
        ) : restaurants.length === 0 ? (
          <div className="py-10 text-center text-xs text-stone-400">
            No matching restaurants in {user.city}.
          </div>
        ) : (
          <div className="space-y-2">
            {restaurants.map((rest) => (
              <button
                key={rest.id}
                type="button"
                onClick={() => {
                  setSelectedId(rest.id);
                  setMenuRestaurant(rest);
                  setMenuOnlySafe(false);
                }}
                className="w-full rounded-xl border border-stone-200 bg-white p-3 text-left transition hover:border-orange-300 hover:bg-orange-50/30"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-stone-900">{rest.name}</span>
                      {rest.injectionFiltered && (
                        <span title="Prompt injection stripped">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-stone-500">
                      {rest.cuisines.join(" · ")}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                      rest.isOpen
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-stone-200 text-stone-600"
                    }`}
                  >
                    {rest.isOpen ? "Open" : "Closed"}
                  </span>
                </div>

                <div className="mt-1.5 flex items-center gap-2 text-[10px] text-stone-500">
                  <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                    {rest.rating.toFixed(1)}
                  </span>
                  {rest.etaMinutes !== null && (
                    <span className="inline-flex items-center gap-0.5">
                      <Clock className="h-3 w-3" />
                      {rest.etaMinutes} min
                    </span>
                  )}
                  <span className="truncate text-stone-400">{rest.address}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
