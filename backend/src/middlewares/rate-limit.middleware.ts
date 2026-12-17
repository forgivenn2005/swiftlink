import type { RequestHandler } from "express";
import {
  TokenBucketLimiter
} from "../services/token-bucket.service.js";

import { getIpKey } from "../utils/client-ip.js";

export const createLimiter =
  new TokenBucketLimiter(5, 5 / 60);

export const redirectLimiter =
  new TokenBucketLimiter(50, 300 / 60);

export function rateLimit(
  limiter: TokenBucketLimiter
): RequestHandler {
  return (req, res, next) => {
    let key: string;

    try {
      key = getIpKey(
        req.ip ?? req.socket.remoteAddress ?? ""
      );
    } catch {
      res.status(503).json({
        error: "Client identification unavailable"
      });
      return;
    }

    const result = limiter.consume(key);

    res.set(
      "X-RateLimit-Remaining",
      String(result.remaining)
    );

    if (!result.allowed) {
      res.set(
        "Retry-After",
        String(result.retryAfterSeconds)
      );

      res.set("Cache-Control", "no-store");

      res.status(result.overloaded ? 503 : 429).json({
        error: result.overloaded
          ? "Service temporarily overloaded"
          : "Too many requests"
      });

      return;
    }

    next();
  };
}