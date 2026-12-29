import type {
  HolidayDataset,
  IsoDate,
  PlanResult,
  PlannerProfile,
  PtoSource,
  RemoteOverlayDataset,
  ResolvedDay,
  SandwichOpportunity,
} from '@/types';
import { formatDateEsCL } from './calendar';
import { formatNumberEs } from './format';
import { computePlanKpis, extractBreakBlocks } from './kpis';
import { solveVacacionesMaxxing } from './maxxing';
import { resolveBaseCalendar } from './schedule';

function toUnits(cost: number): number {
  return Math.round(cost * 2);
}

interface CandidateOpportunity {
  startIdx: number;
  endIdx: number;
  ptoIndices: number[];
  costUnits: number;
  totalDaysOff: number;
  multiplier: number;
  holidayNames: string[];
  isTrueBridge: boolean;
  hasSpecialFreeDay: boolean;
  isBlockedByBlackout: boolean;
}

function collectHolidayNames(
  days: readonly ResolvedDay[],
  startIdx: number,
  endIdx: number,
): string[] {
  const names = new Set<string>();
  for (let i = startIdx; i <= endIdx; i += 1) {
    const day = days[i];
    if (day.category === 'remote-off' && day.remoteHoliday !== null) {
      names.add(day.remoteHoliday.name);
    } else if (day.holiday !== null && day.category.startsWith('holiday-')) {
      names.add(day.holiday.name);
    }
  }
  return Array.from(names);
}

function hasSpecialAnchor(days: readonly ResolvedDay[], startIdx: number, endIdx: number): boolean {
  for (let i = startIdx; i <= endIdx; i += 1) {
    const day = days[i];
    if (
      day.category.startsWith('holiday-') ||
      day.category === 'remote-off' ||
      day.category === 'company-off' ||
      day.isRemoteBridgeHint
    ) {
      return true;
    }
  }
  return false;
}

function expandToMaximalFreeBounds(
  isFreeMask: readonly boolean[],
  startIdx: number,
  endIdx: number,
): [number, number] {
  let left = startIdx;
  while (left > 0 && isFreeMask[left - 1]) {
    left -= 1;
  }
  let right = endIdx;
  while (right < isFreeMask.length - 1 && isFreeMask[right + 1]) {
    right += 1;
  }
  return [left, right];
}

function findArt70Window(
  baseDays: readonly ResolvedDay[],
  lockedUnits: number,
  legalBudgetUnits: number,
  totalBudgetUnits: number,
): number[] | null {
  const workIndices: number[] = [];
  for (let i = 0; i < baseDays.length; i += 1) {
    if (!baseDays[i].isFree) {
      workIndices.push(i);
    }
  }

  if (workIndices.length < 10) {
    return null;
  }

  const offOrLocked = baseDays.map((d) => d.isFree || d.isLockedOn);

  let bestWindow: number[] | null = null;
  let bestAlreadyLocked = -1;
  let bestCalendarSpan = -1;
  let bestExtraUnits = Number.POSITIVE_INFINITY;
  let bestStartIdx = Number.POSITIVE_INFINITY;

  for (let s = 0; s <= workIndices.length - 10; s += 1) {
    let eligible = true;
    let windowUnits = 0;
    let extraUnits = 0;

    for (let k = 0; k < 10; k += 1) {
      const idx = workIndices[s + k];
      const day = baseDays[idx];
      if (!day.isLockedOn && (day.isLockedOff || day.isBlackout)) {
        eligible = false;
        break;
      }
      const units = toUnits(day.ptoCost);
      windowUnits += units;
      if (!day.isLockedOn) {
        extraUnits += units;
      }
    }

    if (!eligible) {
      continue;
    }
    if (windowUnits > legalBudgetUnits) {
      continue;
    }
    if (lockedUnits + extraUnits > totalBudgetUnits) {
      continue;
    }

    const firstWorkIdx = workIndices[s];
    const lastWorkIdx = workIndices[s + 9];
    const [left, right] = expandToMaximalFreeBounds(offOrLocked, firstWorkIdx, lastWorkIdx);
    const calendarSpan = right - left + 1;
    const alreadyLocked = extraUnits === 0 ? 1 : 0;

    const isBetter =
      alreadyLocked > bestAlreadyLocked ||
      (alreadyLocked === bestAlreadyLocked &&
        (calendarSpan > bestCalendarSpan ||
          (calendarSpan === bestCalendarSpan &&
            (extraUnits < bestExtraUnits ||
              (extraUnits === bestExtraUnits && left < bestStartIdx)))));

    if (isBetter) {
      bestAlreadyLocked = alreadyLocked;
      bestCalendarSpan = calendarSpan;
      bestExtraUnits = extraUnits;
      bestStartIdx = left;
      bestWindow = workIndices.slice(s, s + 10);
    }
  }

  return bestWindow;
}

// Exact 43-bit IEEE-754 integer packing (< 2^53) for single-comparison DP tie-breaking:
// [days: 9b (0..511)] [maxLen: 9b (0..511)] [invDateSum: 16b (0..65535)] [curLen: 9b (0..511)]
const SCORE_DATE_SHIFT = 512;
const SCORE_MAX_SHIFT = 33_554_432;
const SCORE_DAYS_SHIFT = 17_179_869_184;
const MAX_DATE_SUM = 65_535;
const INITIAL_SCORE = MAX_DATE_SUM * SCORE_DATE_SHIFT;

