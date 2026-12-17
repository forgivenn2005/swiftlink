import { describe, it, expect, afterAll } from "vitest";
import {
  createUrl,
  findUrlById,
  findUrlByCode
} from "../src/repositories/url.repository.js";

import { reserveRange } from
  "../src/services/range-id-generator.service.js";

import { encodeBase62 } from "../src/utils/base62.js";
import { getShardId } from "../src/utils/shard.js";
import { pools } from "../src/config/database.js";

const testIds: string[] = [];

async function allocateId() {
  const range = await reserveRange(1n);
  testIds.push(range.start.toString());
  return range.start;
}

describe("URL Repository", () => {
  it("stores and retrieves a URL", async () => {
    const id = await allocateId();

    const created = await createUrl(
      id,
      "https://example.com"
    );

    const found = await findUrlByCode(created.short_code);

    expect(found?.id).toBe(id.toString());
    expect(found?.original_url).toBe("https://example.com");
    expect(found?.status).toBe("PENDING");
  });

  it("distributes URLs across all three shards", async () => {
    const range = await reserveRange(3n);

    for (let id = range.start; id <= range.end; id++) {
      testIds.push(id.toString());

      await createUrl(id, "https://example.com");

      for (let shard = 0; shard < 3; shard++) {
        const result = await pools[shard].query(
          "SELECT id FROM urls WHERE id = $1",
          [id.toString()]
        );

        expect(result.rowCount).toBe(
          shard === getShardId(id) ? 1 : 0
        );
      }
    }
  });

  it("rejects inserting into the wrong shard", async () => {
    const id = await allocateId();
    const wrongShard = (getShardId(id) + 1) % 3;

    await expect(
      pools[wrongShard].query(
        `INSERT INTO urls
         (id, short_code, original_url)
         VALUES ($1, $2, $3)`,
        [
          id.toString(),
          encodeBase62(id),
          "https://example.com"
        ]
      )
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("rejects duplicate IDs", async () => {
    const id = await allocateId();

    await createUrl(id, "https://example.com");

    await expect(
      createUrl(id, "https://example.org")
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("returns null for nonexistent URLs", async () => {
    const id = await allocateId();

    expect(await findUrlById(id)).toBeNull();
  });

  afterAll(async () => {
    try {
      await Promise.all(
        pools.map(pool =>
          pool.query(
            "DELETE FROM urls WHERE id = ANY($1::bigint[])",
            [testIds]
          )
        )
      );
    } finally {
      await Promise.all(pools.map(pool => pool.end()));
    }
  });
});