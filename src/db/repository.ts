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
import type { ThemeMode, UiThemeId } from '../theme/tokens';
import { AVATAR_COLORS } from '../theme/tokens';

export interface AppSettings {
  themeMode: ThemeMode;
  uiTheme: UiThemeId;
  defaultCurrency: string;
  ownerPersonId: string;
  scrapbookViewMode: ScrapbookViewMode;
  onboardingCompleted: boolean;
  autoSaveGallery: boolean;
  appLockEnabled: boolean;
  lastBackupAt: string | null;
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
  budgetCapMinor: number | null;
  notes?: string | null;
  isPinned?: boolean;
  isArchived?: boolean;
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
  isFavorite: boolean;
  isHidden?: boolean;
  unlockAt?: string | null;
  vibeTag: string | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
}

export interface TripPackingItem {
  id: string;
  tripId: string;
  label: string;
  isPacked: boolean;
  createdAt: string;
}

export interface TripItineraryItem {
  id: string;
  tripId: string;
  dayNumber: number;
  timeLabel: string;
  title: string;
  note: string | null;
  isDone: boolean;
  createdAt: string;
}

export interface TripDoc {
  id: string;
  tripId: string;
  title: string;
  docType: string;
  referenceCode: string | null;
  fileUri: string;
  createdAt: string;
}

export interface ReminderRecord {
  id: string;
  targetType: 'scrapbook' | 'settlement';
  targetId: string;
  notificationId: string | null;
  triggerAt: string;
  repeatRule: 'once' | 'daily' | 'weekly' | 'monthly';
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
    ui_theme: UiThemeId | null;
    default_currency: string;
    owner_person_id: string;
    scrapbook_view_mode: ScrapbookViewMode;
    onboarding_completed: number;
    auto_save_gallery: number;
    app_lock_enabled?: number;
    last_backup_at?: string | null;
  }>(
    'SELECT theme_mode, ui_theme, default_currency, owner_person_id, scrapbook_view_mode, onboarding_completed, auto_save_gallery, app_lock_enabled, last_backup_at FROM app_settings WHERE id = 1'
  );

  return {
    themeMode: row?.theme_mode ?? 'system',
    uiTheme: row?.ui_theme ?? 'liquid-glass',
    defaultCurrency: row?.default_currency ?? 'INR',
    ownerPersonId: row?.owner_person_id ?? 'self',
    scrapbookViewMode: row?.scrapbook_view_mode ?? 'masonry',
    onboardingCompleted: (row?.onboarding_completed ?? 0) === 1,
    autoSaveGallery: (row?.auto_save_gallery ?? 0) === 1,
    appLockEnabled: (row?.app_lock_enabled ?? 0) === 1,
    lastBackupAt: row?.last_backup_at ?? null,
  };
}

