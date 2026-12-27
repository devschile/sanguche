import {
  PlannerProfileSchema,
  StoredPlanSchema,
  type PlannerProfile,
  type StoredPlan,
  type SupportedYear,
} from '@/types';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STORAGE_KEY_PREFIX = 'sanguche:plan:v1';

export function getStorageKey(year: SupportedYear): string {
  return `${STORAGE_KEY_PREFIX}:${year}`;
}

function resolveStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit !== undefined) {
    return explicit;
  }
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadStoredProfile(
  year: SupportedYear,
  storage?: StorageLike | null,
): PlannerProfile | null {
  const target = resolveStorage(storage);
  if (!target) {
    return null;
  }

  try {
    const raw = target.getItem(getStorageKey(year));
    if (raw === null) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    const result = StoredPlanSchema.safeParse(parsed);
    if (!result.success) {
      return null;
    }
    if (result.data.profile.year !== year) {
      return null;
    }
    return result.data.profile;
  } catch {
    return null;
  }
}

export function saveStoredProfile(profile: PlannerProfile, storage?: StorageLike | null): boolean {
  const target = resolveStorage(storage);
  if (!target) {
    return false;
  }

  try {
    const validated = PlannerProfileSchema.parse(profile);
    const payload: StoredPlan = {
      version: 1,
      profile: validated,
    };
    target.setItem(getStorageKey(validated.year), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredProfile(year: SupportedYear, storage?: StorageLike | null): boolean {
  const target = resolveStorage(storage);
  if (!target) {
    return false;
  }

  try {
    target.removeItem(getStorageKey(year));
    return true;
  } catch {
    return false;
  }
}
