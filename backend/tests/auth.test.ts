import {
  describe, it, expect, beforeAll, afterAll
} from "vitest";

import request from "supertest";
import { randomUUID } from "node:crypto";

import { createApp } from "../src/app.js";

import {
  TokenBucketLimiter
} from "../src/services/token-bucket.service.js";

import {
  pools, getShardPool
} from "../src/config/database.js";

import { redis } from "../src/config/redis.js";

import {
  generateAccessToken
} from "../src/services/jwt.service.js";

import { hashPassword } from
  "../src/services/password.service.js";

import { getCacheKey } from
  "../src/services/url-cache.service.js";

const local = () => new TokenBucketLimiter(100, 100);

const app = createApp({
  create: local(),
  redirect: local(),
  authIp: local(),
  loginAccount: local(),
  guestCreate: local(),
  userCreate: local(),
  management: local()
});

const password = "Test-Password-2026!";

const ownerId = randomUUID();
const otherId = randomUUID();
const adminId = randomUUID();

const userIds = [ownerId, otherId, adminId];
const emails: string[] = [];
const linkIds: string[] = [];
const keys: string[] = [];

let ownerToken: string;
let otherToken: string;
let adminToken: string;

async function createLink(token?: string) {
  const req = request(app).post("/api/v1/urls");

  if (token) {
    req.set("Authorization", `Bearer ${token}`);
  }

  const res = await req.send({
    url: "https://example.com"
  });

  expect(res.status).toBe(201);

  linkIds.push(res.body.id);
  keys.push(getCacheKey(res.body.shortCode));

  return res.body;
}

describe("Authentication and Authorization", () => {

  beforeAll(async () => {
    await redis.connect();

    for (const id of userIds) {
      const email = `${id}@example.com`;

      emails.push(email);

      await pools[0].query(
        `INSERT INTO users
         (id, email, password_hash, role)
         VALUES ($1, $2, $3, $4)`,
        [
          id,
          email,
          await hashPassword(password),
          id === adminId ? "ADMIN" : "USER"
        ]
      );
    }

    ownerToken = await generateAccessToken(ownerId);
    otherToken = await generateAccessToken(otherId);
    adminToken = await generateAccessToken(adminId);

  }, 30000);

  it("registers, logs in and retrieves a user", async () => {
    const email = `${randomUUID()}@example.com`;
    emails.push(email);

    const registration = await request(app)
      .post("/api/v1/auth/register")
      .send({ email, password });

    expect(registration.status).toBe(200);

    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password });

    expect(login.status).toBe(200);

    const me = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization",
        `Bearer ${login.body.accessToken}`);

    expect(me.status).toBe(200);
    expect(me.body.email).toBe(email);
    expect(me.body.password_hash).toBeUndefined();

  }, 15000);

  it("rejects incorrect passwords", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: `${ownerId}@example.com`,
        password: "incorrect"
      });

    expect(res.status).toBe(401);
  }, 15000);

  it("rejects unauthenticated and invalid-token requests",
    async () => {

      const link = await createLink();

      const res = await request(app)
        .patch(`/api/v1/urls/${link.shortCode}/disable`);

      expect(res.status).toBe(401);

      const invalid = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", "Bearer invalid.token.value");

      expect(invalid.status).toBe(401);
    }
  );

  it("allows the owner to retrieve link details", async () => {
    const link = await createLink(ownerToken);

    const res = await request(app)
      .get(`/api/v1/urls/${link.shortCode}`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("PENDING");
  });

  it("prevents unauthorized access and modification",
    async () => {

      const link = await createLink(ownerToken);

      const read = await request(app)
        .get(`/api/v1/urls/${link.shortCode}`)
        .set("Authorization", `Bearer ${otherToken}`);

      const update = await request(app)
        .patch(`/api/v1/urls/${link.shortCode}/disable`)
        .set("Authorization", `Bearer ${otherToken}`);

      expect(read.status).toBe(404);
      expect(update.status).toBe(404);
    }
  );

  it("invalidates cached redirects when owner disables a link",
    async () => {

      const link = await createLink(ownerToken);

      await getShardPool(BigInt(link.id)).query(
        "UPDATE urls SET status = 'ACTIVE' WHERE id = $1",
        [link.id]
      );

      await request(app).get(`/r/${link.shortCode}`);

      const cached = await request(app)
        .get(`/r/${link.shortCode}`);

      expect(cached.headers["x-cache"]).toBe("HIT");

      const disabled = await request(app)
        .patch(`/api/v1/urls/${link.shortCode}/disable`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(disabled.status).toBe(200);

      const redirected = await request(app)
        .get(`/r/${link.shortCode}`);

      expect(redirected.status).toBe(403);
    }
  );

  it("allows only administrators to block URLs", async () => {
    const link = await createLink(ownerToken);

    const endpoint =
      `/api/v1/admin/urls/${link.shortCode}/block`;

    const forbidden = await request(app)
      .patch(endpoint)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(forbidden.status).toBe(403);

    const blocked = await request(app)
      .patch(endpoint)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(blocked.status).toBe(200);
  });

  afterAll(async () => {
    try {
      if (keys.length && redis.isReady) {
        await redis.del(keys);
      }

      await Promise.all(pools.map(pool =>
        pool.query(
          "DELETE FROM urls WHERE id = ANY($1::bigint[])",
          [linkIds]
        )
      ));

      await pools[0].query(
        "DELETE FROM users WHERE email = ANY($1::text[])",
        [emails]
      );

    } finally {
      if (redis.isOpen) await redis.close();

      await Promise.all(pools.map(pool => pool.end()));
    }
  });
});