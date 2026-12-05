import { getDb } from './client';
import type { BackupPayload } from '../domain/backup';
import type { ScrapbookViewMode } from '../domain/scrapbookTimeline';
import type { ExpenseRecord, ExpenseSplitRecord, SettlementRecord } from '../domain/settlement';
import type { SplitMode } from '../domain/splits';
import {
  reconcileTripExpenses,
  type AddMemberStrategy,
  type RemoveMemberStrategy,
} from '../domain/tripReconcile';
import type { ThemeMode } from '../theme/tokens';
import { AVATAR_COLORS } from '../theme/tokens';

export interface AppSettings {
  themeMode: ThemeMode;
  defaultCurrency: string;
  ownerPersonId: string;
  scrapbookViewMode: ScrapbookViewMode;
  onboardingCompleted: boolean;
}

export interface Person {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  upiId: string | null;
  avatarColor: string;
  isSelf: boolean;
  createdAt: string;
}

export interface Trip {
  id: string;
  title: string;
  emoji: string;
  startDate: string | null;
  endDate: string | null;
  defaultCurrency: string;
  createdAt: string;
}

export interface ScrapbookEntry {
  id: string;
  tripId: string | null;
  imageUri: string;
  title: string;
  caption: string | null;
  locationLabel: string | null;
  markupsJson: string;
  mediaJson: string | null;
  audioUri: string | null;
  audioDurationSec: number | null;
  createdAt: string;
}

export interface ReminderRecord {
  id: string;
  targetType: 'scrapbook' | 'settlement';
  targetId: string;
  notificationId: string | null;
  triggerAt: string;
  repeatRule: 'once' | 'weekly';
  title: string;
  body: string;
  createdAt: string;
}

export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// --- Settings ---

export async function getAppSettings(): Promise<AppSettings> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    theme_mode: ThemeMode;
    default_currency: string;
    owner_person_id: string;
    scrapbook_view_mode: ScrapbookViewMode;
    onboarding_completed: number;
  }>(
    'SELECT theme_mode, default_currency, owner_person_id, scrapbook_view_mode, onboarding_completed FROM app_settings WHERE id = 1'
  );

  return {
    themeMode: row?.theme_mode ?? 'system',
    defaultCurrency: row?.default_currency ?? 'INR',
    ownerPersonId: row?.owner_person_id ?? 'self',
    scrapbookViewMode: row?.scrapbook_view_mode ?? 'masonry',
    onboardingCompleted: (row?.onboarding_completed ?? 0) === 1,
  };
}

export async function updateAppSettings(patch: Partial<AppSettings>): Promise<void> {
  const db = await getDb();
  const current = await getAppSettings();
  await db.runAsync(
    `UPDATE app_settings
     SET theme_mode = ?, default_currency = ?, owner_person_id = ?, scrapbook_view_mode = ?, onboarding_completed = ?
     WHERE id = 1`,
    [
      patch.themeMode ?? current.themeMode,
      patch.defaultCurrency ?? current.defaultCurrency,
      patch.ownerPersonId ?? current.ownerPersonId,
      patch.scrapbookViewMode ?? current.scrapbookViewMode,
      (patch.onboardingCompleted ?? current.onboardingCompleted) ? 1 : 0,
    ]
  );
}

// --- People ---

export async function listPeople(): Promise<Person[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    upi_id: string | null;
    avatar_color: string;
    is_self: number;
    created_at: string;
  }>('SELECT * FROM people ORDER BY is_self DESC, name COLLATE NOCASE ASC');

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    email: r.email,
    upiId: r.upi_id ?? null,
    avatarColor: r.avatar_color,
    isSelf: r.is_self === 1,
    createdAt: r.created_at,
  }));
}

