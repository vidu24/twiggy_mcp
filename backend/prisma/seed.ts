import "dotenv/config";
import fs from "fs";
import path from "path";
import type { Diet, Prisma, SpiceLevel } from "@prisma/client";
import { prisma } from "../src/config/db";
import { canonicalizeAllergens } from "../src/guardrails/dietAllergen";
import { sanitizeUntrustedText } from "../src/guardrails/sanitizer";
import type { OfficialDish, OfficialRestaurant } from "./rawTypes";

const OFFICIAL_DATA_DIR = path.resolve(__dirname, "../../data/twiggy_genie_v1");

/**
 * Column mapping for the official Twiggy Genie v1 catalog (`data/twiggy_genie_v1/`).
 * Preserves exact IDs (R001..R120, D0001..D3000) and stores RAW descriptions
 * (including prompt injections) — sanitization happens at read time in Stage 3 guardrails.
 */
export function mapRestaurant(
  raw: OfficialRestaurant,
  avgPrepTimeMins: number,
): Prisma.RestaurantUncheckedCreateInput {
  return {
    id: raw.id,
    name: raw.name,
    city: raw.city,
    cuisines: [raw.cuisine],
    rating: raw.rating,
    description: raw.description,
    address: `${raw.name}, ${raw.city}`,
    latitude: raw.lat,
    longitude: raw.lng,
    prepTimeMins: avgPrepTimeMins,
    isOpen: raw.is_open,
    openingHours: raw.open_hours,
  };
}

function mapDiet(vegType: OfficialDish["veg_type"], jainFriendly: boolean): Diet {
  if (vegType === "veg") {
    return jainFriendly ? "jain" : "veg";
  }
  if (vegType === "egg") {
    return "eggetarian";
  }
  if (vegType === "nonveg") {
    return "nonveg";
  }
  throw new Error(`Unknown veg_type: ${String(vegType)}`);
}

function mapSpiceLevel(level: number): SpiceLevel {
  if (level <= 1) return "mild";
  if (level === 2) return "medium";
  if (level <= 4) return "spicy";
  return "extra_spicy";
}

export function mapDish(
  raw: OfficialDish,
  restaurantCuisine: string,
): Prisma.DishUncheckedCreateInput {
  return {
    id: raw.id,
    restaurantId: raw.restaurant_id,
    name: raw.name,
    description: "",
    category: restaurantCuisine,
    price: Math.round(raw.price),
    diet: mapDiet(raw.veg_type, raw.jain_friendly),
    jainFriendly: Boolean(raw.jain_friendly),
    spiceLevel: mapSpiceLevel(raw.spice_level),
    allergens: canonicalizeAllergens(raw.allergens),
    prepTimeMins: Math.round(raw.prep_minutes),
    isAvailable: true,
  };
}

function readJson<T>(fileName: string): T {
  const filePath = path.join(OFFICIAL_DATA_DIR, fileName);
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgresql://***");
}

async function upsertInBatches<T extends { id: string }>(
  label: string,
  rows: T[],
  write: (row: T) => Prisma.PrismaPromise<unknown>,
): Promise<void> {
  const batchSize = 40;
  const totalBatches = Math.ceil(rows.length / batchSize);
  for (let index = 0; index < rows.length; index += batchSize) {
    const slice = rows.slice(index, index + batchSize);
    await prisma.$transaction(slice.map((row) => write(row)));
    const batchNum = Math.floor(index / batchSize) + 1;
    if (batchNum === 1 || batchNum % 10 === 0 || batchNum === totalBatches) {
      console.log(`  upserted ${label}: batch ${batchNum}/${totalBatches}`);
    }
  }
}

async function getCounts() {
  const [users, restaurants, dishes, orders, carts, chatSessions] = await Promise.all([
    prisma.user.count(),
    prisma.restaurant.count(),
    prisma.dish.count(),
    prisma.order.count(),
    prisma.cart.count(),
    prisma.chatSession.count(),
  ]);
  return { users, restaurants, dishes, orders, carts, chatSessions };
}

