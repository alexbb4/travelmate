export interface PaletteSwatch {
  name: string;
  hex: string;
}

export interface VibeTimelineSlice {
  label: string;
  vibe: string;
  hex: string;
}

export interface TripMoodPalette {
  dominantVibe: string;
  warmTonePct: number;
  photoCount: number;
  swatches: PaletteSwatch[];
  timeline: VibeTimelineSlice[];
}

const PRESETS: Record<string, { dominantVibe: string; warmTonePct: number; swatches: PaletteSwatch[] }> = {
  coastal: {
    dominantVibe: 'Coastal',
    warmTonePct: 58,
    swatches: [
      { name: 'Teal', hex: '#0E7490' },
      { name: 'Coral', hex: '#E07A5F' },
      { name: 'Sand', hex: '#D4A373' },
      { name: 'Palm', hex: '#2D6A4F' },
      { name: 'Dusk', hex: '#1D3557' },
    ],
  },
  mountain: {
    dominantVibe: 'Alpine',
    warmTonePct: 32,
    swatches: [
      { name: 'Pine', hex: '#1B4332' },
      { name: 'Mist', hex: '#64748B' },
      { name: 'Glacier', hex: '#0284C7' },
      { name: 'Peak', hex: '#334155' },
      { name: 'Amber', hex: '#D97706' },
    ],
  },
  sunset: {
    dominantVibe: 'Golden Hour',
    warmTonePct: 76,
    swatches: [
      { name: 'Crimson', hex: '#B91C1C' },
      { name: 'Tangerine', hex: '#EA580C' },
      { name: 'Gold', hex: '#F59E0B' },
      { name: 'Plum', hex: '#6D28D9' },
      { name: 'Night', hex: '#1E293B' },
    ],
  },
  heritage: {
    dominantVibe: 'Heritage',
    warmTonePct: 68,
    swatches: [
      { name: 'Terracotta', hex: '#9A3412' },
      { name: 'Saffron', hex: '#D97706' },
      { name: 'Stone', hex: '#78716C' },
      { name: 'Sage', hex: '#4D7C0F' },
      { name: 'Indigo', hex: '#312E81' },
    ],
  },
};

function pickPresetKey(tripTitle: string, vibeTags: (string | null | undefined)[]): keyof typeof PRESETS {
  const hay = `${tripTitle} ${vibeTags.filter(Boolean).join(' ')}`.toLowerCase();
  if (/goa|beach|kerala|kochi|island|sea|coast|ocean|boat/.test(hay)) return 'coastal';
  if (/himalay|trek|mountain|manali|shimla|ladakh|triund|hill|peak|nature/.test(hay)) return 'mountain';
  if (/hampi|jaipur|temple|fort|heritage|palace|delhi|agra|history/.test(hay)) return 'heritage';
  return 'sunset';
}

export function buildTripMoodPalette(input: {
  tripTitle: string;
  entries: { vibeTag?: string | null; createdAt: string }[];
}): TripMoodPalette {
  const tags = input.entries.map((e) => e.vibeTag);
  const key = pickPresetKey(input.tripTitle, tags);
  const preset = PRESETS[key];

  const sorted = [...input.entries].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  const dayMap = new Map<string, string[]>();
  for (const e of sorted) {
    const dk = (e.createdAt || '').slice(0, 10);
    if (!dayMap.has(dk)) dayMap.set(dk, []);
    if (e.vibeTag) dayMap.get(dk)!.push(e.vibeTag);
  }

  const days = Array.from(dayMap.entries()).slice(0, 5);
  const timeline: VibeTimelineSlice[] =
    days.length > 0
      ? days.map(([_, dayTags], idx) => {
          const v = dayTags[0] || ['Chill', 'Explore', 'Food', 'Scenic', 'Relax'][idx % 5];
          const cap = v.charAt(0).toUpperCase() + v.slice(1);
          return {
            label: `D${idx + 1}`,
            vibe: cap,
            hex: preset.swatches[idx % preset.swatches.length].hex,
          };
        })
      : preset.swatches.slice(0, 4).map((sw, idx) => ({
          label: `D${idx + 1}`,
          vibe: ['Chill', 'Drive', 'Food', 'Calm'][idx],
          hex: sw.hex,
        }));

  return {
    dominantVibe: preset.dominantVibe,
    warmTonePct: preset.warmTonePct,
    photoCount: input.entries.length,
    swatches: preset.swatches,
    timeline,
  };
}
