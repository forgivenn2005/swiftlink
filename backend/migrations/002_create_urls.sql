BEGIN;

CREATE TABLE IF NOT EXISTS urls (
    id BIGINT PRIMARY KEY CHECK (id > 0),

    short_code VARCHAR(11) COLLATE "C" UNIQUE NOT NULL,

    original_url TEXT NOT NULL,

    status VARCHAR(10) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN (
            'PENDING', 'ACTIVE', 'BLOCKED', 'DISABLED'
        )),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ,

    CONSTRAINT valid_short_code
        CHECK (short_code ~ '^[1-9A-Za-z][0-9A-Za-z]{0,10}$'),

    CONSTRAINT correct_shard
        CHECK (id % 3 = :shard_id)
);

COMMIT;