export async function updateAppSettings(patch: Partial<AppSettings>): Promise<void> {
  const db = await getDb();
  const current = await getAppSettings();
  await db.runAsync(
    `UPDATE app_settings
     SET theme_mode = ?, ui_theme = ?, default_currency = ?, owner_person_id = ?, scrapbook_view_mode = ?, onboarding_completed = ?, auto_save_gallery = ?, app_lock_enabled = ?, last_backup_at = ?
     WHERE id = 1`,
    [
      patch.themeMode ?? current.themeMode,
      patch.uiTheme ?? current.uiTheme,
      patch.defaultCurrency ?? current.defaultCurrency,
      patch.ownerPersonId ?? current.ownerPersonId,
      patch.scrapbookViewMode ?? current.scrapbookViewMode,
      (patch.onboardingCompleted ?? current.onboardingCompleted) ? 1 : 0,
      (patch.autoSaveGallery ?? current.autoSaveGallery) ? 1 : 0,
      (patch.appLockEnabled ?? current.appLockEnabled) ? 1 : 0,
      patch.lastBackupAt !== undefined ? patch.lastBackupAt : current.lastBackupAt,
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
    budget_cap_minor: number | null;
    notes?: string | null;
    is_pinned?: number | null;
    is_archived?: number | null;
    created_at: string;
  }>('SELECT * FROM trips ORDER BY created_at DESC');

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    emoji: r.emoji,
    startDate: r.start_date,
    endDate: r.end_date,
    defaultCurrency: r.default_currency,
    budgetCapMinor: r.budget_cap_minor ?? null,
    notes: r.notes ?? null,
    isPinned: (r.is_pinned ?? 0) === 1,
    isArchived: (r.is_archived ?? 0) === 1,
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
    budget_cap_minor: number | null;
    notes?: string | null;
    is_pinned?: number | null;
    is_archived?: number | null;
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
    budgetCapMinor: r.budget_cap_minor ?? null,
    notes: r.notes ?? null,
    isPinned: (r.is_pinned ?? 0) === 1,
    isArchived: (r.is_archived ?? 0) === 1,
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
  budgetCapMinor?: number | null;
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
    budgetCapMinor: input.budgetCapMinor ?? null,
    createdAt: new Date().toISOString(),
  };

  const members = Array.from(new Set(['self', ...input.memberIds]));

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO trips (id, title, emoji, start_date, end_date, default_currency, budget_cap_minor, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        trip.id,
        trip.title,
        trip.emoji,
        trip.startDate,
        trip.endDate,
        trip.defaultCurrency,
        trip.budgetCapMinor,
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
    budgetCapMinor?: number | null;
  }
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE trips SET title = ?, emoji = ?, start_date = ?, end_date = ?, default_currency = ?, budget_cap_minor = ? WHERE id = ?`,
    [
      patch.title.trim(),
      patch.emoji?.trim() || '🧳',
      patch.startDate?.trim() || null,
      patch.endDate?.trim() || null,
      patch.defaultCurrency.toUpperCase(),
      patch.budgetCapMinor ?? null,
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
    scrapbook_entry_id: string | null;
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
    scrapbookEntryId: e.scrapbook_entry_id ?? null,
    createdAt: e.created_at,
    splits: splitsByExpense.get(e.id) ?? [],
  }));
}

/** Paginated SQLite query for Trip Expenses history (LIMIT + OFFSET). */
export async function listTripExpensesPage(
  tripId: string,
  limit = 25,
  offset = 0
): Promise<{ items: ExpenseRecord[]; total: number }> {
  const db = await getDb();
  const countRow = await db.getFirstAsync<{ total: number }>(
    'SELECT COUNT(*) as total FROM expenses WHERE trip_id = ?',
    [tripId]
  );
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
    scrapbook_entry_id: string | null;
    created_at: string;
  }>(
    `SELECT * FROM expenses WHERE trip_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [tripId, Math.max(1, limit), Math.max(0, offset)]
  );

  if (expRows.length === 0) {
    return { items: [], total: countRow?.total ?? 0 };
  }

  const placeholders = expRows.map(() => '?').join(',');
  const splitRows = await db.getAllAsync<{
    expense_id: string;
    person_id: string;
    share_minor: number;
    percentage_bp: number | null;
  }>(
    `SELECT * FROM expense_splits WHERE expense_id IN (${placeholders})`,
    expRows.map((e) => e.id)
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

  return {
    total: countRow?.total ?? expRows.length,
    items: expRows.map((e) => ({
      id: e.id,
      tripId: e.trip_id,
      title: e.title,
      category: e.category,
      amountMinor: e.amount_minor,
      currencyCode: e.currency_code,
      paidByPersonId: e.paid_by_person_id,
      splitMode: e.split_mode,
      receiptUri: e.receipt_uri ?? null,
      scrapbookEntryId: e.scrapbook_entry_id ?? null,
      createdAt: e.created_at,
      splits: splitsByExpense.get(e.id) ?? [],
    })),
  };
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
  scrapbookEntryId?: string | null;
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
    scrapbookEntryId: input.scrapbookEntryId ?? null,
    createdAt: new Date().toISOString(),
    splits: input.splits,
  };

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO expenses (id, trip_id, title, category, amount_minor, currency_code, paid_by_person_id, split_mode, receipt_uri, scrapbook_entry_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        expense.scrapbookEntryId ?? null,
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
    scrapbook_entry_id: string | null;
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
    scrapbookEntryId: e.scrapbook_entry_id ?? null,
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
    scrapbookEntryId?: string | null;
    splits: ExpenseSplitRecord[];
  }
): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE expenses
       SET trip_id = ?, title = ?, category = ?, amount_minor = ?, currency_code = ?, paid_by_person_id = ?, split_mode = ?, receipt_uri = ?, scrapbook_entry_id = COALESCE(?, scrapbook_entry_id)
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
        input.scrapbookEntryId ?? null,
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

