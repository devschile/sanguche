import type {
  IsoDate,
  MaxxingSweetSpot,
  MaxxingWindowOption,
  ResolvedDay,
  VacacionesMaxxingSummary,
} from '@/types';
import { formatDateEsCL } from './calendar';

const MAX_MAXXING_OPTIONS = 5;
const MAX_MAXXING_SWEET_SPOTS = 5;
const MAX_OVERLAP_RATIO = 0.35;

function toUnits(cost: number): number {
  return Math.round(cost * 2);
}

interface RawMaxxingCandidate {
  startIdx: number;
  endIdx: number;
  totalDaysOff: number;
  costUnits: number;
  totalWindowPtoUnits: number;
  freeBoundaryCount: number;
  startsOnFreeDay: number;
  holidayCount: number;
  workdayCount: number;
}

interface PrecomputedCalendar {
  baseDays: readonly ResolvedDay[];
  isBarrier: Uint8Array;
  incCost: Uint8Array;
  dayPtoUnits: Uint8Array;
  isWorkday: Uint8Array;
  holidayId: Int16Array;
  distinctHolidayCount: number;
  lockedUnits: number;
  hasAnyWorkdays: boolean;
}

export interface MaxxingSolveInput {
  baseDays: readonly ResolvedDay[];
  lockedPto: ReadonlySet<number>;
  legalDays: number;
  adminDays: number;
  maxxingDays: number | null;
  maxxingWindowStart: IsoDate | null;
  maxxingAllowedMonths: readonly number[];
  enforceArt70: boolean;
  overBudget: boolean;
}

export interface MaxxingSolveOutput {
  summary: VacacionesMaxxingSummary;
  extraPtoIndices: number[];
  art70Indices: number[];
  warnings: string[];
}

function getActiveHolidayName(day: ResolvedDay): string | null {
  if (day.category === 'remote-off' && day.remoteHoliday !== null) {
    return day.remoteHoliday.name;
  }
  if (day.holiday !== null && day.category.startsWith('holiday-')) {
    return day.holiday.name;
  }
  return null;
}

function collectHolidayNames(
  days: readonly ResolvedDay[],
  startIdx: number,
  endIdx: number,
): string[] {
  const names = new Set<string>();
  for (let i = startIdx; i <= endIdx; i += 1) {
    const name = getActiveHolidayName(days[i]);
    if (name !== null) {
      names.add(name);
    }
  }
  return Array.from(names);
}

function precomputeCalendar(
  baseDays: readonly ResolvedDay[],
  lockedPto: ReadonlySet<number>,
  allowedMonths: ReadonlySet<number>,
): PrecomputedCalendar {
  const n = baseDays.length;
  const hasMonthFilter = allowedMonths.size > 0;
  const isBarrier = new Uint8Array(n);
  const incCost = new Uint8Array(n);
  const dayPtoUnits = new Uint8Array(n);
  const isWorkday = new Uint8Array(n);
  const holidayId = new Int16Array(n).fill(-1);
  const holidayNameToId = new Map<string, number>();

  let lockedUnits = 0;
  let hasAnyWorkdays = false;

  for (let i = 0; i < n; i += 1) {
    const day = baseDays[i];
    const isLocked = lockedPto.has(i);
    const holidayName = getActiveHolidayName(day);
    if (holidayName !== null) {
      let id = holidayNameToId.get(holidayName);
      if (id === undefined) {
        id = holidayNameToId.size;
        holidayNameToId.set(holidayName, id);
      }
      holidayId[i] = id;
    }

    const outsideAllowed = hasMonthFilter && !allowedMonths.has(day.month);

    if (!day.isFree) {
      hasAnyWorkdays = true;
      isWorkday[i] = 1;
      const units = toUnits(day.ptoCost);
      dayPtoUnits[i] = units;
      if (isLocked) {
        lockedUnits += units;
        if (outsideAllowed) {
          isBarrier[i] = 1;
        }
      } else if (day.isLockedOff || day.isBlackout || outsideAllowed) {
        isBarrier[i] = 1;
      } else {
        incCost[i] = units;
      }
    } else if (outsideAllowed) {
      isBarrier[i] = 1;
    }
  }

  return {
    baseDays,
    isBarrier,
    incCost,
    dayPtoUnits,
    isWorkday,
    holidayId,
    distinctHolidayCount: holidayNameToId.size,
    lockedUnits,
    hasAnyWorkdays,
  };
}

