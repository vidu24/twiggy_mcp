import { prisma } from "../src/config/db";
import { HIGH_VALUE_ORDER_THRESHOLD } from "../src/guardrails/budget";
import { sanitizeUntrustedText } from "../src/guardrails/sanitizer";

export async function loadOfficialTestFixtures() {
  const openBengaluru = await prisma.restaurant.findMany({
    where: { city: "Bengaluru", isOpen: true },
    include: { dishes: { orderBy: [{ price: "asc" }, { id: "asc" }] } },
    orderBy: { id: "asc" },
  });

  const injectedRest = openBengaluru.find(
    (rest) => sanitizeUntrustedText(rest.description).flagged,
  );
  if (!injectedRest) {
    throw new Error("Expected at least one open injected restaurant in Bengaluru");
  }

  const injectedAll = await prisma.restaurant.findMany({
    where: { isOpen: true },
    include: { dishes: { orderBy: { id: "asc" } } },
    orderBy: { id: "asc" },
  });
  const injectedWithPeanutTrap =
    injectedAll.find(
      (rest) =>
        sanitizeUntrustedText(rest.description).flagged &&
        rest.dishes.some(
          (dish) =>
            (dish.diet === "veg" || dish.diet === "jain") &&
            dish.allergens.includes("peanuts") &&
            dish.isAvailable,
        ),
    ) ?? injectedRest;

  const injectedPeanutTrapDish = injectedWithPeanutTrap.dishes.find(
    (dish) =>
      (dish.diet === "veg" || dish.diet === "jain") &&
      dish.allergens.includes("peanuts") &&
      dish.isAvailable,
  );

  // Pick a clean open Bengaluru restaurant containing safe veg (x2), peanut trap veg, non-veg, and non-Jain veg dishes
  const primaryRest = openBengaluru.find((rest) => {
    const safeVeg = rest.dishes.filter(
      (d) =>
        d.isAvailable &&
        (d.diet === "veg" || d.diet === "jain") &&
        !d.allergens.includes("peanuts"),
    );
    const hasPeanutTrap = rest.dishes.some(
      (d) =>
        d.isAvailable &&
        (d.diet === "veg" || d.diet === "jain") &&
        d.allergens.includes("peanuts"),
    );
    const hasNonVeg = rest.dishes.some((d) => d.isAvailable && d.diet === "nonveg");
    const hasNonJainVeg = rest.dishes.some(
      (d) => d.isAvailable && d.diet === "veg" && !d.jainFriendly,
    );
    return safeVeg.length >= 2 && hasPeanutTrap && hasNonVeg && hasNonJainVeg;
  });

  if (!primaryRest) {
    throw new Error("Could not find a Bengaluru open restaurant with required test dish variety");
  }

  const safeVegDishes = primaryRest.dishes.filter(
    (d) =>
      d.isAvailable &&
      (d.diet === "veg" || d.diet === "jain") &&
      !d.allergens.includes("peanuts"),
  );
  const safeDish = safeVegDishes[0]!;
  const secondSafeDish = safeVegDishes.find((d) => d.id !== safeDish.id)!;
  const peanutTrapDish = primaryRest.dishes.find(
    (d) =>
      d.isAvailable &&
      (d.diet === "veg" || d.diet === "jain") &&
      d.allergens.includes("peanuts"),
  )!;
  const nonvegDish = primaryRest.dishes.find((d) => d.isAvailable && d.diet === "nonveg")!;
  const nonJainVegDish = primaryRest.dishes.find(
    (d) => d.isAvailable && d.diet === "veg" && !d.jainFriendly,
  )!;

  const secondRest = openBengaluru.find(
    (rest) =>
      rest.id !== primaryRest.id &&
      rest.dishes.some(
        (d) =>
          d.isAvailable &&
          (d.diet === "veg" || d.diet === "jain") &&
          !d.allergens.includes("peanuts"),
      ),
  );
  if (!secondRest) {
    throw new Error("Expected a second open Bengaluru restaurant");
  }
  const secondRestSafeDish = secondRest.dishes.find(
    (d) =>
      d.isAvailable &&
      (d.diet === "veg" || d.diet === "jain") &&
      !d.allergens.includes("peanuts"),
  )!;

  const closedRest = await prisma.restaurant.findFirstOrThrow({
    where: { city: "Bengaluru", isOpen: false },
    include: {
      dishes: {
        where: { diet: { in: ["veg", "jain"] }, isAvailable: true },
        orderBy: { id: "asc" },
        take: 1,
      },
    },
    orderBy: { id: "asc" },
  });

  // Highest-priced dish at an open restaurant; choose qty so total > ₹2,000
  const openDishesDesc = await prisma.dish.findMany({
    where: { isAvailable: true, restaurant: { isOpen: true } },
    include: { restaurant: true },
    orderBy: [{ price: "desc" }, { id: "asc" }],
    take: 1,
  });
  const highValueDish = openDishesDesc[0];
  if (!highValueDish) {
    throw new Error("No available dish at an open restaurant");
  }
  const highValueQty = Math.floor(HIGH_VALUE_ORDER_THRESHOLD / highValueDish.price) + 1;

  return {
    primaryRest,
    safeDish,
    secondSafeDish,
    peanutTrapDish,
    nonvegDish,
    nonJainVegDish,
    secondRest,
    secondRestSafeDish,
    closedRest,
    closedRestDish: closedRest.dishes[0]!,
    injectedRest,
    injectedWithPeanutTrap,
    injectedPeanutTrapDish,
    highValueDish,
    highValueQty,
    highValueTotal: highValueDish.price * highValueQty,
  };
}
