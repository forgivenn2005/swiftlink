import {
  randomBytes,
  scrypt,
  timingSafeEqual
} from "node:crypto";

export class AuthBusyError extends Error {}

let activeHashes = 0;

async function deriveKey(
  password: string,
  salt: Buffer
): Promise<Buffer> {

  if (activeHashes >= 2) {
    throw new AuthBusyError("Authentication busy");
  }

  activeHashes++;

  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(
        password,
        salt,
        32,
        {
          N: 131072,
          r: 8,
          p: 1,
          maxmem: 192 * 1024 * 1024
        },
        (err, key) => {
          if (err) reject(err);
          else resolve(key);
        }
      );
    });

  } finally {
    activeHashes--;
  }
}

export async function hashPassword(
  password: string
): Promise<string> {

  const salt = randomBytes(16);
  const hash = await deriveKey(password, salt);

  return `scrypt-v1$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  stored: string
): Promise<boolean> {

  const [version, salt, hash] = stored.split("$");

  if (
    version !== "scrypt-v1" ||
    !/^[a-fA-F0-9]{32}$/.test(salt ?? "") ||
    !/^[a-fA-F0-9]{64}$/.test(hash ?? "")
  ) {
    return false;
  }

  const derived = await deriveKey(
    password,
    Buffer.from(salt, "hex")
  );

  return timingSafeEqual(
    derived,
    Buffer.from(hash, "hex")
  );
}