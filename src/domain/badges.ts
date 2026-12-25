export interface BadgeInput {
  tripCount: number;
  memoryCount: number;
  favoriteCount: number;
  voiceNoteCount: number;
  gpsStopCount: number;
  totalDistanceKm: number;
  expenseCount: number;
  capsuleCount: number;
  hasNightSnap: boolean;
  hasSunriseSnap: boolean;
  uniqueLocationsCount: number;
}

export interface ExplorerBadge {
  id: string;
  title: string;
  subtitle: string;
  emoji: string;
  unlocked: boolean;
  progressText: string;
  progressPct: number;
  gradient: [string, string];
  ringColor: string;
}

export function computeExplorerBadges(input: BadgeInput): ExplorerBadge[] {
  const makePct = (cur: number, target: number) =>
    Math.min(100, Math.round((Math.max(0, cur) / Math.max(1, target)) * 100));

  return [
    {
      id: 'night_owl',
      title: 'Night Owl',
      subtitle: 'Snap after 11 PM',
      emoji: '🌙',
      unlocked: input.hasNightSnap,
      progressText: input.hasNightSnap ? 'Unlocked' : '0 / 1',
      progressPct: input.hasNightSnap ? 100 : 0,
      gradient: ['#1E3A8A', '#312E81'],
      ringColor: '#F59E0B',
    },
    {
      id: 'sunrise_chaser',
      title: 'Sunrise Chaser',
      subtitle: 'Snap before 7 AM',
      emoji: '🌅',
      unlocked: input.hasSunriseSnap,
      progressText: input.hasSunriseSnap ? 'Unlocked' : '0 / 1',
      progressPct: input.hasSunriseSnap ? 100 : 0,
      gradient: ['#D97706', '#EA580C'],
      ringColor: '#FCD34D',
    },
    {
      id: 'road_warrior',
      title: 'Road Warrior',
      subtitle: '1,000+ km logged',
      emoji: '🛣️',
      unlocked: input.totalDistanceKm >= 1000,
      progressText: `${Math.round(input.totalDistanceKm).toLocaleString('en-US')} / 1,000 km`,
      progressPct: makePct(input.totalDistanceKm, 1000),
      gradient: ['#065F46', '#0D9488'],
      ringColor: '#FBBF24',
    },
    {
      id: 'split_master',
      title: 'Split Master',
      subtitle: '10+ bills logged',
      emoji: '⚖️',
      unlocked: input.expenseCount >= 10,
      progressText: `${input.expenseCount} / 10 bills`,
      progressPct: makePct(input.expenseCount, 10),
      gradient: ['#059669', '#166534'],
      ringColor: '#FCD34D',
    },
    {
      id: 'voice_keeper',
      title: 'Voice Keeper',
      subtitle: '5+ voice notes',
      emoji: '🎤',
      unlocked: input.voiceNoteCount >= 5,
      progressText: `${input.voiceNoteCount} / 5 notes`,
      progressPct: makePct(input.voiceNoteCount, 5),
      gradient: ['#0E7490', '#14B8A6'],
      ringColor: '#F59E0B',
    },
    {
      id: 'globe_trotter',
      title: 'Globe Trotter',
      subtitle: '5+ trips created',
      emoji: '🌍',
      unlocked: input.tripCount >= 5,
      progressText: `${input.tripCount} / 5 trips`,
      progressPct: makePct(input.tripCount, 5),
      gradient: ['#1D4ED8', '#0284C7'],
      ringColor: '#93C5FD',
    },
    {
      id: 'map_pioneer',
      title: 'Map Pioneer',
      subtitle: '10+ GPS stops',
      emoji: '🧭',
      unlocked: input.gpsStopCount >= 10,
      progressText: `${input.gpsStopCount} / 10 stops`,
      progressPct: makePct(input.gpsStopCount, 10),
      gradient: ['#0F766E', '#047857'],
      ringColor: '#6EE7B7',
    },
    {
      id: 'shutterbug',
      title: 'Shutterbug',
      subtitle: '25+ memories',
      emoji: '📸',
      unlocked: input.memoryCount >= 25,
      progressText: `${input.memoryCount} / 25 snaps`,
      progressPct: makePct(input.memoryCount, 25),
      gradient: ['#7C3AED', '#4F46E5'],
      ringColor: '#C4B5FD',
    },
    {
      id: 'curator',
      title: 'Curator',
      subtitle: '5+ favorite snaps',
      emoji: '⭐',
      unlocked: input.favoriteCount >= 5,
      progressText: `${input.favoriteCount} / 5 favs`,
      progressPct: makePct(input.favoriteCount, 5),
      gradient: ['#B45309', '#F59E0B'],
      ringColor: '#FDE68A',
    },
    {
      id: 'capsule_keeper',
      title: 'Capsule Keeper',
      subtitle: 'Seal a time capsule',
      emoji: '⏳',
      unlocked: input.capsuleCount >= 1,
      progressText: `${input.capsuleCount} / 1 sealed`,
      progressPct: makePct(input.capsuleCount, 1),
      gradient: ['#991B1B', '#DC2626'],
      ringColor: '#FCA5A5',
    },
    {
      id: 'explorer_places',
      title: 'Pathfinder',
      subtitle: '8+ unique places',
      emoji: '📍',
      unlocked: input.uniqueLocationsCount >= 8,
      progressText: `${input.uniqueLocationsCount} / 8 places`,
      progressPct: makePct(input.uniqueLocationsCount, 8),
      gradient: ['#155E75', '#0284C7'],
      ringColor: '#7DD3FC',
    },
    {
      id: 'storyteller',
      title: 'First Journey',
      subtitle: 'Complete 1 trip',
      emoji: '🎒',
      unlocked: input.tripCount >= 1,
      progressText: input.tripCount >= 1 ? 'Unlocked' : '0 / 1 trip',
      progressPct: makePct(input.tripCount, 1),
      gradient: ['#334155', '#0F172A'],
      ringColor: '#34D399',
    },
  ];
}
