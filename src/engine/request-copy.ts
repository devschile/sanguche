import type { BreakBlock, IsoDate, PlanResult } from '@/types';
import { diffDays, formatDateEsCL, parseIsoDate } from './calendar';

function formatNumberEs(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
}

function formatDiasHabiles(value: number): string {
  return `${formatNumberEs(value)} ${value === 1 ? 'día hábil' : 'días hábiles'}`;
}

function formatCountWithLabel(value: number, singular: string, plural: string): string {
  return `${formatNumberEs(value)} ${value === 1 ? singular : plural}`;
}

function formatDateRangeEs(start: IsoDate, end: IsoDate): string {
  if (start === end) {
    return formatDateEsCL(start, { includeWeekday: true });
  }
  const startParsed = parseIsoDate(start);
  const endParsed = parseIsoDate(end);
  if (startParsed.month === endParsed.month && startParsed.year === endParsed.year) {
    const startWithWeekday = formatDateEsCL(start, { includeWeekday: true });
    const startDayPart = startWithWeekday.slice(0, startWithWeekday.indexOf(' de '));
    const endFull = formatDateEsCL(end, { includeWeekday: true });
    return `${startDayPart} al ${endFull}`;
  }
  return `${formatDateEsCL(start, { includeWeekday: true })} al ${formatDateEsCL(end, { includeWeekday: true })}`;
}

function groupConsecutiveDates(dates: readonly IsoDate[]): Array<[IsoDate, IsoDate]> {
  if (dates.length === 0) {
    return [];
  }
  const ranges: Array<[IsoDate, IsoDate]> = [];
  let rangeStart = dates[0];
  let rangeEnd = dates[0];

  for (let i = 1; i < dates.length; i += 1) {
    const current = dates[i];
    if (diffDays(rangeEnd, current) === 1) {
      rangeEnd = current;
    } else {
      ranges.push([rangeStart, rangeEnd]);
      rangeStart = current;
      rangeEnd = current;
    }
  }
  ranges.push([rangeStart, rangeEnd]);
  return ranges;
}

function formatPtoRanges(ptoDates: readonly IsoDate[]): string {
  const ranges = groupConsecutiveDates(ptoDates);
  const formatted = ranges.map(([start, end]) => formatDateRangeEs(start, end));
  if (formatted.length <= 1) {
    return formatted[0] ?? '';
  }
  const head = formatted.slice(0, -1).join(', ');
  const tail = formatted[formatted.length - 1];
  return `${head} y ${tail}`;
}

function formatBlockLine(block: BreakBlock, year: number): string {
  const ptoRangeText = formatPtoRanges(block.ptoDates);
  let costBreakdown: string;
  if (block.adminPtoCost > 0) {
    const adminText = formatCountWithLabel(block.adminPtoCost, 'administrativo', 'administrativos');
    if (block.legalPtoCost > 0) {
      const legalText = formatCountWithLabel(block.legalPtoCost, 'legal', 'legales');
      costBreakdown = `${formatDiasHabiles(block.ptoCost)} (${legalText} + ${adminText})`;
    } else {
      costBreakdown = `${formatDiasHabiles(block.ptoCost)} (${adminText})`;
    }
  } else {
    costBreakdown = formatDiasHabiles(block.ptoCost);
  }
  const returnText =
    block.returnToWorkDate !== null
      ? formatDateEsCL(block.returnToWorkDate, { includeWeekday: true, includeYear: true })
      : `primer día hábil de ${year + 1}`;
  const holidaySuffix = block.holidayNames.length > 0 ? ` — ${block.holidayNames[0]}` : '';

  return `- ${ptoRangeText}${holidaySuffix}: ${costBreakdown} (${block.totalDays} días libres corridos; retorno: ${returnText}).`;
}

export function generatePtoRequestText(plan: PlanResult): string {
  if (plan.plannedBreaks.length === 0) {
    return `Hola, por ahora no tengo días de vacaciones seleccionados para ${plan.year}.`;
  }

  const lines: string[] = [
    'Hola,',
    '',
    `Te comparto mi propuesta de solicitud de días libres para ${plan.year} para tu revisión y aprobación:`,
    '',
  ];

  for (const block of plan.plannedBreaks) {
    lines.push(formatBlockLine(block, plan.year));
  }

  lines.push('');

  const totalText = formatDiasHabiles(plan.kpis.ptoUsedTotal);
  if (plan.kpis.ptoUsedAdmin > 0) {
    const adminTotalText = formatCountWithLabel(
      plan.kpis.ptoUsedAdmin,
      'administrativo',
      'administrativos',
    );
    lines.push(
      `Total a solicitar: ${totalText} (${formatNumberEs(plan.kpis.ptoUsedLegal)} de feriado legal y ${adminTotalText}), logrando ${plan.kpis.totalFreeDaysAchieved} días corridos de descanso.`,
    );
  } else {
    lines.push(
      `Total a solicitar: ${totalText} de feriado legal, logrando ${plan.kpis.totalFreeDaysAchieved} días corridos de descanso.`,
    );
  }

  lines.push('');
  lines.push('Quedo atento/a a tus comentarios para coordinar pendientes antes de cada fecha.');
  lines.push('¡Muchas gracias!');

  return lines.join('\n');
}
