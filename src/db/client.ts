import * as SQLite from 'expo-sqlite';
import { DATABASE_NAME, SCHEMA_V1_SQL } from './schema';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function migrateAndSeed(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion < 1) {
    await db.execAsync(SCHEMA_V1_SQL);
    const now = new Date().toISOString();

    await db.runAsync(
      `INSERT OR IGNORE INTO people (id, name, phone, email, avatar_color, is_self, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['self', 'You', null, null, '#059669', 1, now]
    );

    await db.runAsync(
      `INSERT OR IGNORE INTO app_settings (id, theme_mode, default_currency, owner_person_id)
       VALUES (1, 'system', 'INR', 'self')`
    );

    await db.execAsync('PRAGMA user_version = 1;');
  }

  if (currentVersion < 2) {
    const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings);');
    const hasViewMode = cols.some((c) => c.name === 'scrapbook_view_mode');
    if (!hasViewMode) {
      await db.execAsync(
        `ALTER TABLE app_settings ADD COLUMN scrapbook_view_mode TEXT NOT NULL DEFAULT 'masonry';`
      );
    }
    await db.execAsync('PRAGMA user_version = 2;');
  }

  if (currentVersion < 3) {
    const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings);');
    const hasOnboarding = cols.some((c) => c.name === 'onboarding_completed');
    if (!hasOnboarding) {
      await db.execAsync(
        `ALTER TABLE app_settings ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0;`
      );
    }
    await db.execAsync('PRAGMA user_version = 3;');
  }

  if (currentVersion < 4) {
    const peopleCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(people);');
    if (!peopleCols.some((c) => c.name === 'upi_id')) {
      await db.execAsync(`ALTER TABLE people ADD COLUMN upi_id TEXT;`);
    }
    const expCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(expenses);');
    if (!expCols.some((c) => c.name === 'receipt_uri')) {
      await db.execAsync(`ALTER TABLE expenses ADD COLUMN receipt_uri TEXT;`);
    }
    await db.execAsync('PRAGMA user_version = 4;');
  }

  if (currentVersion < 5) {
    const scrCols = await db.getAllAsync<{ name: string }>(
      'PRAGMA table_info(scrapbook_entries);'
    );
    if (!scrCols.some((c) => c.name === 'media_json')) {
      await db.execAsync(`ALTER TABLE scrapbook_entries ADD COLUMN media_json TEXT;`);
    }
    if (!scrCols.some((c) => c.name === 'audio_uri')) {
      await db.execAsync(`ALTER TABLE scrapbook_entries ADD COLUMN audio_uri TEXT;`);
    }
    if (!scrCols.some((c) => c.name === 'audio_duration_sec')) {
      await db.execAsync(
        `ALTER TABLE scrapbook_entries ADD COLUMN audio_duration_sec INTEGER;`
      );
    }
    await db.execAsync('PRAGMA user_version = 5;');
  }

  if (currentVersion < 6) {
    const tripCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(trips);');
    if (!tripCols.some((c) => c.name === 'budget_cap_minor')) {
      await db.execAsync(`ALTER TABLE trips ADD COLUMN budget_cap_minor INTEGER;`);
    }
    const scrCols = await db.getAllAsync<{ name: string }>(
      'PRAGMA table_info(scrapbook_entries);'
    );
    if (!scrCols.some((c) => c.name === 'is_favorite')) {
      await db.execAsync(
        `ALTER TABLE scrapbook_entries ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;`
      );
    }
    if (!scrCols.some((c) => c.name === 'vibe_tag')) {
      await db.execAsync(`ALTER TABLE scrapbook_entries ADD COLUMN vibe_tag TEXT;`);
    }

    await db.execAsync(`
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
    `);

    await db.execAsync('PRAGMA user_version = 6;');
  }

  if (currentVersion < 7) {
    const scrCols = await db.getAllAsync<{ name: string }>(
      'PRAGMA table_info(scrapbook_entries);'
    );
    if (!scrCols.some((c) => c.name === 'latitude')) {
      await db.execAsync(`ALTER TABLE scrapbook_entries ADD COLUMN latitude REAL;`);
    }
    if (!scrCols.some((c) => c.name === 'longitude')) {
      await db.execAsync(`ALTER TABLE scrapbook_entries ADD COLUMN longitude REAL;`);
    }
    await db.execAsync('PRAGMA user_version = 7;');
  }

  if (currentVersion < 8) {
    const setCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings);');
    if (!setCols.some((c) => c.name === 'auto_save_gallery')) {
      await db.execAsync(
        `ALTER TABLE app_settings ADD COLUMN auto_save_gallery INTEGER NOT NULL DEFAULT 0;`
      );
    }
    await db.execAsync('PRAGMA user_version = 8;');
  }

  if (currentVersion < 9) {
    const setCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings);');
    if (!setCols.some((c) => c.name === 'ui_theme')) {
      await db.execAsync(
        `ALTER TABLE app_settings ADD COLUMN ui_theme TEXT NOT NULL DEFAULT 'liquid-glass';`
      );
    }
    await db.execAsync('PRAGMA user_version = 9;');
  }

  if (currentVersion < 10) {
    await db.execAsync(
      `UPDATE app_settings SET ui_theme = 'liquid-glass' WHERE ui_theme = 'spatial-glass';`
    );
    await db.execAsync('PRAGMA user_version = 10;');
  }

  if (currentVersion < 11) {
    const expCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(expenses);');
    if (!expCols.some((c) => c.name === 'scrapbook_entry_id')) {
      await db.execAsync(
        `ALTER TABLE expenses ADD COLUMN scrapbook_entry_id TEXT REFERENCES scrapbook_entries(id) ON DELETE SET NULL;`
      );
    }
    await db.execAsync('PRAGMA user_version = 11;');
  }

  if (currentVersion < 12) {
    const setCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings);');
    if (!setCols.some((c) => c.name === 'app_lock_enabled')) {
      await db.execAsync(
        `ALTER TABLE app_settings ADD COLUMN app_lock_enabled INTEGER NOT NULL DEFAULT 0;`
      );
    }
    await db.execAsync('PRAGMA user_version = 12;');
  }

  if (currentVersion < 13) {
    const setCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings);');
    if (!setCols.some((c) => c.name === 'last_backup_at')) {
      await db.execAsync(`ALTER TABLE app_settings ADD COLUMN last_backup_at TEXT;`);
    }
    await db.execAsync('PRAGMA user_version = 13;');
  }

  if (currentVersion < 14) {
    const tripCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(trips);');
    if (!tripCols.some((c) => c.name === 'notes')) {
      await db.execAsync(`ALTER TABLE trips ADD COLUMN notes TEXT;`);
    }
    const snapCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(scrapbook_entries);');
    if (!snapCols.some((c) => c.name === 'is_hidden')) {
      await db.execAsync(`ALTER TABLE scrapbook_entries ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0;`);
    }
    await db.execAsync('PRAGMA user_version = 14;');
  }

  if (currentVersion < 15) {
    const tripCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(trips);');
    if (!tripCols.some((c) => c.name === 'is_pinned')) {
      await db.execAsync(`ALTER TABLE trips ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0;`);
    }
    if (!tripCols.some((c) => c.name === 'is_archived')) {
      await db.execAsync(`ALTER TABLE trips ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0;`);
    }
    await db.execAsync('PRAGMA user_version = 15;');
  }

  if (currentVersion < 16) {
    const snapCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(scrapbook_entries);');
    if (!snapCols.some((c) => c.name === 'unlock_at')) {
      await db.execAsync(`ALTER TABLE scrapbook_entries ADD COLUMN unlock_at TEXT;`);
    }
    await db.execAsync('PRAGMA user_version = 16;');
  }
}

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await migrateAndSeed(db);
      return db;
    })();
  }
  return dbPromise;
}
