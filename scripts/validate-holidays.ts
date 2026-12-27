import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addDays, formatIsoDate, getIsoWeekday } from '../src/engine/calendar';
import {
  HolidayDatasetSchema,
  RemoteOverlayDatasetSchema,
  SUPPORTED_YEARS,
  type ChileRegionCode,
  type HolidayDataset,
  type HolidayScope,
  type HolidaySector,
  type HolidayType,
  type IsoDate,
  type IsoWeekday,
  type RemoteOverlayDataset,
  type SupportedYear,
} from '../src/types';

export interface ExpectedChileHoliday {
  date: IsoDate;
  weekday: IsoWeekday;
  name: string;
  type: HolidayType;
  irrenunciable: boolean;
  scope: HolidayScope;
  regions: ChileRegionCode[];
  sector: HolidaySector;
  law: string;
}

export interface ExpectedUsHoliday {
  date: IsoDate;
  weekday: IsoWeekday;
  name: string;
  observedFor?: IsoDate;
}

const WINTER_SOLSTICE_CLT: Record<SupportedYear, IsoDate> = {
  2027: '2027-06-21',
  2028: '2028-06-20',
};

/**
 * Meeus-Jones-Butcher Gregorian Easter Sunday algorithm.
 */
export function computeEasterSunday(year: number): IsoDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return formatIsoDate(year, month, day);
}

/**
 * Ley 19.668: Tue/Wed/Thu -> previous Monday; Fri -> following Monday; Mon/Sat/Sun unchanged.
 */
function applyLey19668(date: IsoDate): IsoDate {
  const weekday = getIsoWeekday(date);
  if (weekday === 2 || weekday === 3 || weekday === 4) {
    return addDays(date, -(weekday - 1));
  }
  if (weekday === 5) {
    return addDays(date, 3);
  }
  return date;
}

/**
 * Ley 20.299 (Oct 31): Tue -> previous Friday (-4); Wed -> following Friday (+2); otherwise unchanged.
 */
function applyLey20299(year: number): IsoDate {
  const oct31 = formatIsoDate(year, 10, 31);
  const weekday = getIsoWeekday(oct31);
  if (weekday === 2) {
    return addDays(oct31, -4);
  }
  if (weekday === 3) {
    return addDays(oct31, 2);
  }
  return oct31;
}

