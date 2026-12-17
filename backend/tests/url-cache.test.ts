import {
  describe, it, expect, beforeAll, afterAll, vi
} from "vitest";

import { redis } from "../src/config/redis.js";


import {
  createUrl
} from "../src/repositories/url.repository.js";

import {
  reserveRange
} from "../src/services/range-id-generator.service.js";

import {
  pools, getShardPool
} from "../src/config/database.js";
import {
  encodeBase62,
  decodeBase62
} from "../src/utils/base62.js";

import {
  getCachedUrl,
  getCacheKey,
  invalidateUrlCache,
  writeCacheIfUnchanged
} from "../src/services/url-cache.service.js";

import {
  restrictUrl
} from "../src/services/url-status.service.js";

const ids: string[] = [];
const keys: string[] = [];

async function createFixture(
  active = true,
  expiry: Date | null = null
) {
  const { start: id } = await reserveRange(1n);

  const record = await createUrl(
    id,
    "https://example.com",
    expiry
  );

  ids.push(id.toString());
  keys.push(getCacheKey(record.short_code));

  if (active) {
    await getShardPool(id).query(
      "UPDATE urls SET status = 'ACTIVE' WHERE id = $1",
      [id.toString()]
    );
  }

  return record.short_code;
}

describe("URL Cache", () => {

  beforeAll(async () => {
    await redis.connect();
  });

  it("returns MISS followed by HIT", async () => {
    const code = await createFixture();

    const first = await getCachedUrl(code);
    const second = await getCachedUrl(code);

    expect(first.source).toBe("MISS");
    expect(second.source).toBe("HIT");
    expect(second.url).toEqual(first.url);
    expect(await redis.ttl(getCacheKey(code)))
      .toBeGreaterThan(0);
  });

  it("does not cache pending URLs", async () => {
    const code = await createFixture(false);

    await getCachedUrl(code);

    expect(await redis.get(getCacheKey(code))).toBeNull();
  });

  it("does not cache expired URLs", async () => {
    const code = await createFixture(
      true, new Date(Date.now() - 1000)
    );

    await getCachedUrl(code);

    expect(await redis.get(getCacheKey(code))).toBeNull();
  });

  it("returns null for missing URLs", async () => {
    const { start } = await reserveRange(1n);

    const result = await getCachedUrl(
      encodeBase62(start)
    );

    expect(result.url).toBeNull();
  });

  it("handles malformed cached data", async () => {
    const code = await createFixture();

    await redis.set(getCacheKey(code), "invalid-json");

    const result = await getCachedUrl(code);

    expect(result.url).not.toBeNull();
    expect(result.source).toBe("BYPASS");
  });
  it("coalesces 100 concurrent cache misses", async () => {
  const code = await createFixture();

  const pool = getShardPool(decodeBase62(code));
  const spy = vi.spyOn(pool, "query");

  try {
    const results = await Promise.all(
      Array.from({ length: 100 }, () =>
        getCachedUrl(code)
      )
    );

    expect(results.every(r => r.url !== null)).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);

  } finally {
    spy.mockRestore();
  }
});

it("negatively caches missing URLs", async () => {
  const { start } = await reserveRange(1n);
  const code = encodeBase62(start);

  keys.push(getCacheKey(code));

  const first = await getCachedUrl(code);
  const second = await getCachedUrl(code);

  expect(first.source).toBe("MISS");
  expect(second.source).toBe("HIT");
  expect(second.url).toBeNull();
});

it("invalidates cache when a URL is blocked", async () => {
  const code = await createFixture();

  await getCachedUrl(code);

  const result = await restrictUrl(code, "BLOCKED");

  expect(result.updated).toBe(true);
  expect(result.cacheInvalidated).toBe(true);

  const retrieved = await getCachedUrl(code);

  expect(retrieved.url?.status).toBe("BLOCKED");
  expect(retrieved.source).toBe("MISS");
});

it("rejects stale cache writes after invalidation", async () => {
  const code = await createFixture();
  const key = getCacheKey(code);

  const observed = await redis.get(key);

  expect(await invalidateUrlCache(code)).toBe(true);

  const written = await writeCacheIfUnchanged(
    key,
    observed,
    "stale-data",
    Date.now() + 60000
  );

  expect(written).toBe(false);
});

  it("falls back during Redis errors", async () => {
    const code = await createFixture();

    const spy = vi.spyOn(redis, "get")
      .mockRejectedValueOnce(new Error("Redis failure"));

    try {
      const result = await getCachedUrl(code);

      expect(result.source).toBe("BYPASS");
      expect(result.url?.original_url)
        .toBe("https://example.com");
    } finally {
      spy.mockRestore();
    }
  });

  afterAll(async () => {
    try {
      if (keys.length && redis.isReady) {
        await redis.del(keys);
      }

      await Promise.all(pools.map(pool =>
        pool.query(
          "DELETE FROM urls WHERE id = ANY($1::bigint[])",
          [ids]
        )
      ));
    } finally {
      if (redis.isOpen) await redis.close();

      await Promise.all(pools.map(pool => pool.end()));
    }
  });
});