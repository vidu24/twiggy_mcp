import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  PORT: z.preprocess((value) => {
    if (value === undefined || value === "") {
      return "4000";
    }
    return value;
  }, z.coerce.number().int().positive()),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  ORDER_STEP_INTERVAL_MS: z.preprocess((value) => {
    if (value === undefined || value === "") {
      return "15000";
    }
    return value;
  }, z.coerce.number().int().positive()),
  CONFIRMATION_TTL_MINUTES: z.preprocess((value) => {
    if (value === undefined || value === "") {
      return "5";
    }
    return value;
  }, z.coerce.number().int().positive()),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error(
    "Invalid environment variables:",
    parsed.error.flatten().fieldErrors,
  );
  throw new Error("Invalid environment variables");
}

export const env = parsed.data;
