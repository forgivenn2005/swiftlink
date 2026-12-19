import { generateRangeId } from "./range-id-generator.service.js";
import { createUrl } from "../repositories/url.repository.js";
import { env } from "../config/env.js";
import {
  invalidateUrlCache
} from "./url-cache.service.js"; 

export async function shortenUrl(
  originalUrl: string,
  expiresAt: Date | null = null,
  ownerId: string | null = null
) {
  const id = await generateRangeId();

  const record = await createUrl(
  id,
  originalUrl,
  expiresAt,
  ownerId
);
  
  await invalidateUrlCache(record.short_code);
  
  return {
    id: record.id,
    shortCode: record.short_code,
    shortUrl: new URL(
      `/r/${record.short_code}`,
      env.PUBLIC_BASE_URL
    ).href,
    status: record.status,
    expiresAt: record.expires_at
  };
}