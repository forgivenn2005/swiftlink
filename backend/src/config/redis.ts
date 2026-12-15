import { createClient } from "redis";
import { env } from "./env.js";
import pino from "pino";

const logger = pino();

export const redis = createClient({
  url: env.REDIS_URL,
  disableOfflineQueue: true,
  socket: {
    connectTimeout: 2000
  }
});

redis.on("error", (err) => {
  logger.error({ err }, "Redis error");
});

redis.on("ready", () => {
  logger.info("Redis connected");
});