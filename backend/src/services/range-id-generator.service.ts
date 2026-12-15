import { pools } from "../config/database.js";

const MAX_ID = 9223372036854775807n;

export async function reserveRange(size: bigint) {
  if (size <= 0n || size > MAX_ID) {
    throw new Error("Invalid range size");
  }

  const result = await pools[0].query<{
    last_id: string;
  }>(`
    UPDATE id_allocator
    SET last_id = last_id + $1::bigint
    WHERE name = 'url'
      AND last_id <= 9223372036854775807 - $1::bigint
    RETURNING last_id::text AS last_id
  `, [size.toString()]);

  if (result.rows.length !== 1) {
    throw new Error("ID allocator unavailable or exhausted");
  }

  const end = BigInt(result.rows[0].last_id);

  return {
    start: end - size + 1n,
    end
  };
}
export class RangeIdGenerator {
  private next = 1n;
  private end = 0n;

  private refillPromise: Promise<void> | null = null;

  constructor(
    private readonly blockSize = 10000n
  ) {
    if (blockSize <= 0n || blockSize > MAX_ID) {
      throw new Error("Invalid block size");
    }
  }

  private async refill(): Promise<void> {
    const range = await reserveRange(this.blockSize);

    this.next = range.start;
    this.end = range.end;
  }

  async generateId(): Promise<bigint> {
    while (true) {
      if (this.next <= this.end) {
        return this.next++;
      }

      if (!this.refillPromise) {
        this.refillPromise = this.refill().finally(() => {
          this.refillPromise = null;
        });
      }

      await this.refillPromise;
    }
  }
}

export const rangeIdGenerator = new RangeIdGenerator();

export function generateRangeId(): Promise<bigint> {
  return rangeIdGenerator.generateId();
}