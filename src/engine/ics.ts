import type { BreakBlock, IsoDate, PlanResult } from '@/types';
import { addDays, formatDateEsCL } from './calendar';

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
  const formatted = Number.isInteger(cost) ? String(cost) : String(cost).replace('.', ',');
  return `${formatted} ${cost === 1 ? 'día hábil' : 'días hábiles'}`;
}

function formatTypedPtoCostEs(cost: number, singularAdj: string, pluralAdj: string): string {
  return `${formatPtoCostEs(cost)} ${cost === 1 ? singularAdj : pluralAdj}`;
}

function buildEventDescription(block: BreakBlock, year: number): string {
  const parts: string[] = [
    `Descanso total: ${block.totalDays} días corridos (multiplicador ${block.multiplier.toFixed(2)}x).`,
    `Días a solicitar: ${formatPtoCostEs(block.ptoCost)} (${block.ptoDates.join(', ')}).`,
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

export function generateIcs(plan: PlanResult, options: GenerateIcsOptions = {}): string {
  const dtStamp = options.dtStamp ?? `${plan.year}0101T000000Z`;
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
    const summaryBase =
      block.holidayNames.length > 0
        ? `Vacaciones Sánguche — ${block.holidayNames[0]} (${block.totalDays} días)`
        : `Vacaciones Sánguche (${block.totalDays} días)`;
    const description = buildEventDescription(block, plan.year);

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
