export const DATABASE_NAME = 'travelmate.db';

export const SCHEMA_V1_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  theme_mode TEXT NOT NULL DEFAULT 'system',
  default_currency TEXT NOT NULL DEFAULT 'INR',
  owner_person_id TEXT NOT NULL DEFAULT 'self',
  scrapbook_view_mode TEXT NOT NULL DEFAULT 'masonry',
  onboarding_completed INTEGER NOT NULL DEFAULT 0,
  auto_save_gallery INTEGER NOT NULL DEFAULT 0,
  app_lock_enabled INTEGER NOT NULL DEFAULT 0,
  last_backup_at TEXT,
  ui_theme TEXT NOT NULL DEFAULT 'liquid-glass'
);

CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  upi_id TEXT,
  avatar_color TEXT NOT NULL,
  is_self INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🧳',
  start_date TEXT,
  end_date TEXT,
  default_currency TEXT NOT NULL DEFAULT 'INR',
  budget_cap_minor INTEGER,
  notes TEXT,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trip_members (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  PRIMARY KEY (trip_id, person_id)
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency_code TEXT NOT NULL,
  paid_by_person_id TEXT NOT NULL REFERENCES people(id),
  split_mode TEXT NOT NULL,
  receipt_uri TEXT,
  scrapbook_entry_id TEXT REFERENCES scrapbook_entries(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expense_splits (
  expense_id TEXT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id),
  share_minor INTEGER NOT NULL,
  percentage_bp INTEGER,
  PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE IF NOT EXISTS settlements (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  from_person_id TEXT NOT NULL REFERENCES people(id),
  to_person_id TEXT NOT NULL REFERENCES people(id),
  amount_minor INTEGER NOT NULL,
  currency_code TEXT NOT NULL,
  note TEXT,
  settled_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scrapbook_entries (
  id TEXT PRIMARY KEY,
  trip_id TEXT REFERENCES trips(id) ON DELETE SET NULL,
  image_uri TEXT NOT NULL,
  title TEXT NOT NULL,
  caption TEXT,
  location_label TEXT,
  markups_json TEXT NOT NULL DEFAULT '{"strokes":[],"pins":[]}',
  media_json TEXT,
  audio_uri TEXT,
  audio_duration_sec INTEGER,
  is_hidden INTEGER NOT NULL DEFAULT 0,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  unlock_at TEXT,
  vibe_tag TEXT,
  latitude REAL,
  longitude REAL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trip_packing_items (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  is_packed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trip_itinerary_items (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day_number INTEGER NOT NULL DEFAULT 1,
  time_label TEXT NOT NULL DEFAULT '09:00',
  title TEXT NOT NULL,
  note TEXT,
  is_done INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trip_docs (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  doc_type TEXT NOT NULL DEFAULT 'ticket',
  reference_code TEXT,
  file_uri TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  notification_id TEXT,
  trigger_at TEXT NOT NULL,
  repeat_rule TEXT NOT NULL DEFAULT 'once',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_expenses_trip ON expenses(trip_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_settlements_trip ON settlements(trip_id, settled_at DESC);
CREATE INDEX IF NOT EXISTS idx_scrapbook_created ON scrapbook_entries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_scrapbook_trip ON scrapbook_entries(trip_id);
CREATE INDEX IF NOT EXISTS idx_reminders_target ON reminders(target_type, target_id);
`;
