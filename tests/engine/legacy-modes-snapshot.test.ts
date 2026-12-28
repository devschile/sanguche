import { describe, expect, it } from 'vitest';
import { getHolidayDataset } from '@/data/holidays';
import { optimizePlan } from '@/engine';
import { DEFAULT_PLANNER_PROFILE, type OptimizationMode } from '@/types';

/**
 * Pins the three pre-maxxing optimization modes to their pre-PR KPI outputs for the
 * default 2027 L-V profile. `vacaciones-maxxing` must be additive: adding it (and the
 * optimizer refactor it required) must not shift what the legacy modes produce.
 */
describe('legacy optimization modes (non-maxxing) KPI snapshot', () => {
  const legacyModes: readonly OptimizationMode[] = [
    'max-multiplier',
    'pure-sandwiches',
    'distributed',
  ];

  it('keeps the 2027 default L-V profile KPI outputs stable for every legacy mode', () => {
    const out: Record<string, unknown> = {};
    for (const mode of legacyModes) {
      const profile = { ...DEFAULT_PLANNER_PROFILE(2027), optimizationMode: mode };
      const plan = optimizePlan(profile, getHolidayDataset(2027));
      const k = plan.kpis;
      out[mode] = {
        ptoUsedTotal: k.ptoUsedTotal,
        ptoUsedLegal: k.ptoUsedLegal,
        ptoUsedAdmin: k.ptoUsedAdmin,
        totalFreeDaysAchieved: k.totalFreeDaysAchieved,
        multiplier: k.multiplier,
        longestBreakDays: k.longestBreakDays,
        totalYearFreeDays: k.totalYearFreeDays,
        art70Satisfied: k.art70Satisfied,
        overBudget: k.overBudget,
      };
    }
    expect(out).toMatchInlineSnapshot(`
      {
        "distributed": {
          "art70Satisfied": false,
          "longestBreakDays": 4,
          "multiplier": 3.6,
          "overBudget": false,
          "ptoUsedAdmin": 0,
          "ptoUsedLegal": 15,
          "ptoUsedTotal": 15,
          "totalFreeDaysAchieved": 54,
          "totalYearFreeDays": 129,
        },
        "max-multiplier": {
          "art70Satisfied": false,
          "longestBreakDays": 4,
          "multiplier": 3.6,
          "overBudget": false,
          "ptoUsedAdmin": 0,
          "ptoUsedLegal": 15,
          "ptoUsedTotal": 15,
          "totalFreeDaysAchieved": 54,
          "totalYearFreeDays": 129,
        },
        "pure-sandwiches": {
          "art70Satisfied": false,
          "longestBreakDays": 4,
          "multiplier": 4,
          "overBudget": false,
          "ptoUsedAdmin": 0,
          "ptoUsedLegal": 9,
          "ptoUsedTotal": 9,
          "totalFreeDaysAchieved": 36,
          "totalYearFreeDays": 123,
        },
      }
    `);
  });
});