export async function getLinkedExpenseForScrapbook(
  scrapbookEntryId: string
): Promise<ExpenseRecord | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM expenses WHERE scrapbook_entry_id = ? ORDER BY created_at DESC LIMIT 1`,
    [scrapbookEntryId]
  );
  if (!row) return null;
  return getExpenseById(row.id);
}

export async function linkExpenseToScrapbook(
  expenseId: string,
  scrapbookEntryId: string | null
): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE expenses SET scrapbook_entry_id = ? WHERE id = ?`, [
    scrapbookEntryId,
    expenseId,
  ]);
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
    is_favorite: number | null;
    vibe_tag: string | null;
    latitude: number | null;
    longitude: number | null;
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
    isFavorite: (r.is_favorite ?? 0) === 1,
    vibeTag: r.vibe_tag ?? null,
    latitude: r.latitude ?? null,
    longitude: r.longitude ?? null,
    createdAt: r.created_at,
  }));
}

export interface ScrapbookPageQuery {
  limit?: number;
  offset?: number;
  tripId?: string | null;
  favoritesOnly?: boolean;
  vibeTag?: string | null;
  search?: string;
  fromIso?: string | null;
  toIso?: string | null;
}

function buildScrapbookWhereClause(q: ScrapbookPageQuery): {
  whereSql: string;
  params: (string | number)[];
} {
  const clauses: string[] = ['COALESCE(is_hidden, 0) = 0'];
  const params: (string | number)[] = [];

  if (q.tripId === 'everyday') {
    clauses.push('trip_id IS NULL');
  } else if (q.tripId && q.tripId !== 'all') {
    clauses.push('trip_id = ?');
    params.push(q.tripId);
  }
  if (q.favoritesOnly) {
    clauses.push('is_favorite = 1');
  }
  if (q.vibeTag) {
    clauses.push('vibe_tag = ?');
    params.push(q.vibeTag);
  }
  if (q.fromIso) {
    clauses.push('created_at >= ?');
    params.push(q.fromIso);
  }
  if (q.toIso) {
    clauses.push('created_at <= ?');
    params.push(q.toIso);
  }
  const trimmed = q.search?.trim().toLowerCase();
  if (trimmed) {
    const like = `%${trimmed}%`;
    clauses.push(
      '(LOWER(title) LIKE ? OR LOWER(COALESCE(caption, \'\')) LIKE ? OR LOWER(COALESCE(location_label, \'\')) LIKE ?)'
    );
    params.push(like, like, like);
  }

  return {
    whereSql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

/** Paginated SQLite query for Scrapbook memories (LIMIT + OFFSET). */
export async function listScrapbookEntriesPage(
  query: ScrapbookPageQuery = {}
): Promise<{ items: ScrapbookEntry[]; total: number }> {
  const db = await getDb();
  const limit = Math.max(1, query.limit ?? 24);
  const offset = Math.max(0, query.offset ?? 0);
  const { whereSql, params } = buildScrapbookWhereClause(query);

  const countRow = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) as total FROM scrapbook_entries ${whereSql}`,
    params
  );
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
    is_favorite: number | null;
    vibe_tag: string | null;
    latitude: number | null;
    longitude: number | null;
    created_at: string;
  }>(
    `SELECT * FROM scrapbook_entries ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    total: countRow?.total ?? rows.length,
    items: rows.map((r) => ({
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
      isFavorite: (r.is_favorite ?? 0) === 1,
      vibeTag: r.vibe_tag ?? null,
      latitude: r.latitude ?? null,
      longitude: r.longitude ?? null,
      createdAt: r.created_at,
    })),
  };
}

