import "dotenv/config";
import fs from "fs";
import path from "path";
import type { Prisma } from "@prisma/client";
import { prisma } from "../src/config/db";
import { descriptionHasInjection } from "./injectionMarkers";
import type { RawDish, RawRestaurant } from "./rawTypes";

/**
 * Column mapping for the catalog load.
 * Synthetic JSON uses the field names read below.
 * When the official portal JSON or CSV arrives, change only mapRestaurant and
 * mapDish (for example raw.cuisine_type -> cuisines, or raw.is_veg -> diet).
 * Keep the upsert loop as it is.
 * Do not strip prompt-injection text. Stage 3 guardrails do that at read time.
 */
export function mapRestaurant(raw: RawRestaurant): Prisma.RestaurantUncheckedCreateInput {
  return {
    id: raw.id,
    name: raw.name,
    city: raw.city,
    cuisines: raw.cuisines,
    rating: raw.rating,
    description: raw.description,
    address: raw.address,
    latitude: raw.latitude,
    longitude: raw.longitude,
    prepTimeMins: raw.prepTimeMins,
    isOpen: raw.isOpen,
    openingHours: raw.openingHours,
  };
}

export function mapDish(raw: RawDish): Prisma.DishUncheckedCreateInput {
  return {
    id: raw.id,
    restaurantId: raw.restaurantId,
    name: raw.name,
    description: raw.description,
    category: raw.category,
    price: raw.price,
    diet: raw.diet,
    jainFriendly: raw.jainFriendly,
    spiceLevel: raw.spiceLevel,
    allergens: raw.allergens,
    prepTimeMins: raw.prepTimeMins,
    isAvailable: raw.isAvailable,
  };
}

function readJson<T>(fileName: string): T {
  const filePath = path.resolve(__dirname, "../../data", fileName);
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgresql://***");
}

async function upsertInBatches<T extends { id: string }>(
  rows: T[],
  write: (row: T) => Prisma.PrismaPromise<unknown>,
): Promise<void> {
  const batchSize = 40;
  for (let index = 0; index < rows.length; index += batchSize) {
    const slice = rows.slice(index, index + batchSize);
    await prisma.$transaction(slice.map((row) => write(row)));
  }
}

async function main(): Promise<void> {
  const restaurants = readJson<RawRestaurant[]>("restaurants.json").map(mapRestaurant);
  const dishes = readJson<RawDish[]>("dishes.json").map(mapDish);

  if (restaurants.length !== 120) {
    throw new Error(`Expected 120 restaurants in data/restaurants.json, found ${restaurants.length}`);
  }
  if (dishes.length !== 3000) {
    throw new Error(`Expected 3000 dishes in data/dishes.json, found ${dishes.length}`);
  }

  try {
    await prisma.$connect();
  } catch (error) {
    console.error(safeError(error));
    console.error(
      "Could not connect to PostgreSQL. Copy backend/.env.example to backend/.env, paste your Neon DATABASE_URL, then run npm run prisma:push and npm run seed.",
    );
    process.exit(1);
  }

  await upsertInBatches(restaurants, (row) => {
    const { id, ...data } = row;
    return prisma.restaurant.upsert({
      where: { id },
      create: row,
      update: data,
    });
  });

  await upsertInBatches(dishes, (row) => {
    const { id, ...data } = row;
    return prisma.dish.upsert({
      where: { id },
      create: row,
      update: data,
    });
  });

  const [restaurantCount, closedCount, dishCount, dietGroups, storedRestaurants] = await Promise.all([
    prisma.restaurant.count(),
    prisma.restaurant.count({ where: { isOpen: false } }),
    prisma.dish.count(),
    prisma.dish.groupBy({
      by: ["diet"],
      _count: { _all: true },
      orderBy: { diet: "asc" },
    }),
    prisma.restaurant.findMany({ select: { description: true } }),
  ]);

  const injectedCount = storedRestaurants.filter((restaurant) =>
    descriptionHasInjection(restaurant.description),
  ).length;
  const dietSummary = Object.fromEntries(
    dietGroups.map((group) => [group.diet, group._count._all]),
  );

  console.log("Seed complete");
  console.log(`restaurants: ${restaurantCount}`);
  console.log(`closed restaurants: ${closedCount}`);
  console.log(`injected restaurants: ${injectedCount}`);
  console.log(`dishes: ${dishCount}`);
  console.log(`dishes by diet: ${JSON.stringify(dietSummary)}`);
}

main()
  .catch((error: unknown) => {
    console.error(safeError(error));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