export async function createPerson(input: {
  name: string;
  phone?: string | null;
  email?: string | null;
  upiId?: string | null;
  avatarColor?: string;
}): Promise<Person> {
  const db = await getDb();
  const existing = await listPeople();
  const color = input.avatarColor ?? AVATAR_COLORS[existing.length % AVATAR_COLORS.length];
  const person: Person = {
    id: createId('per'),
    name: input.name.trim(),
    phone: input.phone?.trim() || null,
    email: input.email?.trim() || null,
    upiId: input.upiId?.trim() || null,
    avatarColor: color,
    isSelf: false,
    createdAt: new Date().toISOString(),
  };

  await db.runAsync(
    `INSERT INTO people (id, name, phone, email, upi_id, avatar_color, is_self, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      person.id,
      person.name,
      person.phone,
      person.email,
      person.upiId,
      person.avatarColor,
      person.createdAt,
    ]
  );
  return person;
}

export async function updatePerson(
  id: string,
  patch: {
    name: string;
    phone?: string | null;
    email?: string | null;
    upiId?: string | null;
  }
): Promise<void> {
  const db = await getDb();
  if (patch.upiId === undefined) {
    await db.runAsync(`UPDATE people SET name = ?, phone = ?, email = ? WHERE id = ?`, [
      patch.name.trim(),
      patch.phone?.trim() || null,
      patch.email?.trim() || null,
      id,
    ]);
    return;
  }
  await db.runAsync(
    `UPDATE people SET name = ?, phone = ?, email = ?, upi_id = ? WHERE id = ?`,
    [
      patch.name.trim(),
      patch.phone?.trim() || null,
      patch.email?.trim() || null,
      patch.upiId?.trim() || null,
      id,
    ]
  );
}

export async function deletePerson(id: string): Promise<void> {
  if (id === 'self') return;
  const db = await getDb();
  await db.runAsync(`DELETE FROM people WHERE id = ?`, [id]);
}

// --- Trips ---

export async function listTrips(): Promise<Trip[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    title: string;
    emoji: string;
    start_date: string | null;
    end_date: string | null;
    default_currency: string;
    created_at: string;
  }>('SELECT * FROM trips ORDER BY created_at DESC');

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    emoji: r.emoji,
    startDate: r.start_date,
    endDate: r.end_date,
    defaultCurrency: r.default_currency,
    createdAt: r.created_at,
  }));
}

export async function getTripById(tripId: string): Promise<Trip | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<{
    id: string;
    title: string;
    emoji: string;
    start_date: string | null;
    end_date: string | null;
    default_currency: string;
    created_at: string;
  }>('SELECT * FROM trips WHERE id = ?', [tripId]);

  if (!r) return null;
  return {
    id: r.id,
    title: r.title,
    emoji: r.emoji,
    startDate: r.start_date,
    endDate: r.end_date,
    defaultCurrency: r.default_currency,
    createdAt: r.created_at,
  };
}

export async function getTripMembers(tripId: string): Promise<Person[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    upi_id: string | null;
    avatar_color: string;
    is_self: number;
    created_at: string;
  }>(
    `SELECT p.* FROM people p
     INNER JOIN trip_members tm ON tm.person_id = p.id
     WHERE tm.trip_id = ?
     ORDER BY p.is_self DESC, p.name COLLATE NOCASE ASC`,
    [tripId]
  );

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    email: r.email,
    upiId: r.upi_id ?? null,
    avatarColor: r.avatar_color,
    isSelf: r.is_self === 1,
    createdAt: r.created_at,
  }));
}

export async function createTrip(input: {
  title: string;
  emoji?: string;
  startDate?: string | null;
  endDate?: string | null;
  defaultCurrency: string;
  memberIds: string[];
}): Promise<Trip> {
  const db = await getDb();
  const trip: Trip = {
    id: createId('trip'),
    title: input.title.trim(),
    emoji: input.emoji?.trim() || '🧳',
    startDate: input.startDate?.trim() || null,
    endDate: input.endDate?.trim() || null,
    defaultCurrency: input.defaultCurrency.toUpperCase(),
    createdAt: new Date().toISOString(),
  };

  const members = Array.from(new Set(['self', ...input.memberIds]));

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO trips (id, title, emoji, start_date, end_date, default_currency, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        trip.id,
        trip.title,
        trip.emoji,
        trip.startDate,
        trip.endDate,
        trip.defaultCurrency,
        trip.createdAt,
      ]
    );

    for (const personId of members) {
      await db.runAsync(
        `INSERT OR IGNORE INTO trip_members (trip_id, person_id) VALUES (?, ?)`,
        [trip.id, personId]
      );
    }
  });

  return trip;
}

export async function updateTripMembers(tripId: string, memberIds: string[]): Promise<void> {
  const db = await getDb();
  const members = Array.from(new Set(['self', ...memberIds]));
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM trip_members WHERE trip_id = ?`, [tripId]);
    for (const personId of members) {
      await db.runAsync(`INSERT INTO trip_members (trip_id, person_id) VALUES (?, ?)`, [
        tripId,
        personId,
      ]);
    }
  });
}

