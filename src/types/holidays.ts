import { z } from 'zod';

export type IsoDate = `${number}-${string}-${string}`;

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidIsoDate(value: string): value is IsoDate {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

export const IsoDateSchema = z.string().refine((value): value is IsoDate => isValidIsoDate(value), {
  message: 'Invalid ISO calendar date (YYYY-MM-DD)',
});

export const SUPPORTED_YEARS = [2027, 2028] as const;
export type SupportedYear = (typeof SUPPORTED_YEARS)[number];

export const SupportedYearSchema = z.union([z.literal(2027), z.literal(2028)]);

export const CHILE_REGION_CODES = [
  'CL-AP',
  'CL-TA',
  'CL-AN',
  'CL-AT',
  'CL-CO',
  'CL-VS',
  'CL-RM',
  'CL-LI',
  'CL-ML',
  'CL-NB',
  'CL-NB-CHILLAN',
  'CL-BI',
  'CL-AR',
  'CL-LR',
  'CL-LL',
  'CL-AI',
  'CL-MA',
] as const;

export type ChileRegionCode = (typeof CHILE_REGION_CODES)[number];

export const ChileRegionCodeSchema = z.enum(CHILE_REGION_CODES);

export interface RegionOption {
  code: ChileRegionCode;
  label: string;
  hasRegionalHoliday: boolean;
}

export const CHILE_REGIONS: readonly RegionOption[] = [
  {
    code: 'CL-AP',
    label: 'Arica y Parinacota (feriado 7 jun)',
    hasRegionalHoliday: true,
  },
  { code: 'CL-TA', label: 'Tarapacá', hasRegionalHoliday: false },
  { code: 'CL-AN', label: 'Antofagasta', hasRegionalHoliday: false },
  { code: 'CL-AT', label: 'Atacama', hasRegionalHoliday: false },
  { code: 'CL-CO', label: 'Coquimbo', hasRegionalHoliday: false },
  { code: 'CL-VS', label: 'Valparaíso', hasRegionalHoliday: false },
  { code: 'CL-RM', label: 'Región Metropolitana', hasRegionalHoliday: false },
  { code: 'CL-LI', label: "O'Higgins", hasRegionalHoliday: false },
  { code: 'CL-ML', label: 'Maule', hasRegionalHoliday: false },
  { code: 'CL-NB', label: 'Ñuble (otras comunas)', hasRegionalHoliday: false },
  {
    code: 'CL-NB-CHILLAN',
    label: 'Ñuble — Chillán y Chillán Viejo (feriado 20 ago)',
    hasRegionalHoliday: true,
  },
  { code: 'CL-BI', label: 'Biobío', hasRegionalHoliday: false },
  { code: 'CL-AR', label: 'La Araucanía', hasRegionalHoliday: false },
  { code: 'CL-LR', label: 'Los Ríos', hasRegionalHoliday: false },
  { code: 'CL-LL', label: 'Los Lagos', hasRegionalHoliday: false },
  { code: 'CL-AI', label: 'Aysén', hasRegionalHoliday: false },
  { code: 'CL-MA', label: 'Magallanes y Antártica Chilena', hasRegionalHoliday: false },
] as const;

export type HolidayType = 'civil' | 'religioso';
export const HolidayTypeSchema = z.enum(['civil', 'religioso']);

export type HolidayScope = 'national' | 'regional' | 'sector';
export const HolidayScopeSchema = z.enum(['national', 'regional', 'sector']);

export type HolidaySector = 'bancario' | null;
export const HolidaySectorSchema = z.literal('bancario').nullable();

export interface HolidayRecord {
  date: IsoDate;
  name: string;
  type: HolidayType;
  irrenunciable: boolean;
  scope: HolidayScope;
  regions: ChileRegionCode[];
  sector: HolidaySector;
  law: string;
  notes?: string;
}

export const HolidayRecordSchema = z.object({
  date: IsoDateSchema,
  name: z.string().min(1),
  type: HolidayTypeSchema,
  irrenunciable: z.boolean(),
  scope: HolidayScopeSchema,
  regions: z.array(ChileRegionCodeSchema),
  sector: HolidaySectorSchema,
  law: z.string().min(1),
  notes: z.string().min(1).optional(),
});

export interface HolidayDataset {
  year: SupportedYear;
  country: 'CL';
  holidays: HolidayRecord[];
}

export const HolidayDatasetSchema = z.object({
  year: SupportedYearSchema,
  country: z.literal('CL'),
  holidays: z.array(HolidayRecordSchema).min(1),
});

export type RemotePackId = 'none' | 'us';
export const RemotePackIdSchema = z.enum(['none', 'us']);

export interface RemoteHolidayRecord {
  date: IsoDate;
  name: string;
  observedFor?: IsoDate;
  notes?: string;
}

export const RemoteHolidayRecordSchema = z.object({
  date: IsoDateSchema,
  name: z.string().min(1),
  observedFor: IsoDateSchema.optional(),
  notes: z.string().min(1).optional(),
});

export interface RemoteOverlayDataset {
  year: SupportedYear;
  pack: Exclude<RemotePackId, 'none'>;
  countryNameEs: string;
  holidays: RemoteHolidayRecord[];
}

export const RemoteOverlayDatasetSchema = z.object({
  year: SupportedYearSchema,
  pack: z.literal('us'),
  countryNameEs: z.string().min(1),
  holidays: z.array(RemoteHolidayRecordSchema).min(1),
});
