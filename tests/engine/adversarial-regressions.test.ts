import { describe, expect, it } from 'vitest';
import { getHolidayDataset } from '@/data/holidays';
import { optimizePlan } from '@/engine';
import { DEFAULT_PLANNER_PROFILE, type OptimizationMode, type PlannerProfile } from '@/types';

describe('adversarial regressions — Art. 70 half-day víspera & admin/legal split', () => {
  const dataset2028 = getHolidayDataset(2028);

  const modes: readonly OptimizationMode[] = [
    'max-multiplier',
    'pure-sandwiches',
    'distributed',
    'vacaciones-maxxing',
  ];

  it.each(modes)(
    'never overflows legalDays or breaks remaining-budget invariants under 2028 4x4 + Art. 70 + half-day vísperas (%s)',
    (optimizationMode) => {
      const profile: PlannerProfile = {
        ...DEFAULT_PLANNER_PROFILE(2028),
        schedule: {
          kind: 'shift',
          preset: '4x4',
          onDays: 4,
          offDays: 4,
          anchorDate: '2027-01-01',
        },
        legalDays: 10,
        adminDays: 1,
        enforceArt70: true,
        visperas: { sep17: 'half', dec24: 'half', dec31: 'half' },
        optimizationMode,
      };

      const result = optimizePlan(profile, dataset2028);

      expect(result.kpis.overBudget).toBe(false);
      expect(result.kpis.art70Satisfied).toBe(true);
      expect(result.kpis.ptoUsedTotal).toBeLessThanOrEqual(profile.legalDays + profile.adminDays);
      expect(result.kpis.ptoUsedLegal).toBeLessThanOrEqual(profile.legalDays);
      expect(result.kpis.ptoUsedAdmin).toBeLessThanOrEqual(profile.adminDays);
      expect(result.kpis.ptoRemainingLegal + result.kpis.ptoRemainingAdmin).toBe(
        result.kpis.ptoRemainingTotal,
      );
    },
  );

  it('never overflows legalDays under 2028 14x14 shift and 7-day weekly schedules with Art. 70 + half-day vísperas', () => {
    const profiles: PlannerProfile[] = [
      {
        ...DEFAULT_PLANNER_PROFILE(2028),
        schedule: {
          kind: 'shift',
          preset: '14x14',
          onDays: 14,
          offDays: 14,
          anchorDate: '2028-12-31',
        },
        legalDays: 15,
        adminDays: 3,
        enforceArt70: true,
        visperas: { sep17: 'half', dec24: 'half', dec31: 'half' },
        optimizationMode: 'max-multiplier',
      },
      {
        ...DEFAULT_PLANNER_PROFILE(2028),
        schedule: {
          kind: 'shift',
          preset: '14x14',
          onDays: 14,
          offDays: 14,
          anchorDate: '2028-12-31',
        },
        legalDays: 15,
        adminDays: 3,
        enforceArt70: true,
        visperas: { sep17: 'half', dec24: 'half', dec31: 'half' },
        optimizationMode: 'vacaciones-maxxing',
      },
      {
        ...DEFAULT_PLANNER_PROFILE(2028),
        schedule: {
          kind: 'weekly',
          preset: 'custom',
          workdays: [1, 2, 3, 4, 5, 6, 7],
        },
        legalDays: 15,
        adminDays: 3,
        enforceArt70: true,
        visperas: { sep17: 'half', dec24: 'half', dec31: 'half' },
        optimizationMode: 'max-multiplier',
      },
      {
        ...DEFAULT_PLANNER_PROFILE(2028),
        schedule: {
          kind: 'weekly',
          preset: 'custom',
          workdays: [1, 2, 3, 4, 5, 6, 7],
        },
        legalDays: 15,
        adminDays: 3,
        enforceArt70: true,
        visperas: { sep17: 'half', dec24: 'half', dec31: 'half' },
        optimizationMode: 'vacaciones-maxxing',
      },
    ];

    for (const profile of profiles) {
      const result = optimizePlan(profile, dataset2028);

      expect(result.kpis.overBudget).toBe(false);
      expect(result.kpis.art70Satisfied).toBe(true);
      expect(result.kpis.ptoUsedTotal).toBeLessThanOrEqual(profile.legalDays + profile.adminDays);
      expect(result.kpis.ptoUsedLegal).toBeLessThanOrEqual(profile.legalDays);
      expect(result.kpis.ptoUsedAdmin).toBeLessThanOrEqual(profile.adminDays);
      expect(result.kpis.ptoRemainingLegal + result.kpis.ptoRemainingAdmin).toBe(
        result.kpis.ptoRemainingTotal,
      );
    }
  });
});
