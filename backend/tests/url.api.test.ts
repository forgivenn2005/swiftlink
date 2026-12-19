import { describe, it, expect, afterAll, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

import {
  pools,
  getShardPool
} from "../src/config/database.js";

import { reserveRange } from
  "../src/services/range-id-generator.service.js";

import { encodeBase62 } from "../src/utils/base62.js";

import {
  createLimiter,
  redirectLimiter
} from "../src/middlewares/rate-limit.middleware.js";

import {
  TokenBucketLimiter
} from "../src/services/token-bucket.service.js";

const guestLimiter =
  new TokenBucketLimiter(5, 5 / 60);

const app = createApp({
  create: createLimiter,
  redirect: redirectLimiter,
  guestCreate: guestLimiter
});

const ids: string[] = [];

async function createLink() {
  const res = await request(app)
    .post("/api/v1/urls")
    .send({ url: "https://example.com" });

  expect(res.status).toBe(201);
  ids.push(res.body.id);

  return res.body;
}

async function activate(id: string) {
  await getShardPool(BigInt(id)).query(
    "UPDATE urls SET status = 'ACTIVE' WHERE id = $1",
    [id]
  );
}

describe("URL API", () => {

  beforeEach(() => {
  createLimiter.clear();
  redirectLimiter.clear();
  guestLimiter.clear();
}); 

  it("creates a pending short URL", async () => {
    const link = await createLink();

    expect(link.shortCode).toBeDefined();
    expect(link.status).toBe("PENDING");
  });

  it("rejects invalid URLs", async () => {
    const res = await request(app)
      .post("/api/v1/urls")
      .send({ url: "not-a-url" });

    expect(res.status).toBe(400);
  });

  it("rejects unsafe protocols", async () => {
    const res = await request(app)
      .post("/api/v1/urls")
      .send({ url: "javascript:alert(1)" });

    expect(res.status).toBe(400);
  });

  it("rejects expired creation requests", async () => {
    const res = await request(app)
      .post("/api/v1/urls")
      .send({
        url: "https://example.com",
        expiresAt: "2000-01-01T00:00:00Z"
      });

    expect(res.status).toBe(400);
  });

  it("blocks pending URLs", async () => {
    const link = await createLink();

    const res = await request(app)
      .get(`/r/${link.shortCode}`);

    expect(res.status).toBe(403);
  });

  it("redirects active URLs", async () => {
    const link = await createLink();
    await activate(link.id);

    const res = await request(app)
      .get(`/r/${link.shortCode}`);

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(
      "https://example.com/"
    );
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("rejects expired links", async () => {
    const link = await createLink();
    await activate(link.id);

    await getShardPool(BigInt(link.id)).query(
      `UPDATE urls SET expires_at = NOW() - INTERVAL '1 day'
       WHERE id = $1`,
      [link.id]
    );

    const res = await request(app)
      .get(`/r/${link.shortCode}`);

    expect(res.status).toBe(410);
  });

  it("returns 404 for nonexistent URLs", async () => {
    const range = await reserveRange(1n);

    const res = await request(app)
      .get(`/r/${encodeBase62(range.start)}`);

    expect(res.status).toBe(404);
  });

  it("rejects invalid short codes", async () => {
    const res = await request(app).get("/r/001");

    expect(res.status).toBe(404);
  });

  afterAll(async () => {
    try {
      await Promise.all(
        pools.map(pool =>
          pool.query(
            "DELETE FROM urls WHERE id = ANY($1::bigint[])",
            [ids]
          )
        )
      );
    } finally {
      await Promise.all(pools.map(pool => pool.end()));
    }
  });
});