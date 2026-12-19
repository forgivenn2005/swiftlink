import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";

import urlRoutes from "./routes/url.routes.js";
import managementRoutes from "./routes/management.route.js";
import { createAuthRouter } from "./routes/auth.routes.js";

import {
  rateLimit,
  type Limiter
} from "./middlewares/rate-limit.middleware.js";

import { optionalAuth } from "./middlewares/auth.middleware.js";

import {
  distributedCreateLimiter,
  distributedRedirectLimiter,
  distributedAuthLimiter,
  distributedLoginAccountLimiter,
  distributedGuestCreateLimiter,
  distributedUserCreateLimiter,
  distributedManagementLimiter
} from "./services/redis-token-bucket.service.js";

export function createApp(limits: {
  create: Limiter;
  redirect: Limiter;
  authIp?: Limiter;
  loginAccount?: Limiter;
  guestCreate?: Limiter;
  userCreate?: Limiter;
  management?: Limiter;
} = {
  create: distributedCreateLimiter,
  redirect: distributedRedirectLimiter
}) {

  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", false);

  app.use(pinoHttp({
    redact: [
      "req.headers.authorization",
      "req.headers.cookie"
    ]
  }));

  app.use(helmet());

  // URL creation rate limiters
  const guestGate = rateLimit(
    limits.guestCreate ?? distributedGuestCreateLimiter
  );

  const userGate = rateLimit(
    limits.userCreate ?? distributedUserCreateLimiter,
    (_, res) => `user:${res.locals.authUserId}`
  );

  app.post(
    "/api/v1/urls",
    rateLimit(limits.create),
    optionalAuth,
    (req, res, next) => {
      const gate = res.locals.authUserId
        ? userGate
        : guestGate;

      return gate(req, res, next);
    }
  );

  // Redirect rate limiter
  app.get(
    "/r/:shortCode",
    rateLimit(limits.redirect)
  );

  // Authentication rate limiter
  const authLimiter = rateLimit(
    limits.authIp ?? distributedAuthLimiter
  );

  app.post("/api/v1/auth/register", authLimiter);
  app.post("/api/v1/auth/login", authLimiter);

  // Management rate limiter
  const managementGate = rateLimit(
    limits.management ?? distributedManagementLimiter
  );

  app.get(
    "/api/v1/urls/:shortCode",
    managementGate
  );

  app.patch(
    "/api/v1/urls/:shortCode/disable",
    managementGate
  );

  app.patch(
    "/api/v1/admin/urls/:shortCode/block",
    managementGate
  );

  // Body parsing after rate limiting
  app.use(express.json({ limit: "16kb" }));

  // Liveness endpoint
  app.get("/health", (req, res) => {
    res.status(200).json({
      status: "ok",
      service: "swiftlink",
      uptime: process.uptime()
    });
  });

  // Infrastructure readiness endpoint
  app.get("/ready", async (req, res, next) => {
    try {
      const { checkReadiness } = await import(
        "./services/readiness.service.js"
      );

      const result = await checkReadiness();

      res.status(result.ready ? 200 : 503).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Application routes
  app.use(urlRoutes);

  app.use(createAuthRouter(
    limits.loginAccount ?? distributedLoginAccountLimiter
  ));

  app.use(managementRoutes);

  // 404 middleware
  app.use((req, res) => {
    res.status(404).json({
      error: "Route not found"
    });
  });

  // Centralized error handler
  const errorHandler: ErrorRequestHandler =
    (err, req, res, next) => {
      if (res.headersSent) {
        return next(err);
      }

      req.log.error({ err }, "Request failed");

      const status =
        err.status === 400 ? 400 :
        err.status === 413 ? 413 :
        500;

      res.status(status).json({
        error:
          status === 400 ? "Invalid request" :
          status === 413 ? "Payload too large" :
          "Internal server error"
      });
    };

  app.use(errorHandler);

  return app;
}

export default createApp();