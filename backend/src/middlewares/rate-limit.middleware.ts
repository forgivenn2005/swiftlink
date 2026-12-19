
import {
  TokenBucketLimiter
} from "../services/token-bucket.service.js";

import { getIpKey } from "../utils/client-ip.js";
import type {
  RequestHandler,
  Request,
  Response
} from "express";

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
  limiter: Limiter,
  keyFor: (req: Request, res: Response) => string =
    req => getIpKey(
      req.ip ?? req.socket.remoteAddress ?? ""
    )
): RequestHandler {

  return async (req, res, next) => {
    try {
      const key = keyFor(req, res);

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