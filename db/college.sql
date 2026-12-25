create table if not exists "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null);

create table if not exists "session" ("id" text not null primary key, "expiresAt" date not null, "token" text not null unique, "createdAt" date not null, "updatedAt" date not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);

create table if not exists "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date not null, "updatedAt" date not null);

create table if not exists "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" date not null, "createdAt" date not null, "updatedAt" date not null);

create index if not exists "session_userId_idx" on "session" ("userId");

create index if not exists "account_userId_idx" on "account" ("userId");

create index if not exists "verification_identifier_idx" on "verification" ("identifier");

CREATE TABLE IF NOT EXISTS members (
  user_id TEXT PRIMARY KEY REFERENCES user(id),
  batch TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('faculty','student'))
);

CREATE TABLE IF NOT EXISTS labs (
  batch TEXT NOT NULL,
  lab_id TEXT NOT NULL,
  deadline INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  PRIMARY KEY (batch, lab_id)
);

CREATE TABLE IF NOT EXISTS submissions (
  batch TEXT NOT NULL,
  lab_id TEXT NOT NULL,
  student TEXT REFERENCES user(id),
  source TEXT NOT NULL,
  received INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('queued','paused','unsupported','graded','released')),
  score INTEGER,
  verdicts TEXT,
  override INTEGER,
  reason TEXT,
  PRIMARY KEY (batch,lab_id,student),
  FOREIGN KEY (batch,lab_id) REFERENCES labs(batch,lab_id),
  CHECK (override IS NULL OR length(trim(reason)) > 0)
);

-- One server draft and one active editor for each student and assignment.
CREATE TABLE IF NOT EXISTS drafts (
  batch TEXT NOT NULL,
  lab_id TEXT NOT NULL,
  student TEXT NOT NULL REFERENCES user(id),
  editor TEXT NOT NULL,
  source TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  saved INTEGER,
  PRIMARY KEY (batch,lab_id,student),
  FOREIGN KEY (batch,lab_id) REFERENCES labs(batch,lab_id)
);

-- Grading queue and usage. See worker/grading.ts.
-- A submission in state 'unsupported' is ungraded and needs faculty review.
CREATE TABLE IF NOT EXISTS grading_jobs (
  batch TEXT NOT NULL,
  lab_id TEXT NOT NULL,
  student TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt INTEGER NOT NULL DEFAULT 0,
  token TEXT,
  lease_until INTEGER,
  cause TEXT CHECK (cause IN ('service','unsupported')),
  PRIMARY KEY (batch,lab_id,student)
);

CREATE TABLE IF NOT EXISTS grading_charges (
  batch TEXT NOT NULL,
  lab_id TEXT NOT NULL,
  student TEXT NOT NULL,
  month TEXT NOT NULL,
  PRIMARY KEY (batch,lab_id,student)
);

CREATE TABLE IF NOT EXISTS grading_limit (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  monthly INTEGER NOT NULL CHECK (monthly >= 0)
);
INSERT OR IGNORE INTO grading_limit VALUES (1, 1000);

-- How results reach students. No row means faculty share them by hand.
CREATE TABLE IF NOT EXISTS release_rules (
  batch TEXT NOT NULL,
  lab_id TEXT NOT NULL,
  rule TEXT NOT NULL CHECK (rule IN ('immediate','deadline','manual')),
  PRIMARY KEY (batch,lab_id),
  FOREIGN KEY (batch,lab_id) REFERENCES labs(batch,lab_id)
);

-- Faulty tests, by position in the frozen snapshot.
CREATE TABLE IF NOT EXISTS exclusions (
  batch TEXT NOT NULL,
  lab_id TEXT NOT NULL,
  test INTEGER NOT NULL CHECK (test >= 0),
  excluded_by TEXT NOT NULL REFERENCES user(id),
  excluded_at INTEGER NOT NULL,
  PRIMARY KEY (batch,lab_id,test),
  FOREIGN KEY (batch,lab_id) REFERENCES labs(batch,lab_id)
);

-- Changed scores that faculty should check after a test was skipped or restored.
CREATE TABLE IF NOT EXISTS score_reviews (
  batch TEXT NOT NULL,
  lab_id TEXT NOT NULL,
  student TEXT NOT NULL REFERENCES user(id),
  restored INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (batch,lab_id,student),
  FOREIGN KEY (batch,lab_id) REFERENCES labs(batch,lab_id)
);
