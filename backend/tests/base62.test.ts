import { describe, it, expect } from "vitest";

import {
  encodeBase62,
  decodeBase62
} from "../src/utils/base62.ts";

describe("Base62", () => {
  it("encodes known values", () => {
    expect(encodeBase62(0n)).toBe("0");
    expect(encodeBase62(61n)).toBe("z");
    expect(encodeBase62(62n)).toBe("10");
    expect(encodeBase62(3844n)).toBe("100");
  });

  it("decodes known values", () => {
    expect(decodeBase62("z")).toBe(61n);
    expect(decodeBase62("10")).toBe(62n);
  });

  it("supports round-trip conversion", () => {
    for (let i = 0n; i < 100000n; i++) {
      expect(decodeBase62(encodeBase62(i))).toBe(i);
    }
  });

  it("generates unique short codes", () => {
    const codes = new Set<string>();

    for (let i = 0n; i < 10000n; i++) {
      codes.add(encodeBase62(i));
    }

    expect(codes.size).toBe(10000);
  });

  it("supports maximum BIGINT", () => {
    const max = 9223372036854775807n;

    expect(decodeBase62(encodeBase62(max))).toBe(max);
  });

  it("rejects negative IDs", () => {
    expect(() => encodeBase62(-1n)).toThrow();
  });

  it("rejects invalid characters", () => {
    expect(() => decodeBase62("abc!")).toThrow();
    expect(() => decodeBase62("")).toThrow();
  });

  it("rejects non-canonical codes", () => {
    expect(() => decodeBase62("001")).toThrow();
  });

  it("rejects overflow", () => {
    expect(() => decodeBase62("zzzzzzzzzzz")).toThrow();

    expect(() =>
      encodeBase62(9223372036854775808n)
    ).toThrow();
  });
});