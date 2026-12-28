import type {
  DayCategory,
  HolidayDataset,
  HolidayRecord,
  IsoDate,
  IsoWeekday,
  LockedDateEntry,
  PlannerProfile,
  RemoteHolidayRecord,
  RemoteOverlayDataset,
  ResolvedDay,
  VisperaMode,
} from '@/types';
import { diffDays, formatIsoDate, getIsoWeekday, getYearDays } from './calendar';

function isHolidayActiveForProfile(holiday: HolidayRecord, profile: PlannerProfile): boolean {
  if (holiday.scope === 'national') {
    return true;
  }
  if (holiday.scope === 'regional') {
    return holiday.regions.includes(profile.region);
  }
  if (holiday.scope === 'sector' && holiday.sector === 'bancario') {
    return profile.includeBankHoliday;
  }
  return false;
}

function holidayCategory(holiday: HolidayRecord): DayCategory {
  if (holiday.irrenunciable) {
    return 'holiday-irrenunciable';
  }
  if (holiday.scope === 'regional') {
    return 'holiday-regional';
  }
  if (holiday.scope === 'sector') {
    return 'holiday-bank';
  }
  return 'holiday-national';
}

export function resolveBaseCalendar(
  profile: PlannerProfile,
  holidayDataset: HolidayDataset,
  remoteOverlay: RemoteOverlayDataset | null = null,
): ResolvedDay[] {
  const activeHolidaysByDate = new Map<IsoDate, HolidayRecord>();
  for (const holiday of holidayDataset.holidays) {
    if (isHolidayActiveForProfile(holiday, profile)) {
      activeHolidaysByDate.set(holiday.date, holiday);
    }
  }

  const remoteHolidaysByDate = new Map<IsoDate, RemoteHolidayRecord>();
  if (profile.remotePack !== 'none' && remoteOverlay !== null) {
    for (const remoteHoliday of remoteOverlay.holidays) {
      remoteHolidaysByDate.set(remoteHoliday.date, remoteHoliday);
    }
  }

  const lockedByDate = new Map<IsoDate, LockedDateEntry>();
  for (const entry of profile.lockedDates) {
    const existing = lockedByDate.get(entry.date);
    // company-off takes precedence over personal-pto on the same date (level 3 > level 5)
    if (!existing || (existing.kind !== 'company-off' && entry.kind === 'company-off')) {
      lockedByDate.set(entry.date, entry);
    }
  }

  const blackoutSet = new Set<number>(profile.blackoutMonths);
  const observeClient =
    profile.remotePack !== 'none' && profile.remoteOverlayMode === 'observe-client';
  const highlightOverlaps =
    profile.remotePack !== 'none' && profile.remoteOverlayMode === 'highlight-overlaps';

  const yearDates = getYearDays(profile.year);
  const startWeekday = getIsoWeekday(yearDates[0]);
  const sep17Date = formatIsoDate(profile.year, 9, 17);
  const dec24Date = formatIsoDate(profile.year, 12, 24);
  const dec31Date = formatIsoDate(profile.year, 12, 31);

  const schedule = profile.schedule;
  const shiftCycle = schedule.kind === 'shift' ? schedule.onDays + schedule.offDays : 0;
  const shiftStartDelta =
    schedule.kind === 'shift' ? diffDays(schedule.anchorDate, yearDates[0]) : 0;

  return yearDates.map((date, idx) => {
    const month = Number(date.slice(5, 7));
    const day = Number(date.slice(8, 10));
    const weekday = (((startWeekday - 1 + idx) % 7) + 1) as IsoWeekday;
    const workdayBase =
      schedule.kind === 'weekly'
        ? schedule.workdays.includes(weekday)
        : (((shiftStartDelta + idx) % shiftCycle) + shiftCycle) % shiftCycle < schedule.onDays;
    const holiday = activeHolidaysByDate.get(date) ?? null;
    const remoteHoliday = remoteHolidaysByDate.get(date) ?? null;
    const lockedEntry = lockedByDate.get(date) ?? null;
    const visperaMode: VisperaMode | null =
      date === sep17Date
        ? profile.visperas.sep17
        : date === dec24Date
          ? profile.visperas.dec24
          : date === dec31Date
            ? profile.visperas.dec31
            : null;
    const isBlackout = blackoutSet.has(month);

    let category: DayCategory = workdayBase ? 'workday' : 'rest';
    let isFree = !workdayBase;

    // Level 2: Active statutory holiday / remote client-off day
    if (observeClient) {
      if (remoteHoliday !== null) {
        category = 'remote-off';
        isFree = true;
      }
    } else if (holiday !== null) {
      category = holidayCategory(holiday);
      isFree = true;
    }

    // Level 3: Company-gifted free day (company-off or vispera === 'off')
    if (!isFree && (lockedEntry?.kind === 'company-off' || visperaMode === 'off')) {
      category = 'company-off';
      isFree = true;
    }

    // Level 4: Half-day vispera on a still-working day
    const isHalfDayVispera = !isFree && visperaMode === 'half';
    const ptoCost: 0 | 0.5 | 1 = isFree ? 0 : isHalfDayVispera ? 0.5 : 1;

    // Level 5 & 6: User-forced PTO & manual exclusions (explicit 'off' beats personal-pto)
    const manualOverride = profile.manualOverrides[date];
    const isLockedOff = !isFree && manualOverride === 'off';
    const isLockedOn =
      !isFree && !isLockedOff && (manualOverride === 'on' || lockedEntry?.kind === 'personal-pto');

    const isRemoteHoliday = remoteHoliday !== null;
    const isRemoteBridgeHint = highlightOverlaps && isRemoteHoliday && !isFree;

    return {
      date,
      month,
      day,
      weekday,
      category,
      isWorkdayBase: workdayBase,
      isFree,
      isPto: false,
      ptoSource: null,
      ptoCost,
      isHalfDayVispera,
      isLockedOn,
      isLockedOff,
      isBlackout,
      isRemoteHoliday,
      isRemoteBridgeHint,
      holiday,
      remoteHoliday,
      lockedEntry,
    };
  });
}
