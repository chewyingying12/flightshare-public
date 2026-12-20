-- Migration number: 0001 	 2026-12-17T12:56:14.084Z
CREATE TABLE flights (
    id          INTEGER PRIMARY KEY,
    flight_no   TEXT NOT NULL,
    origin      TEXT NOT NULL,
    destination TEXT NOT NULL,
    dep_at      TEXT NOT NULL,
    arr_at      TEXT,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);