/** Indexed SQLite query for Map View: pushes date range, filters, and GPS check into SQL with LIMIT + OFFSET. */
export async function listMapEntriesPage(
  query: ScrapbookPageQuery = {}
): Promise<{
  items: ScrapbookEntry[];
  totalGpsStops: number;
  missingGpsCount: number;
}> {
  const db = await getDb();
  const limit = Math.max(1, query.limit ?? 30);
  const offset = Math.max(0, query.offset ?? 0);
  const { whereSql, params } = buildScrapbookWhereClause(query);
  const andPrefix = whereSql ? `${whereSql} AND` : 'WHERE';

  const gpsCountRow = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) as total FROM scrapbook_entries ${andPrefix} latitude IS NOT NULL AND longitude IS NOT NULL`,
    params
  );
  const missingRow = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) as total FROM scrapbook_entries ${andPrefix} (latitude IS NULL OR longitude IS NULL)`,
    params
  );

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
    is_favorite: number | null;
    vibe_tag: string | null;
    latitude: number | null;
    longitude: number | null;
    created_at: string;
  }>(
    `SELECT id, trip_id, image_uri, title, caption, location_label, markups_json, media_json, audio_uri, audio_duration_sec, is_favorite, vibe_tag, latitude, longitude, created_at
     FROM scrapbook_entries ${andPrefix} latitude IS NOT NULL AND longitude IS NOT NULL
     ORDER BY created_at ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    totalGpsStops: gpsCountRow?.total ?? rows.length,
    missingGpsCount: missingRow?.total ?? 0,
    items: rows.map((r) => ({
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
      isFavorite: (r.is_favorite ?? 0) === 1,
      vibeTag: r.vibe_tag ?? null,
      latitude: r.latitude ?? null,
      longitude: r.longitude ?? null,
      createdAt: r.created_at,
    })),
  };
}

/** Fast SQL GROUP BY count of scrapbook snaps per trip (avoids loading snap rows). */
export async function countScrapbookEntriesByTrip(): Promise<Record<string, number>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ trip_id: string; cnt: number }>(
    'SELECT trip_id, COUNT(*) as cnt FROM scrapbook_entries WHERE trip_id IS NOT NULL GROUP BY trip_id'
  );
  const map: Record<string, number> = {};
  for (const r of rows) {
    map[r.trip_id] = r.cnt;
  }
  return map;
}

/** Indexed SQLite query for Trips pagination. */
export async function listTripsPage(
  limit = 20,
  offset = 0
): Promise<{ items: Trip[]; total: number }> {
  const db = await getDb();
  const countRow = await db.getFirstAsync<{ total: number }>(
    'SELECT COUNT(*) as total FROM trips'
  );
  const rows = await db.getAllAsync<{
    id: string;
    title: string;
    emoji: string;
    start_date: string | null;
    end_date: string | null;
    default_currency: string;
    budget_cap_minor: number | null;
    created_at: string;
  }>('SELECT * FROM trips ORDER BY created_at DESC LIMIT ? OFFSET ?', [
    Math.max(1, limit),
    Math.max(0, offset),
  ]);
  return {
    total: countRow?.total ?? rows.length,
    items: rows.map((r) => ({
      id: r.id,
      title: r.title,
      emoji: r.emoji,
      startDate: r.start_date,
      endDate: r.end_date,
      defaultCurrency: r.default_currency,
      budgetCapMinor: r.budget_cap_minor ?? null,
      createdAt: r.created_at,
    })),
  };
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
    is_favorite: number | null;
    vibe_tag: string | null;
    latitude: number | null;
    longitude: number | null;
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
    isFavorite: (r.is_favorite ?? 0) === 1,
    vibeTag: r.vibe_tag ?? null,
    latitude: r.latitude ?? null,
    longitude: r.longitude ?? null,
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
  isFavorite?: boolean;
  vibeTag?: string | null;
  latitude?: number | null;
  longitude?: number | null;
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
    isFavorite: input.isFavorite ?? false,
    vibeTag: input.vibeTag ?? null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    createdAt: new Date().toISOString(),
  };

  await db.runAsync(
    `INSERT INTO scrapbook_entries (id, trip_id, image_uri, title, caption, location_label, markups_json, media_json, audio_uri, audio_duration_sec, is_favorite, vibe_tag, latitude, longitude, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      entry.isFavorite ? 1 : 0,
      entry.vibeTag,
      entry.latitude,
      entry.longitude,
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
    isFavorite?: boolean;
    vibeTag?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  }
): Promise<void> {
  const db = await getDb();
  const current = await getScrapbookEntry(id);
  if (!current) return;

  await db.runAsync(
    `UPDATE scrapbook_entries
     SET trip_id = ?, image_uri = ?, title = ?, caption = ?, location_label = ?, markups_json = ?, media_json = ?, audio_uri = ?, audio_duration_sec = ?, is_favorite = ?, vibe_tag = ?, latitude = ?, longitude = ?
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
      patch.isFavorite !== undefined ? (patch.isFavorite ? 1 : 0) : current.isFavorite ? 1 : 0,
      patch.vibeTag !== undefined ? patch.vibeTag : current.vibeTag,
      patch.latitude !== undefined ? patch.latitude : current.latitude,
      patch.longitude !== undefined ? patch.longitude : current.longitude,
      id,
    ]
  );
}

export async function toggleScrapbookFavorite(id: string, isFavorite: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE scrapbook_entries SET is_favorite = ? WHERE id = ?`, [
    isFavorite ? 1 : 0,
    id,
  ]);
}

