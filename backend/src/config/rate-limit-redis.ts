import { createClient } from "redis";
import { env } from "./env.js";
import pino from "pino";

const logger = pino();

export const rateLimitRedis = createClient({
  url: env.RATE_LIMIT_REDIS_URL,
  disableOfflineQueue: true,
  socket: {
    connectTimeout: 2000
  }
});

rateLimitRedis.on("error", err => {
  logger.error({ err }, "Rate limiter Redis error");
});