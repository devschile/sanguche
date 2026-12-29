import { z } from 'zod';
import {
  ChileRegionCodeSchema,
  IsoDateSchema,
  RemotePackIdSchema,
  SupportedYearSchema,
  type ChileRegionCode,
  type HolidayRecord,
  type IsoDate,
  type RemoteHolidayRecord,
  type RemotePackId,
  type SupportedYear,
} from './holidays';

export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const IsoWeekdaySchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
]);

export type SchedulePreset = 'lv' | 'ls' | 'lj' | 'custom';
export const SchedulePresetSchema = z.enum(['lv', 'ls', 'lj', 'custom']);

export type ShiftPreset = '4x4' | '7x7' | '14x14' | 'custom';
export const ShiftPresetSchema = z.enum(['4x4', '7x7', '14x14', 'custom']);

export type VisperaMode = 'normal' | 'half' | 'off';
export const VisperaModeSchema = z.enum(['normal', 'half', 'off']);

export type RemoteOverlayMode = 'observe-cl' | 'observe-client' | 'highlight-overlaps';
export const RemoteOverlayModeSchema = z.enum([
  'observe-cl',
  'observe-client',
  'highlight-overlaps',
]);

export type OptimizationMode =
  'max-multiplier' | 'pure-sandwiches' | 'distributed' | 'vacaciones-maxxing';
export const OptimizationModeSchema = z.enum([
  'max-multiplier',
  'pure-sandwiches',
  'distributed',
  'vacaciones-maxxing',
]);

export type PtoSource = 'legal' | 'admin';
export type ManualOverrideState = 'on' | 'off';
export const ManualOverrideStateSchema = z.enum(['on', 'off']);

export type WorkSchedule =
  | { kind: 'weekly'; preset: SchedulePreset; workdays: IsoWeekday[] }
  | { kind: 'shift'; preset: ShiftPreset; onDays: number; offDays: number; anchorDate: IsoDate };

export const WorkScheduleSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('weekly'),
    preset: SchedulePresetSchema,
    workdays: z
      .array(IsoWeekdaySchema)
      .max(7)
      .refine((days) => new Set(days).size === days.length, {
        message: 'Workdays must not contain duplicates',
      }),
  }),
  z.object({
    kind: z.literal('shift'),
    preset: ShiftPresetSchema,
    onDays: z.number().int().min(1).max(60),
    offDays: z.number().int().min(1).max(60),
    anchorDate: IsoDateSchema,
  }),
]);

export interface VisperasConfig {
  sep17: VisperaMode;
  dec24: VisperaMode;
  dec31: VisperaMode;
}

export const VisperasConfigSchema = z.object({
  sep17: VisperaModeSchema,
  dec24: VisperaModeSchema,
  dec31: VisperaModeSchema,
});

export interface LockedDateEntry {
  date: IsoDate;
  label: string;
  kind: 'company-off' | 'personal-pto';
}

export const LockedDateEntrySchema = z.object({
  date: IsoDateSchema,
  label: z.string().trim().min(1).max(80),
  kind: z.enum(['company-off', 'personal-pto']),
});

export interface PlannerProfile {
  year: SupportedYear;
  schedule: WorkSchedule;
  region: ChileRegionCode;
  includeBankHoliday: boolean;
  visperas: VisperasConfig;
  remotePack: RemotePackId;
  remoteOverlayMode: RemoteOverlayMode;
  lockedDates: LockedDateEntry[];
  legalDays: number;
  adminDays: number;
  enforceArt70: boolean;
  blackoutMonths: number[];
  optimizationMode: OptimizationMode;
  maxxingDays: number | null;
  maxxingWindowStart: IsoDate | null;
  maxxingAllowedMonths: number[];
  manualOverrides: Record<IsoDate, ManualOverrideState>;
  /** Shows the "Multiplicador" KPI everywhere in the UI. Off by default. */
  showMultiplier: boolean;
}

export const PlannerProfileSchema = z.object({
  year: SupportedYearSchema,
  schedule: WorkScheduleSchema,
  region: ChileRegionCodeSchema,
  includeBankHoliday: z.boolean(),
  visperas: VisperasConfigSchema,
  remotePack: RemotePackIdSchema,
  remoteOverlayMode: RemoteOverlayModeSchema,
  lockedDates: z.array(LockedDateEntrySchema).max(50),
  legalDays: z.number().int().min(1).max(40),
  adminDays: z.number().int().min(0).max(10),
  enforceArt70: z.boolean(),
  blackoutMonths: z
    .array(z.number().int().min(1).max(12))
    .max(12)
    .refine((months) => new Set(months).size === months.length, {
      message: 'Blackout months must not contain duplicates',
    }),
  optimizationMode: OptimizationModeSchema,
  maxxingDays: z.number().int().min(1).max(50).nullable().default(null),
  maxxingWindowStart: IsoDateSchema.nullable().default(null),
  maxxingAllowedMonths: z
    .array(z.number().int().min(1).max(12))
    .max(12)
    .refine((months) => new Set(months).size === months.length, {
      message: 'Allowed months must not contain duplicates',
    })
    .default([]),
  manualOverrides: z
    .record(IsoDateSchema, ManualOverrideStateSchema)
    .refine((overrides) => Object.keys(overrides).length <= 366, {
      message: 'Manual overrides cannot exceed 366 dates',
    }),
  showMultiplier: z.boolean().default(false),
});