/**
 * Exact O(N * B) 4-state dynamic programming solver maximizing total consecutive calendar days
 * inside planned breaks (length >= 3 for new breaks; any length for pre-selected PTO breaks),
 * with deterministic tie-breaking: fewer half-day PTO units -> larger longest break -> earlier dates.
 */
function solveMaxMultiplierDp(
  baseDays: readonly ResolvedDay[],
  preSelectedPto: ReadonlySet<number>,
  remainingUnits: number,
): number[] {
  const n = baseDays.length;
  const hasHalfDay = baseDays.some((d) => !d.isFree && d.isHalfDayVispera);
  const scaleDiv = hasHalfDay ? 1 : 2;
  const maxU = Math.floor(remainingUnits / scaleDiv);
  if (n === 0 || maxU <= 0) {
    return [];
  }

  const leadingFree = new Int16Array(n);
  for (let i = 1; i < n; i += 1) {
    if (baseDays[i - 1].isFree && !preSelectedPto.has(i - 1)) {
      leadingFree[i] = leadingFree[i - 1] + 1;
    }
  }

  const cols = maxU + 1;
  const layerStride = cols * 4;
  const totalStates = (n + 1) * layerStride;

  let curScore = new Float64Array(layerStride).fill(-1);
  let curMaxLen = new Int16Array(layerStride);
  let curCurLen = new Int16Array(layerStride);

  let nextScore = new Float64Array(layerStride).fill(-1);
  let nextMaxLen = new Int16Array(layerStride);
  let nextCurLen = new Int16Array(layerStride);

  const parentPacked = new Int16Array(totalStates).fill(-1);
  const tookPto = new Uint8Array(totalStates);

  curScore[0] = INITIAL_SCORE;

  let reachableMaxU = 0;

  for (let i = 0; i < n; i += 1) {
    const day = baseDays[i];
    const isPre = preSelectedPto.has(i);
    const isBaseFree = day.isFree;
    const isBlk = !isBaseFree && !isPre && (day.isLockedOff || day.isBlackout);
    const cost = !isBaseFree && !isPre && !isBlk ? toUnits(day.ptoCost) / scaleDiv : 0;
    const leadFree = leadingFree[i];

    const nextLayerOffset = (i + 1) * layerStride;
    const uLimit = reachableMaxU;
    const nextReachableMaxU =
      cost > 0 && reachableMaxU < maxU ? Math.min(maxU, reachableMaxU + cost) : reachableMaxU;

    nextScore.fill(-1, 0, (nextReachableMaxU + 1) * 4);

    if (isBaseFree) {
      for (let u = 0; u <= uLimit; u += 1) {
        const uBase = u * 4;
        const flatBase = nextLayerOffset + uBase;

        // s = 0 -> nextS = 0
        const sc0 = curScore[uBase];
        if (sc0 >= 0) {
          nextScore[uBase] = sc0;
          nextMaxLen[uBase] = curMaxLen[uBase];
          nextCurLen[uBase] = 0;
          parentPacked[flatBase] = uBase;
        }

        // s = 1 -> nextS = 2
        const idx1 = uBase + 1;
        const sc1 = curScore[idx1];
        if (sc1 >= 0) {
          const dst2 = uBase + 2;
          nextScore[dst2] = sc1 + 1;
          nextMaxLen[dst2] = curMaxLen[idx1];
          nextCurLen[dst2] = 2;
          parentPacked[flatBase + 2] = idx1;
        }

        // s = 2 -> nextS = 3
        const idx2 = uBase + 2;
        const sc2 = curScore[idx2];
        const dst3 = uBase + 3;
        if (sc2 >= 0) {
          const ml2 = curMaxLen[idx2];
          const nm2 = ml2 > 3 ? ml2 : 3;
          nextScore[dst3] = sc2 + 3 * SCORE_DAYS_SHIFT + (nm2 - ml2) * SCORE_MAX_SHIFT + 1;
          nextMaxLen[dst3] = nm2;
          nextCurLen[dst3] = 3;
          parentPacked[flatBase + 3] = idx2;
        }

        // s = 3 -> nextS = 3
        const idx3 = uBase + 3;
        const sc3 = curScore[idx3];
        if (sc3 >= 0) {
          const ml3 = curMaxLen[idx3];
          const nl3 = curCurLen[idx3] + 1;
          const nm3 = nl3 > ml3 ? nl3 : ml3;
          const cand3 = sc3 + SCORE_DAYS_SHIFT + (nm3 - ml3) * SCORE_MAX_SHIFT + 1;
          if (cand3 > nextScore[dst3]) {
            nextScore[dst3] = cand3;
            nextMaxLen[dst3] = nm3;
            nextCurLen[dst3] = nl3;
            parentPacked[flatBase + 3] = idx3;
          }
        }
      }
    } else if (isPre) {
      const nl0 = leadFree + 1;
      for (let u = 0; u <= uLimit; u += 1) {
        const uBase = u * 4;
        const dst3 = uBase + 3;
        const flat3 = nextLayerOffset + dst3;

        // s = 0 -> nextS = 3
        const sc0 = curScore[uBase];
        if (sc0 >= 0) {
          const ml0 = curMaxLen[uBase];
          const nm0 = nl0 > ml0 ? nl0 : ml0;
          nextScore[dst3] = sc0 + nl0 * SCORE_DAYS_SHIFT + (nm0 - ml0) * SCORE_MAX_SHIFT + nl0;
          nextMaxLen[dst3] = nm0;
          nextCurLen[dst3] = nl0;
          parentPacked[flat3] = uBase;
        }

        // s = 1 -> nextS = 3
        const idx1 = uBase + 1;
        const sc1 = curScore[idx1];
        if (sc1 >= 0) {
          const ml1 = curMaxLen[idx1];
          const nm1 = ml1 > 2 ? ml1 : 2;
          const cand1 = sc1 + 2 * SCORE_DAYS_SHIFT + (nm1 - ml1) * SCORE_MAX_SHIFT + 1;
          if (cand1 > nextScore[dst3]) {
            nextScore[dst3] = cand1;
            nextMaxLen[dst3] = nm1;
            nextCurLen[dst3] = 2;
            parentPacked[flat3] = idx1;
          }
        }

        // s = 2 -> nextS = 3
        const idx2 = uBase + 2;
        const sc2 = curScore[idx2];
        if (sc2 >= 0) {
          const ml2 = curMaxLen[idx2];
          const nm2 = ml2 > 3 ? ml2 : 3;
          const cand2 = sc2 + 3 * SCORE_DAYS_SHIFT + (nm2 - ml2) * SCORE_MAX_SHIFT + 1;
          if (cand2 > nextScore[dst3]) {
            nextScore[dst3] = cand2;
            nextMaxLen[dst3] = nm2;
            nextCurLen[dst3] = 3;
            parentPacked[flat3] = idx2;
          }
        }

        // s = 3 -> nextS = 3
        const idx3 = uBase + 3;
        const sc3 = curScore[idx3];
        if (sc3 >= 0) {
          const ml3 = curMaxLen[idx3];
          const nl3 = curCurLen[idx3] + 1;
          const nm3 = nl3 > ml3 ? nl3 : ml3;
          const cand3 = sc3 + SCORE_DAYS_SHIFT + (nm3 - ml3) * SCORE_MAX_SHIFT + 1;
          if (cand3 > nextScore[dst3]) {
            nextScore[dst3] = cand3;
            nextMaxLen[dst3] = nm3;
            nextCurLen[dst3] = nl3;
            parentPacked[flat3] = idx3;
          }
        }
      }
    } else if (isBlk) {
      for (let u = 0; u <= uLimit; u += 1) {
        const uBase = u * 4;
        let bestSc = curScore[uBase];
        let bestPrev = uBase;

        const sc1 = curScore[uBase + 1];
        if (sc1 >= 0) {
          const c1 = sc1 - curCurLen[uBase + 1];
          if (c1 > bestSc) {
            bestSc = c1;
            bestPrev = uBase + 1;
          }
        }
        const sc2 = curScore[uBase + 2];
        if (sc2 >= 0) {
          const c2 = sc2 - curCurLen[uBase + 2];
          if (c2 > bestSc) {
            bestSc = c2;
            bestPrev = uBase + 2;
          }
        }
        const sc3 = curScore[uBase + 3];
        if (sc3 >= 0) {
          const c3 = sc3 - curCurLen[uBase + 3];
          if (c3 > bestSc) {
            bestSc = c3;
            bestPrev = uBase + 3;
          }
        }

        if (bestSc >= 0) {
          nextScore[uBase] = bestSc;
          nextMaxLen[uBase] = curMaxLen[bestPrev];
          nextCurLen[uBase] = 0;
          parentPacked[nextLayerOffset + uBase] = bestPrev;
        }
      }
    } else {
      // Eligible working day
      const datePenalty = (i + 1) * SCORE_DATE_SHIFT;
      const nl0 = leadFree + 1;
      const s0Target = nl0 >= 3 ? 3 : nl0;

      for (let u = 0; u <= uLimit; u += 1) {
        const uBase = u * 4;
        const sc0 = curScore[uBase];
        const sc1 = curScore[uBase + 1];
        const sc2 = curScore[uBase + 2];
        const sc3 = curScore[uBase + 3];

        // Option A: leave day working -> (u, nextS = 0)
        let bestSc = sc0;
        let bestPrev = uBase;
        if (sc1 >= 0) {
          const c1 = sc1 - curCurLen[uBase + 1];
          if (c1 > bestSc) {
            bestSc = c1;
            bestPrev = uBase + 1;
          }
        }
        if (sc2 >= 0) {
          const c2 = sc2 - curCurLen[uBase + 2];
          if (c2 > bestSc) {
            bestSc = c2;
            bestPrev = uBase + 2;
          }
        }
        if (sc3 >= 0) {
          const c3 = sc3 - curCurLen[uBase + 3];
          if (c3 > bestSc) {
            bestSc = c3;
            bestPrev = uBase + 3;
          }
        }
        if (bestSc >= 0) {
          nextScore[uBase] = bestSc;
          nextMaxLen[uBase] = curMaxLen[bestPrev];
          nextCurLen[uBase] = 0;
          parentPacked[nextLayerOffset + uBase] = bestPrev;
        }

        // Option B: take day as PTO -> (u + cost, nextS in {1, 2, 3})
        const nextU = u + cost;
        if (nextU <= maxU) {
          const nextUBase = nextU * 4;
          const flatNextBase = nextLayerOffset + nextUBase;

          if (sc0 >= 0) {
            const dst = nextUBase + s0Target;
            let cand0: number;
            let nm0 = curMaxLen[uBase];
            if (nl0 >= 3) {
              if (nl0 > nm0) {
                nm0 = nl0;
              }
              cand0 =
                sc0 +
                nl0 * SCORE_DAYS_SHIFT +
                (nm0 - curMaxLen[uBase]) * SCORE_MAX_SHIFT -
                datePenalty +
                nl0;
            } else {
              cand0 = sc0 - datePenalty + nl0;
            }
            if (cand0 > nextScore[dst]) {
              nextScore[dst] = cand0;
              nextMaxLen[dst] = nm0;
              nextCurLen[dst] = nl0;
              const flatDst = flatNextBase + s0Target;
              parentPacked[flatDst] = uBase;
              tookPto[flatDst] = 1;
            }
          }

          if (sc1 >= 0) {
            const dst2 = nextUBase + 2;
            const cand1 = sc1 - datePenalty + 1;
            if (cand1 > nextScore[dst2]) {
              nextScore[dst2] = cand1;
              nextMaxLen[dst2] = curMaxLen[uBase + 1];
              nextCurLen[dst2] = 2;
              const flat2 = flatNextBase + 2;
              parentPacked[flat2] = uBase + 1;
              tookPto[flat2] = 1;
            }
          }

          if (sc2 >= 0) {
            const dst3 = nextUBase + 3;
            const ml2 = curMaxLen[uBase + 2];
            const nm2 = ml2 > 3 ? ml2 : 3;
            const cand2 =
              sc2 + 3 * SCORE_DAYS_SHIFT + (nm2 - ml2) * SCORE_MAX_SHIFT - datePenalty + 1;
            if (cand2 > nextScore[dst3]) {
              nextScore[dst3] = cand2;
              nextMaxLen[dst3] = nm2;
              nextCurLen[dst3] = 3;
              const flat3 = flatNextBase + 3;
              parentPacked[flat3] = uBase + 2;
              tookPto[flat3] = 1;
            }
          }

          if (sc3 >= 0) {
            const dst3 = nextUBase + 3;
            const ml3 = curMaxLen[uBase + 3];
            const nl3 = curCurLen[uBase + 3] + 1;
            const nm3 = nl3 > ml3 ? nl3 : ml3;
            const cand3 = sc3 + SCORE_DAYS_SHIFT + (nm3 - ml3) * SCORE_MAX_SHIFT - datePenalty + 1;
            if (cand3 > nextScore[dst3]) {
              nextScore[dst3] = cand3;
              nextMaxLen[dst3] = nm3;
              nextCurLen[dst3] = nl3;
              const flat3 = flatNextBase + 3;
              parentPacked[flat3] = uBase + 3;
              tookPto[flat3] = 1;
            }
          }
        }
      }
    }

    const tmpScore = curScore;
    curScore = nextScore;
    nextScore = tmpScore;
    const tmpMax = curMaxLen;
    curMaxLen = nextMaxLen;
    nextMaxLen = tmpMax;
    const tmpCur = curCurLen;
    curCurLen = nextCurLen;
    nextCurLen = tmpCur;

    reachableMaxU = nextReachableMaxU;
  }

  // Pick best final state at i = n:
  // maximize total planned days -> minimize units spent -> maximize longest break -> earliest dates
  let bestU = 0;
  let bestS = 0;
  let bestDays = -1;
  let bestTie = -1;

  for (let u = 0; u <= reachableMaxU; u += 1) {
    const uBase = u * 4;
    for (let s = 0; s < 4; s += 1) {
      const score = curScore[uBase + s];
      if (score < 0) {
        continue;
      }
      const daysVal = Math.floor(score / SCORE_DAYS_SHIFT);
      const tieVal = Math.floor((score - daysVal * SCORE_DAYS_SHIFT) / SCORE_DATE_SHIFT);

      if (
        daysVal > bestDays ||
        (daysVal === bestDays && (u < bestU || (u === bestU && tieVal > bestTie)))
      ) {
        bestDays = daysVal;
        bestU = u;
        bestS = s;
        bestTie = tieVal;
      }
    }
  }

  const chosenIndices: number[] = [];
  let packed = bestU * 4 + bestS;
  for (let i = n; i > 0; i -= 1) {
    const stateIdx = i * layerStride + packed;
    if (tookPto[stateIdx] === 1) {
      chosenIndices.push(i - 1);
    }
    const prev = parentPacked[stateIdx];
    if (prev < 0) {
      break;
    }
    packed = prev;
  }

  chosenIndices.sort((a, b) => a - b);
  return chosenIndices;
}

