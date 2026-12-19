import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  NODE_ENV: z.enum([
    "development",
    "production",
    "test"
  ]).default("development"),

  JWT_SECRET: z.string().regex(/^[a-fA-F0-9]{64}$/),
  DATABASE_SHARD_0: z.string().url(),
  DATABASE_SHARD_1: z.string().url(),
  DATABASE_SHARD_2: z.string().url(),

  REDIS_URL: z.string().url(),
  PUBLIC_BASE_URL: z.string().url().default("http://localhost:3000"),
  RATE_LIMIT_REDIS_URL: z.string().url().default("redis://127.0.0.1:6380"),
  CACHE_ENABLED: z.enum(["true", "false"])
  .default("true")
  .transform(value => value === "true"),

CACHE_TTL_SECONDS: z.coerce.number()
  .int().min(1).max(3600).default(60),
});

export const env = envSchema.parse(process.env);