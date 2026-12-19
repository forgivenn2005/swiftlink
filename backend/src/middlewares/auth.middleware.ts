import type { RequestHandler } from "express";

import { verifyAccessToken } from
  "../services/jwt.service.js";

import { findUserById } from
  "../repositories/user.repository.js";

function authenticate(required: boolean): RequestHandler {

  return async (req, res, next) => {
    res.set("Cache-Control", "no-store");

    const header = req.get("Authorization");

    if (header === undefined && !required) {
      next();
      return;
    }

    const match = header?.match(
      /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i
    );

    if (!match || match[1].length > 4096) {
      res.status(401).json({
        error: "Authentication required"
      });
      return;
    }

    let userId: string;

    try {
      userId = await verifyAccessToken(match[1]);
    } catch {
      res.status(401).json({
        error: "Invalid or expired token"
      });
      return;
    }

    try {
      const user = await findUserById(userId);

      if (!user) {
        res.status(401).json({
          error: "Invalid account"
        });
        return;
      }

      res.locals.authUserId = user.id;
      res.locals.authUser = user;

      next();

    } catch (err) {
      next(err);
    }
  };
}

export const optionalAuth = authenticate(false);
export const requireAuth = authenticate(true);

export const requireAdmin: RequestHandler =
  (req, res, next) => {

    if (res.locals.authUser?.role !== "ADMIN") {
      res.status(403).json({
        error: "Administrator access required"
      });
      return;
    }

    next();
  };