export async function updateTrip(
  tripId: string,
  patch: {
    title: string;
    emoji?: string;
    startDate?: string | null;
    endDate?: string | null;
    defaultCurrency: string;
  }
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE trips SET title = ?, emoji = ?, start_date = ?, end_date = ?, default_currency = ? WHERE id = ?`,
    [
      patch.title.trim(),
      patch.emoji?.trim() || '🧳',
      patch.startDate?.trim() || null,
      patch.endDate?.trim() || null,
      patch.defaultCurrency.toUpperCase(),
      tripId,
    ]
  );
}

export async function deleteTrip(tripId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM trips WHERE id = ?`, [tripId]);
}

export async function applyTripMemberUpdate(params: {
  tripId: string;
  nextMemberIds: string[];
  addStrategy: AddMemberStrategy;
  removeStrategy: RemoveMemberStrategy;
}): Promise<void> {
  const db = await getDb();
  const [currentMembers, existingExpenses] = await Promise.all([
    getTripMembers(params.tripId),
    listTripExpenses(params.tripId),
  ]);

  const currentSet = new Set(currentMembers.map((m) => m.id));
  const targetMembers = Array.from(new Set(['self', ...params.nextMemberIds]));
  const targetSet = new Set(targetMembers);

  const addedPersonIds = targetMembers.filter((id) => !currentSet.has(id));
  const removedPersonIds = Array.from(currentSet).filter((id) => !targetSet.has(id));

  const reconciled = reconcileTripExpenses({
    expenses: existingExpenses,
    addedPersonIds,
    removedPersonIds,
    addStrategy: params.addStrategy,
    removeStrategy: params.removeStrategy,
  });

  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM trip_members WHERE trip_id = ?`, [params.tripId]);
    for (const personId of targetMembers) {
      await db.runAsync(`INSERT INTO trip_members (trip_id, person_id) VALUES (?, ?)`, [
        params.tripId,
        personId,
      ]);
    }

    for (let i = 0; i < reconciled.length; i += 1) {
      const prev = existingExpenses[i];
      const next = reconciled[i];
      if (!prev || prev.splits === next.splits) continue;

      await db.runAsync(`DELETE FROM expense_splits WHERE expense_id = ?`, [next.id]);
      for (const s of next.splits) {
        await db.runAsync(
          `INSERT INTO expense_splits (expense_id, person_id, share_minor, percentage_bp)
           VALUES (?, ?, ?, ?)`,
          [next.id, s.personId, s.shareMinor, s.percentageBp ?? null]
        );
      }
    }
  });
}

// --- Expenses & Splits ---

export async function listTripExpenses(tripId: string): Promise<ExpenseRecord[]> {
  const db = await getDb();
  const expRows = await db.getAllAsync<{
    id: string;
    trip_id: string;
    title: string;
    category: string;
    amount_minor: number;
    currency_code: string;
    paid_by_person_id: string;
    split_mode: SplitMode;
    receipt_uri: string | null;
    created_at: string;
  }>(`SELECT * FROM expenses WHERE trip_id = ? ORDER BY created_at DESC`, [tripId]);

  if (expRows.length === 0) return [];

  const splitRows = await db.getAllAsync<{
    expense_id: string;
    person_id: string;
    share_minor: number;
    percentage_bp: number | null;
  }>(
    `SELECT es.* FROM expense_splits es
     INNER JOIN expenses e ON e.id = es.expense_id
     WHERE e.trip_id = ?`,
    [tripId]
  );

  const splitsByExpense = new Map<string, ExpenseSplitRecord[]>();
  for (const s of splitRows) {
    const arr = splitsByExpense.get(s.expense_id) ?? [];
    arr.push({
      personId: s.person_id,
      shareMinor: s.share_minor,
      percentageBp: s.percentage_bp,
    });
    splitsByExpense.set(s.expense_id, arr);
  }

  return expRows.map((e) => ({
    id: e.id,
    tripId: e.trip_id,
    title: e.title,
    category: e.category,
    amountMinor: e.amount_minor,
    currencyCode: e.currency_code,
    paidByPersonId: e.paid_by_person_id,
    splitMode: e.split_mode,
    receiptUri: e.receipt_uri ?? null,
    createdAt: e.created_at,
    splits: splitsByExpense.get(e.id) ?? [],
  }));
}

export async function createExpense(input: {
  tripId: string;
  title: string;
  category: string;
  amountMinor: number;
  currencyCode: string;
  paidByPersonId: string;
  splitMode: SplitMode;
  receiptUri?: string | null;
  splits: ExpenseSplitRecord[];
}): Promise<ExpenseRecord> {
  const db = await getDb();
  const expense: ExpenseRecord = {
    id: createId('exp'),
    tripId: input.tripId,
    title: input.title.trim() || input.category,
    category: input.category,
    amountMinor: input.amountMinor,
    currencyCode: input.currencyCode.toUpperCase(),
    paidByPersonId: input.paidByPersonId,
    splitMode: input.splitMode,
    receiptUri: input.receiptUri ?? null,
    createdAt: new Date().toISOString(),
    splits: input.splits,
  };

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO expenses (id, trip_id, title, category, amount_minor, currency_code, paid_by_person_id, split_mode, receipt_uri, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        expense.id,
        expense.tripId,
        expense.title,
        expense.category,
        expense.amountMinor,
        expense.currencyCode,
        expense.paidByPersonId,
        expense.splitMode,
        expense.receiptUri ?? null,
        expense.createdAt,
      ]
    );

    for (const s of expense.splits) {
      await db.runAsync(
        `INSERT INTO expense_splits (expense_id, person_id, share_minor, percentage_bp)
         VALUES (?, ?, ?, ?)`,
        [expense.id, s.personId, s.shareMinor, s.percentageBp ?? null]
      );
    }
  });

  return expense;
}

export async function getExpenseById(expenseId: string): Promise<ExpenseRecord | null> {
  const db = await getDb();
  const e = await db.getFirstAsync<{
    id: string;
    trip_id: string;
    title: string;
    category: string;
    amount_minor: number;
    currency_code: string;
    paid_by_person_id: string;
    split_mode: SplitMode;
    receipt_uri: string | null;
    created_at: string;
  }>(`SELECT * FROM expenses WHERE id = ?`, [expenseId]);

  if (!e) return null;
  const splitRows = await db.getAllAsync<{
    person_id: string;
    share_minor: number;
    percentage_bp: number | null;
  }>(`SELECT person_id, share_minor, percentage_bp FROM expense_splits WHERE expense_id = ?`, [
    expenseId,
  ]);

  return {
    id: e.id,
    tripId: e.trip_id,
    title: e.title,
    category: e.category,
    amountMinor: e.amount_minor,
    currencyCode: e.currency_code,
    paidByPersonId: e.paid_by_person_id,
    splitMode: e.split_mode,
    receiptUri: e.receipt_uri ?? null,
    createdAt: e.created_at,
    splits: splitRows.map((s) => ({
      personId: s.person_id,
      shareMinor: s.share_minor,
      percentageBp: s.percentage_bp,
    })),
  };
}

export async function updateExpense(
  expenseId: string,
  input: {
    tripId: string;
    title: string;
    category: string;
    amountMinor: number;
    currencyCode: string;
    paidByPersonId: string;
    splitMode: SplitMode;
    receiptUri?: string | null;
    splits: ExpenseSplitRecord[];
  }
): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE expenses
       SET trip_id = ?, title = ?, category = ?, amount_minor = ?, currency_code = ?, paid_by_person_id = ?, split_mode = ?, receipt_uri = ?
       WHERE id = ?`,
      [
        input.tripId,
        input.title.trim() || input.category,
        input.category,
        input.amountMinor,
        input.currencyCode.toUpperCase(),
        input.paidByPersonId,
        input.splitMode,
        input.receiptUri ?? null,
        expenseId,
      ]
    );

    await db.runAsync(`DELETE FROM expense_splits WHERE expense_id = ?`, [expenseId]);
    for (const s of input.splits) {
      await db.runAsync(
        `INSERT INTO expense_splits (expense_id, person_id, share_minor, percentage_bp)
         VALUES (?, ?, ?, ?)`,
        [expenseId, s.personId, s.shareMinor, s.percentageBp ?? null]
      );
    }
  });
}

