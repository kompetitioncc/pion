-- Pion server database (Cloudflare D1, binding DB). Apply with:
--   npx wrangler d1 execute pion --remote --file server/schema.sql
-- Every statement is idempotent, so the file can be applied again after additions.

-- Accounts. One row per person; sign-in methods point at it.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT,
  name TEXT,
  created_at INTEGER NOT NULL,
  -- Stripe customer linked to this account (web purchases), if any
  stripe_customer TEXT,
  -- beta tester id (first 12 hex of the invite-code hash) when the account was made in the beta
  tester TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email) WHERE email IS NOT NULL;

-- Sign-in methods: provider 'email' | 'apple' | 'google' | 'facebook'; subject is the provider's user id
-- (for e-mail: the address itself).
CREATE TABLE IF NOT EXISTS identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX IF NOT EXISTS identities_user ON identities(user_id);

-- One-time e-mail codes. Only the hash of the code is kept.
CREATE TABLE IF NOT EXISTS otp (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL
);

-- Signed-in devices. The app holds the token; only its hash is stored.
CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  device TEXT
);
CREATE INDEX IF NOT EXISTS auth_sessions_user ON auth_sessions(user_id);

-- Analysis history synced from the app: the summary as JSON here; the full analysis (skeleton, stills, no video)
-- in the file store under u/<user>/s/<id>.
CREATE TABLE IF NOT EXISTS analyses (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  exercise TEXT NOT NULL,
  data TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS analyses_user_time ON analyses(user_id, updated_at);

-- Workouts recorded in training mode (sets, loads, confirmed reps, rests), as JSON.
CREATE TABLE IF NOT EXISTS workouts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  data TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS workouts_user_time ON workouts(user_id, updated_at);

-- Small per-user key/value store: profile, plan, preferences.
CREATE TABLE IF NOT EXISTS user_data (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  k TEXT NOT NULL,
  v TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, k)
);

-- Beta: analyses testers chose to send, with their corrections. Landmarks and video are in the
-- FILES store under contrib/<id>/landmarks.json and contrib/<id>/video.
CREATE TABLE IF NOT EXISTS contributions (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  tester TEXT,
  user_id TEXT,
  exercise TEXT NOT NULL,
  view TEXT,
  reps_detected INTEGER,
  reps_actual INTEGER,
  score INTEGER,
  score_feel TEXT,
  load_kg REAL,
  comment TEXT,
  has_video INTEGER NOT NULL DEFAULT 0,
  video_bytes INTEGER,
  meta TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS contributions_time ON contributions(created_at);

-- Bug reports and ideas from the app.
CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  email TEXT,
  tester TEXT,
  user_id TEXT,
  screen TEXT,
  contribution_id TEXT,
  meta TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new'
);
CREATE INDEX IF NOT EXISTS feedback_time ON feedback(created_at);

-- AI coach: messages per user and day, for the daily limit.
CREATE TABLE IF NOT EXISTS coach_usage (
  who TEXT NOT NULL,
  day TEXT NOT NULL,
  messages INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (who, day)
);

-- one-time steps of a login: OAuth state (10 min) and the code handed back to the app (2 min)
CREATE TABLE IF NOT EXISTS auth_flow (k TEXT PRIMARY KEY, v TEXT NOT NULL, expires_at INTEGER NOT NULL);
