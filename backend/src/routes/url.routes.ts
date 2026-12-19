import { Router } from "express";
import {
  createUrlSchema,
  isValidDestination
} from "../validators/url.validator.js";
import { shortenUrl } from "../services/url.service.js";
import {
  getCachedUrl
} from "../services/url-cache.service.js";
import { decodeBase62 } from "../utils/base62.js";

const router = Router();

router.post("/api/v1/urls", async (req, res, next) => {
  try {
    const parsed = createUrlSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid request"
      });
    }

    const { url, expiresAt } = parsed.data;
    const expiry = expiresAt ? new Date(expiresAt) : null;

    if (expiry && expiry.getTime() <= Date.now()) {
      return res.status(400).json({
        error: "Expiration must be in the future"
      });
    }


    const result = await shortenUrl(
  url,
  expiry,
  res.locals.authUserId ?? null
);

    return res.status(201).json(result);

  } catch (err) {
    next(err);
  }
});

router.get("/r/:shortCode", async (req, res, next) => {
  res.set("Cache-Control", "no-store");

  const { shortCode } = req.params;

  try {
    decodeBase62(shortCode);
  } catch {
    return res.status(404).json({
      error: "URL not found"
    });
  }

  try {
    const { url, source } = await getCachedUrl(shortCode);

    res.set("X-Cache", source);

    if (!url) {
      return res.status(404).json({
        error: "URL not found"
      });
    }

    if (url.expires_at &&
        url.expires_at.getTime() <= Date.now()) {
      return res.status(410).json({
        error: "URL expired"
      });
    }

    if (url.status !== "ACTIVE") {
      return res.status(403).json({
        error: "URL unavailable"
      });
    }

    if (!isValidDestination(url.original_url)) {
      return res.status(403).json({
        error: "Invalid destination"
      });
    }

    return res.redirect(302, url.original_url);

  } catch (err) {
    next(err);
  }
});

export default router;