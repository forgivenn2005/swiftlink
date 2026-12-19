import type { RequestHandler } from "express";
import {
  TokenBucketLimiter
} from "../services/token-bucket.service.js";

import { getIpKey } from "../utils/client-ip.js";

type Decision =
  ReturnType<TokenBucketLimiter["consume"]>;

export type Limiter = {
  consume(key: string): Decision | Promise<Decision>;
};

// Retained for local tests.
export const createLimiter =
  new TokenBucketLimiter(5, 5 / 60);

export const redirectLimiter =
  new TokenBucketLimiter(50, 300 / 60);

export function rateLimit(
  limiter: Limiter
): RequestHandler {

  return async (req, res, next) => {
    try {
      const key = getIpKey(
        req.ip ?? req.socket.remoteAddress ?? ""
      );

      const result = await limiter.consume(key);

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

        res.status(result.overloaded ? 503 : 429)
          .json({
            error: result.overloaded
              ? "Service temporarily overloaded"
              : "Too many requests"
          });

        return;
      }

      next();

    } catch {
      res.set("Retry-After", "1");
      res.set("Cache-Control", "no-store");

      res.status(503).json({
        error: "Rate limiter unavailable"
      });
    }
  };
}