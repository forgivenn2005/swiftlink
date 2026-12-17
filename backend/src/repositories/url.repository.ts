import { getShardPool } from "../config/database.js";
import { encodeBase62, decodeBase62 } from "../utils/base62.js";

export type UrlStatus =
  | "PENDING"
  | "ACTIVE"
  | "BLOCKED"
  | "DISABLED";

export type UrlRecord = {
  id: string;
  short_code: string;
  original_url: string;
  status: UrlStatus;
  created_at: Date;
  expires_at: Date | null;
};

export async function createUrl(
  id: bigint,
  originalUrl: string,
  expiresAt: Date | null = null
): Promise<UrlRecord> {
  const pool = getShardPool(id);
  const shortCode = encodeBase62(id);

  const result = await pool.query<UrlRecord>(
    `INSERT INTO urls
       (id, short_code, original_url, expires_at)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [id.toString(), shortCode, originalUrl, expiresAt]
  );

  return result.rows[0];
}

export async function findUrlById(
  id: bigint
): Promise<UrlRecord | null> {
  const pool = getShardPool(id);

  const result = await pool.query<UrlRecord>(
    `SELECT * FROM urls WHERE id = $1`,
    [id.toString()]
  );

  return result.rows[0] ?? null;
}

export async function findUrlByCode(
  shortCode: string
): Promise<UrlRecord | null> {
  const id = decodeBase62(shortCode);
  const url = await findUrlById(id);

  return url?.short_code === shortCode ? url : null;
}