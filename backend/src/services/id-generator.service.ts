import { pools } from "../config/database.js";

export async function generateId(): Promise<bigint> {
  const result = await pools[0].query<{
    last_id: string;
  }>(`
    UPDATE id_allocator
    SET last_id = last_id + 1
    WHERE name = 'url'
      AND last_id < 9223372036854775807
    RETURNING last_id::text AS last_id
  `);

  if (result.rows.length !== 1) {
    throw new Error("ID allocator unavailable or exhausted");
  }

  return BigInt(result.rows[0].last_id);
}