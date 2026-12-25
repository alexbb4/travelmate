export interface TimeCapsuleStatus {
  isSealed: boolean;
  daysRemaining: number;
  countdownLabel: string;
  unlockDateFormatted: string;
}

export function getTimeCapsuleStatus(
  unlockAt: string | null | undefined,
  now: Date = new Date()
): TimeCapsuleStatus | null {
  if (!unlockAt) return null;
  const target = new Date(unlockAt);
  if (Number.isNaN(target.getTime())) return null;

  const diffMs = target.getTime() - now.getTime();
  const daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const isSealed = diffMs > 0;

  const unlockDateFormatted = target.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  let countdownLabel = 'Unlocked Today!';
  if (isSealed) {
    if (daysRemaining === 1) {
      countdownLabel = 'Opens tomorrow';
    } else if (daysRemaining < 30) {
      countdownLabel = `Opens in ${daysRemaining} days`;
    } else {
      const months = Math.floor(daysRemaining / 30);
      countdownLabel =
        months >= 12
          ? `Opens in ${Math.floor(months / 12)}y ${months % 12 ? `${months % 12}m` : ''}`.trim()
          : `Opens in ${daysRemaining} days`;
    }
  }

  return {
    isSealed,
    daysRemaining,
    countdownLabel,
    unlockDateFormatted,
  };
}

export function computePresetUnlockIso(preset: '30d' | '90d' | '1y', from: Date = new Date()): string {
  const next = new Date(from.getTime());
  if (preset === '30d') next.setDate(next.getDate() + 30);
  else if (preset === '90d') next.setDate(next.getDate() + 90);
  else next.setFullYear(next.getFullYear() + 1);
  return next.toISOString();
}
