import app from "./app.js";
import { env } from "./config/env.js";
import { redis } from "./config/redis.js";
import pino from "pino";

const logger = pino();

redis.connect().catch(err => {
  logger.error({ err }, "Redis connection failed");
});

app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT },
    "SwiftLink server started"
  );
});