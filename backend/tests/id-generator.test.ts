import { describe, it, expect, afterAll } from "vitest";
import { generateId } from "../src/services/id-generator.service.ts";
import { pools } from "../src/config/database.js";

describe("Sequential ID Generator", () => {

  it("generates increasing IDs", async () => {
    const first = await generateId();
    const second = await generateId();

    expect(second > first).toBe(true);
  });

  it("generates 100 unique concurrent IDs", async () => {
    const ids = await Promise.all(
      Array.from({ length: 100 }, () => generateId())
    );

    expect(new Set(ids).size).toBe(100);
  }, 30000);

  it("returns IDs as bigint", async () => {
    const id = await generateId();

    expect(typeof id).toBe("bigint");
  });

  afterAll(async () => {
    await Promise.all(pools.map(pool => pool.end()));
  });
});