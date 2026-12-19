import {
  describe, it, expect, beforeAll, afterAll
} from "vitest";

import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";

import {
  rateLimitRedis
} from "../src/config/rate-limit-redis.js";

import {
  RedisTokenBucketLimiter
} from "../src/services/redis-token-bucket.service.js";

const secondClient = rateLimitRedis.duplicate();
secondClient.on("error", () => {});

const keys: string[] = [];

describe("Distributed Token Bucket", () => {

  beforeAll(async () => {
    await Promise.all([
      rateLimitRedis.connect(),
      secondClient.connect()
    ]);
  }, 15000);

  it("shares a bucket between independent clients", async () => {

    const scope = randomUUID();

    const a = new RedisTokenBucketLimiter(
      scope, 5, 1, rateLimitRedis
    );

    const b = new RedisTokenBucketLimiter(
      scope, 5, 1, secondClient
    );

    keys.push(a.keyFor("client"));

    const results = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        (i % 2 === 0 ? a : b).consume("client")
      )
    );

    expect(results.filter(r => r.allowed).length)
      .toBe(5);

    expect(results.filter(r => !r.allowed).length)
      .toBe(25);
  });

  it("maintains independent identities", async () => {
    const limiter = new RedisTokenBucketLimiter(
      randomUUID(), 1, 1
    );

    keys.push(
      limiter.keyFor("A"),
      limiter.keyFor("B")
    );

    expect((await limiter.consume("A")).allowed)
      .toBe(true);

    expect((await limiter.consume("A")).allowed)
      .toBe(false);

    expect((await limiter.consume("B")).allowed)
      .toBe(true);
  });

  it("assigns an expiration to buckets", async () => {
    const limiter = new RedisTokenBucketLimiter(
      randomUUID(), 5, 5
    );

    const key = limiter.keyFor("client");
    keys.push(key);

    await limiter.consume("client");

    expect(await rateLimitRedis.pTTL(key))
      .toBeGreaterThan(0);
  });

  it("replenishes tokens over time", async () => {
    const limiter = new RedisTokenBucketLimiter(
      randomUUID(), 1, 120
    );

    keys.push(limiter.keyFor("client"));

    await limiter.consume("client");

    await setTimeout(600);

    expect((await limiter.consume("client")).allowed)
      .toBe(true);
  });

  afterAll(async () => {
    try {
      if (keys.length && rateLimitRedis.isReady) {
        await rateLimitRedis.del(keys);
      }
    } finally {
      if (secondClient.isOpen) {
        await secondClient.close();
      }

      if (rateLimitRedis.isOpen) {
        await rateLimitRedis.close();
      }
    }
  });
});