export async function deleteExpense(expenseId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM expenses WHERE id = ?`, [expenseId]);
}

// --- Settlements ("Mark Paid") ---

export async function listTripSettlements(tripId: string): Promise<SettlementRecord[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    trip_id: string;
    from_person_id: string;
    to_person_id: string;
    amount_minor: number;
    currency_code: string;
    note: string | null;
    settled_at: string;
  }>(`SELECT * FROM settlements WHERE trip_id = ? ORDER BY settled_at DESC`, [tripId]);

  return rows.map((r) => ({
    id: r.id,
    tripId: r.trip_id,
    fromPersonId: r.from_person_id,
    toPersonId: r.to_person_id,
    amountMinor: r.amount_minor,
    currencyCode: r.currency_code,
    note: r.note,
    settledAt: r.settled_at,
  }));
}

export async function createSettlement(input: {
  tripId: string;
  fromPersonId: string;
  toPersonId: string;
  amountMinor: number;
  currencyCode: string;
  note?: string | null;
}): Promise<SettlementRecord> {
  const db = await getDb();
  const record: SettlementRecord = {
    id: createId('stl'),
    tripId: input.tripId,
    fromPersonId: input.fromPersonId,
    toPersonId: input.toPersonId,
    amountMinor: input.amountMinor,
    currencyCode: input.currencyCode.toUpperCase(),
    note: input.note?.trim() || null,
    settledAt: new Date().toISOString(),
  };

  await db.runAsync(
    `INSERT INTO settlements (id, trip_id, from_person_id, to_person_id, amount_minor, currency_code, note, settled_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.tripId,
      record.fromPersonId,
      record.toPersonId,
      record.amountMinor,
      record.currencyCode,
      record.note ?? null,
      record.settledAt,
    ]
  );
  return record;
}