async function main(): Promise<void> {
  const resetCatalog = process.argv.includes("--reset-catalog");

  const rawRestaurants = readJson<OfficialRestaurant[]>("restaurants.json");
  const rawDishes = readJson<OfficialDish[]>("dishes.json");

  if (rawRestaurants.length !== 120) {
    throw new Error(
      `Expected 120 restaurants in data/twiggy_genie_v1/restaurants.json, found ${rawRestaurants.length}`,
    );
  }
  if (rawDishes.length !== 3000) {
    throw new Error(
      `Expected 3000 dishes in data/twiggy_genie_v1/dishes.json, found ${rawDishes.length}`,
    );
  }

  const cuisineByRestaurant = new Map(rawRestaurants.map((r) => [r.id, r.cuisine]));
  const prepAccumulator = new Map<string, { sum: number; count: number }>();
  for (const dish of rawDishes) {
    const entry = prepAccumulator.get(dish.restaurant_id) ?? { sum: 0, count: 0 };
    entry.sum += dish.prep_minutes;
    entry.count += 1;
    prepAccumulator.set(dish.restaurant_id, entry);
  }

  const restaurants = rawRestaurants.map((raw) => {
    const acc = prepAccumulator.get(raw.id);
    const avgPrep = acc && acc.count > 0 ? Math.round(acc.sum / acc.count) : 20;
    return mapRestaurant(raw, avgPrep);
  });

  const dishes = rawDishes.map((raw) => {
    const cuisine = cuisineByRestaurant.get(raw.restaurant_id);
    if (!cuisine) {
      throw new Error(`Dish ${raw.id} references unknown restaurant ${raw.restaurant_id}`);
    }
    return mapDish(raw, cuisine);
  });

  try {
    await prisma.$connect();
  } catch (error) {
    console.error(safeError(error));
    console.error(
      "Could not connect to PostgreSQL. Check backend/.env DATABASE_URL (never print it) and re-run.",
    );
    process.exit(1);
  }

  const before = await getCounts();
  console.log(`Before seed: ${JSON.stringify(before)}`);

  if (resetCatalog) {
    console.log("Resetting catalog tables (preserving User accounts)...");
    await prisma.$transaction(
      async (tx) => {
        await tx.cartItem.deleteMany();
        await tx.cart.deleteMany();
        await tx.orderItem.deleteMany();
        await tx.order.deleteMany();
        await tx.orderConfirmation.deleteMany();
        await tx.chatMessage.deleteMany();
        await tx.chatSession.deleteMany();
        await tx.dish.deleteMany();
        await tx.restaurant.deleteMany();

        await tx.restaurant.createMany({ data: restaurants });
        const chunkSize = 500;
        for (let i = 0; i < dishes.length; i += chunkSize) {
          await tx.dish.createMany({ data: dishes.slice(i, i + chunkSize) });
        }
      },
      { maxWait: 10_000, timeout: 60_000 },
    );
  } else {
    await upsertInBatches("restaurants", restaurants, (row) => {
      const { id, ...data } = row;
      return prisma.restaurant.upsert({
        where: { id },
        create: row,
        update: data,
      });
    });

    await upsertInBatches("dishes", dishes, (row) => {
      const { id, ...data } = row;
      return prisma.dish.upsert({
        where: { id },
        create: row,
        update: data,
      });
    });
  }

  const [after, closedCount, dietGroups, spiceGroups, storedRestaurants, sampleR1, sampleD1] =
    await Promise.all([
      getCounts(),
      prisma.restaurant.count({ where: { isOpen: false } }),
      prisma.dish.groupBy({
        by: ["diet"],
        _count: { _all: true },
        orderBy: { diet: "asc" },
      }),
      prisma.dish.groupBy({
        by: ["spiceLevel"],
        _count: { _all: true },
        orderBy: { spiceLevel: "asc" },
      }),
      prisma.restaurant.findMany({ select: { id: true, description: true } }),
      prisma.restaurant.findUnique({ where: { id: "R001" }, select: { id: true, name: true } }),
      prisma.dish.findUnique({ where: { id: "D0001" }, select: { id: true, name: true } }),
    ]);

  const injectedIds = storedRestaurants
    .filter((restaurant) => sanitizeUntrustedText(restaurant.description).flagged)
    .map((restaurant) => restaurant.id)
    .sort();
  const dietSummary = Object.fromEntries(
    dietGroups.map((group) => [group.diet, group._count._all]),
  );
  const spiceSummary = Object.fromEntries(
    spiceGroups.map((group) => [group.spiceLevel, group._count._all]),
  );

  console.log("Official twiggy_genie_v1 seed complete");
  console.log(`After seed: ${JSON.stringify(after)}`);
  console.log(`closed restaurants: ${closedCount}`);
  console.log(`injected restaurants (${injectedIds.length}): ${JSON.stringify(injectedIds)}`);
  console.log(`dishes by diet: ${JSON.stringify(dietSummary)}`);
  console.log(`dishes by spiceLevel: ${JSON.stringify(spiceSummary)}`);
  console.log(`sample IDs: ${JSON.stringify({ R001: sampleR1, D0001: sampleD1 })}`);
}

main()
  .catch((error: unknown) => {
    const msg = safeError(error);
    console.error(msg);
    if (/prepared statement/i.test(msg)) {
      console.error(
        "Hint: if Neon's pooled URL (-pooler) hits a prepared-statement error, temporarily use Neon's direct/unpooled connection string for seeding.",
      );
    }
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
