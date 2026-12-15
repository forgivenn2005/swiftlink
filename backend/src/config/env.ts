import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z.enum([
    "development",
    "production",
    "test"
  ]).default("development")
});

export const env = envSchema.parse(process.env);