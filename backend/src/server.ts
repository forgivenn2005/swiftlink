import app from "./app.js";
import { env } from "./config/env.js";
import { redis } from "./config/redis.js";
import pino from "pino";
import {
  rateLimitRedis
} from "./config/rate-limit-redis.js";

const logger = pino();

redis.connect().catch(err => {
  logger.error({ err }, "Redis connection failed");
});

rateLimitRedis.connect().catch(err => {
  logger.error({ err }, "Rate limiter connection failed");
});

app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT },
    "SwiftLink server started"
  );
});