export function computeExpectedChileHolidays(year: SupportedYear): ExpectedChileHoliday[] {
  const entries: Omit<ExpectedChileHoliday, 'weekday'>[] = [];

  const easterSunday = computeEasterSunday(year);
  const goodFriday = addDays(easterSunday, -2);
  const holySaturday = addDays(easterSunday, -1);

  const jan1 = formatIsoDate(year, 1, 1);
  entries.push({
    date: jan1,
    name: 'Año Nuevo',
    type: 'civil',
    irrenunciable: true,
    scope: 'national',
    regions: [],
    sector: null,
    law: 'Ley 2.977 / Ley 19.973',
  });

  // Ley 20.983: Jan 2 when Jan 1 is Sunday
  if (getIsoWeekday(jan1) === 7) {
    entries.push({
      date: formatIsoDate(year, 1, 2),
      name: 'Feriado Adicional Año Nuevo',
      type: 'civil',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 20.983',
    });
  }

  entries.push(
    {
      date: goodFriday,
      name: 'Viernes Santo',
      type: 'religioso',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 2.977',
    },
    {
      date: holySaturday,
      name: 'Sábado Santo',
      type: 'religioso',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 2.977',
    },
    {
      date: formatIsoDate(year, 5, 1),
      name: 'Día Nacional del Trabajo',
      type: 'civil',
      irrenunciable: true,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Código del Trabajo / Ley 19.973',
    },
    {
      date: formatIsoDate(year, 5, 21),
      name: 'Día de las Glorias Navales',
      type: 'civil',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 2.977',
    },
    {
      date: formatIsoDate(year, 6, 7),
      name: 'Asalto y Toma del Morro de Arica',
      type: 'civil',
      irrenunciable: false,
      scope: 'regional',
      regions: ['CL-AP'],
      sector: null,
      law: 'Ley 20.663',
    },
    {
      date: WINTER_SOLSTICE_CLT[year],
      name: 'Día Nacional de los Pueblos Indígenas',
      type: 'civil',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 21.357',
    },
    {
      date: applyLey19668(formatIsoDate(year, 6, 29)),
      name: 'San Pedro y San Pablo',
      type: 'religioso',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 2.977 / Ley 19.668',
    },
    {
      date: formatIsoDate(year, 7, 16),
      name: 'Día de la Virgen del Carmen',
      type: 'religioso',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 20.148',
    },
    {
      date: formatIsoDate(year, 8, 15),
      name: 'Asunción de la Virgen',
      type: 'religioso',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 2.977',
    },
    {
      date: formatIsoDate(year, 8, 20),
      name: 'Nacimiento del Prócer de la Independencia',
      type: 'civil',
      irrenunciable: false,
      scope: 'regional',
      regions: ['CL-NB-CHILLAN'],
      sector: null,
      law: 'Ley 20.768',
    },
  );

  // Ley 20.215 & Ley 20.983 Fiestas Patrias bridge rules
  const sep18 = formatIsoDate(year, 9, 18);
  const sep18Weekday = getIsoWeekday(sep18);
  if (sep18Weekday === 2) {
    // Tue Sep 18 & Wed Sep 19 -> Mon Sep 17 (Ley 20.215)
    entries.push({
      date: formatIsoDate(year, 9, 17),
      name: 'Feriado Adicional Fiestas Patrias',
      type: 'civil',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 20.215',
    });
  } else if (sep18Weekday === 6) {
    // Sat Sep 18 & Sun Sep 19 -> Fri Sep 17 (Ley 20.983)
    entries.push({
      date: formatIsoDate(year, 9, 17),
      name: 'Feriado Adicional Fiestas Patrias',
      type: 'civil',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 20.983',
    });
  }

  entries.push(
    {
      date: sep18,
      name: 'Independencia Nacional',
      type: 'civil',
      irrenunciable: true,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 2.977 / Ley 19.973',
    },
    {
      date: formatIsoDate(year, 9, 19),
      name: 'Día de las Glorias del Ejército',
      type: 'civil',
      irrenunciable: true,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 2.977 / Ley 19.973',
    },
  );

  if (sep18Weekday === 3) {
    // Wed Sep 18 & Thu Sep 19 -> Fri Sep 20 (Ley 20.215)
    entries.push({
      date: formatIsoDate(year, 9, 20),
      name: 'Feriado Adicional Fiestas Patrias',
      type: 'civil',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 20.215',
    });
  }

  entries.push(
    {
      date: applyLey19668(formatIsoDate(year, 10, 12)),
      name: 'Encuentro de Dos Mundos',
      type: 'civil',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 3.810 / Ley 19.668',
    },
    {
      date: applyLey20299(year),
      name: 'Día de las Iglesias Evangélicas y Protestantes',
      type: 'religioso',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 20.299',
    },
    {
      date: formatIsoDate(year, 11, 1),
      name: 'Día de Todos los Santos',
      type: 'religioso',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 2.977',
    },
    {
      date: formatIsoDate(year, 12, 8),
      name: 'Inmaculada Concepción',
      type: 'religioso',
      irrenunciable: false,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 2.977',
    },
    {
      date: formatIsoDate(year, 12, 25),
      name: 'Navidad',
      type: 'religioso',
      irrenunciable: true,
      scope: 'national',
      regions: [],
      sector: null,
      law: 'Ley 2.977 / Ley 19.973',
    },
    {
      date: formatIsoDate(year, 12, 31),
      name: 'Feriado Bancario',
      type: 'civil',
      irrenunciable: false,
      scope: 'sector',
      regions: [],
      sector: 'bancario',
      law: 'Ley General de Bancos Art. 38',
    },
  );

  return entries
    .map((entry) => ({ ...entry, weekday: getIsoWeekday(entry.date) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function nthWeekdayOfMonth(year: number, month: number, weekday: IsoWeekday, nth: number): IsoDate {
  const first = formatIsoDate(year, month, 1);
  const firstWd = getIsoWeekday(first);
  const offset = (weekday - firstWd + 7) % 7;
  return addDays(first, offset + (nth - 1) * 7);
}

function lastWeekdayOfMonth(year: number, month: number, weekday: IsoWeekday): IsoDate {
  const nextMonth =
    month === 12 ? formatIsoDate(year + 1, 1, 1) : formatIsoDate(year, month + 1, 1);
  const lastDay = addDays(nextMonth, -1);
  const lastWd = getIsoWeekday(lastDay);
  const offset = (lastWd - weekday + 7) % 7;
  return addDays(lastDay, -offset);
}

function observeUsFederal(date: IsoDate): { date: IsoDate; observedFor?: IsoDate } {
  const wd = getIsoWeekday(date);
  if (wd === 6) {
    return { date: addDays(date, -1), observedFor: date };
  }
  if (wd === 7) {
    return { date: addDays(date, 1), observedFor: date };
  }
  return { date };
}

export function computeExpectedUsHolidays(year: SupportedYear): ExpectedUsHoliday[] {
  const entries: ExpectedUsHoliday[] = [];

  const pushObserved = (actual: IsoDate, name: string): void => {
    const obs = observeUsFederal(actual);
    if (obs.date.startsWith(`${year}-`)) {
      entries.push({
        date: obs.date,
        weekday: getIsoWeekday(obs.date),
        name,
        ...(obs.observedFor !== undefined ? { observedFor: obs.observedFor } : {}),
      });
    }
  };

  pushObserved(formatIsoDate(year, 1, 1), "New Year's Day");

  const mlk = nthWeekdayOfMonth(year, 1, 1, 3);
  entries.push({
    date: mlk,
    weekday: getIsoWeekday(mlk),
    name: 'Birthday of Martin Luther King, Jr.',
  });

  const presidents = nthWeekdayOfMonth(year, 2, 1, 3);
  entries.push({
    date: presidents,
    weekday: getIsoWeekday(presidents),
    name: "Washington's Birthday (Presidents' Day)",
  });

  const memorial = lastWeekdayOfMonth(year, 5, 1);
  entries.push({
    date: memorial,
    weekday: getIsoWeekday(memorial),
    name: 'Memorial Day',
  });

  pushObserved(formatIsoDate(year, 6, 19), 'Juneteenth National Independence Day');
  pushObserved(formatIsoDate(year, 7, 4), 'Independence Day');

  const labor = nthWeekdayOfMonth(year, 9, 1, 1);
  entries.push({
    date: labor,
    weekday: getIsoWeekday(labor),
    name: 'Labor Day',
  });

  const columbus = nthWeekdayOfMonth(year, 10, 1, 2);
  entries.push({
    date: columbus,
    weekday: getIsoWeekday(columbus),
    name: "Columbus Day / Indigenous Peoples' Day",
  });

  pushObserved(formatIsoDate(year, 11, 11), 'Veterans Day');

  const thanksgiving = nthWeekdayOfMonth(year, 11, 4, 4);
  entries.push({
    date: thanksgiving,
    weekday: getIsoWeekday(thanksgiving),
    name: 'Thanksgiving Day',
  });

  pushObserved(formatIsoDate(year, 12, 25), 'Christmas Day');

  // Check if next year's New Year's Day falls on Saturday (observed Dec 31 of current year)
  const nextJan1 = formatIsoDate(year + 1, 1, 1);
  if (getIsoWeekday(nextJan1) === 6) {
    pushObserved(nextJan1, `New Year's Day (Observed for ${year + 1})`);
  }

  return entries.sort((a, b) => a.date.localeCompare(b.date));
}

export function validateChileDataset(
  dataset: HolidayDataset,
  expectedYear: SupportedYear,
): string[] {
  const errors: string[] = [];

  if (dataset.year !== expectedYear) {
    errors.push(`Dataset year mismatch: got ${dataset.year}, expected ${expectedYear}`);
  }

  // Chronological & uniqueness & year check
  const seenDates = new Set<string>();
  for (let i = 0; i < dataset.holidays.length; i += 1) {
    const h = dataset.holidays[i];
    if (!h.date.startsWith(`${expectedYear}-`)) {
      errors.push(`Holiday ${h.date} (${h.name}) does not belong to year ${expectedYear}`);
    }
    if (seenDates.has(h.date)) {
      errors.push(`Duplicate holiday date: ${h.date}`);
    }
    seenDates.add(h.date);
    if (i > 0 && dataset.holidays[i - 1].date.localeCompare(h.date) >= 0) {
      errors.push(
        `Holidays are not strictly chronologically sorted at ${dataset.holidays[i - 1].date} -> ${h.date}`,
      );
    }
  }

  const expected = computeExpectedChileHolidays(expectedYear);
  const actualByDate = new Map(dataset.holidays.map((h) => [h.date, h]));
  const expectedByDate = new Map(expected.map((h) => [h.date, h]));

  for (const exp of expected) {
    const actual = actualByDate.get(exp.date);
    if (!actual) {
      errors.push(`Missing statutory Chilean holiday: ${exp.date} (${exp.name} — ${exp.law})`);
      continue;
    }
    if (getIsoWeekday(actual.date) !== exp.weekday) {
      errors.push(
        `Weekday mismatch for ${exp.date}: got ${getIsoWeekday(actual.date)}, expected ${exp.weekday}`,
      );
    }
    if (actual.type !== exp.type) {
      errors.push(`Type mismatch for ${exp.date}: got "${actual.type}", expected "${exp.type}"`);
    }
    if (actual.irrenunciable !== exp.irrenunciable) {
      errors.push(
        `Irrenunciable mismatch for ${exp.date}: got ${actual.irrenunciable}, expected ${exp.irrenunciable}`,
      );
    }
    if (actual.scope !== exp.scope) {
      errors.push(`Scope mismatch for ${exp.date}: got "${actual.scope}", expected "${exp.scope}"`);
    }
    if (actual.sector !== exp.sector) {
      errors.push(
        `Sector mismatch for ${exp.date}: got ${String(actual.sector)}, expected ${String(exp.sector)}`,
      );
    }
    if (JSON.stringify(actual.regions) !== JSON.stringify(exp.regions)) {
      errors.push(
        `Regions mismatch for ${exp.date}: got ${JSON.stringify(actual.regions)}, expected ${JSON.stringify(exp.regions)}`,
      );
    }
  }

  for (const actual of dataset.holidays) {
    if (!expectedByDate.has(actual.date)) {
      errors.push(`Unexpected extra Chilean holiday: ${actual.date} (${actual.name})`);
    }
  }

  return errors;
}

export function validateUsOverlayDataset(
  dataset: RemoteOverlayDataset,
  expectedYear: SupportedYear,
): string[] {
  const errors: string[] = [];

  if (dataset.year !== expectedYear) {
    errors.push(`US overlay year mismatch: got ${dataset.year}, expected ${expectedYear}`);
  }

  const seenDates = new Set<string>();
  for (let i = 0; i < dataset.holidays.length; i += 1) {
    const h = dataset.holidays[i];
    if (!h.date.startsWith(`${expectedYear}-`)) {
      errors.push(`US holiday ${h.date} (${h.name}) does not belong to year ${expectedYear}`);
    }
    if (seenDates.has(h.date)) {
      errors.push(`Duplicate US holiday date: ${h.date}`);
    }
    seenDates.add(h.date);
    if (i > 0 && dataset.holidays[i - 1].date.localeCompare(h.date) >= 0) {
      errors.push(
        `US holidays are not strictly chronologically sorted at ${dataset.holidays[i - 1].date} -> ${h.date}`,
      );
    }
  }

  const expected = computeExpectedUsHolidays(expectedYear);
  const actualByDate = new Map(dataset.holidays.map((h) => [h.date, h]));
  const expectedByDate = new Map(expected.map((h) => [h.date, h]));

  for (const exp of expected) {
    const actual = actualByDate.get(exp.date);
    if (!actual) {
      errors.push(`Missing US observed holiday: ${exp.date} (${exp.name})`);
      continue;
    }
    if (getIsoWeekday(actual.date) !== exp.weekday) {
      errors.push(
        `US weekday mismatch for ${exp.date}: got ${getIsoWeekday(actual.date)}, expected ${exp.weekday}`,
      );
    }
    if (actual.observedFor !== exp.observedFor) {
      errors.push(
        `US observedFor mismatch for ${exp.date}: got ${String(actual.observedFor)}, expected ${String(exp.observedFor)}`,
      );
    }
  }

  for (const actual of dataset.holidays) {
    if (!expectedByDate.has(actual.date)) {
      errors.push(`Unexpected extra US holiday: ${actual.date} (${actual.name})`);
    }
  }

  return errors;
}

async function runCli(): Promise<void> {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const allErrors: string[] = [];

  for (const year of SUPPORTED_YEARS) {
    const clPath = path.join(rootDir, 'data', 'holidays', `${year}.json`);
    const clRaw: unknown = JSON.parse(await readFile(clPath, 'utf-8'));
    const clParsed = HolidayDatasetSchema.safeParse(clRaw);
    if (!clParsed.success) {
      allErrors.push(`[CL ${year}] Schema validation failed: ${clParsed.error.message}`);
    } else {
      const clErrors = validateChileDataset(clParsed.data, year);
      for (const err of clErrors) {
        allErrors.push(`[CL ${year}] ${err}`);
      }
    }

    const usPath = path.join(rootDir, 'data', 'overlays', `us-${year}.json`);
    const usRaw: unknown = JSON.parse(await readFile(usPath, 'utf-8'));
    const usParsed = RemoteOverlayDatasetSchema.safeParse(usRaw);
    if (!usParsed.success) {
      allErrors.push(`[US ${year}] Schema validation failed: ${usParsed.error.message}`);
    } else {
      const usErrors = validateUsOverlayDataset(usParsed.data, year);
      for (const err of usErrors) {
        allErrors.push(`[US ${year}] ${err}`);
      }
    }
  }

  if (allErrors.length > 0) {
    console.error('Holiday dataset validation failed:');
    for (const err of allErrors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `Validated all Chilean statutory holiday datasets and US overlays for ${SUPPORTED_YEARS.join(', ')} (100% parity).`,
  );
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  await runCli();
}
