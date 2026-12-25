import type { SplitMode } from './splits';

export interface BackupAppSettings {
  themeMode: 'light' | 'dark' | 'system';
  uiTheme?: string;
  defaultCurrency: string;
  ownerPersonId: string;
  scrapbookViewMode: 'masonry' | 'timeline' | 'grid' | 'map';
  onboardingCompleted: boolean;
  autoSaveGallery?: boolean;
  appLockEnabled?: boolean;
  lastBackupAt?: string | null;
}

export interface BackupPerson {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  upiId: string | null;
  avatarColor: string;
  isSelf: boolean;
  createdAt: string;
}

export interface BackupTrip {
  id: string;
  title: string;
  emoji: string;
  startDate: string | null;
  endDate: string | null;
  defaultCurrency: string;
  budgetCapMinor?: number | null;
  notes?: string | null;
  isPinned?: boolean;
  isArchived?: boolean;
  createdAt: string;
}

export interface BackupTripMember {
  tripId: string;
  personId: string;
}

export interface BackupExpense {
  id: string;
  tripId: string;
  title: string;
  category: string;
  amountMinor: number;
  currencyCode: string;
  paidByPersonId: string;
  splitMode: SplitMode;
  receiptUri: string | null;
  createdAt: string;
}

export interface BackupExpenseSplit {
  expenseId: string;
  personId: string;
  shareMinor: number;
  percentageBp: number | null;
}

export interface BackupSettlement {
  id: string;
  tripId: string;
  fromPersonId: string;
  toPersonId: string;
  amountMinor: number;
  currencyCode: string;
  note: string | null;
  settledAt: string;
}

export interface BackupScrapbookEntry {
  id: string;
  tripId: string | null;
  imageUri: string;
  title: string;
  caption: string | null;
  locationLabel: string | null;
  markupsJson: string;
  mediaJson?: string | null;
  audioUri?: string | null;
  audioDurationSec?: number | null;
  isFavorite?: boolean;
  isHidden?: boolean;
  vibeTag?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  createdAt: string;
}

export interface BackupPackingItem {
  id: string;
  tripId: string;
  label: string;
  isPacked: boolean;
  createdAt: string;
}

export interface BackupItineraryItem {
  id: string;
  tripId: string;
  dayNumber: number;
  timeLabel: string;
  title: string;
  note: string | null;
  isDone: boolean;
  createdAt: string;
}

export interface BackupTripDoc {
  id: string;
  tripId: string;
  title: string;
  docType: string;
  referenceCode: string | null;
  fileUri: string;
  createdAt: string;
}

export interface BackupReminder {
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

export interface BackupPayload {
  version: 1;
  appName: 'Travelmate';
  exportedAt: string;
  appSettings: BackupAppSettings;
  people: BackupPerson[];
  trips: BackupTrip[];
  tripMembers: BackupTripMember[];
  expenses: BackupExpense[];
  expenseSplits: BackupExpenseSplit[];
  settlements: BackupSettlement[];
  scrapbookEntries: BackupScrapbookEntry[];
  reminders: BackupReminder[];
  tripPackingItems?: BackupPackingItem[];
  tripItineraryItems?: BackupItineraryItem[];
  tripDocs?: BackupTripDoc[];
}

export function serializeBackupPayload(
  input: Omit<BackupPayload, 'version' | 'appName' | 'exportedAt'> & { exportedAt?: string }
): string {
  const payload: BackupPayload = {
    version: 1,
    appName: 'Travelmate',
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    ...input,
  };
  return JSON.stringify(payload, null, 2);
}

/** Validates and parses a portable Travelmate JSON backup snapshot. */
export function parseBackupPayload(rawJson: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid Travelmate backup structure.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1 || obj.appName !== 'Travelmate') {
    throw new Error('Unsupported or unrecognized Travelmate backup file.');
  }

  const requiredArrays = [
    'people',
    'trips',
    'tripMembers',
    'expenses',
    'expenseSplits',
    'settlements',
    'scrapbookEntries',
    'reminders',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      throw new Error(`Backup file is missing "${key}".`);
    }
  }

  if (!obj.appSettings || typeof obj.appSettings !== 'object') {
    throw new Error('Backup file is missing app settings.');
  }

  const people = (obj.people as Record<string, unknown>[]).map((p) => ({
    id: String(p.id),
    name: String(p.name ?? 'Friend'),
    phone: typeof p.phone === 'string' ? p.phone : null,
    email: typeof p.email === 'string' ? p.email : null,
    upiId: typeof p.upiId === 'string' ? p.upiId : null,
    avatarColor: typeof p.avatarColor === 'string' ? p.avatarColor : '#059669',
    isSelf: Boolean(p.isSelf),
    createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
  }));

  const expenses = (obj.expenses as Record<string, unknown>[]).map((e) => ({
    id: String(e.id),
    tripId: String(e.tripId),
    title: String(e.title ?? 'Expense'),
    category: String(e.category ?? 'Food'),
    amountMinor: Number(e.amountMinor ?? 0),
    currencyCode: String(e.currencyCode ?? 'INR'),
    paidByPersonId: String(e.paidByPersonId),
    splitMode: (e.splitMode as SplitMode) ?? 'equal',
    receiptUri: typeof e.receiptUri === 'string' ? e.receiptUri : null,
    createdAt: typeof e.createdAt === 'string' ? e.createdAt : new Date().toISOString(),
  }));

  return {
    version: 1,
    appName: 'Travelmate',
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    appSettings: obj.appSettings as BackupAppSettings,
    people,
    trips: obj.trips as BackupTrip[],
    tripMembers: obj.tripMembers as BackupTripMember[],
    expenses,
    expenseSplits: obj.expenseSplits as BackupExpenseSplit[],
    settlements: obj.settlements as BackupSettlement[],
    scrapbookEntries: obj.scrapbookEntries as BackupScrapbookEntry[],
    reminders: obj.reminders as BackupReminder[],
    tripPackingItems: Array.isArray(obj.tripPackingItems)
      ? (obj.tripPackingItems as BackupPackingItem[])
      : undefined,
    tripItineraryItems: Array.isArray(obj.tripItineraryItems)
      ? (obj.tripItineraryItems as BackupItineraryItem[])
      : undefined,
    tripDocs: Array.isArray(obj.tripDocs) ? (obj.tripDocs as BackupTripDoc[]) : undefined,
  };
}
