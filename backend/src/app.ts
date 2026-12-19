import express, { ErrorRequestHandler } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import urlRoutes from "./routes/url.routes.js";
import {
  rateLimit,
  type Limiter
} from "./middlewares/rate-limit.middleware.js";

import {
  distributedCreateLimiter,
  distributedRedirectLimiter
} from "./services/redis-token-bucket.service.js";

export function createApp(limits: {
  create: Limiter;
  redirect: Limiter;
} = {
  create: distributedCreateLimiter,
  redirect: distributedRedirectLimiter
}) {

const app = express();

app.disable("x-powered-by");

app.use(pinoHttp({
  redact: [
    "req.headers.authorization",
    "req.headers.cookie"
  ]
}));

app.use(helmet());

app.set("trust proxy", false);

app.post(
  "/api/v1/urls",
  rateLimit(limits.create)
);

app.get(
  "/r/:shortCode",
  rateLimit(limits.redirect)
);

app.use(express.json({ limit: "16kb" }));

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    service: "swiftlink",
    uptime: process.uptime()
  });
});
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
app.use(urlRoutes);
app.use((req, res) => {
  res.status(404).json({
    error: "Route not found"
  });
});

const errorHandler: ErrorRequestHandler =
  (err, req, res, next) => {
    if (res.headersSent) {
      return next(err);
    }

    req.log.error({ err }, "Request failed");

    const status = err.status === 400 ? 400
                 : err.status === 413 ? 413
                 : 500;

    res.status(status).json({
      error: status === 400 ? "Invalid request"
           : status === 413 ? "Payload too large"
           : "Internal server error"
    });
  };

app.use(errorHandler);
  return app;
}

export default createApp();
