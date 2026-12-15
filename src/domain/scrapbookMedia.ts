import {
  EMPTY_MARKUP_DOC,
  parseMarkupDocument,
  serializeMarkupDocument,
  type MarkupDocument,
} from './markup';

export interface ScrapbookPhotoItem {
  id: string;
  uri: string;
  markups: MarkupDocument;
}

/** Normalizes legacy single-photo entries and multi-photo mediaJson arrays into one uniform list. */
export function parseScrapbookMediaList(entry: {
  imageUri: string;
  markupsJson?: string | null;
  mediaJson?: string | null;
}): ScrapbookPhotoItem[] {
  if (entry.mediaJson) {
    try {
      const parsed = JSON.parse(entry.mediaJson) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        const clean: ScrapbookPhotoItem[] = [];
        for (let i = 0; i < parsed.length; i += 1) {
          const item = parsed[i] as Record<string, unknown> | null;
          if (!item || typeof item.uri !== 'string' || !item.uri.trim()) continue;
          const rawMarkups = item.markups;
          const markups =
            typeof rawMarkups === 'string'
              ? parseMarkupDocument(rawMarkups)
              : rawMarkups && typeof rawMarkups === 'object'
              ? {
                  strokes: Array.isArray((rawMarkups as MarkupDocument).strokes)
                    ? (rawMarkups as MarkupDocument).strokes
                    : [],
                  pins: Array.isArray((rawMarkups as MarkupDocument).pins)
                    ? (rawMarkups as MarkupDocument).pins
                    : [],
                  texts: Array.isArray((rawMarkups as MarkupDocument).texts)
                    ? (rawMarkups as MarkupDocument).texts
                    : [],
                }
              : EMPTY_MARKUP_DOC;
          clean.push({
            id: typeof item.id === 'string' && item.id ? item.id : `photo_${i}`,
            uri: item.uri,
            markups,
          });
        }
        if (clean.length > 0) return clean;
      }
    } catch {
      // Fallback to cover photo below
    }
  }

  return [
    {
      id: 'cover',
      uri: entry.imageUri,
      markups: parseMarkupDocument(entry.markupsJson),
    },
  ];
}

export function serializeScrapbookMediaList(items: ScrapbookPhotoItem[]): {
  imageUri: string;
  markupsJson: string;
  mediaJson: string;
} {
  const safeItems =
    items.length > 0
      ? items
      : [{ id: 'cover', uri: '', markups: EMPTY_MARKUP_DOC }];
  const cover = safeItems[0];
  return {
    imageUri: cover.uri,
    markupsJson: serializeMarkupDocument(cover.markups),
    mediaJson: JSON.stringify(safeItems),
  };
}

export function appendPhotosToMediaList(
  current: ScrapbookPhotoItem[],
  uris: string[],
  makeId: (index: number) => string = (i) => `ph_${Date.now()}_${i}`
): ScrapbookPhotoItem[] {
  const additions = uris
    .map((u) => u.trim())
    .filter(Boolean)
    .map((uri, i) => ({
      id: makeId(i),
      uri,
      markups: EMPTY_MARKUP_DOC,
    }));
  return [...current, ...additions];
}

export function removePhotoFromMediaList(
  current: ScrapbookPhotoItem[],
  photoId: string
): ScrapbookPhotoItem[] {
  if (current.length <= 1) return current;
  const next = current.filter((p) => p.id !== photoId);
  return next.length > 0 ? next : current;
}

const CATEGORY_KEYWORDS: { category: string; words: string[] }[] = [
  { category: 'Coffee', words: ['coffee', 'cafe', 'latte', 'tea', 'chai', 'kaapi'] },
  { category: 'Transport', words: ['cab', 'uber', 'ola', 'taxi', 'bus', 'train', 'flight', 'metro', 'auto', 'scooter', 'fuel', 'petrol'] },
  { category: 'Stay', words: ['hotel', 'hostel', 'airbnb', 'stay', 'room', 'resort', 'homestay'] },
  { category: 'Activity', words: ['ticket', 'entry', 'museum', 'trek', 'boating', 'safari', 'show'] },
  { category: 'Drinks', words: ['bar', 'beer', 'drinks', 'wine', 'pub', 'cocktail'] },
  { category: 'Shopping', words: ['shop', 'shopping', 'souvenir', 'market', 'clothes'] },
  { category: 'Food', words: ['dinner', 'lunch', 'breakfast', 'food', 'pizza', 'meal', 'restaurant', 'snacks'] },
];

/** Extracts numeric amount, inferred category, and clean note from spoken bill text. */
export function parseSpokenExpense(transcript: string): {
  amountStr?: string;
  category?: string;
  note?: string;
} {
  const trimmed = transcript.trim();
  if (!trimmed) return {};

  const numMatch = trimmed.match(/(\d+(?:[.,]\d{1,2})?)/);
  let amountStr: string | undefined;
  let remaining = trimmed;

  if (numMatch) {
    amountStr = numMatch[1].replace(',', '');
    remaining = (
      trimmed.slice(0, numMatch.index) +
      ' ' +
      trimmed.slice((numMatch.index ?? 0) + numMatch[0].length)
    )
      .replace(/\s+/g, ' ')
      .trim();
  }

  const lower = trimmed.toLowerCase();
  let category: string | undefined;
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower))) {
      category = entry.category;
      break;
    }
  }

  const note = remaining.replace(/^(for|at|on|rs|inr|rupees)\s+/i, '').trim() || undefined;
  return { amountStr, category, note };
}

export function formatAudioDuration(seconds?: number | null): string {
  const total = Math.max(0, Math.round(seconds ?? 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
