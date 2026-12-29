import type { PlannerProfile } from '@/types';

export type QuickProfileId = 'office' | 'remote-us' | 'shift-7x7' | 'bank' | 'art70';

/**
 * Resets only the five profile-defining fields to the Office L–V baseline so
 * personal budget, region, optimization mode, vísperas, blackouts, and fixed
 * dates are preserved when switching between quick-profile chips.
 */
function baseProfile(profile: PlannerProfile): PlannerProfile {
  return {
    ...profile,
    schedule: {
      kind: 'weekly',
      preset: 'lv',
      workdays: [1, 2, 3, 4, 5],
    },
    remotePack: 'none',
    remoteOverlayMode: 'observe-cl',
    includeBankHoliday: false,
    enforceArt70: false,
    maxxingWindowStart: null,
  };
}

export function countActiveAdvancedSettings(profile: PlannerProfile): number {
  return (
    (profile.schedule.kind === 'shift' || profile.schedule.preset !== 'lv' ? 1 : 0) +
    (profile.visperas.sep17 !== 'normal' ||
    profile.visperas.dec24 !== 'normal' ||
    profile.visperas.dec31 !== 'normal'
      ? 1
      : 0) +
    (profile.remotePack !== 'none' ? 1 : 0) +
    (profile.includeBankHoliday ? 1 : 0) +
    (profile.adminDays > 0 ? 1 : 0) +
    (profile.enforceArt70 ? 1 : 0) +
    (profile.blackoutMonths.length > 0 ? 1 : 0) +
    (profile.lockedDates.length > 0 ? 1 : 0) +
    (profile.maxxingAllowedMonths.length > 0 ? 1 : 0)
  );
}

export function isQuickProfileActive(profile: PlannerProfile, id: QuickProfileId): boolean {
  const isWeeklyLv = profile.schedule.kind === 'weekly' && profile.schedule.preset === 'lv';
  const isShift7x7 = profile.schedule.kind === 'shift' && profile.schedule.preset === '7x7';

  switch (id) {
    case 'office':
      return (
        isWeeklyLv &&
        profile.remotePack === 'none' &&
        !profile.includeBankHoliday &&
        !profile.enforceArt70
      );
    case 'remote-us':
      return (
        isWeeklyLv &&
        profile.remotePack === 'us' &&
        !profile.includeBankHoliday &&
        !profile.enforceArt70
      );
    case 'shift-7x7':
      return (
        isShift7x7 &&
        profile.remotePack === 'none' &&
        !profile.includeBankHoliday &&
        !profile.enforceArt70
      );
    case 'bank':
      return (
        isWeeklyLv &&
        profile.remotePack === 'none' &&
        profile.includeBankHoliday &&
        !profile.enforceArt70
      );
    case 'art70':
      return (
        isWeeklyLv &&
        profile.remotePack === 'none' &&
        !profile.includeBankHoliday &&
        profile.enforceArt70
      );
    default:
      return false;
  }
}

/**
 * Applies a quick-profile chip. Every chip resets only the profile-defining
 * fields to the Office L–V baseline and enables its own setting, so click order
 * (and repeated clicks) never leak prior profile state or wipe personal data.
 */
export function applyQuickProfile(profile: PlannerProfile, id: QuickProfileId): PlannerProfile {
  const base = baseProfile(profile);

  switch (id) {
    case 'office':
      return base;
    case 'remote-us':
      return { ...base, remotePack: 'us', remoteOverlayMode: 'observe-client' };
    case 'shift-7x7':
      return {
        ...base,
        schedule: {
          kind: 'shift',
          preset: '7x7',
          onDays: 7,
          offDays: 7,
          anchorDate: `${profile.year}-01-01`,
        },
      };
    case 'bank':
      return { ...base, includeBankHoliday: true };
    case 'art70':
      return { ...base, enforceArt70: true };
    default:
      return base;
  }
}