function generateBridgeCandidates(
  baseDays: readonly ResolvedDay[],
  freeMask: readonly boolean[],
  maxCostUnits: number,
  minTotalDays: number,
  requireEligible: boolean,
): CandidateOpportunity[] {
  const n = baseDays.length;
  const candidates: CandidateOpportunity[] = [];

  for (let l = 0; l < n; l += 1) {
    if (l > 0 && freeMask[l - 1]) {
      continue;
    }

    let costUnits = 0;
    const ptoIndices: number[] = [];
    let isBlocked = false;
    let isBlockedByBlackout = false;

    for (let r = l; r < n; r += 1) {
      const day = baseDays[r];
      if (!freeMask[r]) {
        if (requireEligible && (day.isLockedOff || day.isBlackout)) {
          isBlocked = true;
          break;
        }
        if (day.isBlackout) {
          isBlockedByBlackout = true;
        }
        const units = toUnits(day.ptoCost);
        costUnits += units;
        if (costUnits > maxCostUnits) {
          break;
        }
        ptoIndices.push(r);
      }

      if (r < n - 1 && freeMask[r + 1]) {
        continue;
      }

      const totalDaysOff = r - l + 1;
      if (!isBlocked && costUnits > 0 && totalDaysOff >= minTotalDays) {
        const ptoCost = costUnits / 2;
        const multiplier = Number((totalDaysOff / ptoCost).toFixed(2));
        const isTrueBridge = freeMask[l] && freeMask[r];
        candidates.push({
          startIdx: l,
          endIdx: r,
          ptoIndices: [...ptoIndices],
          costUnits,
          totalDaysOff,
          multiplier,
          holidayNames: collectHolidayNames(baseDays, l, r),
          isTrueBridge,
          hasSpecialFreeDay: hasSpecialAnchor(baseDays, l, r),
          isBlockedByBlackout,
        });
      }
    }
  }

  return candidates;
}