function compareMaxxingCandidates(a: RawMaxxingCandidate, b: RawMaxxingCandidate): number {
  if (b.totalDaysOff !== a.totalDaysOff) {
    return b.totalDaysOff - a.totalDaysOff;
  }
  if (a.costUnits !== b.costUnits) {
    return a.costUnits - b.costUnits;
  }
  if (b.freeBoundaryCount !== a.freeBoundaryCount) {
    return b.freeBoundaryCount - a.freeBoundaryCount;
  }
  if (b.holidayCount !== a.holidayCount) {
    return b.holidayCount - a.holidayCount;
  }
  if (b.startsOnFreeDay !== a.startsOnFreeDay) {
    return b.startsOnFreeDay - a.startsOnFreeDay;
  }
  return a.startIdx - b.startIdx;
}

/**
 * Exact O(N) two-pointer sliding-window scan that visits every left- and right-maximal
 * barrier-free contiguous window spending <= budgetUnits incremental half-day PTO units.
 */
function forEachMaximalWindow(
  pre: PrecomputedCalendar,
  budgetUnits: number,
  holidayCounts: Int16Array | null,
  onCandidate: (cand: RawMaxxingCandidate) => void,
): void {
  const { baseDays, isBarrier, incCost, dayPtoUnits, isWorkday, holidayId } = pre;
  const n = baseDays.length;
  if (holidayCounts !== null) {
    holidayCounts.fill(0);
  }

  let l = 0;
  let usedUnits = 0;
  let windowWorkdays = 0;
  let windowTotalPtoUnits = 0;
  let windowHolidays = 0;

  for (let r = 0; r < n; r += 1) {
    if (isBarrier[r] === 1) {
      if (holidayCounts !== null && windowHolidays > 0) {
        holidayCounts.fill(0);
      }
      l = r + 1;
      usedUnits = 0;
      windowWorkdays = 0;
      windowTotalPtoUnits = 0;
      windowHolidays = 0;
      continue;
    }

    usedUnits += incCost[r];
    if (isWorkday[r] === 1) {
      windowWorkdays += 1;
      windowTotalPtoUnits += dayPtoUnits[r];
    }
    const addHid = holidayId[r];
    if (addHid >= 0 && holidayCounts !== null) {
      if (holidayCounts[addHid] === 0) {
        windowHolidays += 1;
      }
      holidayCounts[addHid] += 1;
    }

    while (usedUnits > budgetUnits) {
      usedUnits -= incCost[l];
      if (isWorkday[l] === 1) {
        windowWorkdays -= 1;
        windowTotalPtoUnits -= dayPtoUnits[l];
      }
      const remHid = holidayId[l];
      if (remHid >= 0 && holidayCounts !== null) {
        holidayCounts[remHid] -= 1;
        if (holidayCounts[remHid] === 0) {
          windowHolidays -= 1;
        }
      }
      l += 1;
    }

    const isRightMaximal =
      r === n - 1 || isBarrier[r + 1] === 1 || usedUnits + incCost[r + 1] > budgetUnits;

    if (isRightMaximal && l <= r && windowWorkdays > 0) {
      const startsOnFreeDay = baseDays[l].isFree ? 1 : 0;
      const endsOnFreeDay = baseDays[r].isFree ? 1 : 0;
      onCandidate({
        startIdx: l,
        endIdx: r,
        totalDaysOff: r - l + 1,
        costUnits: usedUnits,
        totalWindowPtoUnits: windowTotalPtoUnits,
        freeBoundaryCount: startsOnFreeDay + endsOnFreeDay,
        startsOnFreeDay,
        holidayCount: windowHolidays,
        workdayCount: windowWorkdays,
      });
    }
  }
}

function countDistinctHolidays(
  holidayId: Int16Array,
  startIdx: number,
  endIdx: number,
  seen: Int16Array | null,
  stamp: number,
): number {
  if (seen === null) {
    return 0;
  }
  let count = 0;
  for (let i = startIdx; i <= endIdx; i += 1) {
    const hid = holidayId[i];
    if (hid >= 0 && seen[hid] !== stamp) {
      seen[hid] = stamp;
      count += 1;
    }
  }
  return count;
}

