const ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

const BASE = 62n;
const MAX_ID = 9223372036854775807n;

export function encodeBase62(id: bigint): string {
  if (id < 0n || id > MAX_ID) {
    throw new Error("Invalid ID");
  }

  if (id === 0n) return "0";

  let result = "";

  while (id > 0n) {
    result = ALPHABET[Number(id % BASE)] + result;
    id /= BASE;
  }

  return result;
}

export function decodeBase62(code: string): bigint {
  if (!/^[0-9A-Za-z]{1,11}$/.test(code)) {
    throw new Error("Invalid short code");
  }

  if (code.length > 1 && code.startsWith("0")) {
    throw new Error("Non-canonical short code");
  }

  let result = 0n;

  for (const char of code) {
    result =
      result * BASE + BigInt(ALPHABET.indexOf(char));

    if (result > MAX_ID) {
      throw new Error("ID overflow");
    }
  }

  return result;
}