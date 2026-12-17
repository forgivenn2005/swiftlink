import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";

import {
  TokenBucketLimiter
} from "../src/services/token-bucket.service.js";

import {
  rateLimit
} from "../src/middlewares/rate-limit.middleware.js";

import { getIpKey } from "../src/utils/client-ip.js";



describe("Rate Limiter", () => {


  it("allows burst capacity and blocks excess", () => {
    const limiter = new TokenBucketLimiter(
      5, 5 / 60, 100, () => 0
    );

    for (let i = 0; i < 5; i++) {
      expect(limiter.consume("client").allowed)
        .toBe(true);
    }

    const result = limiter.consume("client");

    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBe(12);
  });

  it("replenishes tokens over time", () => {
    let now = 0;

    const limiter = new TokenBucketLimiter(
      1, 1, 100, () => now
    );

    limiter.consume("client");

    now = 500;
    expect(limiter.consume("client").allowed)
      .toBe(false);

    now = 1000;
    expect(limiter.consume("client").allowed)
      .toBe(true);
  });

  it("does not refill beyond capacity", () => {
    let now = 0;

    const limiter = new TokenBucketLimiter(
      5, 1, 100, () => now
    );

    limiter.consume("client");

    now = 100000;

    expect(limiter.consume("client").remaining)
      .toBe(4);
  });

  it("maintains independent client buckets", () => {
    const limiter = new TokenBucketLimiter(
      1, 1, 100, () => 0
    );

    limiter.consume("A");

    expect(limiter.consume("A").allowed)
      .toBe(false);

    expect(limiter.consume("B").allowed)
      .toBe(true);
  });

  it("bounds memory and removes replenished buckets", () => {
    let now = 0;

    const limiter = new TokenBucketLimiter(
      1, 1, 1, () => now
    );

    limiter.consume("A");

    expect(limiter.consume("B").overloaded)
      .toBe(true);

    now = 60000;

    expect(limiter.consume("B").allowed)
      .toBe(true);
  });

  it("normalizes equivalent IP addresses", () => {
    expect(getIpKey("::ffff:127.0.0.1"))
      .toBe(getIpKey("127.0.0.1"));

    expect(getIpKey("2001:db8::1"))
      .toBe(getIpKey("2001:db8::2"));
  });

  it("returns HTTP 429 and Retry-After", async () => {
    const app = express();

    const limiter = new TokenBucketLimiter(
      1, 1, 100, () => 0
    );

    app.get("/test", rateLimit(limiter), (_, res) => {
      res.sendStatus(200);
    });

    expect((await request(app).get("/test")).status)
      .toBe(200);

    const res = await request(app).get("/test");

    expect(res.status).toBe(429);
    expect(res.headers["retry-after"]).toBe("1");
  });

  it("ignores spoofed forwarding headers", async () => {
    const app = express();
    app.set("trust proxy", false);

    const limiter = new TokenBucketLimiter(
      1, 1, 100, () => 0
    );

    app.get("/test", rateLimit(limiter), (_, res) => {
      res.sendStatus(200);
    });

    await request(app)
      .get("/test")
      .set("X-Forwarded-For", "1.2.3.4");

    const res = await request(app)
      .get("/test")
      .set("X-Forwarded-For", "5.6.7.8");

    expect(res.status).toBe(429);
  });
});