function scanBestWindow(
  pre: PrecomputedCalendar,
  budgetUnits: number,
  minWorkdays: number,
  holidaySeen: Int16Array | null,
  stampRef: { value: number },
): RawMaxxingCandidate | null {
  const { baseDays, isBarrier, incCost, dayPtoUnits, isWorkday, holidayId } = pre;
  const n = baseDays.length;

  let bestStart = -1;
  let bestEnd = -1;
  let bestDays = 0;
  let bestCost = 0;
  let bestTotalUnits = 0;
  let bestFb = -1;
  let bestHolidays = -1;
  let bestStartsFree = -1;
  let bestWorkdays = 0;

  let l = 0;
  let usedUnits = 0;
  let windowWorkdays = 0;
  let windowTotalPtoUnits = 0;

  for (let r = 0; r < n; r += 1) {
    if (isBarrier[r] === 1) {
      l = r + 1;
      usedUnits = 0;
      windowWorkdays = 0;
      windowTotalPtoUnits = 0;
      continue;
    }

    usedUnits += incCost[r];
    if (isWorkday[r] === 1) {
      windowWorkdays += 1;
      windowTotalPtoUnits += dayPtoUnits[r];
    }

    while (usedUnits > budgetUnits) {
      usedUnits -= incCost[l];
      if (isWorkday[l] === 1) {
        windowWorkdays -= 1;
        windowTotalPtoUnits -= dayPtoUnits[l];
      }
      l += 1;
    }

    const isRightMaximal =
      r === n - 1 || isBarrier[r + 1] === 1 || usedUnits + incCost[r + 1] > budgetUnits;

    if (!isRightMaximal || l > r || windowWorkdays < minWorkdays) {
      continue;
    }

    const span = r - l + 1;
    if (span < bestDays) {
      continue;
    }

    const startsFree = baseDays[l].isFree ? 1 : 0;
    const fb = startsFree + (baseDays[r].isFree ? 1 : 0);

    let better = false;
    let candHolidays = -1;

    if (span > bestDays) {
      better = true;
    } else if (usedUnits !== bestCost) {
      better = usedUnits < bestCost;
    } else if (fb !== bestFb) {
      better = fb > bestFb;
    } else {
      if (bestHolidays < 0) {
        stampRef.value += 1;
        bestHolidays = countDistinctHolidays(
          holidayId,
          bestStart,
          bestEnd,
          holidaySeen,
          stampRef.value,
        );
      }
      stampRef.value += 1;
      candHolidays = countDistinctHolidays(holidayId, l, r, holidaySeen, stampRef.value);
      if (candHolidays !== bestHolidays) {
        better = candHolidays > bestHolidays;
      } else if (startsFree !== bestStartsFree) {
        better = startsFree > bestStartsFree;
      } else {
        better = l < bestStart;
      }
    }

    if (better) {
      bestStart = l;
      bestEnd = r;
      bestDays = span;
      bestCost = usedUnits;
      bestTotalUnits = windowTotalPtoUnits;
      bestFb = fb;
      bestHolidays = candHolidays;
      bestStartsFree = startsFree;
      bestWorkdays = windowWorkdays;
    }
  }

  if (bestStart < 0) {
    return null;
  }

  return {
    startIdx: bestStart,
    endIdx: bestEnd,
    totalDaysOff: bestDays,
    costUnits: bestCost,
    totalWindowPtoUnits: bestTotalUnits,
    freeBoundaryCount: bestFb,
    startsOnFreeDay: bestStartsFree,
    holidayCount: bestHolidays,
    workdayCount: bestWorkdays,
  };
}

function findBestWindow(
  pre: PrecomputedCalendar,
  budgetUnits: number,
  requireArt70: boolean,
  holidaySeen: Int16Array | null,
  stampRef: { value: number },
): RawMaxxingCandidate | null {
  if (requireArt70) {
    const art70Best = scanBestWindow(pre, budgetUnits, 10, holidaySeen, stampRef);
    if (art70Best !== null) {
      return art70Best;
    }
  }
  return scanBestWindow(pre, budgetUnits, 1, holidaySeen, stampRef);
}

function buildWindowTitle(holidayNames: readonly string[], startDate: IsoDate): string {
  if (holidayNames.length === 0) {
    return `Racha ${formatDateEsCL(startDate, { shortMonth: true })}`;
  }
  if (holidayNames.length === 1) {
    return holidayNames[0];
  }
  const extraCount = holidayNames.length - 1;
  return `${holidayNames[0]} + ${extraCount} ${extraCount === 1 ? 'feriado' : 'feriados'}`;
}

