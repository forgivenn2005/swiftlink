import { Router } from "express";
import { createHash } from "node:crypto";
import { z } from "zod";

import {
  createUser,
  findUserByEmail,
  findUserById
} from "../repositories/user.repository.js";

import {
  hashPassword,
  verifyPassword,
  AuthBusyError
} from "../services/password.service.js";

import {
  generateAccessToken
} from "../services/jwt.service.js";

import {
  requireAuth
} from "../middlewares/auth.middleware.js";

import type {
  Limiter
} from "../middlewares/rate-limit.middleware.js";

const emailSchema = z.string()
  .trim()
  .toLowerCase()
  .max(254)
  .email();

const registerSchema = z.object({
  email: emailSchema,
  password: z.string().min(15).max(128)
}).strict();

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128)
}).strict();

const dummyHash =
  `scrypt-v1$${"00".repeat(16)}$${"00".repeat(32)}`;

export function createAuthRouter(
  accountLimiter: Limiter
) {
  const router = Router();

  router.use("/api/v1/auth", (_, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.post("/api/v1/auth/register",
    async (req, res, next) => {
      try {
        const parsed = registerSchema.safeParse(req.body);

        if (!parsed.success) {
          return res.status(400).json({
            error: "Invalid registration details"
          });
        }

        const { email, password } = parsed.data;
        const hash = await hashPassword(password);

        await createUser(email, hash);

        return res.status(200).json({
          message: "Registration request processed"
        });

      } catch (err) {
        if (err instanceof AuthBusyError) {
          return res.status(503).json({
            error: "Authentication busy"
          });
        }

        next(err);
      }
    }
  );

  router.post("/api/v1/auth/login",
    async (req, res, next) => {
      try {
        const parsed = loginSchema.safeParse(req.body);

        if (!parsed.success) {
          return res.status(400).json({
            error: "Invalid login details"
          });
        }

        const { email, password } = parsed.data;

        const key = createHash("sha256")
          .update(email)
          .digest("hex");

        const limit = await accountLimiter.consume(key);

        if (!limit.allowed) {
          res.set(
            "Retry-After",
            String(limit.retryAfterSeconds)
          );

          return res.status(limit.overloaded ? 503 : 429)
            .json({ error: "Login temporarily limited" });
        }

        const user = await findUserByEmail(email);

        const valid = await verifyPassword(
          password,
          user?.password_hash ?? dummyHash
        );

        if (!user || !valid) {
          return res.status(401).json({
            error: "Invalid email or password"
          });
        }

        return res.json({
          accessToken: await generateAccessToken(user.id),
          tokenType: "Bearer",
          expiresIn: 900
        });

      } catch (err) {
        if (err instanceof AuthBusyError) {
          return res.status(503).json({
            error: "Authentication busy"
          });
        }

        next(err);
      }
    }
  );

  router.get("/api/v1/auth/me", requireAuth,
    async (_, res, next) => {
      try {
        const user = await findUserById(
          res.locals.authUserId
        );

        if (!user) {
          return res.status(401).json({
            error: "Invalid account"
          });
        }

        return res.json(user);

      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}