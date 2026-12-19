import { Router } from "express";

import {
  requireAuth,
  requireAdmin
} from "../middlewares/auth.middleware.js";

import {
  findOwnedUrl,
  disableOwnedUrl
} from "../repositories/url.repository.js";

import { restrictUrl } from
  "../services/url-status.service.js";

import { invalidateUrlCache } from
  "../services/url-cache.service.js";

import { decodeBase62 } from "../utils/base62.js";

const router = Router();

function validCode(code: string) {
  try {
    decodeBase62(code);
    return true;
  } catch {
    return false;
  }
}

router.get("/api/v1/urls/:shortCode", requireAuth,
  async (req, res, next) => {
    try {
      const { shortCode } = req.params;

      if (!validCode(shortCode)) {
        return res.sendStatus(404);
      }

      const url = await findOwnedUrl(
        shortCode,
        res.locals.authUserId
      );

      if (!url) return res.sendStatus(404);

      return res.json(url);

    } catch (err) {
      next(err);
    }
  }
);

router.patch("/api/v1/urls/:shortCode/disable",
  requireAuth,
  async (req, res, next) => {
    try {
      const { shortCode } = req.params;

      if (!validCode(shortCode)) {
        return res.sendStatus(404);
      }

      const result = await disableOwnedUrl(
        shortCode,
        res.locals.authUserId
      );

      if (!result) return res.sendStatus(404);

      const cacheInvalidated =
        await invalidateUrlCache(shortCode);

      return res.status(cacheInvalidated ? 200 : 503)
        .json({
          status: result.status,
          cacheInvalidated
        });

    } catch (err) {
      next(err);
    }
  }
);

router.patch("/api/v1/admin/urls/:shortCode/block",
  requireAuth,
  requireAdmin,
  async (req, res, next) => {
    try {
      const { shortCode } = req.params;

      if (!validCode(shortCode)) {
        return res.sendStatus(404);
      }

      const result = await restrictUrl(
        shortCode, "BLOCKED"
      );

      if (!result.updated) {
        return res.sendStatus(404);
      }

      return res.status(result.cacheInvalidated ? 200 : 503)
        .json(result);

    } catch (err) {
      next(err);
    }
  }
);

export default router;