import { describe, expect, it } from 'vitest';
import { getHolidayDataset, getRemoteOverlayDataset } from '@/data/holidays';
import { resolveBaseCalendar } from '@/engine';
import { DEFAULT_PLANNER_PROFILE, type IsoDate, type ResolvedDay } from '@/types';

function findDay(days: readonly ResolvedDay[], date: IsoDate): ResolvedDay {
  const found = days.find((d) => d.date === date);
  if (!found) {
    throw new Error(`Date ${date} not found`);
  }
  return found;
}

describe('resolveBaseCalendar', () => {
  const dataset2027 = getHolidayDataset(2027);
  const dataset2028 = getHolidayDataset(2028);
  const us2027 = getRemoteOverlayDataset(2027, 'us');

  it('resolves weekly L-V schedule with national holidays including 2027-09-17 Ley 20.983', () => {
    const profile = DEFAULT_PLANNER_PROFILE(2027);
    const days = resolveBaseCalendar(profile, dataset2027, null);

    expect(days).toHaveLength(365);

    const sep17 = findDay(days, '2027-09-17');
    expect(sep17.isWorkdayBase).toBe(true);
    expect(sep17.isFree).toBe(true);
    expect(sep17.category).toBe('holiday-national');
    expect(sep17.ptoCost).toBe(0);
    expect(sep17.holiday?.law).toBe('Ley 20.983');

    const sep18 = findDay(days, '2027-09-18');
    expect(sep18.isWorkdayBase).toBe(false);
    expect(sep18.isFree).toBe(true);
    expect(sep18.category).toBe('holiday-irrenunciable');
    expect(sep18.ptoCost).toBe(0);

    const regularWorkday = findDay(days, '2027-03-10');
    expect(regularWorkday.isWorkdayBase).toBe(true);
    expect(regularWorkday.isFree).toBe(false);
    expect(regularWorkday.category).toBe('workday');
    expect(regularWorkday.ptoCost).toBe(1);

    const regularSunday = findDay(days, '2027-03-14');
    expect(regularSunday.isWorkdayBase).toBe(false);
    expect(regularSunday.isFree).toBe(true);
    expect(regularSunday.category).toBe('rest');
    expect(regularSunday.ptoCost).toBe(0);
  });

  it('resolves rotating shift schedules with positive and negative anchor offsets', () => {
    const profile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      schedule: {
        kind: 'shift' as const,
        preset: '4x4' as const,
        onDays: 4,
        offDays: 4,
        anchorDate: '2027-01-10' as IsoDate,
      },
    };
    const days = resolveBaseCalendar(profile, dataset2027, null);

    // Jan 10 (diff 0 -> pos 0 -> ON), Jan 13 (diff 3 -> ON), Jan 14 (diff 4 -> OFF)
    expect(findDay(days, '2027-01-10').isWorkdayBase).toBe(true);
    expect(findDay(days, '2027-01-13').isWorkdayBase).toBe(true);
    expect(findDay(days, '2027-01-14').isWorkdayBase).toBe(false);
    expect(findDay(days, '2027-01-17').isWorkdayBase).toBe(false);
    expect(findDay(days, '2027-01-18').isWorkdayBase).toBe(true);

    // Before anchor: Jan 9 (diff -1 -> pos 7 -> OFF), Jan 5 (diff -5 -> pos 3 -> ON)
    expect(findDay(days, '2027-01-09').isWorkdayBase).toBe(false);
    expect(findDay(days, '2027-01-05').isWorkdayBase).toBe(true);
  });

  it('applies regional holidays (CL-AP Jun 7, CL-NB-CHILLAN Aug 20 vs CL-NB) and bank holiday Dec 31', () => {
    const aricaDays = resolveBaseCalendar(
      { ...DEFAULT_PLANNER_PROFILE(2027), region: 'CL-AP' },
      dataset2027,
    );
    expect(findDay(aricaDays, '2027-06-07').category).toBe('holiday-regional');
    expect(findDay(aricaDays, '2027-06-07').isFree).toBe(true);
    expect(findDay(aricaDays, '2027-08-20').category).toBe('workday');

    const chillanDays = resolveBaseCalendar(
      { ...DEFAULT_PLANNER_PROFILE(2027), region: 'CL-NB-CHILLAN' },
      dataset2027,
    );
    expect(findDay(chillanDays, '2027-08-20').category).toBe('holiday-regional');
    expect(findDay(chillanDays, '2027-08-20').isFree).toBe(true);
    expect(findDay(chillanDays, '2027-06-07').category).toBe('workday');

    const nubleOtherDays = resolveBaseCalendar(
      { ...DEFAULT_PLANNER_PROFILE(2027), region: 'CL-NB' },
      dataset2027,
    );
    expect(findDay(nubleOtherDays, '2027-08-20').category).toBe('workday');
    expect(findDay(nubleOtherDays, '2027-08-20').isFree).toBe(false);

    const bankDays = resolveBaseCalendar(
      { ...DEFAULT_PLANNER_PROFILE(2027), includeBankHoliday: true },
      dataset2027,
    );
    expect(findDay(bankDays, '2027-12-31').category).toBe('holiday-bank');
    expect(findDay(bankDays, '2027-12-31').isFree).toBe(true);
    expect(findDay(bankDays, '2027-12-31').ptoCost).toBe(0);
  });

  it('handles visperas (idempotent on statutory holidays/rest days, half=0.5, off=company-off)', () => {
    const profile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      visperas: {
        sep17: 'half' as const, // already statutory holiday in 2027 -> idempotent
        dec24: 'half' as const, // Friday workday in 2027 -> ptoCost 0.5
        dec31: 'off' as const, // Friday workday in 2027 -> company-off
      },
    };
    const days = resolveBaseCalendar(profile, dataset2027);

    const sep17 = findDay(days, '2027-09-17');
    expect(sep17.isFree).toBe(true);
    expect(sep17.category).toBe('holiday-national');
    expect(sep17.isHalfDayVispera).toBe(false);
    expect(sep17.ptoCost).toBe(0);

    const dec24 = findDay(days, '2027-12-24');
    expect(dec24.isFree).toBe(false);
    expect(dec24.isHalfDayVispera).toBe(true);
    expect(dec24.ptoCost).toBe(0.5);

    const dec31 = findDay(days, '2027-12-31');
    expect(dec31.isFree).toBe(true);
    expect(dec31.category).toBe('company-off');
    expect(dec31.ptoCost).toBe(0);

    // 2028-09-17 is Sunday (rest day) -> vispera 'half' is idempotent
    const days2028 = resolveBaseCalendar(
      {
        ...DEFAULT_PLANNER_PROFILE(2028),
        visperas: { sep17: 'half', dec24: 'off', dec31: 'half' },
      },
      dataset2028,
    );
    expect(findDay(days2028, '2028-09-17').isHalfDayVispera).toBe(false);
    expect(findDay(days2028, '2028-09-17').ptoCost).toBe(0);
  });

  it('resolves US remote overlay across observe-cl, highlight-overlaps, and observe-client modes', () => {
    // 2027-11-25 (Thu) is US Thanksgiving, normal workday in CL
    // 2027-05-21 (Fri) is CL Glorias Navales, normal workday in US
    const observeCl = resolveBaseCalendar(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        remotePack: 'us',
        remoteOverlayMode: 'observe-cl',
      },
      dataset2027,
      us2027,
    );
    const thxCl = findDay(observeCl, '2027-11-25');
    expect(thxCl.isFree).toBe(false);
    expect(thxCl.isRemoteHoliday).toBe(true);
    expect(thxCl.isRemoteBridgeHint).toBe(false);
    expect(findDay(observeCl, '2027-05-21').isFree).toBe(true);

    const highlight = resolveBaseCalendar(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        remotePack: 'us',
        remoteOverlayMode: 'highlight-overlaps',
      },
      dataset2027,
      us2027,
    );
    const thxHl = findDay(highlight, '2027-11-25');
    expect(thxHl.isFree).toBe(false);
    expect(thxHl.isRemoteHoliday).toBe(true);
    expect(thxHl.isRemoteBridgeHint).toBe(true);
    // 2027-10-11 is both CL holiday and US Columbus Day -> free in CL, not a working bridge hint
    expect(findDay(highlight, '2027-10-11').isRemoteBridgeHint).toBe(false);

    const observeClient = resolveBaseCalendar(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        remotePack: 'us',
        remoteOverlayMode: 'observe-client',
      },
      dataset2027,
      us2027,
    );
    const thxClient = findDay(observeClient, '2027-11-25');
    expect(thxClient.isFree).toBe(true);
    expect(thxClient.category).toBe('remote-off');
    expect(thxClient.ptoCost).toBe(0);

    const gloriasClient = findDay(observeClient, '2027-05-21');
    expect(gloriasClient.isFree).toBe(false);
    expect(gloriasClient.category).toBe('workday');
    expect(gloriasClient.holiday?.name).toBe('Día de las Glorias Navales');
  });

  it('enforces precedence between company-off, personal-pto, manualOverrides, and blackoutMonths', () => {
    const profile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      blackoutMonths: [3],
      lockedDates: [
        { date: '2027-03-10' as IsoDate, label: 'Cumpleaños', kind: 'company-off' as const },
        { date: '2027-03-10' as IsoDate, label: 'Duplicado', kind: 'personal-pto' as const },
        { date: '2027-03-11' as IsoDate, label: 'Trámite', kind: 'personal-pto' as const },
        { date: '2027-03-12' as IsoDate, label: 'Cancelado', kind: 'personal-pto' as const },
      ],
      manualOverrides: {
        '2027-03-12': 'off' as const, // explicit 'off' beats personal-pto
        '2027-03-15': 'on' as const, // overrides blackout month
        '2027-09-17': 'on' as const, // already statutory holiday -> costs 0, not lockedOn
      },
    };

    const days = resolveBaseCalendar(profile, dataset2027);

    // company-off beats personal-pto and blackout
    const mar10 = findDay(days, '2027-03-10');
    expect(mar10.isFree).toBe(true);
    expect(mar10.category).toBe('company-off');
    expect(mar10.isLockedOn).toBe(false);

    // personal-pto sets isLockedOn even during blackout
    const mar11 = findDay(days, '2027-03-11');
    expect(mar11.isFree).toBe(false);
    expect(mar11.isBlackout).toBe(true);
    expect(mar11.isLockedOn).toBe(true);

    // explicit manualOverrides 'off' beats personal-pto
    const mar12 = findDay(days, '2027-03-12');
    expect(mar12.isLockedOff).toBe(true);
    expect(mar12.isLockedOn).toBe(false);

    // manualOverrides 'on' overrides blackout
    const mar15 = findDay(days, '2027-03-15');
    expect(mar15.isBlackout).toBe(true);
    expect(mar15.isLockedOn).toBe(true);

    // manualOverrides 'on' on statutory holiday does not lock or cost PTO
    const sep17 = findDay(days, '2027-09-17');
    expect(sep17.isFree).toBe(true);
    expect(sep17.isLockedOn).toBe(false);
    expect(sep17.ptoCost).toBe(0);
  });
});
