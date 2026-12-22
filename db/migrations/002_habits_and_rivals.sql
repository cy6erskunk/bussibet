-- Daily streaks, quests, badges, favourite stops, reminders, crews/duels/races and push.
-- Only adds things, so the previous version of the app keeps working against it.
ALTER TABLE players
  ADD COLUMN nick       text,                        -- chosen display name; else the first word of `name`
  ADD COLUMN avatar     text,
  ADD COLUMN day_streak integer NOT NULL DEFAULT 0,  -- days in a row with a catch
  ADD COLUMN best_days  integer NOT NULL DEFAULT 0,
  ADD COLUMN last_day   text,                        -- 'YYYY-MM-DD' in Helsinki, day of the last catch
  ADD COLUMN shields    integer NOT NULL DEFAULT 0,
  ADD COLUMN race_wins  integer NOT NULL DEFAULT 0,
  ADD COLUMN prefs      jsonb NOT NULL DEFAULT '{}'; -- which pushes to send

ALTER TABLE bets
  ADD COLUMN double    boolean NOT NULL DEFAULT false, -- daily double; a miss stores its cost as a negative `won`
  ADD COLUMN remind_at bigint,                         -- when to push "time to set off"
  ADD COLUMN reminded  boolean NOT NULL DEFAULT false;
CREATE INDEX bets_scored ON bets (settled) WHERE status IN ('won', 'lost');
CREATE INDEX bets_by_departure ON bets (departure_id) WHERE status IN ('open', 'won');

-- Points from anything but the bus itself. The key makes each reward a one-off.
CREATE TABLE rewards (
  user_id text NOT NULL REFERENCES players (user_id) ON DELETE CASCADE,
  key     text NOT NULL,                             -- e.g. quest:2026-12-22:catch
  kind    text NOT NULL,
  points  integer NOT NULL,
  at      bigint NOT NULL,
  PRIMARY KEY (user_id, key)
);

CREATE TABLE badges (
  user_id text NOT NULL REFERENCES players (user_id) ON DELETE CASCADE,
  badge   text NOT NULL,
  at      bigint NOT NULL,
  PRIMARY KEY (user_id, badge)
);

CREATE TABLE favorites (
  user_id text NOT NULL REFERENCES players (user_id) ON DELETE CASCADE,
  city    text NOT NULL CHECK (city IN ('foli', 'hsl')),
  stop_id text NOT NULL,
  stop    jsonb NOT NULL,
  added   bigint NOT NULL,
  PRIMARY KEY (user_id, city, stop_id)
);

CREATE TABLE reminders (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id  text NOT NULL REFERENCES players (user_id) ON DELETE CASCADE,
  city     text NOT NULL CHECK (city IN ('foli', 'hsl')),
  stop     jsonb NOT NULL,
  line     text,                                     -- null: any line
  days     smallint NOT NULL CHECK (days BETWEEN 1 AND 127), -- bit 0 = Monday
  minute   smallint NOT NULL CHECK (minute BETWEEN 0 AND 1439), -- Helsinki time
  enabled  boolean NOT NULL DEFAULT true,
  last_day text
);
CREATE INDEX reminders_by_user ON reminders (user_id);
CREATE INDEX reminders_by_minute ON reminders (minute) WHERE enabled;

-- Crews have no end and are scored week by week. Duels (2 players) start when both are in; races start at once.
CREATE TABLE competitions (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code       text NOT NULL UNIQUE,                   -- the invite
  mode       text NOT NULL CHECK (mode IN ('crew', 'race', 'duel')),
  name       text NOT NULL,
  metric     text NOT NULL CHECK (metric IN ('points', 'catches')),
  hours      integer,
  starts     bigint,
  ends       bigint,
  open       boolean NOT NULL DEFAULT false,         -- a duel waiting for any opponent
  finished   boolean NOT NULL DEFAULT false,
  warned     boolean NOT NULL DEFAULT false,         -- "ends soon" pushed
  announced  boolean NOT NULL DEFAULT false,         -- result pushed
  created_by text REFERENCES players (user_id) ON DELETE SET NULL,
  created    bigint NOT NULL
);
CREATE INDEX competitions_running ON competitions (ends) WHERE NOT finished;
CREATE INDEX competitions_to_announce ON competitions (ends) WHERE finished AND NOT announced;
CREATE TABLE competition_members (
  competition_id bigint NOT NULL REFERENCES competitions (id) ON DELETE CASCADE,
  user_id        text NOT NULL REFERENCES players (user_id) ON DELETE CASCADE,
  joined         bigint NOT NULL,
  final_score    integer,
  final_rank     integer,
  won            boolean NOT NULL DEFAULT false,
  PRIMARY KEY (competition_id, user_id)
);
CREATE INDEX competition_members_by_user ON competition_members (user_id);

CREATE TABLE push_subscriptions (
  endpoint text PRIMARY KEY,
  user_id  text NOT NULL REFERENCES players (user_id) ON DELETE CASCADE,
  keys     jsonb NOT NULL,
  created  bigint NOT NULL
);
CREATE INDEX push_by_user ON push_subscriptions (user_id);

-- At most one unprompted nudge per player per day.
CREATE TABLE nudges (
  user_id text NOT NULL REFERENCES players (user_id) ON DELETE CASCADE,
  day     text NOT NULL,
  kind    text NOT NULL,
  PRIMARY KEY (user_id, day)
);

-- Values the app makes for itself, such as its push keys.
CREATE TABLE app_config (key text PRIMARY KEY, value jsonb NOT NULL);
