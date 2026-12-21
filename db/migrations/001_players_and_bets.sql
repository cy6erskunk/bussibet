-- Players' running totals and their bets. Times are unix seconds, like the game rules.
CREATE TABLE players (
  user_id    text PRIMARY KEY,           -- neon_auth.user.id
  name       text,
  points     integer NOT NULL DEFAULT 0,
  streak     integer NOT NULL DEFAULT 0,
  best       integer NOT NULL DEFAULT 0,
  wins       integer NOT NULL DEFAULT 0,
  losses     integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bets (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      text NOT NULL REFERENCES players (user_id) ON DELETE CASCADE,
  departure_id text NOT NULL,            -- city|stop|trip|scheduled, from the feed
  city         text NOT NULL CHECK (city IN ('foli', 'hsl')),
  stop         jsonb NOT NULL,           -- {id,name,code,lat,lon} as the feed gave it
  line         text NOT NULL,
  headsign     text NOT NULL DEFAULT '',
  scheduled    bigint NOT NULL,
  expected     bigint NOT NULL,
  expected_dep bigint,
  lead         integer NOT NULL,
  points       integer NOT NULL,
  placed       bigint NOT NULL,
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'won', 'lost', 'void')),
  settled      bigint,
  won          integer,
  sprint       boolean
);

-- One live bet per bus per player.
CREATE UNIQUE INDEX bets_one_per_departure ON bets (user_id, departure_id) WHERE status <> 'void';
CREATE INDEX bets_open ON bets (user_id) WHERE status = 'open';
CREATE INDEX bets_by_user ON bets (user_id, placed DESC);
