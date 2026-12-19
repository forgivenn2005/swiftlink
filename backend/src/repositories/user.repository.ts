import { randomUUID } from "node:crypto";
import { pools } from "../config/database.js";

type PublicUser = {
  id: string;
  email: string;
  role: "USER" | "ADMIN";
  created_at: Date;
};

type User = PublicUser & {
  password_hash: string;
};

export async function createUser(
  email: string,
  passwordHash: string
) {
  await pools[0].query(
    `INSERT INTO users (id, email, password_hash)
     VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING`,
    [randomUUID(), email, passwordHash]
  );
}

export async function findUserByEmail(email: string) {
  const result = await pools[0].query<User>(
    "SELECT * FROM users WHERE email = $1",
    [email]
  );

  return result.rows[0] ?? null;
}

export async function findUserById(id: string) {
  const result = await pools[0].query<PublicUser>(
    `SELECT id, email, role, created_at
     FROM users WHERE id = $1`,
    [id]
  );

  return result.rows[0] ?? null;
}