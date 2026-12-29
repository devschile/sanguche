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
    expect(ics).toContain('10 de marzo de 2027 (Cierre empresa)');
    expect(ics).toMatch(/multiplicador \d+\\,\d{2}×/u);
    expect(ics).toContain('Días a solicitar: 1 día hábil (11 mar).');
  });

  it('notes unlocked company-off days inside a break and keeps multiple events independent', () => {
    const profile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      legalDays: 3,
      visperas: { sep17: 'off', dec24: 'off', dec31: 'off' },
      manualOverrides: { '2027-12-28': 'on' },
    };
    const plan = optimizePlan(profile, dataset2027);
    const ics = generateIcs(plan, { dtStamp: '20270101T120000Z' }).replaceAll('\r\n ', '');
    const events = ics
      .split('BEGIN:VEVENT')
      .slice(1)
      .map((event) => event.split('END:VEVENT')[0]);

    // One VEVENT per planned break, each carrying only its own company-off note
    expect(events).toHaveLength(plan.plannedBreaks.length);
    const christmas = events.find((event) =>
      event.includes('SUMMARY:Vacaciones Sánguche — Navidad'),
    )!;
    expect(christmas).toContain(
      'Días libres de empresa incluidos en este descanso (no se piden): 24 de diciembre de 2027.',
    );
    // The December 31 company-off is outside the break and must not leak into it
    expect(christmas).not.toContain('31 de diciembre');
    const newYear = events.find((event) =>
      event.includes('SUMMARY:Vacaciones Sánguche — Año Nuevo'),
    )!;
    expect(newYear).not.toContain('Días libres de empresa');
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

describe('optimizer mode and bank holiday warnings', () => {
  const dataset2027 = getHolidayDataset(2027);
  const dataset2028 = getHolidayDataset(2028);

  it('reports up to 1 workday for pure-sandwiches and warns when distributed leaves days unspent', () => {
    const pure = optimizePlan(
      { ...DEFAULT_PLANNER_PROFILE(2027), optimizationMode: 'pure-sandwiches', legalDays: 15 },
      dataset2027,
    );
    expect(pure.warnings.some((w) => w.includes('hasta 1 día hábil pedido'))).toBe(true);

    const distributed = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        optimizationMode: 'distributed',
        legalDays: 40,
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12],
      },
      dataset2027,
    );
    expect(distributed.kpis.ptoRemainingTotal).toBeGreaterThan(0);
    expect(distributed.warnings.some((w) => w.includes('Recarga distribuida'))).toBe(true);
  });

  it('tailors the Feriado Bancario warning to weekend overlap and planned-break inclusion', () => {
    // 2028-12-31 is a Sunday (rest day for L-V)
    const bank2028 = optimizePlan(
      { ...DEFAULT_PLANNER_PROFILE(2028), includeBankHoliday: true },
      dataset2028,
    );
    expect(bank2028.warnings.some((w) => w.includes('día de descanso'))).toBe(true);

    // 2027-12-31 is a Friday outside the default planned breaks
    const bank2027 = optimizePlan(
      { ...DEFAULT_PLANNER_PROFILE(2027), includeBankHoliday: true },
      dataset2027,
    );
    expect(bank2027.warnings.some((w) => w.includes('Días libres logrados'))).toBe(true);

    // When Dec 31 is already part of a planned break (e.g. Dec 30 requested), suppress warning
    const bank2027Included = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        includeBankHoliday: true,
        legalDays: 1,
        manualOverrides: { '2027-12-30': 'on' },
      },
      dataset2027,
    );
    expect(bank2027Included.warnings.some((w) => w.includes('Feriado Bancario'))).toBe(false);
  });
});

describe('quick profile chips', () => {
  it('are order-independent, preserve personal settings, and keep remote-us active across overlay modes', () => {
    const customBase: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      legalDays: 22,
      adminDays: 3,
      region: 'CL-VS',
      optimizationMode: 'vacaciones-maxxing',
      lockedDates: [{ date: '2027-04-14', label: 'Viaje', kind: 'personal-pto' }],
    };
    const ids = ['remote-us', 'shift-7x7', 'bank', 'art70', 'office'] as const;

    const states = new Map<string, PlannerProfile>();
    for (const id of ids) {
      const applied = applyQuickProfile(customBase, id);
      expect(applied.legalDays).toBe(22);
      expect(applied.adminDays).toBe(3);
      expect(applied.region).toBe('CL-VS');
      expect(applied.optimizationMode).toBe('vacaciones-maxxing');
      expect(applied.lockedDates).toEqual(customBase.lockedDates);
      states.set(id, applied);
    }

    // Applying any chip to any prior chip yields the same state as applying it
    // to the baseline.
    for (const first of ids) {
      for (const second of ids) {
        const chained = applyQuickProfile(applyQuickProfile(customBase, first), second);
        expect(chained).toEqual(states.get(second));
      }
    }

    // Remoto EE.UU. must observe the client calendar and remain active across overlay modes
    const remote = states.get('remote-us')!;
    expect(remote.remotePack).toBe('us');
    expect(remote.remoteOverlayMode).toBe('observe-client');
    expect(isQuickProfileActive(remote, 'remote-us')).toBe(true);
    expect(
      isQuickProfileActive({ ...remote, remoteOverlayMode: 'highlight-overlaps' }, 'remote-us'),
    ).toBe(true);
    expect(isQuickProfileActive(remote, 'office')).toBe(false);

    // Combining bank holiday and Art. 70 manually highlights neither mutually exclusive chip
    const combined: PlannerProfile = {
      ...customBase,
      includeBankHoliday: true,
      enforceArt70: true,
    };
    expect(isQuickProfileActive(combined, 'bank')).toBe(false);
    expect(isQuickProfileActive(combined, 'art70')).toBe(false);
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
