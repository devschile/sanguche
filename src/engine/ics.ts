import type { BreakBlock, IsoDate, PlanResult, ResolvedDay } from '@/types';
import { addDays, formatDateEsCL } from './calendar';
import { formatMultiplierEs, formatNumberEs } from './format';

export interface GenerateIcsOptions {
  dtStamp?: string;
}

const CRLF = '\r\n';
const MAX_LINE_OCTETS = 75;
const textEncoder = new TextEncoder();

function toIcsDate(date: IsoDate): string {
  return date.replaceAll('-', '');
}

function escapeIcsText(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('\r\n', '\\n')
    .replaceAll('\r', '\\n')
    .replaceAll('\n', '\\n')
    .replaceAll(',', '\\,')
    .replaceAll(';', '\\;');
}

function foldIcsLine(line: string): string {
  if (textEncoder.encode(line).length <= MAX_LINE_OCTETS) {
    return line;
  }

  const segments: string[] = [];
  let current = '';
  let currentBytes = 0;
  let maxBytes = MAX_LINE_OCTETS;

  for (const char of line) {
    const charBytes = textEncoder.encode(char).length;
    if (currentBytes + charBytes > maxBytes && current.length > 0) {
      segments.push(current);
      current = ` ${char}`;
      currentBytes = 1 + charBytes;
      maxBytes = MAX_LINE_OCTETS;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }

  if (current.length > 0) {
    segments.push(current);
  }

  return segments.join(CRLF);
}

function formatPtoCostEs(cost: number): string {
  return `${formatNumberEs(cost)} ${cost === 1 ? 'día hábil' : 'días hábiles'}`;
}

function formatTypedPtoCostEs(cost: number, singularAdj: string, pluralAdj: string): string {
  return `${formatPtoCostEs(cost)} ${cost === 1 ? singularAdj : pluralAdj}`;
}

function formatIcsDateRange(block: BreakBlock): string {
  return block.startDate === block.endDate
    ? formatDateEsCL(block.startDate, { includeYear: true })
    : `${formatDateEsCL(block.startDate, { includeYear: true })} al ${formatDateEsCL(block.endDate, { includeYear: true })}`;
}

function buildEventSummary(block: BreakBlock): string {
  const range = formatIcsDateRange(block);
  const daysLabel = `${block.totalDays} ${block.totalDays === 1 ? 'día' : 'días'}`;
  if (block.holidayNames.length > 0) {
    return `Vacaciones Sánguche — ${block.holidayNames[0]} (${daysLabel}) · ${range}`;
  }
  const costText =
    block.ptoCost > 0 ? ` (pides ${formatPtoCostEs(block.ptoCost)})` : ' (sin días pedidos)';
  return `Vacaciones Sánguche ${daysLabel}${costText} · ${range}`;
}

function buildEventDescription(block: BreakBlock, year: number): string {
  const formattedPtoDates = block.ptoDates
    .map((date) => formatDateEsCL(date, { shortMonth: true }))
    .join(', ');
  const parts: string[] = [
    `Descanso total: ${block.totalDays} días corridos (multiplicador ${formatMultiplierEs(block.multiplier, 2)}).`,
    `Días a solicitar: ${formatPtoCostEs(block.ptoCost)} (${formattedPtoDates}).`,
  ];

  if (block.adminPtoCost > 0) {
    const adminText = formatTypedPtoCostEs(block.adminPtoCost, 'administrativo', 'administrativos');
    if (block.legalPtoCost > 0) {
      const legalText = formatTypedPtoCostEs(block.legalPtoCost, 'legal', 'legales');
      parts.push(`Desglose: ${legalText} + ${adminText}.`);
    } else {
      parts.push(`Desglose: ${adminText}.`);
    }
  }

  if (block.holidayNames.length > 0) {
    parts.push(`Feriados incluidos: ${block.holidayNames.join(', ')}.`);
  }

  const returnLabel =
    block.returnToWorkDate !== null
      ? formatDateEsCL(block.returnToWorkDate, { includeWeekday: true, includeYear: true })
      : `primer día hábil de ${year + 1}`;
  parts.push(`Retorno al trabajo: ${returnLabel}.`);
  parts.push('Planificado con Sánguche (https://sanguche.devschile.cl).');

  return parts.join('\n');
}

function collectCompanyOffDates(days: readonly ResolvedDay[]): IsoDate[] {
  return days
    .filter((day) => day.category === 'company-off' && day.lockedEntry === null)
    .map((day) => day.date);
}

function groupDateRanges(dates: readonly IsoDate[]): string[] {
  if (dates.length === 0) {
    return [];
  }
  const grouped: Array<[IsoDate, IsoDate]> = [];
  let start = dates[0];
  let end = dates[0];
  for (let i = 1; i < dates.length; i += 1) {
    const current = dates[i];
    if (addDays(end, 1) === current) {
      end = current;
      continue;
    }
    grouped.push([start, end]);
    start = current;
    end = current;
  }
  grouped.push([start, end]);
  return grouped.map(([from, to]) =>
    from === to
      ? formatDateEsCL(from, { includeYear: true })
      : `${formatDateEsCL(from, { includeYear: true })} al ${formatDateEsCL(to, { includeYear: true })}`,
  );
}

function appendCompanyOffNote(
  description: string,
  companyOffDates: readonly IsoDate[],
  lockedCompanyOffDays: readonly ResolvedDay[] = [],
): string {
  if (companyOffDates.length === 0 && lockedCompanyOffDays.length === 0) {
    return description;
  }
  const notes: string[] = [];
  if (companyOffDates.length > 0) {
    notes.push(
      `Días libres de empresa incluidos en este descanso (no se piden): ${groupDateRanges(companyOffDates).join(', ')}.`,
    );
  }
  if (lockedCompanyOffDays.length > 0) {
    notes.push(
      `Fechas fijas tipo «Libre de empresa»: ${lockedCompanyOffDays
        .map(
          (day) =>
            `${formatDateEsCL(day.date, { includeYear: true })}${day.lockedEntry ? ` (${day.lockedEntry.label})` : ''}`,
        )
        .join(', ')}.`,
    );
  }
  return `${description}\n${notes.join('\n')}`;
}

function formatIcsUtcStamp(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

export function generateIcs(plan: PlanResult, options: GenerateIcsOptions = {}): string {
  const dtStamp = options.dtStamp ?? formatIcsUtcStamp(new Date());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//devsChile//Sanguche//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`Sánguche — Vacaciones ${plan.year}`)}`,
  ];

  for (const block of plan.plannedBreaks) {
    const dtStart = toIcsDate(block.startDate);
    const dtEnd = toIcsDate(addDays(block.endDate, 1));
    const summaryBase = buildEventSummary(block);
    const description = appendCompanyOffNote(
      buildEventDescription(block, plan.year),
      collectCompanyOffDates(plan.days).filter(
        (date) => date >= block.startDate && date <= block.endDate,
      ),
      plan.days.filter(
        (day) =>
          day.category === 'company-off' &&
          day.lockedEntry?.kind === 'company-off' &&
          day.date >= block.startDate &&
          day.date <= block.endDate,
      ),
    );

    lines.push('BEGIN:VEVENT');
    lines.push(
      `UID:sanguche-${plan.year}-${block.startDate}-${block.endDate}@sanguche.devschile.cl`,
    );
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
    lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(summaryBase)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
    lines.push('TRANSP:OPAQUE');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');

  return `${lines.map(foldIcsLine).join(CRLF)}${CRLF}`;
}
