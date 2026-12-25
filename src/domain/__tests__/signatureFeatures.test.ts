import { computeExplorerBadges } from '../badges';
import { buildTripMoodPalette } from '../moodPalette';
import { buildTripReceiptSummary } from '../receipt';
import { computePresetUnlockIso, getTimeCapsuleStatus } from '../timeCapsule';

describe('signature features domain helpers', () => {
  test('timeCapsule reports sealed vs unlocked countdown accurately', () => {
    const now = new Date('2026-12-25T10:00:00.000Z');
    const future = new Date('2027-01-04T10:00:00.000Z').toISOString();
    const past = new Date('2026-12-20T10:00:00.000Z').toISOString();

    const sealed = getTimeCapsuleStatus(future, now);
    expect(sealed?.isSealed).toBe(true);
    expect(sealed?.daysRemaining).toBe(10);
    expect(sealed?.countdownLabel).toBe('Opens in 10 days');

    const unlocked = getTimeCapsuleStatus(past, now);
    expect(unlocked?.isSealed).toBe(false);
    expect(unlocked?.countdownLabel).toBe('Unlocked Today!');

    expect(computePresetUnlockIso('30d', now)).toContain('2027-01-24');
  });

  test('badges computes unlock state and progress percentages', () => {
    const badges = computeExplorerBadges({
      tripCount: 3,
      memoryCount: 28,
      favoriteCount: 6,
      voiceNoteCount: 2,
      gpsStopCount: 12,
      totalDistanceKm: 1250,
      expenseCount: 11,
      capsuleCount: 1,
      hasNightSnap: true,
      hasSunriseSnap: false,
      uniqueLocationsCount: 9,
    });
    expect(badges.find((b) => b.id === 'road_warrior')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'split_master')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'globe_trotter')?.unlocked).toBe(false);
    expect(badges.find((b) => b.id === 'globe_trotter')?.progressPct).toBe(60);
    expect(badges.find((b) => b.id === 'capsule_keeper')?.unlocked).toBe(true);
  });

  test('receipt summarizes line items, biggest splurge, and per-person split', () => {
    const r = buildTripReceiptSummary({
      tripTitle: 'Goa Escape',
      currency: 'INR',
      startDate: '2026-01-10',
      endDate: '2026-01-14',
      memberCount: 2,
      stopsCount: 8,
      distanceKm: 184.4,
      isSettled: true,
      expenses: [
        { id: '1', title: 'Taxi', amountMinor: 60000, createdAt: '2026-01-10T10:00:00Z' },
        { id: '2', title: 'Beach Dinner', amountMinor: 240000, createdAt: '2026-01-11T20:00:00Z' },
      ],
    });
    expect(r.headerCode).toBe('TM-GOA-2026');
    expect(r.biggestSplurgeTitle).toBe('Beach Dinner');
    expect(r.lineItems).toHaveLength(2);
    expect(r.distanceKm).toBe(184);
    expect(r.isSettled).toBe(true);
  });

  test('moodPalette classifies coastal vs mountain trips deterministically', () => {
    const coastal = buildTripMoodPalette({
      tripTitle: 'Goa Beach Escape',
      entries: [
        { vibeTag: 'chill', createdAt: '2026-01-10T10:00:00Z' },
        { vibeTag: 'food', createdAt: '2026-01-11T19:00:00Z' },
      ],
    });
    expect(coastal.dominantVibe).toBe('Coastal');
    expect(coastal.swatches).toHaveLength(5);
    expect(coastal.timeline).toHaveLength(2);

    const alpine = buildTripMoodPalette({
      tripTitle: 'Himalayan Trek',
      entries: [{ vibeTag: 'adventure', createdAt: '2026-10-02T06:00:00Z' }],
    });
    expect(alpine.dominantVibe).toBe('Alpine');
  });
});
