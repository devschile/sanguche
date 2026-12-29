import { DEFAULT_PLANNER_PROFILE, type PlannerProfile } from '@/types';

export type QuickProfileId = 'office' | 'remote-us' | 'shift-7x7' | 'bank' | 'art70';

/**
 * Base state every quick-profile chip starts from: the Office L–V baseline.
 * Each chip is a snapshot of this base plus its own setting, so the order in
 * which the user clicks them never changes the resulting profile.
 */
function baseProfile(profile: PlannerProfile): PlannerProfile {
  return {
    ...DEFAULT_PLANNER_PROFILE(profile.year),
  };
}

export function isQuickProfileActive(profile: PlannerProfile, id: QuickProfileId): boolean {
  switch (id) {
    case 'office':
      return (
        profile.schedule.kind === 'weekly' &&
        profile.schedule.preset === 'lv' &&
        profile.remotePack === 'none' &&
        !profile.includeBankHoliday &&
        !profile.enforceArt70
      );
    case 'remote-us':
      return profile.remotePack === 'us' && profile.remoteOverlayMode === 'observe-client';
    case 'shift-7x7':
      return profile.schedule.kind === 'shift' && profile.schedule.preset === '7x7';
    case 'bank':
      return profile.includeBankHoliday;
    case 'art70':
      return profile.enforceArt70;
    default:
      return false;
  }
}

/**
 * Applies a quick-profile chip. Every chip resets to the default Office L–V
 * baseline and then enables only its own setting, so click order (and repeated
 * clicks) never change the resulting profile.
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
