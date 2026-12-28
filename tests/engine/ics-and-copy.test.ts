import { describe, expect, it } from 'vitest';
import { getHolidayDataset } from '@/data/holidays';
import { generateIcs, generatePtoRequestText, optimizePlan } from '@/engine';
import { DEFAULT_PLANNER_PROFILE, type PlannerProfile } from '@/types';

const encoder = new TextEncoder();

describe('generateIcs (RFC 5545)', () => {
  const dataset2027 = getHolidayDataset(2027);

  it('produces valid RFC 5545 CRLF output with VALUE=DATE, exclusive DTEND, escaping, and <=75-octet folding', () => {
    const profile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      legalDays: 4,
      adminDays: 1,
      optimizationMode: 'pure-sandwiches',
    };
    const plan = optimizePlan(profile, dataset2027);
    const ics = generateIcs(plan, { dtStamp: '20270101T120000Z' });

    // Must use CRLF exclusively
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.replaceAll('\r\n', '')).not.toContain('\n');
    expect(ics.replaceAll('\r\n', '')).not.toContain('\r');

    // Wrapper & deterministic timestamp
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('END:VCALENDAR\r\n');
    expect(ics).toContain('DTSTAMP:20270101T120000Z\r\n');

    // Every physical line MUST be <= 75 UTF-8 octets
    const rawLines = ics.split('\r\n').slice(0, -1);
    for (const line of rawLines) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }

    // Unfold lines and verify VEVENT count and exclusive DTEND
    const unfolded = ics.replaceAll('\r\n ', '');
    const eventCount = (unfolded.match(/BEGIN:VEVENT/gu) ?? []).length;
    expect(eventCount).toBe(plan.plannedBreaks.length);
    expect(unfolded).toContain('DTSTART;VALUE=DATE:');
    expect(unfolded).toContain('DTEND;VALUE=DATE:');

    // Deterministic output for identical input
    expect(generateIcs(plan, { dtStamp: '20270101T120000Z' })).toBe(ics);
  });

  it('produces valid empty VCALENDAR with zero VEVENTs when no PTO is planned', () => {
    const plan = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 1,
        adminDays: 0,
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      },
      dataset2027,
    );
    const ics = generateIcs(plan);

    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('END:VCALENDAR\r\n');
    expect(ics).not.toContain('BEGIN:VEVENT');
  });

  it('uses exclusive DTEND across year rollover (Dec 31 -> Jan 1 next year)', () => {
    const plan = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 1,
        manualOverrides: { '2027-12-31': 'on' },
      },
      dataset2027,
    );
    const ics = generateIcs(plan);
    const unfolded = ics.replaceAll('\r\n ', '');
    expect(unfolded).toContain('DTSTART;VALUE=DATE:20271231');
    expect(unfolded).toContain('DTEND;VALUE=DATE:20280101');
  });
});

describe('generatePtoRequestText (es-CL)', () => {
  const dataset2027 = getHolidayDataset(2027);

  it('generates polite es-CL Slack/email request with legal + admin breakdown and return dates', () => {
    const plan = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 3,
        adminDays: 1,
        manualOverrides: {
          '2027-12-06': 'on',
          '2027-12-07': 'on',
          '2027-12-09': 'on',
          '2027-12-10': 'on',
        },
      },
      dataset2027,
    );

    const text = generatePtoRequestText(plan);
    expect(text).toContain('Hola,');
    expect(text).toContain('2027');
    expect(text).toContain('días hábiles');
    expect(text).toContain('3 legales + 1 administrativo');
    expect(text).toContain('3 de feriado legal y 1 administrativo');
    expect(text).toContain(
      'lunes 6 al martes 7 de diciembre y jueves 9 al viernes 10 de diciembre',
    );
    expect(text).toContain('lunes 13 de diciembre de 2027');

    // Verify ICS singular agreement on 1 admin day and 1 legal + 1 admin breakdown
    const ics = generateIcs(plan, { dtStamp: '20270101T120000Z' }).replaceAll('\r\n ', '');
    expect(ics).toContain('3 días hábiles legales + 1 día hábil administrativo');

    const oneEachPlan = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 1,
        adminDays: 1,
        manualOverrides: {
          '2027-12-06': 'on',
          '2027-12-07': 'on',
        },
      },
      dataset2027,
    );
    expect(generatePtoRequestText(oneEachPlan)).toContain('1 legal + 1 administrativo');
    const oneAdminOnlyPlan = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 1,
        adminDays: 1,
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        manualOverrides: {
          '2027-01-04': 'on',
        },
      },
      dataset2027,
    );
    expect(generatePtoRequestText(oneAdminOnlyPlan)).toContain('1 día hábil (1 administrativo)');
    expect(generateIcs(oneAdminOnlyPlan).replaceAll('\r\n ', '')).toContain(
      'Desglose: 1 día hábil administrativo.',
    );
  });

  it('renders "primer día hábil de {year + 1}" when break extends through Dec 31', () => {
    const plan = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 1,
        manualOverrides: { '2027-12-31': 'on' },
      },
      dataset2027,
    );

    const text = generatePtoRequestText(plan);
    expect(text).toContain('primer día hábil de 2028');
    expect(text).toContain('1 día hábil');
  });

  it('handles multi-month ranges and empty plans cleanly', () => {
    const multiMonth = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 2,
        manualOverrides: {
          '2027-03-31': 'on',
          '2027-04-01': 'on',
        },
      },
      dataset2027,
    );
    expect(generatePtoRequestText(multiMonth)).toContain(
      'miércoles 31 de marzo al jueves 1 de abril',
    );

    const emptyPlan = optimizePlan(
      {
        ...DEFAULT_PLANNER_PROFILE(2027),
        legalDays: 1,
        adminDays: 0,
        blackoutMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      },
      dataset2027,
    );
    expect(generatePtoRequestText(emptyPlan)).toContain(
      'no tengo días de vacaciones seleccionados',
    );
  });
});
