import { Pool } from "pg";
import { env } from "./env.js";
import pino from "pino";

const logger = pino();

const databaseUrls = [
  env.DATABASE_SHARD_0,
  env.DATABASE_SHARD_1,
  env.DATABASE_SHARD_2
];

export const pools = databaseUrls.map((url, index) => {
  const pool = new Pool({
    connectionString: url,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
    query_timeout: 2000,
    statement_timeout: 2000
  });

  pool.on("error", (err) => {
    logger.error({ err, shard: index }, "Database pool error");
  });

  return pool;
});
import { getShardId } from "../utils/shard.js";

export function getShardPool(id: bigint): Pool {
  return pools[getShardId(id)];
}