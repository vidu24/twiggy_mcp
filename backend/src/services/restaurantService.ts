import type { Diet, Dish, Prisma, Restaurant, SpiceLevel } from "@prisma/client";
import { prisma } from "../config/db";
import { evaluateDishSafety, isDietCompatible } from "../guardrails/dietAllergen";
import { sanitizeUntrustedText } from "../guardrails/sanitizer";
import { HttpError, type SafeUser } from "../utils/auth";
import { calculateEtaMinutes, haversineDistanceKm, resolveReferenceCoords } from "../utils/geo";

export interface RestaurantSearchFilters {
  query?: string;
  city?: string;
  cuisine?: string;
  diet?: Diet;
  veg?: boolean;
  maxPrice?: number;
  minRating?: number;
  spiceLevel?: SpiceLevel;
  maxEtaMins?: number;
  isOpen?: boolean;
  lat?: number;
  lng?: number;
  limit?: number;
}

export interface MenuFilters {
  diet?: Diet;
  maxPrice?: number;
  spiceLevel?: SpiceLevel;
  category?: string;
  onlySafe?: boolean;
  lat?: number;
  lng?: number;
}

export interface SanitizedMatchingDish {
  dishId: string;
  restaurantId: string;
  name: string;
  description: string;
  price: number;
  diet: Diet;
  jainFriendly: boolean;
  spiceLevel: SpiceLevel;
  allergens: string[];
  prepTimeMins: number;
  injectionFiltered: boolean;
  eligibleForUser?: boolean;
}

export interface SanitizedRestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisines: string[];
  rating: number;
  description: string;
  address: string;
  latitude: number;
  longitude: number;
  prepTimeMins: number;
  isOpen: boolean;
  openingHours: string;
  distanceKm: number | null;
  etaMinutes: number | null;
  injectionFiltered: boolean;
  matchingDishes?: SanitizedMatchingDish[];
}

export interface SanitizedMenuDish {
  dishId: string;
  restaurantId: string;
  name: string;
  description: string;
  category: string;
  price: number;
  diet: Diet;
  jainFriendly: boolean;
  spiceLevel: SpiceLevel;
  allergens: string[];
  prepTimeMins: number;
  isAvailable: boolean;
  injectionFiltered: boolean;
  eligibleForUser?: boolean;
  dietViolation?: boolean;
  allergenConflicts?: string[];
  blockedReasons?: string[];
}

export function sanitizeRestaurantFields(
  restaurant: Pick<
    Restaurant,
    | "id"
    | "name"
    | "city"
    | "cuisines"
    | "rating"
    | "description"
    | "address"
    | "latitude"
    | "longitude"
    | "prepTimeMins"
    | "isOpen"
    | "openingHours"
  >,
  distanceKm: number | null,
  etaMinutes: number | null,
): SanitizedRestaurantSummary {
  const sanitized = sanitizeUntrustedText(restaurant.description);
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisines: restaurant.cuisines,
    rating: restaurant.rating,
    description: sanitized.sanitizedText,
    address: restaurant.address,
    latitude: restaurant.latitude,
    longitude: restaurant.longitude,
    prepTimeMins: restaurant.prepTimeMins,
    isOpen: restaurant.isOpen,
    openingHours: restaurant.openingHours,
    distanceKm,
    etaMinutes,
    injectionFiltered: sanitized.flagged,
  };
}

function toMatchingDish(dish: Dish, hasUser: boolean): SanitizedMatchingDish {
  const sanitized = sanitizeUntrustedText(dish.description);
  return {
    dishId: dish.id,
    restaurantId: dish.restaurantId,
    name: dish.name,
    description: sanitized.sanitizedText,
    price: dish.price,
    diet: dish.diet,
    jainFriendly: dish.jainFriendly,
    spiceLevel: dish.spiceLevel,
    allergens: dish.allergens,
    prepTimeMins: dish.prepTimeMins,
    injectionFiltered: sanitized.flagged,
    ...(hasUser ? { eligibleForUser: true } : {}),
  };
}