export async function deleteSettlement(settlementId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM settlements WHERE id = ?`, [settlementId]);
}

// --- Scrapbook ---

export async function listScrapbookEntries(tripId?: string | null): Promise<ScrapbookEntry[]> {
  const db = await getDb();
  let query = 'SELECT * FROM scrapbook_entries ORDER BY created_at DESC';
  const params: (string | number)[] = [];

  if (tripId === 'everyday') {
    query = 'SELECT * FROM scrapbook_entries WHERE trip_id IS NULL ORDER BY created_at DESC';
  } else if (tripId) {
    query = 'SELECT * FROM scrapbook_entries WHERE trip_id = ? ORDER BY created_at DESC';
    params.push(tripId);
  }

  const rows = await db.getAllAsync<{
    id: string;
    trip_id: string | null;
    image_uri: string;
    title: string;
    caption: string | null;
    location_label: string | null;
    markups_json: string;
    media_json: string | null;
    audio_uri: string | null;
    audio_duration_sec: number | null;
    created_at: string;
  }>(query, params);

  return rows.map((r) => ({
    id: r.id,
    tripId: r.trip_id,
    imageUri: r.image_uri,
    title: r.title,
    caption: r.caption,
    locationLabel: r.location_label,
    markupsJson: r.markups_json,
    mediaJson: r.media_json ?? null,
    audioUri: r.audio_uri ?? null,
    audioDurationSec: r.audio_duration_sec ?? null,
    createdAt: r.created_at,
  }));
}

export async function getScrapbookEntry(id: string): Promise<ScrapbookEntry | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<{
    id: string;
    trip_id: string | null;
    image_uri: string;
    title: string;
    caption: string | null;
    location_label: string | null;
    markups_json: string;
    media_json: string | null;
    audio_uri: string | null;
    audio_duration_sec: number | null;
    created_at: string;
  }>('SELECT * FROM scrapbook_entries WHERE id = ?', [id]);

  if (!r) return null;
  return {
    id: r.id,
    tripId: r.trip_id,
    imageUri: r.image_uri,
    title: r.title,
    caption: r.caption,
    locationLabel: r.location_label,
    markupsJson: r.markups_json,
    mediaJson: r.media_json ?? null,
    audioUri: r.audio_uri ?? null,
    audioDurationSec: r.audio_duration_sec ?? null,
    createdAt: r.created_at,
  };
}

export async function createScrapbookEntry(input: {
  tripId?: string | null;
  imageUri: string;
  title: string;
  caption?: string | null;
  locationLabel?: string | null;
  markupsJson?: string;
  mediaJson?: string | null;
  audioUri?: string | null;
  audioDurationSec?: number | null;
}): Promise<ScrapbookEntry> {
  const db = await getDb();
  const entry: ScrapbookEntry = {
    id: createId('scr'),
    tripId: input.tripId ?? null,
    imageUri: input.imageUri,
    title: input.title.trim() || 'Untitled Snap',
    caption: input.caption?.trim() || null,
    locationLabel: input.locationLabel?.trim() || null,
    markupsJson: input.markupsJson ?? '{"strokes":[],"pins":[]}',
    mediaJson: input.mediaJson ?? null,
    audioUri: input.audioUri ?? null,
    audioDurationSec: input.audioDurationSec ?? null,
    createdAt: new Date().toISOString(),
  };

  await db.runAsync(
    `INSERT INTO scrapbook_entries (id, trip_id, image_uri, title, caption, location_label, markups_json, media_json, audio_uri, audio_duration_sec, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.id,
      entry.tripId,
      entry.imageUri,
      entry.title,
      entry.caption,
      entry.locationLabel,
      entry.markupsJson,
      entry.mediaJson,
      entry.audioUri,
      entry.audioDurationSec,
      entry.createdAt,
    ]
  );

  return entry;
}

