BEGIN;

ALTER TABLE urls
ADD COLUMN IF NOT EXISTS owner_id UUID;

CREATE INDEX IF NOT EXISTS idx_urls_owner_id
ON urls (owner_id, id DESC);

COMMIT;