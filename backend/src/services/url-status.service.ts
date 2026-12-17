import { getShardPool } from "../config/database.js";
import { decodeBase62 } from "../utils/base62.js";
import {
  invalidateUrlCache
} from "./url-cache.service.js";

export async function restrictUrl(
  shortCode: string,
  status: "BLOCKED" | "DISABLED"
) {
  const id = decodeBase62(shortCode);

  const result = await getShardPool(id).query(
    `UPDATE urls
     SET status = $1
     WHERE id = $2 AND short_code = $3
     RETURNING id`,
    [status, id.toString(), shortCode]
  );

  if (result.rowCount === 0) {
    return { updated: false };
  }

  const cacheInvalidated =
    await invalidateUrlCache(shortCode);

  return {
    updated: true,
    cacheInvalidated
  };
}