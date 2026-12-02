-- Spatial AR Logic Lab — initial schema (D014).
-- Cloudflare D1 (SQLite). Auth is Worker-side (hashed credentials in
-- users.email + users.password_hash); roles live in user_roles.
-- All timestamps are INTEGER unix seconds (SQLite-portable).

PRAGMA foreign_keys = ON;

-- ============ Users & roles ============
CREATE TABLE users (
  id            TEXT PRIMARY KEY,            -- UUID (crypto.randomUUID)
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,               -- PBKDF2-SHA256, Worker-side
  email_verified INTEGER NOT NULL DEFAULT 0, -- 0/1
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active','disabled')),
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE roles (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (name IN ('admin','user','educator','researcher'))
);

CREATE TABLE user_roles (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, role_id)
);

-- ============ Profiles ============
CREATE TABLE institutions (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE profiles (
  user_id        TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name      TEXT NOT NULL,
  avatar_url     TEXT,                       -- object-storage reference, not a blob
  matric_id      TEXT,
  institution_id TEXT REFERENCES institutions(id) ON DELETE SET NULL,
  programme      TEXT,
  year_level     TEXT,                       -- 'Year 1'..'Year 4' or experience level
  biography      TEXT,
  completion_status TEXT NOT NULL DEFAULT 'incomplete'
    CHECK (completion_status IN ('incomplete','complete','skipped')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- ============ Interests & preferences ============
CREATE TABLE interests (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE user_interests (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  interest_id TEXT NOT NULL REFERENCES interests(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, interest_id)
);

CREATE TABLE user_preferences (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  language   TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en','ms')),
  theme      TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('system','light','dark')),
  font_size  TEXT NOT NULL DEFAULT 'default' CHECK (font_size IN ('small','default','large')),
  updated_at INTEGER NOT NULL
);

-- ============ Onboarding ============
CREATE TABLE onboarding_progress (
  user_id             TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_verified_at   INTEGER,               -- mirrors auth state, stamped by API
  profile_completed_at INTEGER,
  onboarding_completed_at INTEGER,
  onboarding_version  INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

-- ============ Laboratories ============
CREATE TABLE laboratory_categories (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE laboratories (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES laboratory_categories(id) ON DELETE RESTRICT,
  thumbnail_url TEXT,                        -- object-storage reference
  difficulty  TEXT CHECK (difficulty IN ('beginner','intermediate','advanced')),
  estimated_minutes INTEGER,
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- ============ Sessions (AR / laboratory play) ============
CREATE TABLE laboratory_sessions (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  laboratory_id  TEXT NOT NULL REFERENCES laboratories(id) ON DELETE RESTRICT,
  started_at     INTEGER NOT NULL,
  ended_at       INTEGER,
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','abandoned'))
);

CREATE TABLE session_events (
  id         TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES laboratory_sessions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,                  -- e.g. 'gate-placed','test-completed'
  payload    TEXT,                           -- JSON string, validated by API
  created_at INTEGER NOT NULL
);

-- ============ Projects ============
CREATE TABLE projects (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT,
  project_type TEXT,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  visibility  TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','public')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE project_assets (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  asset_type TEXT NOT NULL,                  -- metadata record; binary lives in object storage
  storage_key TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- ============ Learning resources ============
CREATE TABLE resource_categories (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE learning_resources (
  id          TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES resource_categories(id) ON DELETE RESTRICT,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  content_url TEXT NOT NULL,                 -- object-storage or external reference
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- ============ Learning progress ============
CREATE TABLE lesson_completions (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  resource_id   TEXT NOT NULL REFERENCES learning_resources(id) ON DELETE CASCADE,
  completed_at  INTEGER NOT NULL,
  UNIQUE (user_id, resource_id)
);

CREATE TABLE laboratory_completions (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  laboratory_id TEXT NOT NULL REFERENCES laboratories(id) ON DELETE CASCADE,
  completed_at  INTEGER NOT NULL,
  UNIQUE (user_id, laboratory_id)
);

-- ============ Activity & notifications ============
CREATE TABLE activity_logs (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL CHECK (activity_type IN
    ('login','lab-opened','lesson-completed','project-created','project-updated',
     'resource-saved','session-started','session-completed')),
  entity_id  TEXT,                           -- related row id (lab/project/resource), no FK: polymorphic
  metadata   TEXT,                           -- JSON string; NEVER credentials/tokens
  created_at INTEGER NOT NULL
);

CREATE TABLE notifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  message    TEXT NOT NULL,
  notification_type TEXT NOT NULL,
  is_read    INTEGER NOT NULL DEFAULT 0,     -- 0/1
  created_at INTEGER NOT NULL,
  read_at    INTEGER
);

-- ============ Admin audit ============
CREATE TABLE admin_audit_logs (
  id         TEXT PRIMARY KEY,
  admin_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  action     TEXT NOT NULL,
  target_entity TEXT,                        -- 'user:<id>' | 'lab:<id>' | ...
  metadata   TEXT,                           -- JSON string; no credentials
  created_at INTEGER NOT NULL
);

-- ============ Indexes ============
CREATE INDEX idx_user_roles_user ON user_roles(user_id);
CREATE INDEX idx_profiles_institution ON profiles(institution_id);
CREATE INDEX idx_laboratories_category_status ON laboratories(category_id, status);
CREATE INDEX idx_laboratory_sessions_user ON laboratory_sessions(user_id, started_at);
CREATE INDEX idx_laboratory_sessions_lab ON laboratory_sessions(laboratory_id);
CREATE INDEX idx_session_events_session ON session_events(session_id, created_at);
CREATE INDEX idx_projects_owner ON projects(owner_id, updated_at);
CREATE INDEX idx_learning_resources_status ON learning_resources(status, category_id);
CREATE INDEX idx_lesson_completions_user ON lesson_completions(user_id);
CREATE INDEX idx_laboratory_completions_user ON laboratory_completions(user_id);
CREATE INDEX idx_activity_logs_user_time ON activity_logs(user_id, created_at);
CREATE INDEX idx_notifications_user_unread ON notifications(user_id, is_read);
CREATE INDEX idx_admin_audit_admin_time ON admin_audit_logs(admin_user_id, created_at);