export async function updateTripNotes(tripId: string, notes: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE trips SET notes = ? WHERE id = ?`, [notes, tripId]);
}

export async function setTripPinned(tripId: string, isPinned: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE trips SET is_pinned = ? WHERE id = ?`, [isPinned ? 1 : 0, tripId]);
}

export async function setTripArchived(tripId: string, isArchived: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE trips SET is_archived = ?, is_pinned = CASE WHEN ? = 1 THEN 0 ELSE is_pinned END WHERE id = ?`, [
    isArchived ? 1 : 0,
    isArchived ? 1 : 0,
    tripId,
  ]);
}

export async function setScrapbookHidden(id: string, isHidden: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE scrapbook_entries SET is_hidden = ? WHERE id = ?`, [
    isHidden ? 1 : 0,
    id,
  ]);
}

export async function listHiddenScrapbookEntries(): Promise<ScrapbookEntry[]> {
  const db = await getDb();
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
    is_favorite: number | null;
    is_hidden?: number | null;
    vibe_tag: string | null;
    latitude: number | null;
    longitude: number | null;
    created_at: string;
  }>(`SELECT * FROM scrapbook_entries WHERE COALESCE(is_hidden, 0) = 1 ORDER BY created_at DESC`);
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
    isFavorite: (r.is_favorite ?? 0) === 1,
    isHidden: true,
    vibeTag: r.vibe_tag ?? null,
    latitude: r.latitude ?? null,
    longitude: r.longitude ?? null,
    createdAt: r.created_at,
  }));
}