function compareCandidates(a: CandidateOpportunity, b: CandidateOpportunity): number {
  if (b.multiplier !== a.multiplier) {
    return b.multiplier - a.multiplier;
  }
  if (b.totalDaysOff !== a.totalDaysOff) {
    return b.totalDaysOff - a.totalDaysOff;
  }
  if (a.costUnits !== b.costUnits) {
    return a.costUnits - b.costUnits;
  }
  return a.startIdx - b.startIdx;
}

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

function computeOccupiedBreakRanges(
  baseDays: readonly ResolvedDay[],
  preSelectedPto: ReadonlySet<number>,
): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  if (preSelectedPto.size === 0) {
    return ranges;
  }
  const n = baseDays.length;
  let i = 0;
  while (i < n) {
    if (!baseDays[i].isFree && !preSelectedPto.has(i)) {
      i += 1;
      continue;
    }
    const startIdx = i;
    let hasPre = false;
    while (i < n && (baseDays[i].isFree || preSelectedPto.has(i))) {
      if (preSelectedPto.has(i)) {
        hasPre = true;
      }
      i += 1;
    }
    if (hasPre) {
      ranges.push([startIdx, i - 1]);
    }
  }
  return ranges;
}

function solvePureSandwiches(
  baseDays: readonly ResolvedDay[],
  preSelectedPto: ReadonlySet<number>,
  remainingUnits: number,
): number[] {
  if (remainingUnits <= 0) {
    return [];
  }
  const baseFreeMask = baseDays.map((d) => d.isFree);
  const candidates = generateBridgeCandidates(baseDays, baseFreeMask, 2, 4, true);
  candidates.sort(compareCandidates);

  const chosenIndices: number[] = [];
  const usedRanges = computeOccupiedBreakRanges(baseDays, preSelectedPto);
  let budgetLeft = remainingUnits;

  for (const cand of candidates) {
    if (cand.costUnits > budgetLeft) {
      continue;
    }
    if (cand.ptoIndices.some((idx) => preSelectedPto.has(idx))) {
      continue;
    }
    if (usedRanges.some(([s, e]) => rangesOverlap(s, e, cand.startIdx, cand.endIdx))) {
      continue;
    }
    for (const idx of cand.ptoIndices) {
      chosenIndices.push(idx);
    }
    usedRanges.push([cand.startIdx, cand.endIdx]);
    budgetLeft -= cand.costUnits;
    if (budgetLeft <= 0) {
      break;
    }
  }

  chosenIndices.sort((a, b) => a - b);
  return chosenIndices;
}

