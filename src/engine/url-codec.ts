import {
  DEFAULT_PLANNER_PROFILE,
  PlannerProfileSchema,
  UrlPlanPayloadSchema,
  type IsoDate,
  type ManualOverrideState,
  type PlannerProfile,
  type SupportedYear,
  type UrlPlanPayload,
} from '@/types';

const HASH_PREFIX = '#plan=';
const MAX_HASH_LENGTH = 8192;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export type DecodeHashError =
  'invalid_format' | 'payload_too_large' | 'schema_invalid' | 'year_mismatch';

export type DecodeHashResult =
  | { ok: true; profile: PlannerProfile }
  | { ok: false; error: DecodeHashError; decodedYear?: number };

function encodeBase64Url(input: string): string {
  const bytes = textEncoder.encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

function decodeBase64Url(payload: string): string {
  const normalized = payload.replaceAll('-', '+').replaceAll('_', '/');
  const paddingLength = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(paddingLength);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return textDecoder.decode(bytes);
}

function canonicalizeOverrides(
  overrides: Record<IsoDate, ManualOverrideState>,
): Record<IsoDate, ManualOverrideState> {
  const sorted: Record<IsoDate, ManualOverrideState> = {};
  const keys = (Object.keys(overrides) as IsoDate[]).sort((a, b) => a.localeCompare(b));
  for (const key of keys) {
    sorted[key] = overrides[key];
  }
  return sorted;
}

function deepEqualJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function encodePlanToHash(profile: PlannerProfile): string {
  const validated = PlannerProfileSchema.parse(profile);
  const defaults = DEFAULT_PLANNER_PROFILE(validated.year);

  const normalizedSchedule =
    validated.schedule.kind === 'weekly'
      ? {
          ...validated.schedule,
          workdays: [...validated.schedule.workdays].sort((a, b) => a - b),
        }
      : validated.schedule;

  const normalizedBlackouts = [...validated.blackoutMonths].sort((a, b) => a - b);
  const normalizedOverrides = canonicalizeOverrides(validated.manualOverrides);

  const payload: UrlPlanPayload = {
    v: 1,
    year: validated.year,
  };

  if (!deepEqualJson(normalizedSchedule, defaults.schedule)) {
    payload.schedule = normalizedSchedule;
  }
  if (validated.region !== defaults.region) {
    payload.region = validated.region;
  }
  if (validated.includeBankHoliday !== defaults.includeBankHoliday) {
    payload.includeBankHoliday = validated.includeBankHoliday;
  }
  if (!deepEqualJson(validated.visperas, defaults.visperas)) {
    payload.visperas = validated.visperas;
  }
  if (validated.remotePack !== defaults.remotePack) {
    payload.remotePack = validated.remotePack;
  }
  if (validated.remoteOverlayMode !== defaults.remoteOverlayMode) {
    payload.remoteOverlayMode = validated.remoteOverlayMode;
  }
  if (validated.lockedDates.length > 0) {
    payload.lockedDates = validated.lockedDates;
  }
  if (validated.legalDays !== defaults.legalDays) {
    payload.legalDays = validated.legalDays;
  }
  if (validated.adminDays !== defaults.adminDays) {
    payload.adminDays = validated.adminDays;
  }
  if (validated.enforceArt70 !== defaults.enforceArt70) {
    payload.enforceArt70 = validated.enforceArt70;
  }
  if (normalizedBlackouts.length > 0) {
    payload.blackoutMonths = normalizedBlackouts;
  }
  if (validated.optimizationMode !== defaults.optimizationMode) {
    payload.optimizationMode = validated.optimizationMode;
  }
  if (validated.maxxingDays !== defaults.maxxingDays) {
    payload.maxxingDays = validated.maxxingDays;
  }
  if (validated.maxxingWindowStart !== defaults.maxxingWindowStart) {
    payload.maxxingWindowStart = validated.maxxingWindowStart;
  }
  if (validated.maxxingAllowedMonths.length > 0) {
    payload.maxxingAllowedMonths = [...validated.maxxingAllowedMonths].sort((a, b) => a - b);
  }
  if (Object.keys(normalizedOverrides).length > 0) {
    payload.manualOverrides = normalizedOverrides;
  }

  return `${HASH_PREFIX}${encodeBase64Url(JSON.stringify(payload))}`;
}

export function decodePlanFromHash(hash: string, expectedYear: SupportedYear): DecodeHashResult {
  if (hash.length > MAX_HASH_LENGTH) {
    return { ok: false, error: 'payload_too_large' };
  }

  const trimmed = hash.trim();
  const withoutHash = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  if (!withoutHash.startsWith('plan=')) {
    return { ok: false, error: 'invalid_format' };
  }

  const encoded = withoutHash.slice('plan='.length);
  if (encoded.length === 0 || !BASE64URL_PATTERN.test(encoded)) {
    return { ok: false, error: 'invalid_format' };
  }

  let parsed: unknown;
  try {
    const json = decodeBase64Url(encoded);
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: 'invalid_format' };
  }

  const payloadCheck = UrlPlanPayloadSchema.safeParse(parsed);
  if (!payloadCheck.success) {
    return { ok: false, error: 'schema_invalid' };
  }

  const payload = payloadCheck.data;
  if (payload.year !== expectedYear) {
    return { ok: false, error: 'year_mismatch', decodedYear: payload.year };
  }

  const defaults = DEFAULT_PLANNER_PROFILE(expectedYear);
  const merged: PlannerProfile = {
    ...defaults,
    ...(payload.schedule !== undefined ? { schedule: payload.schedule } : {}),
    ...(payload.region !== undefined ? { region: payload.region } : {}),
    ...(payload.includeBankHoliday !== undefined
      ? { includeBankHoliday: payload.includeBankHoliday }
      : {}),
    ...(payload.visperas !== undefined ? { visperas: payload.visperas } : {}),
    ...(payload.remotePack !== undefined ? { remotePack: payload.remotePack } : {}),
    ...(payload.remoteOverlayMode !== undefined
      ? { remoteOverlayMode: payload.remoteOverlayMode }
      : {}),
    ...(payload.lockedDates !== undefined ? { lockedDates: payload.lockedDates } : {}),
    ...(payload.legalDays !== undefined ? { legalDays: payload.legalDays } : {}),
    ...(payload.adminDays !== undefined ? { adminDays: payload.adminDays } : {}),
    ...(payload.enforceArt70 !== undefined ? { enforceArt70: payload.enforceArt70 } : {}),
    ...(payload.blackoutMonths !== undefined ? { blackoutMonths: payload.blackoutMonths } : {}),
    ...(payload.optimizationMode !== undefined
      ? { optimizationMode: payload.optimizationMode }
      : {}),
    ...(payload.maxxingDays !== undefined ? { maxxingDays: payload.maxxingDays } : {}),
    ...(payload.maxxingWindowStart !== undefined
      ? { maxxingWindowStart: payload.maxxingWindowStart }
      : {}),
    ...(payload.maxxingAllowedMonths !== undefined
      ? { maxxingAllowedMonths: payload.maxxingAllowedMonths }
      : {}),
    ...(payload.manualOverrides !== undefined ? { manualOverrides: payload.manualOverrides } : {}),
  };

  const finalCheck = PlannerProfileSchema.safeParse(merged);
  if (!finalCheck.success) {
    return { ok: false, error: 'schema_invalid' };
  }

  return { ok: true, profile: finalCheck.data };
}
