-- Longtail schema. Every statement is idempotent so it can be applied on each start.

CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY,
  name          text NOT NULL,
  avatar        jsonb NOT NULL,
  google_sub    text UNIQUE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS questions (
  id             text PRIMARY KEY,
  category       text NOT NULL,
  difficulty     text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  prompt         text NOT NULL,
  prompt_key     text NOT NULL UNIQUE,           -- normalised prompt: blocks duplicates
  explanation    text NOT NULL,
  answers        jsonb NOT NULL,                 -- [{ answer, aliases[], tier 1..6 }]
  status         text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'pending', 'retired')),
  source         text NOT NULL DEFAULT 'core' CHECK (source IN ('core', 'import', 'admin', 'ai')),
  times_asked    integer NOT NULL DEFAULT 0,
  times_answered integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS questions_pick ON questions (status, category, difficulty);

-- Ids removed by an admin, so re-seeding does not bring them back.
CREATE TABLE IF NOT EXISTS deleted_questions (
  id         text PRIMARY KEY,
  deleted_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS matches (
  id           uuid PRIMARY KEY,
  mode         text NOT NULL,
  format       text NOT NULL,
  room_code    text,
  settings     jsonb NOT NULL,
  ranked       boolean NOT NULL DEFAULT false,  -- standard rules: counts for "best game"
  player_count integer NOT NULL,
  rounds       integer NOT NULL,
  started_at   timestamptz NOT NULL,
  finished_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS matches_finished ON matches (finished_at DESC);

CREATE TABLE IF NOT EXISTS match_players (
  match_id      uuid NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  score         integer NOT NULL,
  placement     integer NOT NULL,
  answered      integer NOT NULL,
  total_time_ms integer NOT NULL,
  best_tier     smallint,
  best_answer   text,
  clashes       integer NOT NULL DEFAULT 0,
  best_streak   integer NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, user_id)
);
CREATE INDEX IF NOT EXISTS match_players_user ON match_players (user_id);

CREATE TABLE IF NOT EXISTS match_rounds (
  match_id    uuid NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  round       integer NOT NULL,
  question_id text NOT NULL,                    -- no foreign key: history outlives edits
  prompt      text NOT NULL,
  category    text NOT NULL,
  PRIMARY KEY (match_id, round)
);

CREATE TABLE IF NOT EXISTS match_answers (
  match_id uuid NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  round    integer NOT NULL,
  user_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  answer   text,
  tier     smallint,
  points   integer NOT NULL,
  time_ms  integer,
  PRIMARY KEY (match_id, round, user_id)
);
CREATE INDEX IF NOT EXISTS match_answers_user ON match_answers (user_id);

-- A full copy of the day's questions, so admin edits never change a challenge midway.
CREATE TABLE IF NOT EXISTS daily_challenges (
  day        date PRIMARY KEY,
  questions  jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_entries (
  day           date NOT NULL,
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  rounds        jsonb NOT NULL DEFAULT '[]',    -- per-round progress, so a refresh cannot reset the clock
  score         integer NOT NULL DEFAULT 0,
  total_time_ms integer NOT NULL DEFAULT 0,
  completed_at  timestamptz,
  PRIMARY KEY (day, user_id)
);
CREATE INDEX IF NOT EXISTS daily_entries_rank ON daily_entries (day, score DESC);

CREATE TABLE IF NOT EXISTS user_achievements (
  user_id        uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  achievement_id text NOT NULL,
  match_id       uuid,
  earned_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS question_reports (
  id          serial PRIMARY KEY,
  question_id text NOT NULL,
  user_id     uuid REFERENCES users (id) ON DELETE SET NULL,
  reason      text NOT NULL,
  answer_text text,
  note        text,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS question_reports_once
  ON question_reports (question_id, user_id, reason, (coalesce(answer_text, '')))
  WHERE status = 'open';