function solveDistributed(
  baseDays: readonly ResolvedDay[],
  preSelectedPto: ReadonlySet<number>,
  remainingUnits: number,
): number[] {
  if (remainingUnits <= 0) {
    return [];
  }
  const baseFreeMask = baseDays.map((d) => d.isFree);
  const candidates = generateBridgeCandidates(baseDays, baseFreeMask, 6, 3, true);

  // Partition by calendar quarter (0=Q1 .. 3=Q4) of first PTO day
  const byQuarter: CandidateOpportunity[][] = [[], [], [], []];
  for (const cand of candidates) {
    const firstPtoDay = baseDays[cand.ptoIndices[0]];
    const quarter = Math.floor((firstPtoDay.month - 1) / 3);
    byQuarter[quarter].push(cand);
  }

  for (const list of byQuarter) {
    list.sort((a, b) => {
      if (a.hasSpecialFreeDay !== b.hasSpecialFreeDay) {
        return a.hasSpecialFreeDay ? -1 : 1;
      }
      return compareCandidates(a, b);
    });
  }

  const chosenIndices = new Set<number>();
  const usedRanges = computeOccupiedBreakRanges(baseDays, preSelectedPto);
  let budgetLeft = remainingUnits;

  let madeProgress = true;
  while (madeProgress && budgetLeft > 0) {
    madeProgress = false;
    for (let q = 0; q < 4; q += 1) {
      if (budgetLeft <= 0) {
        break;
      }
      const list = byQuarter[q];
      const pick = list.find(
        (cand) =>
          cand.costUnits <= budgetLeft &&
          cand.ptoIndices.every((idx) => !chosenIndices.has(idx) && !preSelectedPto.has(idx)) &&
          !usedRanges.some(([s, e]) => rangesOverlap(s, e, cand.startIdx, cand.endIdx)),
      );
      if (pick) {
        for (const idx of pick.ptoIndices) {
          chosenIndices.add(idx);
        }
        usedRanges.push([pick.startIdx, pick.endIdx]);
        budgetLeft -= pick.costUnits;
        madeProgress = true;
      }
    }
  }

  return Array.from(chosenIndices).sort((a, b) => a - b);
}

