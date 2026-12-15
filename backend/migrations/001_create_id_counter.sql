BEGIN;

CREATE TABLE IF NOT EXISTS id_allocator (
    name TEXT PRIMARY KEY,
    last_id BIGINT NOT NULL CHECK (last_id >= 0)
);

INSERT INTO id_allocator (name, last_id)
VALUES ('url', 1000000)
ON CONFLICT (name) DO NOTHING;

COMMIT;