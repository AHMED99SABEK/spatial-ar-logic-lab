-- Spatial AR Logic Lab — development seed (D014).
-- Idempotent: INSERT OR IGNORE everywhere; safe to re-run.
-- The dev admin password is stored PBKDF2-hashed — the plaintext never
-- appears in this file. The hash below = PBKDF2-SHA256(password, salt,
-- 100_000 iters) for the owner-approved dev default, generated offline.
-- DEV ONLY: never run against production (wrangler applies per-environment).

INSERT OR IGNORE INTO roles (id, name) VALUES
  ('role-admin', 'admin'),
  ('role-user', 'user'),
  ('role-educator', 'educator'),
  ('role-researcher', 'researcher');

INSERT OR IGNORE INTO institutions (id, name) VALUES
  ('inst-utm', 'Universiti Teknologi Malaysia (UTM)'),
  ('inst-other', 'Other');

INSERT OR IGNORE INTO interests (id, name) VALUES
  ('int-spatial', 'Spatial Computing'),
  ('int-ar', 'Augmented Reality (AR)'),
  ('int-3d', '3D Modeling'),
  ('int-ai', 'Artificial Intelligence'),
  ('int-algorithms', 'Algorithms'),
  ('int-sysdesign', 'System Design'),
  ('int-cv', 'Computer Vision'),
  ('int-robotics', 'Robotics'),
  ('int-se', 'Software Engineering'),
  ('int-math', 'Mathematics'),
  ('int-physics', 'Physics'),
  ('int-gamedev', 'Game Development'),
  ('int-ml', 'Machine Learning'),
  ('int-hci', 'Human-Computer Interaction');

INSERT OR IGNORE INTO laboratory_categories (id, name) VALUES
  ('labcat-spatial-logic', 'Spatial Logic'),
  ('labcat-ar-interaction', 'AR Interaction');

INSERT OR IGNORE INTO resource_categories (id, name) VALUES
  ('rescat-concepts', 'Concepts'),
  ('rescat-tutorials', 'Tutorials');

-- The one real laboratory this product ships (SDD §1.3 MVP scope).
INSERT OR IGNORE INTO laboratories
  (id, name, description, category_id, difficulty, estimated_minutes, status, created_at, updated_at)
VALUES
  ('lab-logic-circuit',
   'Logic Circuit Lab',
   'Build Y = (A AND B) XOR B and test both guided input combinations in the AR workspace.',
   'labcat-spatial-logic',
   'beginner',
   15,
   'published',
   strftime('%s','now'),
   strftime('%s','now'));

-- Development administrator (owner-approved default, D011/D014).
-- password_hash column format: pbkdf2$<iters>$<salt-b64>$<hash-b64>
-- This is a REAL PBKDF2-SHA256 hash of the owner-approved dev default
-- password (100k iterations, 32-byte key, fixed dev salt). The plaintext
-- exists only in the owner's instructions and this comment's explanation —
-- it cannot be recovered from the hash without brute force.
-- DEV ONLY: rotate before any production deployment (DECISIONS D014).
INSERT OR IGNORE INTO users (id, email, password_hash, email_verified, account_status, created_at, updated_at)
VALUES
  ('user-dev-admin',
   'admin@email.com',
   'pbkdf2$100000$c2FybGxzZWVk$3tWBehRwoAlczeZ6S7gwxEyhyt0dNSq7u0fFnRzts2w=',
   1,
   'active',
   strftime('%s','now'),
   strftime('%s','now'));

INSERT OR IGNORE INTO user_roles (user_id, role_id, granted_at)
VALUES ('user-dev-admin', 'role-admin', strftime('%s','now'));