export interface StoredPlan {
  version: 1;
  profile: PlannerProfile;
}

export const StoredPlanSchema = z.object({
  version: z.literal(1),
  profile: PlannerProfileSchema,
});

export const UrlPlanPayloadSchema = PlannerProfileSchema.partial().extend({
  v: z.literal(1),
  year: SupportedYearSchema,
});

export type UrlPlanPayload = z.infer<typeof UrlPlanPayloadSchema>;

export function DEFAULT_PLANNER_PROFILE(year: SupportedYear): PlannerProfile {
  return {
    year,
    schedule: {
      kind: 'weekly',
      preset: 'lv',
      workdays: [1, 2, 3, 4, 5],
    },
    region: 'CL-RM',
    includeBankHoliday: false,
    visperas: {
      sep17: 'normal',
      dec24: 'normal',
      dec31: 'normal',
    },
    remotePack: 'none',
    remoteOverlayMode: 'observe-cl',
    lockedDates: [],
    legalDays: 15,
    adminDays: 0,
    enforceArt70: false,
    blackoutMonths: [],
    optimizationMode: 'max-multiplier',
    maxxingDays: null,
    maxxingWindowStart: null,
    maxxingAllowedMonths: [],
    manualOverrides: {},
    showMultiplier: false,
  };
}

export type DayCategory =
  | 'workday'
  | 'rest'
  | 'holiday-national'
  | 'holiday-irrenunciable'
  | 'holiday-regional'
  | 'holiday-bank'
  | 'company-off'
  | 'pto-legal'
  | 'pto-admin'
  | 'remote-off';

export interface ResolvedDay {
  date: IsoDate;
  month: number;
  day: number;
  weekday: IsoWeekday;
  category: DayCategory;
  isWorkdayBase: boolean;
  isFree: boolean;
  isPto: boolean;
  ptoSource: PtoSource | null;
  ptoCost: 0 | 0.5 | 1;
  isHalfDayVispera: boolean;
  isLockedOn: boolean;
  isLockedOff: boolean;
  isBlackout: boolean;
  isRemoteHoliday: boolean;
  isRemoteBridgeHint: boolean;
  holiday: HolidayRecord | null;
  remoteHoliday: RemoteHolidayRecord | null;
  lockedEntry: LockedDateEntry | null;
}

export interface BreakBlock {
  id: string;
  startDate: IsoDate;
  endDate: IsoDate;
  totalDays: number;
  ptoDates: IsoDate[];
  ptoCost: number;
  legalPtoCost: number;
  adminPtoCost: number;
  holidayNames: string[];
  returnToWorkDate: IsoDate | null;
  multiplier: number;
  includesPto: boolean;
}

export interface SandwichOpportunity {
  id: string;
  title: string;
  startDate: IsoDate;
  endDate: IsoDate;
  ptoDates: IsoDate[];
  ptoCost: number;
  totalDaysOff: number;
  multiplier: number;
  holidayNames: string[];
  isApplied: boolean;
  isBlockedByBlackout: boolean;
}

export interface PlanKpis {
  ptoUsedTotal: number;
  ptoUsedLegal: number;
  ptoUsedAdmin: number;
  ptoRemainingTotal: number;
  ptoRemainingLegal: number;
  ptoRemainingAdmin: number;
  totalFreeDaysAchieved: number;
  multiplier: number;
  longestBreakDays: number;
  totalYearFreeDays: number;
  art70Satisfied: boolean;
  overBudget: boolean;
}

export interface MaxxingWindowOption {
  id: string;
  title: string;
  startDate: IsoDate;
  endDate: IsoDate;
  ptoDates: IsoDate[];
  ptoCost: number;
  totalDaysOff: number;
  bonusFreeDays: number;
  multiplier: number;
  holidayNames: string[];
  returnToWorkDate: IsoDate | null;
  isSelected: boolean;
}

export interface MaxxingSweetSpot {
  requestedDays: number;
  ptoCost: number;
  totalDaysOff: number;
  bonusFreeDays: number;
  savedDays: number;
  multiplier: number;
  startDate: IsoDate;
  endDate: IsoDate;
  holidayNames: string[];
  isActive: boolean;
}

export interface VacacionesMaxxingSummary {
  fullBudgetDays: number;
  effectiveTargetDays: number;
  usingFullBudget: boolean;
  selectedWindow: MaxxingWindowOption | null;
  options: MaxxingWindowOption[];
  sweetSpots: MaxxingSweetSpot[];
}

export interface PlanResult {
  year: SupportedYear;
  profile: PlannerProfile;
  days: ResolvedDay[];
  breaks: BreakBlock[];
  plannedBreaks: BreakBlock[];
  topSandwiches: SandwichOpportunity[];
  vacacionesMaxxing: VacacionesMaxxingSummary;
  kpis: PlanKpis;
  warnings: string[];
}