function assignPtoSources(
  baseDays: readonly ResolvedDay[],
  selectedPto: ReadonlySet<number>,
  art70Set: ReadonlySet<number>,
  legalBudgetUnits: number,
  adminBudgetUnits: number,
): Map<number, PtoSource> {
  const sourceMap = new Map<number, PtoSource>();
  let art70Units = 0;
  for (const idx of art70Set) {
    if (selectedPto.has(idx)) {
      sourceMap.set(idx, 'legal');
      art70Units += toUnits(baseDays[idx].ptoCost);
    }
  }

  interface NonArt70Block {
    startIdx: number;
    blockLength: number;
    ptoIndices: number[];
    ptoUnits: number;
  }

  const blocks: NonArt70Block[] = [];
  const n = baseDays.length;
  let totalNonArt70Units = 0;
  let remainingFullDays = 0;
  let i = 0;
  while (i < n) {
    if (!baseDays[i].isFree && !selectedPto.has(i)) {
      i += 1;
      continue;
    }
    const startIdx = i;
    const ptoIndices: number[] = [];
    let ptoUnits = 0;
    while (i < n && (baseDays[i].isFree || selectedPto.has(i))) {
      if (selectedPto.has(i) && !art70Set.has(i)) {
        const units = toUnits(baseDays[i].ptoCost);
        ptoIndices.push(i);
        ptoUnits += units;
        totalNonArt70Units += units;
        if (units === 2) {
          remainingFullDays += 1;
        }
      }
      i += 1;
    }
    if (ptoIndices.length > 0) {
      blocks.push({
        startIdx,
        blockLength: i - startIdx,
        ptoIndices,
        ptoUnits,
      });
    }
  }

  // Prioritize 1-day (<= 2 units) bridge blocks first, then smallest remaining non-Art.70 blocks
  blocks.sort((a, b) => {
    const aOneDayBridge = a.ptoUnits <= 2 && a.blockLength >= 3 ? 1 : 0;
    const bOneDayBridge = b.ptoUnits <= 2 && b.blockLength >= 3 ? 1 : 0;
    if (bOneDayBridge !== aOneDayBridge) {
      return bOneDayBridge - aOneDayBridge;
    }
    if (a.ptoUnits !== b.ptoUnits) {
      return a.ptoUnits - b.ptoUnits;
    }
    if (b.blockLength !== a.blockLength) {
      return b.blockLength - a.blockLength;
    }
    return a.startIdx - b.startIdx;
  });

  let remainingAdminUnits = adminBudgetUnits;
  let remainingLegalUnits = Math.max(0, legalBudgetUnits - art70Units);
  const enforceParity =
    legalBudgetUnits >= art70Units &&
    totalNonArt70Units <= remainingAdminUnits + remainingLegalUnits &&
    remainingFullDays <= Math.floor(remainingAdminUnits / 2) + Math.floor(remainingLegalUnits / 2);

  for (const block of blocks) {
    for (const idx of block.ptoIndices) {
      const units = toUnits(baseDays[idx].ptoCost);
      const fRemAfter = remainingFullDays - (units === 2 ? 1 : 0);
      const canUseAdmin =
        remainingAdminUnits >= units &&
        (!enforceParity ||
          fRemAfter <=
            Math.floor((remainingAdminUnits - units) / 2) + Math.floor(remainingLegalUnits / 2));

      if (canUseAdmin) {
        sourceMap.set(idx, 'admin');
        remainingAdminUnits -= units;
      } else {
        sourceMap.set(idx, 'legal');
        remainingLegalUnits = Math.max(0, remainingLegalUnits - units);
      }
      remainingFullDays = fRemAfter;
    }
  }

  return sourceMap;
}