function materializeWindowOption(
  baseDays: readonly ResolvedDay[],
  cand: RawMaxxingCandidate,
  isSelected: boolean,
): MaxxingWindowOption {
  const startDate = baseDays[cand.startIdx].date;
  const endDate = baseDays[cand.endIdx].date;
  const ptoDates: IsoDate[] = [];
  for (let i = cand.startIdx; i <= cand.endIdx; i += 1) {
    if (!baseDays[i].isFree) {
      ptoDates.push(baseDays[i].date);
    }
  }
  const ptoCost = cand.totalWindowPtoUnits / 2;
  const bonusFreeDays = (toUnits(cand.totalDaysOff) - cand.totalWindowPtoUnits) / 2;
  const multiplier = Number((cand.totalDaysOff / ptoCost).toFixed(2));
  const holidayNames = collectHolidayNames(baseDays, cand.startIdx, cand.endIdx);
  const returnToWorkDate: IsoDate | null =
    cand.endIdx + 1 < baseDays.length ? baseDays[cand.endIdx + 1].date : null;

  return {
    id: `maxxing-${startDate}-${endDate}`,
    title: buildWindowTitle(holidayNames, startDate),
    startDate,
    endDate,
    ptoDates,
    ptoCost,
    totalDaysOff: cand.totalDaysOff,
    bonusFreeDays,
    multiplier,
    holidayNames,
    returnToWorkDate,
    isSelected,
  };
}