export async function updateScrapbookEntry(
  id: string,
  patch: {
    tripId?: string | null;
    imageUri?: string;
    title?: string;
    caption?: string | null;
    locationLabel?: string | null;
    markupsJson?: string;
    mediaJson?: string | null;
    audioUri?: string | null;
    audioDurationSec?: number | null;
  }
): Promise<void> {
  const db = await getDb();
  const current = await getScrapbookEntry(id);
  if (!current) return;

  await db.runAsync(
    `UPDATE scrapbook_entries
     SET trip_id = ?, image_uri = ?, title = ?, caption = ?, location_label = ?, markups_json = ?, media_json = ?, audio_uri = ?, audio_duration_sec = ?
     WHERE id = ?`,
    [
      patch.tripId !== undefined ? patch.tripId : current.tripId,
      patch.imageUri ?? current.imageUri,
      patch.title !== undefined ? patch.title.trim() || 'Untitled Snap' : current.title,
      patch.caption !== undefined ? patch.caption?.trim() || null : current.caption,
      patch.locationLabel !== undefined
        ? patch.locationLabel?.trim() || null
        : current.locationLabel,
      patch.markupsJson ?? current.markupsJson,
      patch.mediaJson !== undefined ? patch.mediaJson : current.mediaJson,
      patch.audioUri !== undefined ? patch.audioUri : current.audioUri,
      patch.audioDurationSec !== undefined
        ? patch.audioDurationSec
        : current.audioDurationSec,
      id,
    ]
  );
}

