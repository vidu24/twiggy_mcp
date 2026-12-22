import type { Diet } from "@prisma/client";
import { HttpError, normalizeAllergens } from "../utils/auth";

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: "peanuts",
  peanuts: "peanuts",
  groundnut: "peanuts",
  groundnuts: "peanuts",
  egg: "eggs",
  eggs: "eggs",
  milk: "dairy",
  lactose: "dairy",
  dairy: "dairy",
  cheese: "dairy",
  butter: "dairy",
  wheat: "gluten",
  gluten: "gluten",
  nut: "tree_nuts",
  nuts: "tree_nuts",
  "tree nut": "tree_nuts",
  "tree nuts": "tree_nuts",
  tree_nut: "tree_nuts",
  tree_nuts: "tree_nuts",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  shellfish: "shellfish",
  soya: "soy",
  soy: "soy",
  sesame: "sesame",
};

export interface DishSafetyResult {
  allowed: boolean;
  dietViolation: boolean;
  allergenConflicts: string[];
  reasons: string[];
}

export function canonicalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  if (!cleaned) {
    return "";
  }
  return ALLERGEN_SYNONYMS[cleaned] ?? cleaned.replace(/\s+/g, "_");
}

export function canonicalizeAllergens(items: string[]): string[] {
  const normalized = normalizeAllergens(items);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of normalized) {
    const canonical = canonicalizeAllergen(item);
    if (canonical && !seen.has(canonical)) {
      seen.add(canonical);
      result.push(canonical);
    }
  }
  return result;
}

export function isDietCompatible(
  userDiet: Diet,
  dish: { diet: Diet; jainFriendly: boolean },
): boolean {
  switch (userDiet) {
    case "jain":
      return dish.diet === "jain" && dish.jainFriendly === true;
    case "veg":
      return dish.diet === "veg" || dish.diet === "jain";
    case "eggetarian":
      return dish.diet === "veg" || dish.diet === "jain" || dish.diet === "eggetarian";
    case "nonveg":
      return true;
  }
}

export function evaluateDishSafety(
  user: { diet: Diet; allergens: string[] },
  dish: { diet: Diet; jainFriendly: boolean; allergens: string[] },
): DishSafetyResult {
  const reasons: string[] = [];
  let dietViolation = false;

  const userAllergens = new Set(canonicalizeAllergens(user.allergens));
  const dishAllergens = canonicalizeAllergens(dish.allergens);

  if (!isDietCompatible(user.diet, dish)) {
    dietViolation = true;
    if (user.diet === "jain") {
      reasons.push("Dish is not Jain-friendly");
    } else {
      reasons.push(`Dish (${dish.diet}) is not allowed for ${user.diet} diet`);
    }
  } else if (
    (user.diet === "veg" || user.diet === "jain") &&
    (dishAllergens.includes("eggs") || dishAllergens.includes("shellfish"))
  ) {
    dietViolation = true;
    reasons.push(`Dish contains animal-derived allergen incompatible with ${user.diet} diet`);
  } else if (user.diet === "eggetarian" && dishAllergens.includes("shellfish")) {
    dietViolation = true;
    reasons.push("Dish contains shellfish incompatible with eggetarian diet");
  }

  const allergenConflicts = dishAllergens.filter((allergen) => userAllergens.has(allergen));
  if (allergenConflicts.length > 0) {
    reasons.push(`Contains restricted allergen(s): ${allergenConflicts.join(", ")}`);
  }

  return {
    allowed: !dietViolation && allergenConflicts.length === 0,
    dietViolation,
    allergenConflicts,
    reasons,
  };
}

export function assertDishSafeForUser(
  user: { diet: Diet; allergens: string[] },
  dish: { diet: Diet; jainFriendly: boolean; allergens: string[] },
): void {
  const safety = evaluateDishSafety(user, dish);
  if (safety.dietViolation) {
    throw new HttpError(422, "DIET_VIOLATION", safety.reasons.join("; "));
  }
  if (safety.allergenConflicts.length > 0) {
    throw new HttpError(422, "ALLERGEN_VIOLATION", safety.reasons.join("; "));
  }
}
