import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { env } from "../config/env.js";

const secret = Buffer.from(env.JWT_SECRET, "hex");

export async function generateAccessToken(
  userId: string
) {
  return new SignJWT({})
    .setProtectedHeader({
      alg: "HS256",
      typ: "JWT"
    })
    .setSubject(userId)
    .setIssuer("swiftlink")
    .setAudience("swiftlink-api")
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(secret);
}

export async function verifyAccessToken(
  token: string
) {
  const { payload } = await jwtVerify(
    token,
    secret,
    {
      algorithms: ["HS256"],
      issuer: "swiftlink",
      audience: "swiftlink-api",
      requiredClaims: ["sub", "iat", "exp"]
    }
  );

  return z.string().uuid().parse(payload.sub);
}