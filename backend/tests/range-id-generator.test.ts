import { describe, it, expect, afterAll } from "vitest";
import {
  RangeIdGenerator,
  reserveRange
} from "../src/services/range-id-generator.service.js";
import { pools } from "../src/config/database.js";

describe("Range ID Generator", () => {

  it("reserves non-overlapping ranges", async () => {
    const [a, b] = await Promise.all([
      reserveRange(100n),
      reserveRange(100n)
    ]);

    expect(
      a.end < b.start || b.end < a.start
    ).toBe(true);
  });

  it("generates sequential local IDs", async () => {
    const generator = new RangeIdGenerator(100n);

    const a = await generator.generateId();
    const b = await generator.generateId();

    expect(b).toBe(a + 1n);
  });

  it("handles concurrent requests", async () => {
    const generator = new RangeIdGenerator(100n);

    const ids = await Promise.all(
      Array.from({ length: 1000 }, () =>
        generator.generateId()
      )
    );

    expect(new Set(ids).size).toBe(1000);
  }, 30000);

  it("supports multiple generator instances", async () => {
    const generators = Array.from(
      { length: 3 },
      () => new RangeIdGenerator(100n)
    );

    const ids = await Promise.all(
      Array.from({ length: 3000 }, (_, i) =>
        generators[i % 3].generateId()
      )
    );

    expect(new Set(ids).size).toBe(3000);
  }, 30000);

  it("does not reuse abandoned ranges", async () => {
    const oldServer = new RangeIdGenerator(100n);

    const first = await oldServer.generateId();

    const newServer = new RangeIdGenerator(100n);

    const next = await newServer.generateId();

    expect(next > first + 99n).toBe(true);
  });

  it("rejects invalid range sizes", async () => {
    await expect(reserveRange(0n)).rejects.toThrow();
    await expect(reserveRange(-1n)).rejects.toThrow();
  });

  afterAll(async () => {
    await Promise.all(pools.map(pool => pool.end()));
  });
});