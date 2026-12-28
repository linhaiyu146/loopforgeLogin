CREATE TABLE IF NOT EXISTS vote_option (
    id VARCHAR(16) NOT NULL,
    option_prefix VARCHAR(8) NOT NULL,
    option_label VARCHAR(100) NOT NULL,
    short_label VARCHAR(100) NOT NULL,
    votes INT NOT NULL DEFAULT 0,
    sort_order INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS poll_meta (
    meta_key VARCHAR(64) NOT NULL,
    meta_value VARCHAR(255) NOT NULL,
    PRIMARY KEY (meta_key)
);
