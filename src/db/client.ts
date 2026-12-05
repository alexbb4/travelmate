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
