import type { BreakBlock, IsoDate, PlanKpis, PlannerProfile, ResolvedDay } from '@/types';

function toHalfDayUnits(cost: number): number {
  return Math.round(cost * 2);
}

function fromHalfDayUnits(units: number): number {
  return units / 2;
}

export function hasContiguousLegalBlock(
  days: readonly ResolvedDay[],
  minWorkingDays = 10,
): boolean {
  let streak = 0;
  for (const day of days) {
    // Base-free days (weekends, statutory holidays, company-off, remote-off) do not break continuity
    if (day.isFree && !day.isPto) {
      continue;
    }
    if (day.isPto && day.ptoSource === 'legal') {
      streak += 1;
      if (streak >= minWorkingDays) {
        return true;
      }
    } else {
      streak = 0;
    }
  }
  return false;
}

export function extractBreakBlocks(days: readonly ResolvedDay[]): BreakBlock[] {
  const blocks: BreakBlock[] = [];
  let i = 0;

  while (i < days.length) {
    if (!days[i].isFree) {
      i += 1;
      continue;
    }

    const startIdx = i;
    while (i < days.length && days[i].isFree) {
      i += 1;
    }
    const endIdx = i - 1;

    const ptoDates: IsoDate[] = [];
    let ptoUnits = 0;
    let legalUnits = 0;
    let adminUnits = 0;
    const holidayNameSet = new Set<string>();

    for (let j = startIdx; j <= endIdx; j += 1) {
      const current = days[j];
      if (current.isPto) {
        ptoDates.push(current.date);
        const units = toHalfDayUnits(current.ptoCost);
        ptoUnits += units;
        if (current.ptoSource === 'admin') {
          adminUnits += units;
        } else {
          legalUnits += units;
        }
      }

      if (current.category === 'remote-off' && current.remoteHoliday !== null) {
        holidayNameSet.add(current.remoteHoliday.name);
      } else if (current.holiday !== null && current.category.startsWith('holiday-')) {
        holidayNameSet.add(current.holiday.name);
      }
    }

    const startDate = days[startIdx].date;
    const endDate = days[endIdx].date;
    const totalDays = endIdx - startIdx + 1;
    const ptoCost = fromHalfDayUnits(ptoUnits);
    const legalPtoCost = fromHalfDayUnits(legalUnits);
    const adminPtoCost = fromHalfDayUnits(adminUnits);
    const returnToWorkDate: IsoDate | null = i < days.length ? days[i].date : null;
    const multiplier = ptoCost > 0 ? Number((totalDays / ptoCost).toFixed(2)) : 0;

    blocks.push({
      id: `break-${startDate}-${endDate}`,
      startDate,
      endDate,
      totalDays,
      ptoDates,
      ptoCost,
      legalPtoCost,
      adminPtoCost,
      holidayNames: Array.from(holidayNameSet),
      returnToWorkDate,
      multiplier,
      includesPto: ptoDates.length > 0,
    });
  }

  return blocks;
}

export function computePlanKpis(
  days: readonly ResolvedDay[],
  breaks: readonly BreakBlock[],
  profile: PlannerProfile,
  overBudget: boolean,
): PlanKpis {
  let usedLegalUnits = 0;
  let usedAdminUnits = 0;
  let totalYearFreeDays = 0;

  for (const day of days) {
    if (day.isFree) {
      totalYearFreeDays += 1;
    }
    if (day.isPto) {
      const units = toHalfDayUnits(day.ptoCost);
      if (day.ptoSource === 'admin') {
        usedAdminUnits += units;
      } else {
        usedLegalUnits += units;
      }
    }
  }

  const usedTotalUnits = usedLegalUnits + usedAdminUnits;
  const legalBudgetUnits = toHalfDayUnits(profile.legalDays);
  const adminBudgetUnits = toHalfDayUnits(profile.adminDays);
  const totalBudgetUnits = legalBudgetUnits + adminBudgetUnits;

  const ptoUsedLegal = fromHalfDayUnits(usedLegalUnits);
  const ptoUsedAdmin = fromHalfDayUnits(usedAdminUnits);
  const ptoUsedTotal = fromHalfDayUnits(usedTotalUnits);

  const ptoRemainingLegal = fromHalfDayUnits(Math.max(0, legalBudgetUnits - usedLegalUnits));
  const ptoRemainingAdmin = fromHalfDayUnits(Math.max(0, adminBudgetUnits - usedAdminUnits));
  const ptoRemainingTotal = fromHalfDayUnits(Math.max(0, totalBudgetUnits - usedTotalUnits));

  const plannedBreaks = breaks.filter((block) => block.includesPto);
  const totalFreeDaysAchieved = plannedBreaks.reduce((sum, block) => sum + block.totalDays, 0);
  const multiplier =
    ptoUsedTotal > 0 ? Number((totalFreeDaysAchieved / ptoUsedTotal).toFixed(2)) : 0;
  const longestBreakDays = breaks.reduce((max, block) => Math.max(max, block.totalDays), 0);
  const art70Satisfied = hasContiguousLegalBlock(days, 10);

  return {
    ptoUsedTotal,
    ptoUsedLegal,
    ptoUsedAdmin,
    ptoRemainingTotal,
    ptoRemainingLegal,
    ptoRemainingAdmin,
    totalFreeDaysAchieved,
    multiplier,
    longestBreakDays,
    totalYearFreeDays,
    art70Satisfied,
    overBudget,
  };
}
