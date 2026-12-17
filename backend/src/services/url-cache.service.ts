import { z } from "zod";
import { redis } from "../config/redis.js";
import { env } from "../config/env.js";
import { decodeBase62 } from "../utils/base62.js";
import {
  findUrlByCode,
  type UrlRecord
} from "../repositories/url.repository.js";
import {
  isValidDestination
} from "../validators/url.validator.js";

const cacheSchema = z.object({
  id: z.string(),
  short_code: z.string(),
  original_url: z.string(),
  status: z.literal("ACTIVE"),
  created_at: z.string().datetime(),
  expires_at: z.string().datetime().nullable()
});

export function getCacheKey(shortCode: string) {
  return `url:v1:${shortCode}`;
}

type CacheResult = {
  url: UrlRecord | null;
  source: "HIT" | "MISS" | "BYPASS";
};

let pendingCommands = 0;

async function boundedRedis<T>(
  operation: () => Promise<T>
): Promise<T> {
  if (pendingCommands >= 100) {
    throw new Error("Cache temporarily overloaded");
  }

  pendingCommands++;

  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      Promise.resolve()
        .then(operation)
        .finally(() => pendingCommands--),

      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Redis timeout")),
          250
        );
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function getCachedUrl(
  shortCode: string
): Promise<CacheResult> {
  if (!env.CACHE_ENABLED || !redis.isReady) {
    return {
      url: await findUrlByCode(shortCode),
      source: "BYPASS"
    };
  }

  const key = getCacheKey(shortCode);
  const id = decodeBase62(shortCode).toString();

  try {
    const cached = await boundedRedis(
      () => redis.get(key)
    );

    if (cached) {
      const parsed = cacheSchema.safeParse(
        JSON.parse(cached)
      );

      if (parsed.success) {
        const data = parsed.data;

        const url: UrlRecord = {
          ...data,
          created_at: new Date(data.created_at),
          expires_at: data.expires_at
            ? new Date(data.expires_at)
            : null
        };

        if (
          url.id === id &&
          url.short_code === shortCode &&
          isValidDestination(url.original_url) &&
          (!url.expires_at ||
            url.expires_at.getTime() > Date.now())
        ) {
          return { url, source: "HIT" };
        }
      }
    }

  } catch {
    return {
      url: await findUrlByCode(shortCode),
      source: "BYPASS"
    };
  }

  const url = await findUrlByCode(shortCode);

  if (
    url?.status === "ACTIVE" &&
    isValidDestination(url.original_url)
  ) {
    const maxTtl = env.CACHE_TTL_SECONDS * 1000;

    const ttl = url.expires_at
      ? Math.min(
          maxTtl,
          url.expires_at.getTime() - Date.now()
        )
      : maxTtl;

    if (ttl > 0) {
      try {
        await boundedRedis(() =>
          redis.sendCommand([
            "SET",
            key,
            JSON.stringify(url),
            "PX",
            Math.floor(ttl).toString()
          ])
        );
      } catch {
        // PostgreSQL result remains available.
      }
    }
  }

  return { url, source: "MISS" };
}