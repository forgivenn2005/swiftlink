import { describe, it, expect } from "vitest";
import { getShardId } from "../src/utils/shard.js";

describe("Shard Router", () => {
  it("routes IDs to correct shards", () => {
    expect(getShardId(0n)).toBe(0);
    expect(getShardId(1n)).toBe(1);
    expect(getShardId(2n)).toBe(2);
    expect(getShardId(3n)).toBe(0);
  });

  it("distributes 30000 IDs equally", () => {
    const counts = [0, 0, 0];

    for (let i = 0n; i < 30000n; i++) {
      counts[getShardId(i)]++;
    }

    expect(counts).toEqual([10000, 10000, 10000]);
  });

  it("handles large integer IDs", () => {
    expect(getShardId(9007199254740993n)).toBe(0);
  });

  it("rejects negative IDs", () => {
    expect(() => getShardId(-1n)).toThrow();
  });
});