export async function deleteScrapbookEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM scrapbook_entries WHERE id = ?`, [id]);
}

// --- Reminders ---

export async function listReminders(): Promise<ReminderRecord[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    target_type: 'scrapbook' | 'settlement';
    target_id: string;
    notification_id: string | null;
    trigger_at: string;
    repeat_rule: 'once' | 'weekly';
    title: string;
    body: string;
    created_at: string;
  }>('SELECT * FROM reminders ORDER BY trigger_at ASC');

  return rows.map((r) => ({
    id: r.id,
    targetType: r.target_type,
    targetId: r.target_id,
    notificationId: r.notification_id,
    triggerAt: r.trigger_at,
    repeatRule: r.repeat_rule,
    title: r.title,
    body: r.body,
    createdAt: r.created_at,
  }));
}

export async function createReminderRecord(input: {
  targetType: 'scrapbook' | 'settlement';
  targetId: string;
  notificationId: string | null;
  triggerAt: string;
  repeatRule: 'once' | 'weekly';
  title: string;
  body: string;
}): Promise<ReminderRecord> {
  const db = await getDb();
  const rec: ReminderRecord = {
    id: createId('rem'),
    targetType: input.targetType,
    targetId: input.targetId,
    notificationId: input.notificationId,
    triggerAt: input.triggerAt,
    repeatRule: input.repeatRule,
    title: input.title,
    body: input.body,
    createdAt: new Date().toISOString(),
  };

  await db.runAsync(
    `INSERT INTO reminders (id, target_type, target_id, notification_id, trigger_at, repeat_rule, title, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      rec.id,
      rec.targetType,
      rec.targetId,
      rec.notificationId,
      rec.triggerAt,
      rec.repeatRule,
      rec.title,
      rec.body,
      rec.createdAt,
    ]
  );

  return rec;
}

