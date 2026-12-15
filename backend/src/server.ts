import app from "./app.js";
import { env } from "./config/env.js";
import pino from "pino";

const logger = pino();

app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT },
    "SwiftLink server started"
  );
});