export async function setScrapbookUnlockAt(id: string, unlockAt: string | null): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE scrapbook_entries SET unlock_at = ? WHERE id = ?`, [unlockAt, id]);
}

function mapRawScrapbookRow(r: {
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
  is_favorite: number | null;
  is_hidden?: number | null;
  unlock_at?: string | null;
  vibe_tag: string | null;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
}): ScrapbookEntry {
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
    isFavorite: (r.is_favorite ?? 0) === 1,
    isHidden: (r.is_hidden ?? 0) === 1,
    unlockAt: r.unlock_at ?? null,
    vibeTag: r.vibe_tag ?? null,
    latitude: r.latitude ?? null,
    longitude: r.longitude ?? null,
    createdAt: r.created_at,
  };
}

export async function listTimeCapsuleEntries(): Promise<ScrapbookEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Parameters<typeof mapRawScrapbookRow>[0]>(
    `SELECT * FROM scrapbook_entries WHERE unlock_at IS NOT NULL AND unlock_at != '' ORDER BY unlock_at ASC`
  );
  return rows.map(mapRawScrapbookRow);
}

export async function listAllVisibleScrapbookEntries(): Promise<ScrapbookEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Parameters<typeof mapRawScrapbookRow>[0]>(
    `SELECT * FROM scrapbook_entries WHERE COALESCE(is_hidden, 0) = 0 ORDER BY created_at DESC`
  );
  return rows.map(mapRawScrapbookRow);
}

export async function listAllExpenseTotals(): Promise<
  { amountMinor: number; currencyCode: string }[]
> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ amount_minor: number; currency_code: string }>(
    `SELECT amount_minor, currency_code FROM expenses`
  );
  return rows.map((r) => ({
    amountMinor: r.amount_minor,
    currencyCode: r.currency_code,
  }));
}

// --- Trip Packing, Itinerary & Docs Vault ---

export async function listTripPackingItems(tripId: string): Promise<TripPackingItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    trip_id: string;
    label: string;
    is_packed: number;
    created_at: string;
  }>('SELECT * FROM trip_packing_items WHERE trip_id = ? ORDER BY is_packed ASC, created_at ASC', [
    tripId,
  ]);
  return rows.map((r) => ({
    id: r.id,
    tripId: r.trip_id,
    label: r.label,
    isPacked: r.is_packed === 1,
    createdAt: r.created_at,
  }));
}

export async function addTripPackingItems(tripId: string, labels: string[]): Promise<void> {
  const db = await getDb();
  const clean = labels.map((l) => l.trim()).filter(Boolean);
  if (clean.length === 0) return;
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (const label of clean) {
      await db.runAsync(
        `INSERT INTO trip_packing_items (id, trip_id, label, is_packed, created_at) VALUES (?, ?, ?, 0, ?)`,
        [createId('pak'), tripId, label, now]
      );
    }
  });
}

export async function toggleTripPackingItem(id: string, isPacked: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE trip_packing_items SET is_packed = ? WHERE id = ?`, [
    isPacked ? 1 : 0,
    id,
  ]);
}

export async function deleteTripPackingItem(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM trip_packing_items WHERE id = ?`, [id]);
}

export async function listTripItineraryItems(tripId: string): Promise<TripItineraryItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    trip_id: string;
    day_number: number;
    time_label: string;
    title: string;
    note: string | null;
    is_done: number;
    created_at: string;
  }>(
    'SELECT * FROM trip_itinerary_items WHERE trip_id = ? ORDER BY day_number ASC, time_label ASC, created_at ASC',
    [tripId]
  );
  return rows.map((r) => ({
    id: r.id,
    tripId: r.trip_id,
    dayNumber: r.day_number,
    timeLabel: r.time_label,
    title: r.title,
    note: r.note,
    isDone: r.is_done === 1,
    createdAt: r.created_at,
  }));
}

export async function addTripItineraryItem(input: {
  tripId: string;
  dayNumber: number;
  timeLabel: string;
  title: string;
  note?: string | null;
}): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO trip_itinerary_items (id, trip_id, day_number, time_label, title, note, is_done, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      createId('itn'),
      input.tripId,
      Math.max(1, input.dayNumber),
      input.timeLabel.trim() || '09:00',
      input.title.trim(),
      input.note?.trim() || null,
      new Date().toISOString(),
    ]
  );
}

export async function toggleTripItineraryItem(id: string, isDone: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE trip_itinerary_items SET is_done = ? WHERE id = ?`, [
    isDone ? 1 : 0,
    id,
  ]);
}