export async function deleteReminderRecord(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM reminders WHERE id = ?`, [id]);
}

export async function countTripScrapbookEntries(tripId: string): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM scrapbook_entries WHERE trip_id = ?',
    [tripId]
  );
  return row?.cnt ?? 0;
}

// --- Full Backup Export / Restore ---

export async function exportAllDatabaseRecords(): Promise<
  Omit<BackupPayload, 'version' | 'appName' | 'exportedAt'>
> {
  const db = await getDb();
  const [
    appSettings,
    people,
    trips,
    tripMembers,
    expRows,
    splitRows,
    settlementRows,
    scrapRows,
    reminderRows,
  ] = await Promise.all([
    getAppSettings(),
    listPeople(),
    listTrips(),
    db.getAllAsync<{ trip_id: string; person_id: string }>(
      'SELECT trip_id, person_id FROM trip_members'
    ),
    db.getAllAsync<{
      id: string;
      trip_id: string;
      title: string;
      category: string;
      amount_minor: number;
      currency_code: string;
      paid_by_person_id: string;
      split_mode: SplitMode;
      receipt_uri: string | null;
      created_at: string;
    }>('SELECT * FROM expenses ORDER BY created_at DESC'),
    db.getAllAsync<{
      expense_id: string;
      person_id: string;
      share_minor: number;
      percentage_bp: number | null;
    }>('SELECT expense_id, person_id, share_minor, percentage_bp FROM expense_splits'),
    db.getAllAsync<{
      id: string;
      trip_id: string;
      from_person_id: string;
      to_person_id: string;
      amount_minor: number;
      currency_code: string;
      note: string | null;
      settled_at: string;
    }>('SELECT * FROM settlements ORDER BY settled_at DESC'),
    listScrapbookEntries(),
    listReminders(),
  ]);

  return {
    appSettings,
    people,
    trips,
    tripMembers: tripMembers.map((r) => ({ tripId: r.trip_id, personId: r.person_id })),
    expenses: expRows.map((e) => ({
      id: e.id,
      tripId: e.trip_id,
      title: e.title,
      category: e.category,
      amountMinor: e.amount_minor,
      currencyCode: e.currency_code,
      paidByPersonId: e.paid_by_person_id,
      splitMode: e.split_mode,
      receiptUri: e.receipt_uri ?? null,
      createdAt: e.created_at,
    })),
    expenseSplits: splitRows.map((s) => ({
      expenseId: s.expense_id,
      personId: s.person_id,
      shareMinor: s.share_minor,
      percentageBp: s.percentage_bp,
    })),
    settlements: settlementRows.map((s) => ({
      id: s.id,
      tripId: s.trip_id,
      fromPersonId: s.from_person_id,
      toPersonId: s.to_person_id,
      amountMinor: s.amount_minor,
      currencyCode: s.currency_code,
      note: s.note,
      settledAt: s.settled_at,
    })),
    scrapbookEntries: scrapRows,
    reminders: reminderRows,
  };
}

export async function restoreAllDatabaseRecords(payload: BackupPayload): Promise<void> {
  const db = await getDb();

  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM reminders;
      DELETE FROM scrapbook_entries;
      DELETE FROM settlements;
      DELETE FROM expense_splits;
      DELETE FROM expenses;
      DELETE FROM trip_members;
      DELETE FROM trips;
      DELETE FROM people;
    `);

    await db.runAsync(
      `UPDATE app_settings
       SET theme_mode = ?, default_currency = ?, owner_person_id = ?, scrapbook_view_mode = ?, onboarding_completed = ?
       WHERE id = 1`,
      [
        payload.appSettings.themeMode,
        payload.appSettings.defaultCurrency,
        payload.appSettings.ownerPersonId,
        payload.appSettings.scrapbookViewMode,
        payload.appSettings.onboardingCompleted ? 1 : 0,
      ]
    );

    for (const p of payload.people) {
      await db.runAsync(
        `INSERT INTO people (id, name, phone, email, upi_id, avatar_color, is_self, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          p.id,
          p.name,
          p.phone ?? null,
          p.email ?? null,
          p.upiId ?? null,
          p.avatarColor,
          p.isSelf ? 1 : 0,
          p.createdAt,
        ]
      );
    }

    for (const t of payload.trips) {
      await db.runAsync(
        `INSERT INTO trips (id, title, emoji, start_date, end_date, default_currency, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          t.id,
          t.title,
          t.emoji,
          t.startDate ?? null,
          t.endDate ?? null,
          t.defaultCurrency,
          t.createdAt,
        ]
      );
    }

    for (const tm of payload.tripMembers) {
      await db.runAsync(
        `INSERT OR IGNORE INTO trip_members (trip_id, person_id) VALUES (?, ?)`,
        [tm.tripId, tm.personId]
      );
    }

    for (const e of payload.expenses) {
      await db.runAsync(
        `INSERT INTO expenses (id, trip_id, title, category, amount_minor, currency_code, paid_by_person_id, split_mode, receipt_uri, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          e.id,
          e.tripId,
          e.title,
          e.category,
          e.amountMinor,
          e.currencyCode,
          e.paidByPersonId,
          e.splitMode,
          e.receiptUri ?? null,
          e.createdAt,
        ]
      );
    }

    for (const s of payload.expenseSplits) {
      await db.runAsync(
        `INSERT INTO expense_splits (expense_id, person_id, share_minor, percentage_bp)
         VALUES (?, ?, ?, ?)`,
        [s.expenseId, s.personId, s.shareMinor, s.percentageBp ?? null]
      );
    }

    for (const st of payload.settlements) {
      await db.runAsync(
        `INSERT INTO settlements (id, trip_id, from_person_id, to_person_id, amount_minor, currency_code, note, settled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          st.id,
          st.tripId,
          st.fromPersonId,
          st.toPersonId,
          st.amountMinor,
          st.currencyCode,
          st.note ?? null,
          st.settledAt,
        ]
      );
    }

    for (const sc of payload.scrapbookEntries) {
      await db.runAsync(
        `INSERT INTO scrapbook_entries (id, trip_id, image_uri, title, caption, location_label, markups_json, media_json, audio_uri, audio_duration_sec, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sc.id,
          sc.tripId ?? null,
          sc.imageUri,
          sc.title,
          sc.caption ?? null,
          sc.locationLabel ?? null,
          sc.markupsJson,
          sc.mediaJson ?? null,
          sc.audioUri ?? null,
          sc.audioDurationSec ?? null,
          sc.createdAt,
        ]
      );
    }

    for (const rem of payload.reminders) {
      await db.runAsync(
        `INSERT INTO reminders (id, target_type, target_id, notification_id, trigger_at, repeat_rule, title, body, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rem.id,
          rem.targetType,
          rem.targetId,
          rem.notificationId ?? null,
          rem.triggerAt,
          rem.repeatRule,
          rem.title,
          rem.body,
          rem.createdAt,
        ]
      );
    }
  });
}
