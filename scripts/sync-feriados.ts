import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { formatIsoDate } from '../src/engine/calendar';
import {
  HolidayDatasetSchema,
  SUPPORTED_YEARS,
  type HolidayDataset,
  type HolidayRecord,
  type IsoDate,
  type SupportedYear,
} from '../src/types';
import { computeExpectedChileHolidays, validateChileDataset } from './validate-holidays';

const UPSTREAM_BASE_URL = 'https://feriados.devschile.cl/api/holidays';

const UpstreamHolidaySchema = z.object({
  mes: z.number().int().min(1).max(12),
  dia: z.number().int().min(1).max(31),
  dia_semana: z.string().min(1),
  descripcion: z.string().min(1),
  tipo: z.enum(['civil', 'religioso']),
  irrenunciable: z.boolean(),
});

const UpstreamResponseSchema = z.object({
  year: z.number().int(),
  feriados: z.record(z.string(), z.array(UpstreamHolidaySchema)),
});

type UpstreamHoliday = z.infer<typeof UpstreamHolidaySchema>;

async function fetchUpstreamYear(year: SupportedYear): Promise<Map<IsoDate, UpstreamHoliday>> {
  const url = `${UPSTREAM_BASE_URL}/${year}`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Upstream request failed for ${url}: HTTP ${response.status}`);
  }
  const json: unknown = await response.json();
  const parsed = UpstreamResponseSchema.parse(json);
  if (parsed.year !== year) {
    throw new Error(`Upstream year mismatch: requested ${year}, received ${parsed.year}`);
  }

  const byDate = new Map<IsoDate, UpstreamHoliday>();
  for (const monthEntries of Object.values(parsed.feriados)) {
    for (const item of monthEntries) {
      const date = formatIsoDate(year, item.mes, item.dia);
      byDate.set(date, item);
    }
  }
  return byDate;
}

async function readExistingSnapshot(filePath: string): Promise<Map<IsoDate, HolidayRecord>> {
  try {
    const raw: unknown = JSON.parse(await readFile(filePath, 'utf-8'));
    const parsed = HolidayDatasetSchema.parse(raw);
    return new Map(parsed.holidays.map((h) => [h.date, h]));
  } catch {
    return new Map();
  }
}

async function syncYear(rootDir: string, year: SupportedYear): Promise<void> {
  const filePath = path.join(rootDir, 'data', 'holidays', `${year}.json`);
  const existingByDate = await readExistingSnapshot(filePath);
  const upstreamByDate = await fetchUpstreamYear(year);
  const statutory = computeExpectedChileHolidays(year);

  const reconciled: HolidayRecord[] = [];
  for (const exp of statutory) {
    const existing = existingByDate.get(exp.date);
    const upstream = upstreamByDate.get(exp.date);

    if (!upstream && exp.scope === 'national') {
      console.warn(
        `[sync ${year}] Upstream omitted statutory national holiday ${exp.date} (${exp.name} — ${exp.law}); enforcing statutory entry.`,
      );
    }

    const record: HolidayRecord = {
      date: exp.date,
      name: existing?.name ?? upstream?.descripcion ?? exp.name,
      type: exp.type,
      irrenunciable: exp.irrenunciable,
      scope: exp.scope,
      regions: [...exp.regions],
      sector: exp.sector,
      law: existing?.law ?? exp.law,
      ...(existing?.notes !== undefined ? { notes: existing.notes } : {}),
    };
    reconciled.push(record);
  }

  const dataset: HolidayDataset = HolidayDatasetSchema.parse({
    year,
    country: 'CL',
    holidays: reconciled.sort((a, b) => a.date.localeCompare(b.date)),
  });

  const errors = validateChileDataset(dataset, year);
  if (errors.length > 0) {
    throw new Error(`Post-sync statutory validation failed for ${year}:\n${errors.join('\n')}`);
  }

  await writeFile(filePath, `${JSON.stringify(dataset, null, 2)}\n`, 'utf-8');
  console.log(
    `[sync ${year}] Wrote verified snapshot to ${filePath} (${dataset.holidays.length} entries).`,
  );
}

async function main(): Promise<void> {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const year of SUPPORTED_YEARS) {
    await syncYear(rootDir, year);
  }
}

await main();
