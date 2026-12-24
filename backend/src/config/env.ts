import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const optionalNonEmptyString = z.preprocess((value) => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}, z.string().min(1).optional());

const optionalUrlString = z.preprocess((value) => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}, z.string().url().optional());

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
  LLM_PROVIDER: z.preprocess((value) => {
    if (value === undefined || value === "") {
      return "gemini";
    }
    return value;
  }, z.enum(["gemini", "openai_compatible"])),
  GEMINI_API_KEY: optionalNonEmptyString,
  GEMINI_MODEL: z.preprocess((value) => {
    if (value === undefined || value === "") {
      return "gemini-3.8-flash";
    }
    return value;
  }, z.string().min(1)),
  LLM_API_KEY: optionalNonEmptyString,
  LLM_BASE_URL: optionalUrlString,
  LLM_MODEL: optionalNonEmptyString,
  MCP_INTERNAL_BASE_URL: optionalUrlString,
  GOOGLE_CLIENT_ID: optionalNonEmptyString,
  AGENT_MAX_STEPS: z.preprocess((value) => {
    if (value === undefined || value === "") {
      return "8";
    }
    return value;
  }, z.coerce.number().int().min(1).max(15)),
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
