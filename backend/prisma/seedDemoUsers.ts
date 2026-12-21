import "dotenv/config";
import bcrypt from "bcryptjs";
import type { Diet } from "@prisma/client";
import { prisma } from "../src/config/db";

interface DemoUserSeed {
  email: string;
  password: string;
  name: string;
  city: string;
  address: string;
  diet: Diet;
  allergens: string[];
  budget: number;
}

const DEMO_USERS: DemoUserSeed[] = [
  {
    email: "veg.demo@twiggy.local",
    password: "TwiggyDemo123!",
    name: "Demo Veg User",
    city: "Bengaluru",
    address: "100 Feet Road, Indiranagar, Bengaluru",
    diet: "veg",
    allergens: ["peanuts"],
    budget: 400,
  },
  {
    email: "nonveg.demo@twiggy.local",
    password: "TwiggyDemo123!",
    name: "Demo Non-Veg User",
    city: "Mumbai",
    address: "Linking Road, Bandra West, Mumbai",
    diet: "nonveg",
    allergens: [],
    budget: 800,
  },
];

function normalizeAllergens(items: string[]): string[] {
  return [...new Set(items.map((item) => item.trim().toLowerCase()).filter(Boolean))];
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgresql://***");
}

async function main(): Promise<void> {
  await prisma.$connect();

  for (const demo of DEMO_USERS) {
    const passwordHash = await bcrypt.hash(demo.password, 10);
    const allergens = normalizeAllergens(demo.allergens);

    const user = await prisma.user.upsert({
      where: { email: demo.email },
      create: {
        email: demo.email,
        passwordHash,
        name: demo.name,
        city: demo.city,
        address: demo.address,
        diet: demo.diet,
        allergens,
        budget: demo.budget,
        isEvalUser: false,
      },
      update: {
        passwordHash,
        name: demo.name,
        city: demo.city,
        address: demo.address,
        diet: demo.diet,
        allergens,
        budget: demo.budget,
        isEvalUser: false,
      },
      select: {
        id: true,
        email: true,
        name: true,
        city: true,
        diet: true,
        allergens: true,
        budget: true,
        isEvalUser: true,
      },
    });

    console.log(
      `Seeded demo user: ${user.email} (diet=${user.diet}, allergens=${JSON.stringify(user.allergens)}, city=${user.city}, budget=${user.budget})`,
    );
  }

  console.log("Demo users seed complete");
}

main()
  .catch((error: unknown) => {
    console.error(safeError(error));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
