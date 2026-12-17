import { generateRangeId } from "./range-id-generator.service.js";
import { createUrl } from "../repositories/url.repository.js";
import { env } from "../config/env.js";

export async function shortenUrl(
  originalUrl: string,
  expiresAt: Date | null = null
) {
  const id = await generateRangeId();

  const record = await createUrl(
    id,
    originalUrl,
    expiresAt
  );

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