export async function deleteTripItineraryItem(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM trip_itinerary_items WHERE id = ?`, [id]);
}

export async function listTripDocs(tripId: string): Promise<TripDoc[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    trip_id: string;
    title: string;
    doc_type: string;
    reference_code: string | null;
    file_uri: string;
    created_at: string;
  }>('SELECT * FROM trip_docs WHERE trip_id = ? ORDER BY created_at DESC', [tripId]);
  return rows.map((r) => ({
    id: r.id,
    tripId: r.trip_id,
    title: r.title,
    docType: r.doc_type,
    referenceCode: r.reference_code,
    fileUri: r.file_uri,
    createdAt: r.created_at,
  }));
}

export async function addTripDoc(input: {
  tripId: string;
  title: string;
  docType?: string;
  referenceCode?: string | null;
  fileUri: string;
}): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO trip_docs (id, trip_id, title, doc_type, reference_code, file_uri, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      createId('doc'),
      input.tripId,
      input.title.trim() || 'Travel Document',
      input.docType?.trim() || 'ticket',
      input.referenceCode?.trim() || null,
      input.fileUri,
      new Date().toISOString(),
    ]
  );
}

export async function deleteTripDoc(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM trip_docs WHERE id = ?`, [id]);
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
    repeat_rule: 'once' | 'daily' | 'weekly' | 'monthly';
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
  repeatRule: 'once' | 'daily' | 'weekly' | 'monthly';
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
      scrapbook_entry_id: string | null;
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
      scrapbookEntryId: e.scrapbook_entry_id ?? null,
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
       SET theme_mode = ?, ui_theme = ?, default_currency = ?, owner_person_id = ?, scrapbook_view_mode = ?, onboarding_completed = ?, auto_save_gallery = ?, app_lock_enabled = ?, last_backup_at = ?
       WHERE id = 1`,
      [
        payload.appSettings.themeMode,
        payload.appSettings.uiTheme ?? 'spatial-glass',
        payload.appSettings.defaultCurrency,
        payload.appSettings.ownerPersonId,
        payload.appSettings.scrapbookViewMode,
        payload.appSettings.onboardingCompleted ? 1 : 0,
        payload.appSettings.autoSaveGallery ? 1 : 0,
        payload.appSettings.appLockEnabled ? 1 : 0,
        payload.appSettings.lastBackupAt ?? null,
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
        `INSERT INTO trips (id, title, emoji, start_date, end_date, default_currency, budget_cap_minor, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          t.id,
          t.title,
          t.emoji,
          t.startDate ?? null,
          t.endDate ?? null,
          t.defaultCurrency,
          t.budgetCapMinor ?? null,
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
        `INSERT INTO expenses (id, trip_id, title, category, amount_minor, currency_code, paid_by_person_id, split_mode, receipt_uri, scrapbook_entry_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
          (e as { scrapbookEntryId?: string | null }).scrapbookEntryId ?? null,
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
        `INSERT INTO scrapbook_entries (id, trip_id, image_uri, title, caption, location_label, markups_json, media_json, audio_uri, audio_duration_sec, is_favorite, vibe_tag, latitude, longitude, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
          sc.isFavorite ? 1 : 0,
          sc.vibeTag ?? null,
          sc.latitude ?? null,
          sc.longitude ?? null,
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