export function computeTopSandwiches(
  baseDays: readonly ResolvedDay[],
  appliedPtoDates: ReadonlySet<IsoDate> = new Set<IsoDate>(),
): SandwichOpportunity[] {
  const baseFreeMask = baseDays.map((d) => d.isFree);
  const raw = generateBridgeCandidates(baseDays, baseFreeMask, 6, 4, false);

  const meaningful = raw.filter((c) => c.hasSpecialFreeDay && (c.isTrueBridge || c.costUnits <= 2));
  const pool =
    meaningful.length > 0 ? meaningful : raw.filter((c) => c.isTrueBridge || c.costUnits <= 2);

  const deduped = new Map<string, CandidateOpportunity>();

  for (const cand of pool) {
    let key: string;
    if (cand.isTrueBridge) {
      key = `bridge:${cand.startIdx}:${cand.endIdx}`;
    } else {
      let anchorStart = cand.startIdx;
      while (anchorStart <= cand.endIdx && !baseFreeMask[anchorStart]) {
        anchorStart += 1;
      }
      let anchorEnd = cand.endIdx;
      while (anchorEnd >= cand.startIdx && !baseFreeMask[anchorEnd]) {
        anchorEnd -= 1;
      }
      key = `ext:${anchorStart}:${anchorEnd}:${cand.costUnits}:${cand.totalDaysOff}`;
    }

    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, cand);
      continue;
    }

    const candApplied = cand.ptoIndices.every((idx) => appliedPtoDates.has(baseDays[idx].date));
    const existingApplied = existing.ptoIndices.every((idx) =>
      appliedPtoDates.has(baseDays[idx].date),
    );

    const candWins =
      (candApplied && !existingApplied) ||
      (candApplied === existingApplied &&
        ((!cand.isBlockedByBlackout && existing.isBlockedByBlackout) ||
          (cand.isBlockedByBlackout === existing.isBlockedByBlackout &&
            compareCandidates(cand, existing) < 0)));

    if (candWins) {
      deduped.set(key, cand);
    }
  }

  const opportunities: SandwichOpportunity[] = Array.from(deduped.values()).map((cand) => {
    const startDate = baseDays[cand.startIdx].date;
    const endDate = baseDays[cand.endIdx].date;
    const ptoDates = cand.ptoIndices.map((idx) => baseDays[idx].date);
    const ptoCost = cand.costUnits / 2;
    const title =
      cand.holidayNames.length > 0
        ? cand.holidayNames[0]
        : `Escapada ${formatDateEsCL(startDate, { shortMonth: true })}`;

    return {
      id: `sandwich-${startDate}-${endDate}-${ptoDates.join('_')}`,
      title,
      startDate,
      endDate,
      ptoDates,
      ptoCost,
      totalDaysOff: cand.totalDaysOff,
      multiplier: cand.multiplier,
      holidayNames: cand.holidayNames,
      isApplied: ptoDates.length > 0 && ptoDates.every((d) => appliedPtoDates.has(d)),
      isBlockedByBlackout: cand.isBlockedByBlackout,
    };
  });

  opportunities.sort((a, b) => {
    if (b.multiplier !== a.multiplier) {
      return b.multiplier - a.multiplier;
    }
    if (b.totalDaysOff !== a.totalDaysOff) {
      return b.totalDaysOff - a.totalDaysOff;
    }
    return a.startDate.localeCompare(b.startDate);
  });

  return opportunities;
}

