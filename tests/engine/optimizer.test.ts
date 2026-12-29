import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { getHolidayDataset, getRemoteOverlayDataset } from '@/data/holidays';
import { computeTopSandwiches, optimizePlan, resolveBaseCalendar } from '@/engine';
import { DEFAULT_PLANNER_PROFILE, type IsoDate, type PlannerProfile } from '@/types';

// Wall-clock median on shared CI runners drifts; keep a real regression bound, not a tight one.
const PERF_BUDGET_MS = 25;

function measureMedianMs<T>(
  fn: () => T,
  warmupRuns = 5,
  sampleRuns = 7,
): { result: T; medianMs: number } {
  let result = fn();
  for (let i = 1; i < warmupRuns; i += 1) {
    result = fn();
  }

  const samples: number[] = [];
  for (let i = 0; i < sampleRuns; i += 1) {
    const start = performance.now();
    result = fn();
    samples.push(performance.now() - start);
  }

  samples.sort((a, b) => a - b);
  return { result, medianMs: samples[Math.floor(samples.length / 2)] };
}

describe('optimizePlan & computeTopSandwiches', () => {
  const dataset2027 = getHolidayDataset(2027);
  const dataset2028 = getHolidayDataset(2028);
  const us2027 = getRemoteOverlayDataset(2027, 'us');

  it('optimizes 2027 default L-V deterministically within the performance budget with strong multiplier', () => {
    const profile = DEFAULT_PLANNER_PROFILE(2027);

    const warm = optimizePlan(profile, dataset2027);
    const { result, medianMs } = measureMedianMs(() => optimizePlan(profile, dataset2027));

    expect(medianMs).toBeLessThan(PERF_BUDGET_MS);
    expect(result).toEqual(warm);
    expect(result.days).toHaveLength(365);
    expect(result.kpis.ptoUsedTotal).toBe(15);
    expect(result.kpis.ptoRemainingTotal).toBe(0);
    expect(result.kpis.multiplier).toBeGreaterThanOrEqual(3);
    expect(result.kpis.overBudget).toBe(false);
    expect(result.warnings).toEqual([]);
  });

  it('meets the performance budget even at maximum 50-day budget (40 legal + 10 admin)', () => {
    const profile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2028),
      legalDays: 40,
      adminDays: 10,
    };

    const { result, medianMs } = measureMedianMs(() => optimizePlan(profile, dataset2028));

    expect(medianMs).toBeLessThan(PERF_BUDGET_MS);
    expect(result.days).toHaveLength(366);
    expect(result.kpis.ptoUsedTotal).toBeLessThanOrEqual(50);
    expect(result.kpis.ptoUsedAdmin).toBeLessThanOrEqual(10);
  });

  it('handles leap year 2028 (366 days, Feb 29) and discovers Sep 18-19 3->9 bridge and Tue bridges', () => {
    const profile = DEFAULT_PLANNER_PROFILE(2028);
    const result = optimizePlan(profile, dataset2028);

    expect(result.days).toHaveLength(366);
    expect(result.days.some((d) => d.date === '2028-02-29')).toBe(true);

    // Top sandwiches must include 2028 Fiestas Patrias 3->9 bridge and Tue Jun 20 / Aug 15 bridges
    const sepBridge = result.topSandwiches.find(
      (s) => s.startDate === '2028-09-16' && s.endDate === '2028-09-24',
    );
    expect(sepBridge).toBeDefined();
    expect(sepBridge?.ptoCost).toBe(3);
    expect(sepBridge?.totalDaysOff).toBe(9);
    expect(sepBridge?.multiplier).toBe(3);

    const augBridge = result.topSandwiches.find(
      (s) => s.startDate === '2028-08-12' && s.endDate === '2028-08-15',
    );
    expect(augBridge).toBeDefined();
    expect(augBridge?.ptoDates).toEqual(['2028-08-14']);
    expect(augBridge?.multiplier).toBe(4);

    // Verify deterministic ranking: multiplier desc -> totalDaysOff desc -> startDate asc
    for (let i = 1; i < result.topSandwiches.length; i += 1) {
      const prev = result.topSandwiches[i - 1];
      const curr = result.topSandwiches[i];
      const ordered =
        prev.multiplier > curr.multiplier ||
        (prev.multiplier === curr.multiplier &&
          (prev.totalDaysOff > curr.totalDaysOff ||
            (prev.totalDaysOff === curr.totalDaysOff &&
              prev.startDate.localeCompare(curr.startDate) <= 0)));
      expect(ordered).toBe(true);
    }
  });

  it('produces strong 1->4 sandwiches in 2027 pure-sandwiches mode and saves unused budget', () => {
    const profile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      optimizationMode: 'pure-sandwiches',
      legalDays: 15,
    };

    const result = optimizePlan(profile, dataset2027);

    expect(result.plannedBreaks.length).toBeGreaterThanOrEqual(8);
    expect(result.kpis.ptoUsedTotal).toBeLessThan(15);
    expect(result.kpis.ptoRemainingTotal).toBeGreaterThan(0);
    for (const block of result.plannedBreaks) {
      expect(block.ptoCost).toBeLessThanOrEqual(1);
      expect(block.totalDays).toBeGreaterThanOrEqual(4);
      expect(block.multiplier).toBeGreaterThanOrEqual(4);
    }
  });

  it('spreads breaks across Q1-Q4 in distributed mode', () => {
    const profile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      optimizationMode: 'distributed',
      legalDays: 8,
    };

    const result = optimizePlan(profile, dataset2027);
    const quarters = new Set(
      result.plannedBreaks.map((b) => {
        const month = Number(b.startDate.slice(5, 7));
        return Math.floor((month - 1) / 3) + 1;
      }),
    );

    expect(quarters.has(1)).toBe(true);
    expect(quarters.has(2)).toBe(true);
    expect(quarters.has(3)).toBe(true);
    expect(quarters.has(4)).toBe(true);
    expect(result.kpis.ptoUsedTotal).toBeLessThanOrEqual(8);
  });

  it('supports shift schedules (4x4, 7x7, 14x14) and weekly workdays: [] cleanly with zero NaN', () => {
    const shiftResult = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        schedule: {
          kind: 'shift',
          preset: '7x7',
          onDays: 7,
          offDays: 7,
          anchorDate: '2027-01-01',
        },
        legalDays: 7,
      },
      dataset2027,
    );
    expect(shiftResult.kpis.ptoUsedTotal).toBeLessThanOrEqual(7);
    expect(Number.isFinite(shiftResult.kpis.multiplier)).toBe(true);

    const emptyWorkdaysResult = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        schedule: { kind: 'weekly', preset: 'custom', workdays: [] },
        enforceArt70: true,
      },
      dataset2027,
    );
    expect(emptyWorkdaysResult.kpis.ptoUsedTotal).toBe(0);
    expect(emptyWorkdaysResult.kpis.multiplier).toBe(0);
    expect(emptyWorkdaysResult.kpis.totalYearFreeDays).toBe(365);
    expect(emptyWorkdaysResult.warnings).toEqual([]);

    const zeroBudgetResult = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 1,
        adminDays: 0,
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      },
      dataset2027,
    );
    expect(zeroBudgetResult.kpis.ptoUsedTotal).toBe(0);
    expect(zeroBudgetResult.kpis.multiplier).toBe(0);
    expect(Number.isNaN(zeroBudgetResult.kpis.multiplier)).toBe(false);
  });

  it('reflects regional holidays (CL-AP, CL-NB-CHILLAN vs CL-NB), bank holiday, visperas, and US overlays', () => {
    const arica = optimizePlan({ ...DEFAULT_PLANNER_PROFILE(2028), region: 'CL-AP' }, dataset2028);
    expect(
      arica.topSandwiches.some((s) => s.holidayNames.includes('Asalto y Toma del Morro de Arica')),
    ).toBe(true);

    const chillan = optimizePlan(
      { ...DEFAULT_PLANNER_PROFILE(2027), region: 'CL-NB-CHILLAN' },
      dataset2027,
    );
    expect(
      chillan.topSandwiches.some((s) =>
        s.holidayNames.includes('Nacimiento del Prócer de la Independencia'),
      ),
    ).toBe(true);

    const nuble = optimizePlan({ ...DEFAULT_PLANNER_PROFILE(2027), region: 'CL-NB' }, dataset2027);
    expect(
      nuble.topSandwiches.some((s) =>
        s.holidayNames.includes('Nacimiento del Prócer de la Independencia'),
      ),
    ).toBe(false);

    // Half-day vispera cost = 0.5 with exact arithmetic
    const halfVispera = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        visperas: { sep17: 'normal', dec24: 'half', dec31: 'normal' },
        legalDays: 1,
        manualOverrides: { '2027-12-24': 'on' },
      },
      dataset2027,
    );
    const dec24 = halfVispera.days.find((d) => d.date === '2027-12-24');
    expect(dec24?.isPto).toBe(true);
    expect(dec24?.ptoCost).toBe(0.5);
    expect(halfVispera.kpis.ptoUsedTotal).toBe(0.5);
    expect(halfVispera.kpis.ptoRemainingTotal).toBe(0.5);

    // US client overlay observe-client unlocks Thanksgiving Thu -> Fri bridge
    const usClient = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        remotePack: 'us',
        remoteOverlayMode: 'observe-client',
        legalDays: 5,
      },
      dataset2027,
      us2027,
    );
    expect(usClient.topSandwiches.some((s) => s.holidayNames.includes('Thanksgiving Day'))).toBe(
      true,
    );
  });

  it('respects blackoutMonths in auto-optimization and flags blocked sandwiches', () => {
    const profile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      blackoutMonths: [9, 12],
      legalDays: 10,
    };

    const result = optimizePlan(profile, dataset2027);
    const ptoInBlockedMonths = result.days.filter(
      (d) => d.isPto && (d.month === 9 || d.month === 12),
    );
    expect(ptoInBlockedMonths).toHaveLength(0);

    const decSandwiches = result.topSandwiches.filter((s) =>
      s.ptoDates.some((date) => date.startsWith('2027-12-')),
    );
    expect(decSandwiches.length).toBeGreaterThan(0);
    expect(decSandwiches.every((s) => s.isBlockedByBlackout)).toBe(true);
  });

  it('enforces Art. 70 10-contiguous-working-days legal block and handles warning fallbacks', () => {
    // 1. Satisfied case
    const satisfied = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 15,
        adminDays: 2,
        enforceArt70: true,
      },
      dataset2027,
    );
    expect(satisfied.kpis.art70Satisfied).toBe(true);
    expect(satisfied.warnings).toEqual([]);
    expect(satisfied.kpis.longestBreakDays).toBeGreaterThanOrEqual(14);
    expect(satisfied.kpis.ptoUsedLegal).toBeGreaterThanOrEqual(10);

    // 2. Warning fallback: legalDays < 10
    const insufficientLegal = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 8,
        adminDays: 3,
        enforceArt70: true,
      },
      dataset2027,
    );
    expect(insufficientLegal.kpis.art70Satisfied).toBe(false);
    expect(insufficientLegal.warnings.length).toBe(1);
    expect(insufficientLegal.warnings[0]).toContain('Art. 70');
    expect(insufficientLegal.kpis.ptoUsedTotal).toBeGreaterThan(0);

    // 3. Warning fallback: blackouts prevent any 10 contiguous working days
    const blockedArt70 = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 15,
        enforceArt70: true,
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      },
      dataset2027,
    );
    expect(blockedArt70.kpis.art70Satisfied).toBe(false);
    expect(blockedArt70.warnings.length).toBe(1);
    expect(blockedArt70.warnings[0]).toContain('Art. 70');

    // 4. Reuses already-locked 10 contiguous working days
    const locked10: Record<IsoDate, 'on'> = {
      '2027-02-01': 'on',
      '2027-02-02': 'on',
      '2027-02-03': 'on',
      '2027-02-04': 'on',
      '2027-02-05': 'on',
      '2027-02-08': 'on',
      '2027-02-09': 'on',
      '2027-02-10': 'on',
      '2027-02-11': 'on',
      '2027-02-12': 'on',
    };
    const reused = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 10,
        enforceArt70: true,
        manualOverrides: locked10,
      },
      dataset2027,
    );
    expect(reused.kpis.art70Satisfied).toBe(true);
    expect(reused.kpis.ptoUsedTotal).toBe(10);
    expect(reused.warnings).toEqual([]);
  });

  it('prioritizes admin days for 1-day bridge blocks and keeps Art. 70 days legal', () => {
    const profile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      legalDays: 10,
      adminDays: 2,
      enforceArt70: true,
      optimizationMode: 'pure-sandwiches',
    };

    const result = optimizePlan(profile, dataset2027);
    expect(result.kpis.art70Satisfied).toBe(true);
    expect(result.kpis.ptoUsedAdmin).toBe(2);
    expect(result.kpis.ptoUsedLegal).toBe(10);

    // Every 1-day bridge block outside Art. 70 should be funded by admin days
    const oneDayBlocks = result.plannedBreaks.filter((b) => b.ptoCost === 1);
    expect(oneDayBlocks.length).toBe(2);
    for (const block of oneDayBlocks) {
      expect(block.adminPtoCost).toBe(1);
      expect(block.legalPtoCost).toBe(0);
    }
  });

  it('detects overBudget when manual locked-on days exceed total budget and adds 0 auto-PTO', () => {
    const profile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      legalDays: 2,
      adminDays: 0,
      manualOverrides: {
        '2027-03-08': 'on',
        '2027-03-09': 'on',
        '2027-03-10': 'on',
      },
    };

    const result = optimizePlan(profile, dataset2027);
    expect(result.kpis.overBudget).toBe(true);
    expect(result.kpis.ptoUsedTotal).toBe(3);
    expect(result.kpis.ptoRemainingTotal).toBe(0);
    expect(result.warnings.length).toBeGreaterThan(0);

    const ptoDates = result.days.filter((d) => d.isPto).map((d) => d.date);
    expect(ptoDates).toEqual(['2027-03-08', '2027-03-09', '2027-03-10']);
  });

  it('computeTopSandwiches marks applied opportunities accurately when called standalone', () => {
    const profile = DEFAULT_PLANNER_PROFILE(2027);
    const baseDays = resolveBaseCalendar(profile, dataset2027);
    const applied = new Set<IsoDate>(['2027-09-16']);
    const sandwiches = computeTopSandwiches(baseDays, applied);

    const sep16 = sandwiches.find((s) => s.ptoDates.includes('2027-09-16'));
    expect(sep16).toBeDefined();
    expect(sep16?.isApplied).toBe(true);
  });
});