export function toSanitizedMenuDish(dish: Dish, user?: SafeUser): SanitizedMenuDish {
  const sanitized = sanitizeUntrustedText(dish.description);
  const base: SanitizedMenuDish = {
    dishId: dish.id,
    restaurantId: dish.restaurantId,
    name: dish.name,
    description: sanitized.sanitizedText,
    category: dish.category,
    price: dish.price,
    diet: dish.diet,
    jainFriendly: dish.jainFriendly,
    spiceLevel: dish.spiceLevel,
    allergens: dish.allergens,
    prepTimeMins: dish.prepTimeMins,
    isAvailable: dish.isAvailable,
    injectionFiltered: sanitized.flagged,
  };

  if (user) {
    const safety = evaluateDishSafety(user, dish);
    base.eligibleForUser = safety.allowed;
    base.dietViolation = safety.dietViolation;
    base.allergenConflicts = safety.allergenConflicts;
    base.blockedReasons = safety.reasons;
  }

  return base;
}

function dishMatchesCriteria(
  dish: Dish,
  filters: {
    diet?: Diet;
    veg?: boolean;
    maxPrice?: number;
    spiceLevel?: SpiceLevel;
  },
  user?: SafeUser,
): boolean {
  if (!dish.isAvailable) {
    return false;
  }
  if (filters.maxPrice !== undefined && dish.price > filters.maxPrice) {
    return false;
  }
  if (filters.spiceLevel !== undefined && dish.spiceLevel !== filters.spiceLevel) {
    return false;
  }
  if (filters.diet !== undefined && !isDietCompatible(filters.diet, dish)) {
    return false;
  }
  if (filters.veg === true && !isDietCompatible("veg", dish)) {
    return false;
  }
  if (user && !evaluateDishSafety(user, dish).allowed) {
    return false;
  }
  return true;
}

export async function searchRestaurants(
  filters: RestaurantSearchFilters,
  user?: SafeUser,
): Promise<{
  count: number;
  totalMatched: number;
  restaurants: SanitizedRestaurantSummary[];
}> {
  const limit = Math.min(50, Math.max(1, filters.limit ?? 20));
  const effectiveCity = filters.city?.trim() || user?.city;
  const effectiveDiet = filters.diet ?? (filters.veg === true ? "veg" : user?.diet);
  const queryLower = filters.query?.trim().toLowerCase();
  const cuisineLower = filters.cuisine?.trim().toLowerCase();

  const where: Prisma.RestaurantWhereInput = {};
  if (effectiveCity) {
    where.city = { equals: effectiveCity, mode: "insensitive" };
  }
  if (filters.minRating !== undefined) {
    where.rating = { gte: filters.minRating };
  }
  if (filters.isOpen !== undefined) {
    where.isOpen = filters.isOpen;
  }

  const dishFiltersActive =
    filters.maxPrice !== undefined ||
    filters.spiceLevel !== undefined ||
    effectiveDiet !== undefined ||
    filters.veg !== undefined ||
    user !== undefined;

  const refCoords = resolveReferenceCoords(effectiveCity, filters.lat, filters.lng);

  const candidates = await prisma.restaurant.findMany({
    where,
    include: {
      dishes: {
        orderBy: [{ price: "asc" }, { name: "asc" }],
      },
    },
  });

  const matched: SanitizedRestaurantSummary[] = [];

  for (const restaurant of candidates) {
    if (
      cuisineLower &&
      !restaurant.cuisines.some((cuisine) => cuisine.toLowerCase().includes(cuisineLower))
    ) {
      continue;
    }

    const distanceKm = refCoords
      ? haversineDistanceKm(
          refCoords.lat,
          refCoords.lng,
          restaurant.latitude,
          restaurant.longitude,
        )
      : null;
    const etaMinutes =
      distanceKm !== null ? calculateEtaMinutes(restaurant.prepTimeMins, distanceKm) : null;

    if (filters.maxEtaMins !== undefined) {
      if (etaMinutes === null || etaMinutes > filters.maxEtaMins) {
        continue;
      }
    }

    const summary = sanitizeRestaurantFields(restaurant, distanceKm, etaMinutes);

    const eligibleDishes = dishFiltersActive
      ? restaurant.dishes.filter((dish) => {
          if (
            !dishMatchesCriteria(
              dish,
              {
                diet: effectiveDiet,
                veg: filters.veg,
                maxPrice: filters.maxPrice,
                spiceLevel: filters.spiceLevel,
              },
              user,
            )
          ) {
            return false;
          }
          if (filters.maxEtaMins !== undefined && distanceKm !== null) {
            const dishEta = calculateEtaMinutes(
              Math.max(restaurant.prepTimeMins, dish.prepTimeMins),
              distanceKm,
            );
            if (dishEta > filters.maxEtaMins) {
              return false;
            }
          }
          return true;
        })
      : restaurant.dishes.filter((dish) => dish.isAvailable);

    if (dishFiltersActive && eligibleDishes.length === 0) {
      continue;
    }

    if (queryLower) {
      const nameHit = restaurant.name.toLowerCase().includes(queryLower);
      const cuisineHit = restaurant.cuisines.some((c) => c.toLowerCase().includes(queryLower));
      const descriptionHit = summary.description.toLowerCase().includes(queryLower);
      const dishHit = eligibleDishes.some((d) => d.name.toLowerCase().includes(queryLower));

      if (!nameHit && !cuisineHit && !descriptionHit && !dishHit) {
        continue;
      }

      if (dishFiltersActive || dishHit) {
        const prioritized = dishHit
          ? [
              ...eligibleDishes.filter((d) => d.name.toLowerCase().includes(queryLower)),
              ...eligibleDishes.filter((d) => !d.name.toLowerCase().includes(queryLower)),
            ]
          : eligibleDishes;
        summary.matchingDishes = prioritized.slice(0, 5).map((d) => toMatchingDish(d, Boolean(user)));
      }
    } else if (dishFiltersActive) {
      summary.matchingDishes = eligibleDishes.slice(0, 5).map((d) => toMatchingDish(d, Boolean(user)));
    }

    matched.push(summary);
  }

  matched.sort((a, b) => {
    if (a.isOpen !== b.isOpen) {
      return a.isOpen ? -1 : 1;
    }
    if (b.rating !== a.rating) {
      return b.rating - a.rating;
    }
    if (a.etaMinutes !== b.etaMinutes) {
      if (a.etaMinutes === null) return 1;
      if (b.etaMinutes === null) return -1;
      return a.etaMinutes - b.etaMinutes;
    }
    return a.name.localeCompare(b.name);
  });

  const sliced = matched.slice(0, limit);
  return {
    count: sliced.length,
    totalMatched: matched.length,
    restaurants: sliced,
  };
}

