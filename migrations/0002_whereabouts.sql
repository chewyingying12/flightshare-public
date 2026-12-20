-- Migration number: 0002 	 2026-12-20
-- Where he is between flights, set by hand on the website. Every setting is kept; the Worker reads the newest.
CREATE TABLE whereabouts (
    id      INTEGER PRIMARY KEY,
    code    TEXT NOT NULL,          -- airport code from our list, "LHR"
    set_at  TEXT NOT NULL           -- UTC, ISO like the flights: "2026-12-20T15:42:00.000Z"
);
