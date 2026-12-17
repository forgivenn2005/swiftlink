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
import { randomUUID } from "node:crypto";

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
const NEGATIVE = "__NOT_FOUND__";
const INVALIDATED = "__INVALIDATED__:";

const inFlight = new Map<string, {
  observed: string | null;
  promise: Promise<CacheResult>;
}>();

export async function invalidateUrlCache(
  shortCode: string
): Promise<boolean> {
  inFlight.delete(shortCode);

  if (!redis.isReady) return false;

  try {
    await boundedRedis(() =>
      redis.sendCommand([
        "SET",
        getCacheKey(shortCode),
        INVALIDATED + randomUUID(),
        "PX", "60000"
      ])
    );

    return true;
  } catch {
    return false;
  }
}export async function writeCacheIfUnchanged(
  key: string,
  observed: string | null,
  value: string,
  expiresAt: number
): Promise<boolean> {
  const script = `
    local current = redis.call('GET', KEYS[1])

    if ARGV[1] == '1' then
      if current then return 0 end
    else
      if current ~= ARGV[2] then return 0 end
    end

    redis.call(
      'SET', KEYS[1], ARGV[3], 'PXAT', ARGV[4]
    )

    return 1
  `;

  const result = await boundedRedis(() =>
    redis.sendCommand([
      "EVAL", script, "1", key,
      observed === null ? "1" : "0",
      observed ?? "",
      value,
      expiresAt.toString()
    ])
  );

  return Number(result) === 1;
}
async function loadAndCache(
  shortCode: string,
  observed: string | null
): Promise<CacheResult> {
  const started = Date.now();
  const url = await findUrlByCode(shortCode);
  const key = getCacheKey(shortCode);

  try {
    if (!url) {
      await writeCacheIfUnchanged(
        key, observed, NEGATIVE, started + 5000
      );

    } else if (
      url.status === "ACTIVE" &&
      isValidDestination(url.original_url)
    ) {
      const expiresAt = Math.min(
        started + env.CACHE_TTL_SECONDS * 1000,
        url.expires_at?.getTime() ?? Infinity
      );

      if (expiresAt > Date.now()) {
        await writeCacheIfUnchanged(
          key,
          observed,
          JSON.stringify(url),
          expiresAt
        );
      }
    }
  } catch {
    // Return PostgreSQL result if caching fails.
  }

  return { url, source: "MISS" };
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

  let observed: string | null;

  try {
    observed = await boundedRedis(() => redis.get(key));

    if (observed === NEGATIVE) {
      return { url: null, source: "HIT" };
    }

    if (observed && !observed.startsWith(INVALIDATED)) {
      const parsed = cacheSchema.safeParse(
        JSON.parse(observed)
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

  const existing = inFlight.get(shortCode);

  if (existing && existing.observed === observed) {
    return existing.promise;
  }

  if (inFlight.size >= 1000 && !existing) {
    return {
      url: await findUrlByCode(shortCode),
      source: "BYPASS"
    };
  }

  const promise = loadAndCache(shortCode, observed);

  inFlight.set(shortCode, { observed, promise });

  try {
    return await promise;
  } finally {
    if (inFlight.get(shortCode)?.promise === promise) {
      inFlight.delete(shortCode);
    }
  }
}