describe('vacaciones-maxxing optimization mode', () => {
  const dataset2027 = getHolidayDataset(2027);
  const dataset2028 = getHolidayDataset(2028);
  const us2027 = getRemoteOverlayDataset(2027, 'us');

  it('finds the optimal 25-day uninterrupted streak in 2027 and 26-day streak in leap year 2028', () => {
    const result2027 = optimizePlan(
      { ...DEFAULT_PLANNER_PROFILE(2027), optimizationMode: 'vacaciones-maxxing' },
      dataset2027,
    );

    expect(result2027.plannedBreaks).toHaveLength(1);
    expect(result2027.plannedBreaks[0].startDate).toBe('2027-09-17');
    expect(result2027.plannedBreaks[0].endDate).toBe('2027-10-11');
    expect(result2027.plannedBreaks[0].totalDays).toBe(25);
    expect(result2027.kpis.ptoUsedTotal).toBe(15);
    expect(result2027.kpis.ptoRemainingTotal).toBe(0);
    expect(result2027.kpis.longestBreakDays).toBe(25);
    expect(result2027.vacacionesMaxxing.usingFullBudget).toBe(true);
    expect(result2027.vacacionesMaxxing.selectedWindow?.bonusFreeDays).toBe(10);
    expect(result2027.vacacionesMaxxing.selectedWindow?.returnToWorkDate).toBe('2027-10-12');
    expect(result2027.vacacionesMaxxing.selectedWindow?.holidayNames).toHaveLength(4);
    expect(result2027.vacacionesMaxxing.options).toHaveLength(5);
    expect(result2027.vacacionesMaxxing.sweetSpots.map((s) => s.requestedDays)).toEqual([
      13, 8, 4, 1,
    ]);

    const result2028 = optimizePlan(
      { ...DEFAULT_PLANNER_PROFILE(2028), optimizationMode: 'vacaciones-maxxing' },
      dataset2028,
    );

    expect(result2028.plannedBreaks).toHaveLength(1);
    expect(result2028.plannedBreaks[0].startDate).toBe('2028-10-07');
    expect(result2028.plannedBreaks[0].endDate).toBe('2028-11-01');
    expect(result2028.plannedBreaks[0].totalDays).toBe(26);
    expect(result2028.kpis.ptoUsedTotal).toBe(15);
    expect(result2028.kpis.ptoRemainingTotal).toBe(0);
    expect(result2028.vacacionesMaxxing.selectedWindow?.bonusFreeDays).toBe(11);
    expect(result2028.vacacionesMaxxing.sweetSpots.map((s) => s.requestedDays)).toEqual([
      13, 8, 3, 1,
    ]);
  });

  it('supports asking for fewer days (maxxingDays) and dynamically clamps maxxingDays > fullBudget', () => {
    const fewer2028 = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2028),
        optimizationMode: 'vacaciones-maxxing',
        maxxingDays: 13,
      },
      dataset2028,
    );

    expect(fewer2028.plannedBreaks).toHaveLength(1);
    expect(fewer2028.plannedBreaks[0].startDate).toBe('2028-09-16');
    expect(fewer2028.plannedBreaks[0].endDate).toBe('2028-10-09');
    expect(fewer2028.plannedBreaks[0].totalDays).toBe(24);
    expect(fewer2028.kpis.ptoUsedTotal).toBe(13);
    expect(fewer2028.kpis.ptoRemainingTotal).toBe(2);
    expect(fewer2028.vacacionesMaxxing.usingFullBudget).toBe(false);
    expect(
      fewer2028.vacacionesMaxxing.sweetSpots.find((s) => s.requestedDays === 13)?.isActive,
    ).toBe(true);

    const fewer2027 = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        maxxingDays: 8,
      },
      dataset2027,
    );
    expect(fewer2027.plannedBreaks).toHaveLength(1);
    expect(fewer2027.plannedBreaks[0].startDate).toBe('2027-06-19');
    expect(fewer2027.plannedBreaks[0].endDate).toBe('2027-07-04');
    expect(fewer2027.plannedBreaks[0].totalDays).toBe(16);
    expect(fewer2027.kpis.ptoRemainingTotal).toBe(7);

    const singleDay = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        maxxingDays: 1,
      },
      dataset2027,
    );
    expect(singleDay.plannedBreaks).toHaveLength(1);
    expect(singleDay.plannedBreaks[0].totalDays).toBe(4);
    expect(singleDay.kpis.ptoUsedTotal).toBe(1);

    const clamped = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 5,
        adminDays: 0,
        maxxingDays: 25,
      },
      dataset2027,
    );
    expect(clamped.vacacionesMaxxing.effectiveTargetDays).toBe(5);
    expect(clamped.vacacionesMaxxing.usingFullBudget).toBe(true);
    expect(clamped.kpis.ptoUsedTotal).toBe(5);
  });

  it('restricts maxxing windows to maxxingAllowedMonths (hard filter, no fallback)', () => {
    const unrestricted = optimizePlan(
      { ...DEFAULT_PLANNER_PROFILE(2027), optimizationMode: 'vacaciones-maxxing' },
      dataset2027,
    );
    expect(unrestricted.vacacionesMaxxing.selectedWindow?.startDate).toBe('2027-09-17');

    // Allowing Sep+Oct keeps the 25-day Sep 17 window
    const sepOct = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        maxxingAllowedMonths: [9, 10],
      },
      dataset2027,
    );
    expect(sepOct.vacacionesMaxxing.selectedWindow?.startDate).toBe('2027-09-17');
    expect(sepOct.vacacionesMaxxing.selectedWindow?.endDate).toBe('2027-10-11');
    expect(sepOct.kpis.ptoUsedTotal).toBe(15);

    // January-only forces a January window and charges PTO only inside January
    const janOnly = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        maxxingAllowedMonths: [1],
      },
      dataset2027,
    );
    expect(janOnly.vacacionesMaxxing.selectedWindow).not.toBeNull();
    expect(janOnly.vacacionesMaxxing.selectedWindow?.startDate).toBe('2027-01-01');
    expect(janOnly.vacacionesMaxxing.selectedWindow?.endDate).toBe('2027-01-24');
    expect(janOnly.vacacionesMaxxing.selectedWindow?.totalDaysOff).toBe(24);
    expect(
      janOnly.vacacionesMaxxing.selectedWindow?.ptoDates.every((d) => d.startsWith('2027-01')),
    ).toBe(true);

    // Options grid also respects the filter
    const decOnly = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        maxxingAllowedMonths: [12],
      },
      dataset2027,
    );
    expect(decOnly.vacacionesMaxxing.selectedWindow?.startDate).toBe('2027-12-04');
    expect(decOnly.vacacionesMaxxing.selectedWindow?.endDate).toBe('2027-12-27');
    expect(
      decOnly.vacacionesMaxxing.options.every((opt) => opt.startDate.startsWith('2027-12')),
    ).toBe(true);

    // February-only stays strictly inside February (does not spill into Jan 30-31 weekend)
    const febOnly = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        maxxingAllowedMonths: [2],
      },
      dataset2027,
    );
    expect(febOnly.vacacionesMaxxing.selectedWindow).not.toBeNull();
    expect(febOnly.vacacionesMaxxing.selectedWindow?.startDate.startsWith('2027-02')).toBe(true);
    expect(febOnly.vacacionesMaxxing.selectedWindow?.endDate.startsWith('2027-02')).toBe(true);

    // Locked PTO in a disallowed month cannot host a maxxing window outside allowedMonths
    const lockedOutside = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        maxxingAllowedMonths: [9],
        manualOverrides: { '2027-03-10': 'on' },
      },
      dataset2027,
    );
    expect(lockedOutside.vacacionesMaxxing.selectedWindow?.startDate.startsWith('2027-09')).toBe(
      true,
    );
    expect(lockedOutside.vacacionesMaxxing.selectedWindow?.endDate.startsWith('2027-09')).toBe(
      true,
    );

    // A filter that leaves no workable window yields null + warning (no fallback to other months)
    const none = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        maxxingAllowedMonths: [2],
        blackoutMonths: [2],
      },
      dataset2027,
    );
    expect(none.vacacionesMaxxing.selectedWindow).toBeNull();
    expect(none.vacacionesMaxxing.options).toEqual([]);
    expect(none.warnings).toContain(
      'Ninguna racha cabe en los meses permitidos. Amplía los meses seleccionados o quita el filtro.',
    );
  });

  it('honors explicit maxxingWindowStart (inside or outside top 5) and falls back if invalidated', () => {
    const base = optimizePlan(
      { ...DEFAULT_PLANNER_PROFILE(2027), optimizationMode: 'vacaciones-maxxing' },
      dataset2027,
    );
    const chosenAlt = base.vacacionesMaxxing.options[2];

    const withAlt = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        maxxingWindowStart: chosenAlt.startDate,
      },
      dataset2027,
    );
    expect(withAlt.plannedBreaks).toHaveLength(1);
    expect(withAlt.plannedBreaks[0].startDate).toBe(chosenAlt.startDate);
    expect(withAlt.vacacionesMaxxing.selectedWindow?.startDate).toBe(chosenAlt.startDate);

    // Explicit valid window outside diverse top 5 (February) is appended and selected
    const outsideTop5 = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        maxxingWindowStart: '2027-02-06',
      },
      dataset2027,
    );
    expect(outsideTop5.plannedBreaks).toHaveLength(1);
    expect(outsideTop5.plannedBreaks[0].startDate).toBe('2027-02-06');
    expect(outsideTop5.vacacionesMaxxing.selectedWindow?.title).toContain('Racha');
    expect(outsideTop5.vacacionesMaxxing.options.some((o) => o.startDate === '2027-02-06')).toBe(
      true,
    );

    // Invalidated window due to blackout falls back gracefully to best valid window
    const fallback = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        maxxingWindowStart: '2027-09-17',
        blackoutMonths: [9, 10],
      },
      dataset2027,
    );
    expect(fallback.plannedBreaks).toHaveLength(1);
    expect(fallback.plannedBreaks[0].startDate).not.toBe('2027-09-17');
    expect(fallback.days.filter((d) => d.isPto && (d.month === 9 || d.month === 10))).toHaveLength(
      0,
    );
  });

  it('handles Art. 70 inside Vacaciones Maxxing without splitting into disconnected blocks', () => {
    // Satisfied seamlessly inside single 26-day block in 2028
    const satisfied = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2028),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 15,
        adminDays: 2,
        enforceArt70: true,
      },
      dataset2028,
    );
    expect(satisfied.plannedBreaks).toHaveLength(1);
    expect(satisfied.kpis.art70Satisfied).toBe(true);
    expect(satisfied.warnings).toEqual([]);

    // Insufficient legal balance (< 10)
    const lowLegal = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 7,
        adminDays: 3,
        enforceArt70: true,
      },
      dataset2027,
    );
    expect(lowLegal.plannedBreaks).toHaveLength(1);
    expect(lowLegal.kpis.art70Satisfied).toBe(false);
    expect(lowLegal.warnings).toHaveLength(1);
    expect(lowLegal.warnings[0]).toContain('Art. 70');

    // maxxingDays < 10 emits warning without splitting
    const shortTarget = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2028),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 15,
        maxxingDays: 5,
        enforceArt70: true,
      },
      dataset2028,
    );
    expect(shortTarget.plannedBreaks).toHaveLength(1);
    expect(shortTarget.kpis.ptoUsedTotal).toBe(5);
    expect(shortTarget.warnings).toHaveLength(1);
    expect(shortTarget.warnings[0]).toContain('Art. 70');

    const singularTarget = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2028),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 15,
        maxxingDays: 1,
        enforceArt70: true,
      },
      dataset2028,
    );
    expect(singularTarget.warnings[0]).toContain('1 día');

    // Blackouts chopping available workdays below 10 fall back with Art. 70 warning
    const fragmented = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 15,
        enforceArt70: true,
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
        manualOverrides: {
          '2027-12-10': 'off',
          '2027-12-22': 'off',
        },
      },
      dataset2027,
    );
    expect(fragmented.kpis.art70Satisfied).toBe(false);
    expect(fragmented.warnings).toHaveLength(1);
    expect(fragmented.warnings[0]).toContain('Art. 70');
    expect(fragmented.plannedBreaks).toHaveLength(1);
  });

  it('respects blackout barriers, manual overrides, half-day visperas, shifts, overlays, Dec 31 rollover, and zero/blocked edge cases', () => {
    // Free weekends/holidays inside blackout month still extend streak; zero PTO in blackout months
    const blackoutBoundary = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 5,
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12],
      },
      dataset2027,
    );
    expect(blackoutBoundary.plannedBreaks).toHaveLength(1);
    expect(blackoutBoundary.days.filter((d) => d.isPto).every((d) => d.month === 9)).toBe(true);

    // Year-end Dec 31 rollover sets returnToWorkDate = null
    const yearEnd = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 5,
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
        maxxingWindowStart: '2027-12-25',
      },
      dataset2027,
    );
    expect(yearEnd.vacacionesMaxxing.selectedWindow?.endDate).toBe('2027-12-31');
    expect(yearEnd.vacacionesMaxxing.selectedWindow?.returnToWorkDate).toBeNull();

    // Manual locked-on days exceeding maxxingDays (while within total budget) emit warning and add 0 auto-PTO
    const lockedOverTarget = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 10,
        maxxingDays: 2,
        manualOverrides: {
          '2027-03-08': 'on',
          '2027-03-09': 'on',
          '2027-03-10': 'on',
        },
      },
      dataset2027,
    );
    expect(lockedOverTarget.kpis.overBudget).toBe(false);
    expect(lockedOverTarget.kpis.ptoUsedTotal).toBe(3);
    expect(lockedOverTarget.warnings.some((w) => w.includes('Vacaciones maxxing'))).toBe(true);

    // Manual locked-on days exceeding total budget -> overBudget, 0 auto-PTO
    const overBudget = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 2,
        manualOverrides: {
          '2027-03-08': 'on',
          '2027-03-09': 'on',
          '2027-03-10': 'on',
        },
      },
      dataset2027,
    );
    expect(overBudget.kpis.overBudget).toBe(true);
    expect(overBudget.vacacionesMaxxing.selectedWindow).toBeNull();
    expect(overBudget.kpis.ptoUsedTotal).toBe(3);

    // Regional, bank holiday, half-day vispera, US remote overlay, and rotating shifts
    const usOverlay = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        remotePack: 'us',
        remoteOverlayMode: 'observe-client',
        legalDays: 10,
      },
      dataset2027,
      us2027,
    );
    expect(usOverlay.plannedBreaks).toHaveLength(1);
    expect(usOverlay.vacacionesMaxxing.selectedWindow?.holidayNames.length).toBeGreaterThan(0);

    const shiftResult = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        schedule: {
          kind: 'shift',
          preset: '7x7',
          onDays: 7,
          offDays: 7,
          anchorDate: '2027-01-01',
        },
        legalDays: 7,
      },
      dataset2027,
    );
    expect(shiftResult.plannedBreaks).toHaveLength(1);
    expect(shiftResult.kpis.longestBreakDays).toBeGreaterThanOrEqual(21);

    // Duplicate holiday name deduplication inside sliding window
    const duplicateHolidayDataset = {
      ...dataset2027,
      holidays: [
        ...dataset2027.holidays,
        {
          date: '2027-09-20' as IsoDate,
          name: 'Independencia Nacional',
          type: 'civil' as const,
          irrenunciable: false,
          scope: 'national' as const,
          regions: [],
          sector: null,
          law: 'Synthetic test',
        },
      ],
    };
    const dupResult = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 10,
      },
      duplicateHolidayDataset,
    );
    expect(dupResult.plannedBreaks).toHaveLength(1);

    // Zero budget, all 12 months blocked, and empty workdays
    const zeroBudget = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        legalDays: 1,
        adminDays: 0,
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      },
      dataset2027,
    );
    expect(zeroBudget.vacacionesMaxxing.selectedWindow).toBeNull();
    expect(zeroBudget.vacacionesMaxxing.options).toEqual([]);
    expect(zeroBudget.vacacionesMaxxing.sweetSpots).toEqual([]);
    expect(Number.isNaN(zeroBudget.kpis.multiplier)).toBe(false);

    const allBlocked = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      },
      dataset2027,
    );
    expect(allBlocked.vacacionesMaxxing.selectedWindow).toBeNull();
    expect(allBlocked.kpis.ptoUsedTotal).toBe(0);

    const noWorkdays = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'vacaciones-maxxing',
        schedule: { kind: 'weekly', preset: 'custom', workdays: [] },
        enforceArt70: true,
      },
      dataset2027,
    );
    expect(noWorkdays.vacacionesMaxxing.selectedWindow).toBeNull();
    expect(noWorkdays.warnings).toEqual([]);
  });

  it('meets the median performance budget at 50-day budget in vacaciones-maxxing mode', () => {
    const profile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2028),
      legalDays: 40,
      adminDays: 10,
      optimizationMode: 'vacaciones-maxxing',
    };

    const { result, medianMs } = measureMedianMs(() => optimizePlan(profile, dataset2028));
    expect(medianMs).toBeLessThan(PERF_BUDGET_MS);
    expect(result.plannedBreaks).toHaveLength(1);
    expect(result.kpis.ptoUsedTotal).toBe(50);
    expect(result.kpis.longestBreakDays).toBeGreaterThanOrEqual(70);
  });
});