export function optimizePlan(
  profile: PlannerProfile,
  holidayDataset: HolidayDataset,
  remoteOverlay: RemoteOverlayDataset | null = null,
): PlanResult {
  const baseDays = resolveBaseCalendar(profile, holidayDataset, remoteOverlay);
  const warnings: string[] = [];

  const legalBudgetUnits = toUnits(profile.legalDays);
  const adminBudgetUnits = toUnits(profile.adminDays);
  const totalBudgetUnits = legalBudgetUnits + adminBudgetUnits;

  const selectedPto = new Set<number>();
  let lockedUnits = 0;
  let hasAnyWorkdays = false;

  for (let i = 0; i < baseDays.length; i += 1) {
    const day = baseDays[i];
    if (!day.isFree) {
      hasAnyWorkdays = true;
    }
    if (day.isLockedOn) {
      selectedPto.add(i);
      lockedUnits += toUnits(day.ptoCost);
    }
  }

  const overBudget = lockedUnits > totalBudgetUnits;
  let remainingUnits = overBudget ? 0 : totalBudgetUnits - lockedUnits;

  if (overBudget) {
    warnings.push(
      'Tus días fijados manualmente superan tu saldo disponible de vacaciones y días administrativos.',
    );
  }

  // Step 2 & Step 3: Art. 70 + mode optimization
  const art70Set = new Set<number>();
  let vacacionesMaxxingSummary: PlanResult['vacacionesMaxxing'];
  if (profile.optimizationMode === 'vacaciones-maxxing') {
    const lockedPto = new Set<number>(selectedPto);
    const maxxingOutcome = solveVacacionesMaxxing({
      baseDays,
      lockedPto,
      legalDays: profile.legalDays,
      adminDays: profile.adminDays,
      maxxingDays: profile.maxxingDays,
      maxxingWindowStart: profile.maxxingWindowStart,
      maxxingAllowedMonths: profile.maxxingAllowedMonths,
      enforceArt70: profile.enforceArt70,
      overBudget,
    });
    vacacionesMaxxingSummary = maxxingOutcome.summary;
    for (const warning of maxxingOutcome.warnings) {
      warnings.push(warning);
    }
    for (const idx of maxxingOutcome.art70Indices) {
      art70Set.add(idx);
    }
    for (const idx of maxxingOutcome.extraPtoIndices) {
      selectedPto.add(idx);
    }
  } else {
    const fullBudgetDays = profile.legalDays + profile.adminDays;
    const effectiveTargetDays = Math.min(fullBudgetDays, profile.maxxingDays ?? fullBudgetDays);
    vacacionesMaxxingSummary = {
      fullBudgetDays,
      effectiveTargetDays,
      usingFullBudget: effectiveTargetDays >= fullBudgetDays,
      selectedWindow: null,
      options: [],
      sweetSpots: [],
    };

    // Step 2: Art. 70 Código del Trabajo (10 contiguous working days as legal PTO)
    if (profile.enforceArt70 && hasAnyWorkdays) {
      if (profile.legalDays < 10) {
        warnings.push(
          'El Art. 70 del Código del Trabajo exige un bloque continuo de al menos 10 días hábiles de feriado legal, pero tu saldo legal actual es menor a 10 días.',
        );
      } else if (!overBudget) {
        const windowIndices = findArt70Window(
          baseDays,
          lockedUnits,
          legalBudgetUnits,
          totalBudgetUnits,
        );
        if (windowIndices !== null) {
          let extraUnits = 0;
          for (const idx of windowIndices) {
            art70Set.add(idx);
            if (!selectedPto.has(idx)) {
              selectedPto.add(idx);
              extraUnits += toUnits(baseDays[idx].ptoCost);
            }
          }
          remainingUnits -= extraUnits;
        } else {
          warnings.push(
            'No fue posible ubicar un bloque continuo de 10 días hábiles para el Art. 70 con tus meses bloqueados, días fijados y saldo actual.',
          );
        }
      }
    }

    // Step 3: Optimize remaining budget according to selected mode
    if (remainingUnits > 0 && !overBudget && hasAnyWorkdays) {
      let extraPto: number[];
      if (profile.optimizationMode === 'max-multiplier') {
        extraPto = solveMaxMultiplierDp(baseDays, selectedPto, remainingUnits);
      } else if (profile.optimizationMode === 'pure-sandwiches') {
        extraPto = solvePureSandwiches(baseDays, selectedPto, remainingUnits);
      } else {
        extraPto = solveDistributed(baseDays, selectedPto, remainingUnits);
      }
      for (const idx of extraPto) {
        selectedPto.add(idx);
      }
    }
  }

  // Step 4: Assign admin vs legal source
  const sourceMap = assignPtoSources(
    baseDays,
    selectedPto,
    art70Set,
    legalBudgetUnits,
    adminBudgetUnits,
  );

  const appliedPtoDates = new Set<IsoDate>();
  const days: ResolvedDay[] = baseDays.map((day, idx) => {
    if (!selectedPto.has(idx)) {
      return day;
    }
    const ptoSource = sourceMap.get(idx) ?? 'legal';
    appliedPtoDates.add(day.date);
    return {
      ...day,
      isPto: true,
      isFree: true,
      ptoSource,
      category: ptoSource === 'admin' ? 'pto-admin' : 'pto-legal',
    };
  });

  const breaks = extractBreakBlocks(days);
  const plannedBreaks = breaks.filter((block) => block.includesPto);
  const kpis = computePlanKpis(days, breaks, profile, overBudget);
  const topSandwiches = computeTopSandwiches(baseDays, appliedPtoDates);

  const unspentPureBudget =
    profile.optimizationMode === 'pure-sandwiches' && !overBudget && kpis.ptoRemainingTotal > 0;
  if (unspentPureBudget) {
    warnings.push(
      `El modo «Solo sánguches puros» solo usa bloques de hasta 1 día hábil pedido; ${formatNumberEs(kpis.ptoRemainingTotal)} de tus ${formatNumberEs(profile.legalDays + profile.adminDays)} días quedan sin usar. Cambia a «Máximo multiplicador» o «Recarga distribuida» para aprovecharlos.`,
    );
  }

  const unspentDistributedBudget =
    profile.optimizationMode === 'distributed' &&
    !overBudget &&
    hasAnyWorkdays &&
    kpis.ptoRemainingTotal > 0;
  if (unspentDistributedBudget) {
    warnings.push(
      `El modo «Recarga distribuida» prioriza escapadas de hasta 3 días hábiles; ${formatNumberEs(kpis.ptoRemainingTotal)} de tus ${formatNumberEs(profile.legalDays + profile.adminDays)} días quedan sin usar. Cambia a «Máximo multiplicador» o «Vacaciones maxxing» para usarlos todos.`,
    );
  }

  if (profile.includeBankHoliday) {
    const dec31 = days.find(
      (day) => day.category === 'holiday-bank' && day.month === 12 && day.day === 31,
    );
    if (dec31) {
      const dec31InPlannedBreak = plannedBreaks.some(
        (block) => dec31.date >= block.startDate && dec31.date <= block.endDate,
      );
      if (!dec31.isWorkdayBase) {
        warnings.push(
          `En ${profile.year}, el Feriado Bancario del 31 de diciembre cae en un día de descanso de tu jornada, por lo que no suma días libres adicionales.`,
        );
      } else if (!dec31InPlannedBreak) {
        warnings.push(
          'El Feriado Bancario del 31 de diciembre se marca como feriado sin pedir días; suma a tus «días libres en el año», pero no a «Días libres logrados» porque esa métrica solo cuenta descansos con días pedidos.',
        );
      }
    }
  }

  return {
    year: profile.year,
    profile,
    days,
    breaks,
    plannedBreaks,
    topSandwiches,
    vacacionesMaxxing: vacacionesMaxxingSummary,
    kpis,
    warnings,
  };
}
