import { describe, expect, it } from 'vitest';
import { getHolidayDataset, getRemoteOverlayDataset } from '@/data/holidays';
import { generateIcs, optimizePlan } from '@/engine';
import { applyQuickProfile, isQuickProfileActive } from '@/lib/quick-profiles';
import { DEFAULT_PLANNER_PROFILE, type PlannerProfile } from '@/types';

describe('generateIcs feedback regressions', () => {
  const dataset2027 = getHolidayDataset(2027);
  const dataset2028 = getHolidayDataset(2028);

  it('uses the generation time as DTSTAMP instead of a fixed year-start timestamp', () => {
    const plan = optimizePlan({ ...DEFAULT_PLANNER_PROFILE(2027), legalDays: 4 }, dataset2027);
    const before = Date.now();
    const ics = generateIcs(plan);
    const after = Date.now();

    const match = /DTSTAMP:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/u.exec(ics);
    expect(match).toBeTruthy();
    const stampMs = Date.UTC(
      Number(match![1]),
      Number(match![2]) - 1,
      Number(match![3]),
      Number(match![4]),
      Number(match![5]),
      Number(match![6]),
    );
    expect(stampMs).toBeGreaterThanOrEqual(before - 2000);
    expect(stampMs).toBeLessThanOrEqual(after);
    expect(ics).not.toContain('20270101T000000Z');
  });

  it('gives plain breaks a descriptive SUMMARY with dates and PTO cost', () => {
    const plan = optimizePlan(
      { ...DEFAULT_PLANNER_PROFILE(2027), legalDays: 2, manualOverrides: { '2027-02-10': 'on' } },
      dataset2027,
    );
    const plain = plan.plannedBreaks.find((block) => block.holidayNames.length === 0);
    expect(plain).toBeTruthy();

    const ics = generateIcs(plan).replaceAll('\r\n ', '');
    expect(ics).toContain('SUMMARY:Vacaciones Sánguche');
    expect(ics).toMatch(/SUMMARY:Vacaciones Sánguche \d+ días? \(pides /u);
    expect(ics).toContain(' de '); // Es-CL date range inside the summary
  });

  it('explains company-off days that are part of a break', () => {
    // Locked personal-pto next to a company-off day forms one break where the
    // company-off day costs nothing; the .ics description must say so.
    const profile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      legalDays: 2,
      lockedDates: [
        { date: '2027-03-10', label: 'Cierre empresa', kind: 'company-off' },
        { date: '2027-03-11', label: 'Trámite', kind: 'personal-pto' },
      ],
    };
    const plan = optimizePlan(profile, dataset2027);
    const ics = generateIcs(plan).replaceAll('\r\n ', '');

    expect(ics).toContain('Fechas fijas tipo «Libre de empresa»');
    expect(ics).toContain('10 de marzo de 2027');
  });

  it('does not emit events for a plan with no PTO, and keeps the empty VCALENDAR valid', () => {
    const plan = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2028),
        legalDays: 1,
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      },
      dataset2028,
    );
    const ics = generateIcs(plan);
    expect(ics).not.toContain('BEGIN:VEVENT');
    expect(ics.match(/DTSTAMP:/gu)).toBeNull();
  });
});

describe('quick profile chips', () => {
  it('are order-independent and each starts from the Office baseline', () => {
    const base = DEFAULT_PLANNER_PROFILE(2027);
    const ids = ['remote-us', 'shift-7x7', 'bank', 'art70', 'office'] as const;

    const states = new Map<string, PlannerProfile>();
    for (const id of ids) {
      states.set(id, applyQuickProfile(base, id));
    }

    // Applying any chip to any prior chip yields the same state as applying it
    // to the baseline.
    for (const first of ids) {
      for (const second of ids) {
        const chained = applyQuickProfile(applyQuickProfile(base, first), second);
        expect(chained).toEqual(states.get(second));
      }
    }

    // Remoto EE.UU. must observe the client calendar (US holidays are free)
    const remote = states.get('remote-us')!;
    expect(remote.remotePack).toBe('us');
    expect(remote.remoteOverlayMode).toBe('observe-client');
    expect(isQuickProfileActive(remote, 'remote-us')).toBe(true);
    expect(isQuickProfileActive(remote, 'office')).toBe(false);
  });

  it('applying the same chip twice is idempotent', () => {
    const base = DEFAULT_PLANNER_PROFILE(2028);
    const once = applyQuickProfile(base, 'shift-7x7');
    const twice = applyQuickProfile(once, 'shift-7x7');
    expect(twice).toEqual(once);
    expect(isQuickProfileActive(twice, 'shift-7x7')).toBe(true);
  });

  it('remote US mode frees more days than the Office baseline', () => {
    const holidayDataset = getHolidayDataset(2027);
    const overlay = getRemoteOverlayDataset(2027, 'us');
    const office = optimizePlan(DEFAULT_PLANNER_PROFILE(2027), holidayDataset, overlay);
    const remoteProfile = applyQuickProfile(DEFAULT_PLANNER_PROFILE(2027), 'remote-us');
    const remote = optimizePlan(remoteProfile, holidayDataset, overlay);

    expect(remote.kpis.totalYearFreeDays).toBeGreaterThan(office.kpis.totalYearFreeDays);
    expect(remote.days.some((day) => day.category === 'remote-off')).toBe(true);
  });
});