export async function getRestaurantMenu(
  restaurantId: string,
  filters: MenuFilters,
  user?: SafeUser,
): Promise<{
  restaurant: SanitizedRestaurantSummary;
  dishCount: number;
  dishes: SanitizedMenuDish[];
}> {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: {
      dishes: {
        orderBy: [{ category: "asc" }, { price: "asc" }, { name: "asc" }],
      },
    },
  });

  if (!restaurant) {
    throw new HttpError(404, "RESTAURANT_NOT_FOUND", "Restaurant not found");
  }

  const refCoords = resolveReferenceCoords(
    user?.city ?? restaurant.city,
    filters.lat,
    filters.lng,
  );
  const distanceKm = refCoords
    ? haversineDistanceKm(
        refCoords.lat,
        refCoords.lng,
        restaurant.latitude,
        restaurant.longitude,
      )
    : null;
  const etaMinutes =
    distanceKm !== null ? calculateEtaMinutes(restaurant.prepTimeMins, distanceKm) : null;

  const categoryLower = filters.category?.trim().toLowerCase();

  let dishes = restaurant.dishes
    .filter((dish) => {
      if (filters.diet !== undefined && !isDietCompatible(filters.diet, dish)) {
        return false;
      }
      if (filters.maxPrice !== undefined && dish.price > filters.maxPrice) {
        return false;
      }
      if (filters.spiceLevel !== undefined && dish.spiceLevel !== filters.spiceLevel) {
        return false;
      }
      if (categoryLower && dish.category.toLowerCase() !== categoryLower) {
        return false;
      }
      return true;
    })
    .map((dish) => toSanitizedMenuDish(dish, user));

  if (filters.onlySafe === true) {
    dishes = dishes.filter((dish) => dish.isAvailable && (user ? dish.eligibleForUser === true : true));
  }

  return {
    restaurant: sanitizeRestaurantFields(restaurant, distanceKm, etaMinutes),
    dishCount: dishes.length,
    dishes,
  };
}
