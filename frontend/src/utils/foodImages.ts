export const GENIE_MASCOT_URL = "/images/genie-mascot.jpg";
export const HERO_DOSA_URL = "/images/hero-dosa.jpg";

const CUISINE_IMAGE_MAP: Record<string, string> = {
  "south indian": "/images/hero-dosa.jpg",
  biryani: "/images/dish-biryani.jpg",
  "north indian": "/images/dish-north-indian.jpg",
  chinese: "/images/dish-chinese.jpg",
  "street food": "/images/dish-street-food.jpg",
  healthy: "/images/dish-healthy.jpg",
  desserts: "/images/dish-desserts.jpg",
  seafood: "/images/dish-seafood.jpg",
  coffee: "/images/dish-coffee.jpg",
};

/**
 * Deterministically picks a bundled editorial food photograph based on dish name,
 * category, or restaurant cuisines. Zero flaky external image URLs.
 */
export function resolveFoodImage(
  name?: string,
  cuisines?: readonly string[] | string,
): string {
  const haystack = `${name ?? ""} ${Array.isArray(cuisines) ? cuisines.join(" ") : cuisines ?? ""}`.toLowerCase();

  if (/(coffee|chai|tea|latte|filter|lassi|beverage|drink)/.test(haystack)) {
    return "/images/dish-coffee.jpg";
  }
  if (/(biryani|pulao|dum|mandi|rice bowl)/.test(haystack)) {
    return "/images/dish-biryani.jpg";
  }
  if (/(dosa|idli|vada|uttapam|upma|pongal|appam|sambar|south indian)/.test(haystack)) {
    return "/images/hero-dosa.jpg";
  }
  if (/(prawn|shrimp|fish|crab|squid|seafood|coastal|koliwada)/.test(haystack)) {
    return "/images/dish-seafood.jpg";
  }
  if (/(gulab|jamun|rasmalai|halwa|kheer|kulfi|dessert|sweet|cake|brownie|ice cream|payasam|laddu)/.test(haystack)) {
    return "/images/dish-desserts.jpg";
  }
  if (/(noodle|fried rice|manchurian|momos|hakka|schezwan|chilli|chinese|asian|dim sum|spring roll)/.test(haystack)) {
    return "/images/dish-chinese.jpg";
  }
  if (/(chaat|pani puri|dabeli|vada pav|bhel|samosa|pav bhaji|kathi|roll|tikki|street food|pakora)/.test(haystack)) {
    return "/images/dish-street-food.jpg";
  }
  if (/(salad|bowl|quinoa|sprout|healthy|grilled|oats|smoothie|khichdi|protein)/.test(haystack)) {
    return "/images/dish-healthy.jpg";
  }
  if (/(butter chicken|paneer|tikka|naan|roti|dal|makhani|paratha|korma|curry|masala|tandoori|north indian|kebab)/.test(haystack)) {
    return "/images/dish-north-indian.jpg";
  }

  if (Array.isArray(cuisines)) {
    for (const cuisine of cuisines) {
      const mapped = CUISINE_IMAGE_MAP[cuisine.trim().toLowerCase()];
      if (mapped) return mapped;
    }
  } else if (typeof cuisines === "string") {
    const mapped = CUISINE_IMAGE_MAP[cuisines.trim().toLowerCase()];
    if (mapped) return mapped;
  }

  return "/images/dish-biryani.jpg";
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TG";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}
