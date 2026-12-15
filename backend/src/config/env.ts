import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  NODE_ENV: z.enum([
    "development",
    "production",
    "test"
  ]).default("development"),

  DATABASE_SHARD_0: z.string().url(),
  DATABASE_SHARD_1: z.string().url(),
  DATABASE_SHARD_2: z.string().url(),

  REDIS_URL: z.string().url()
});

export const env = envSchema.parse(process.env);