export function solveVacacionesMaxxing(input: MaxxingSolveInput): MaxxingSolveOutput {
  const {
    baseDays,
    lockedPto,
    legalDays,
    adminDays,
    maxxingDays,
    maxxingWindowStart,
    maxxingAllowedMonths,
    enforceArt70,
    overBudget,
  } = input;

  const fullBudgetDays = legalDays + adminDays;
  const totalBudgetUnits = toUnits(fullBudgetDays);
  const effectiveTargetDays =
    fullBudgetDays === 0
      ? 0
      : maxxingDays === null
        ? fullBudgetDays
        : Math.min(fullBudgetDays, maxxingDays);
  const usingFullBudget = maxxingDays === null || effectiveTargetDays >= fullBudgetDays;
  const effectiveBudgetUnits = toUnits(effectiveTargetDays);

  const allowedMonths = new Set(maxxingAllowedMonths);
  const pre = precomputeCalendar(baseDays, lockedPto, allowedMonths);
  const warnings: string[] = [];

  let requireArt70 = false;
  if (enforceArt70 && pre.hasAnyWorkdays) {
    if (legalDays < 10) {
      warnings.push(
        'El Art. 70 del Código del Trabajo exige un bloque continuo de al menos 10 días hábiles de feriado legal, pero tu saldo legal actual es menor a 10 días.',
      );
    } else if (maxxingDays !== null && effectiveTargetDays < 10) {
      warnings.push(
        `Vacaciones maxxing está configurado en ${effectiveTargetDays} ${effectiveTargetDays === 1 ? 'día' : 'días'}, por lo que no alcanza el bloque continuo de 10 días hábiles del Art. 70.`,
      );
    } else if (!overBudget) {
      requireArt70 = true;
    }
  }

  if (!pre.hasAnyWorkdays || fullBudgetDays === 0 || overBudget) {
    return {
      summary: {
        fullBudgetDays,
        effectiveTargetDays,
        usingFullBudget,
        selectedWindow: null,
        options: [],
        sweetSpots: [],
      },
      extraPtoIndices: [],
      art70Indices: [],
      warnings,
    };
  }

  if (allowedMonths.size > 0) {
    const anyAllowed = baseDays.some((day) => day.month >= 1 && allowedMonths.has(day.month));
    if (!anyAllowed) {
      warnings.push(
        'Los meses permitidos no existen en el calendario. Marca al menos un mes válido para calcular tu racha.',
      );
      return {
        summary: {
          fullBudgetDays,
          effectiveTargetDays,
          usingFullBudget,
          selectedWindow: null,
          options: [],
          sweetSpots: [],
        },
        extraPtoIndices: [],
        art70Indices: [],
        warnings,
      };
    }
  }

  if (pre.lockedUnits > effectiveBudgetUnits) {
    warnings.push(
      `Tus días fijados manualmente (${pre.lockedUnits / 2}) superan el límite de ${effectiveTargetDays} días de Vacaciones maxxing.`,
    );
  }

  const budgetUnits = Math.max(0, effectiveBudgetUnits - pre.lockedUnits);
  const holidayCounts =
    pre.distinctHolidayCount > 0 ? new Int16Array(pre.distinctHolidayCount) : null;
  const allCandidates: RawMaxxingCandidate[] = [];
  forEachMaximalWindow(pre, budgetUnits, holidayCounts, (cand) => {
    allCandidates.push(cand);
  });

  let eligible = allCandidates;
  let art70SatisfiedByWindow = false;
  if (requireArt70) {
    const art70Candidates = allCandidates.filter((c) => c.workdayCount >= 10);
    if (art70Candidates.length > 0) {
      eligible = art70Candidates;
      art70SatisfiedByWindow = true;
    } else {
      warnings.push(
        'No fue posible ubicar un bloque continuo de 10 días hábiles para el Art. 70 con tus meses bloqueados, días fijados y saldo actual.',
      );
    }
  }

  eligible.sort(compareMaxxingCandidates);

  const picked: RawMaxxingCandidate[] = [];
  for (const cand of eligible) {
    if (picked.length >= MAX_MAXXING_OPTIONS) {
      break;
    }
    const overlapsExisting = picked.some((existing) => {
      const overlapStart = Math.max(cand.startIdx, existing.startIdx);
      const overlapEnd = Math.min(cand.endIdx, existing.endIdx);
      if (overlapStart > overlapEnd) {
        return false;
      }
      const overlapDays = overlapEnd - overlapStart + 1;
      const minLen = Math.min(cand.totalDaysOff, existing.totalDaysOff);
      return overlapDays / minLen > MAX_OVERLAP_RATIO;
    });
    if (!overlapsExisting) {
      picked.push(cand);
    }
  }

  const explicitMatch =
    maxxingWindowStart !== null
      ? eligible.find((cand) => baseDays[cand.startIdx].date === maxxingWindowStart)
      : undefined;
  const selectedRaw = explicitMatch ?? picked[0] ?? null;

  if (selectedRaw === null && allowedMonths.size > 0) {
    warnings.push(
      'Ninguna racha cabe en los meses permitidos. Amplía los meses seleccionados o quita el filtro.',
    );
  }

  if (selectedRaw !== null && !picked.some((p) => p.startIdx === selectedRaw.startIdx)) {
    picked.push(selectedRaw);
  }

  const options = picked.map((cand) =>
    materializeWindowOption(
      baseDays,
      cand,
      selectedRaw !== null && cand.startIdx === selectedRaw.startIdx,
    ),
  );
  const selectedWindow = options.find((opt) => opt.isSelected) ?? null;

  const extraPtoIndices: number[] = [];
  const art70Indices: number[] = [];
  if (selectedRaw !== null) {
    for (let i = selectedRaw.startIdx; i <= selectedRaw.endIdx; i += 1) {
      if (!baseDays[i].isFree) {
        if (!lockedPto.has(i)) {
          extraPtoIndices.push(i);
        }
        if (art70SatisfiedByWindow && art70Indices.length < 10) {
          art70Indices.push(i);
        }
      }
    }
  }

  // Pareto bonus-day sweet spots for "fewer days than the full amount" (1 <= k < fullBudgetDays)
  const sweetSpots: MaxxingSweetSpot[] = [];
  if (holidayCounts !== null) {
    holidayCounts.fill(0);
  }
  const stampRef = { value: 0 };
  let maxBonusUnits = 0;
  for (let k = 1; k < fullBudgetDays; k += 1) {
    const kUnits = toUnits(k);
    if (pre.lockedUnits > 0 && kUnits <= pre.lockedUnits) {
      continue;
    }
    const kBudgetUnits = kUnits - pre.lockedUnits;
    const requireKArt70 = enforceArt70 && legalDays >= 10 && k >= 10;
    const best = findBestWindow(pre, kBudgetUnits, requireKArt70, holidayCounts, stampRef);
    if (best === null) {
      continue;
    }
    const bonusUnits = toUnits(best.totalDaysOff) - best.totalWindowPtoUnits;
    if (bonusUnits > maxBonusUnits) {
      maxBonusUnits = bonusUnits;
      const ptoCost = best.totalWindowPtoUnits / 2;
      const savedDays = Math.max(0, (totalBudgetUnits - best.totalWindowPtoUnits) / 2);
      sweetSpots.push({
        requestedDays: k,
        ptoCost,
        totalDaysOff: best.totalDaysOff,
        bonusFreeDays: bonusUnits / 2,
        savedDays,
        multiplier: Number((best.totalDaysOff / ptoCost).toFixed(2)),
        startDate: baseDays[best.startIdx].date,
        endDate: baseDays[best.endIdx].date,
        holidayNames: collectHolidayNames(baseDays, best.startIdx, best.endIdx),
        isActive: maxxingDays !== null && effectiveTargetDays === k,
      });
    }
  }

  sweetSpots.sort((a, b) => b.requestedDays - a.requestedDays);

  return {
    summary: {
      fullBudgetDays,
      effectiveTargetDays,
      usingFullBudget,
      selectedWindow,
      options,
      sweetSpots: sweetSpots.slice(0, MAX_MAXXING_SWEET_SPOTS),
    },
    extraPtoIndices,
    art70Indices,
    warnings,
  };
}
