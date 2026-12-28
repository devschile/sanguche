import { describe, expect, it } from 'vitest';
import {
  clearStoredProfile,
  decodePlanFromHash,
  encodePlanToHash,
  getStorageKey,
  loadStoredProfile,
  saveStoredProfile,
  type StorageLike,
} from '@/engine';
import { DEFAULT_PLANNER_PROFILE, type IsoDate, type PlannerProfile } from '@/types';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

describe('URL hash codec (encodePlanToHash / decodePlanFromHash)', () => {
  it('encodes default profile compactly and round-trips UTF-8 Spanish labels and full profiles', () => {
    const defaultProfile = DEFAULT_PLANNER_PROFILE(2027);
    const defaultHash = encodePlanToHash(defaultProfile);
    expect(defaultHash.startsWith('#plan=')).toBe(true);
    expect(defaultHash.length).toBeLessThan(40);
    expect(decodePlanFromHash(defaultHash, 2027)).toEqual({ ok: true, profile: defaultProfile });

    const customized: PlannerProfile = {
      ...defaultProfile,
      schedule: { kind: 'weekly', preset: 'lj', workdays: [4, 2, 1, 3] },
      region: 'CL-NB-CHILLAN',
      includeBankHoliday: true,
      visperas: { sep17: 'off', dec24: 'half', dec31: 'half' },
      remotePack: 'us',
      remoteOverlayMode: 'highlight-overlaps',
      lockedDates: [
        { date: '2027-04-12', label: 'Cumpleaños de Ñoño (día libre)', kind: 'company-off' },
        { date: '2027-05-10', label: 'Trámite médico', kind: 'personal-pto' },
      ],
      legalDays: 18,
      adminDays: 3,
      enforceArt70: true,
      blackoutMonths: [12, 3],
      optimizationMode: 'distributed',
      manualOverrides: {
        '2027-09-16': 'on',
        '2027-05-20': 'off',
      },
    };

    const hash = encodePlanToHash(customized);
    const decoded = decodePlanFromHash(hash, 2027);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.profile.region).toBe('CL-NB-CHILLAN');
      expect(decoded.profile.lockedDates[0].label).toBe('Cumpleaños de Ñoño (día libre)');
      expect(decoded.profile.schedule).toEqual({
        kind: 'weekly',
        preset: 'lj',
        workdays: [1, 2, 3, 4],
      });
      expect(decoded.profile.blackoutMonths).toEqual([3, 12]);
      expect(decoded.profile.manualOverrides).toEqual({
        '2027-05-20': 'off',
        '2027-09-16': 'on',
      });
    }

    // Shift schedule round-trip
    const shiftProfile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2028),
      schedule: { kind: 'shift', preset: '4x4', onDays: 4, offDays: 4, anchorDate: '2028-02-29' },
    };
    const shiftDecoded = decodePlanFromHash(encodePlanToHash(shiftProfile), 2028);
    expect(shiftDecoded).toEqual({ ok: true, profile: shiftProfile });
  });

  it('rejects oversized, malformed, corrupt, invalid-date, out-of-range, and cross-year hashes cleanly', () => {
    expect(decodePlanFromHash(`#plan=${'a'.repeat(9000)}`, 2027)).toEqual({
      ok: false,
      error: 'payload_too_large',
    });

    expect(decodePlanFromHash('', 2027)).toEqual({ ok: false, error: 'invalid_format' });
    expect(decodePlanFromHash('#other=abc', 2027)).toEqual({ ok: false, error: 'invalid_format' });
    expect(decodePlanFromHash('#plan=', 2027)).toEqual({ ok: false, error: 'invalid_format' });
    expect(decodePlanFromHash('#plan=not+valid!base64', 2027)).toEqual({
      ok: false,
      error: 'invalid_format',
    });
    expect(decodePlanFromHash('#plan=bm90LWpzb24', 2027)).toEqual({
      ok: false,
      error: 'invalid_format',
    });

    // Cross-year mismatch
    const hash2028 = encodePlanToHash(DEFAULT_PLANNER_PROFILE(2028));
    expect(decodePlanFromHash(hash2028, 2027)).toEqual({
      ok: false,
      error: 'year_mismatch',
      decodedYear: 2028,
    });

    // Schema invalid: impossible calendar date 2027-02-29
    const badDatePayload = Buffer.from(
      JSON.stringify({ v: 1, year: 2027, manualOverrides: { '2027-02-29': 'on' } }),
    ).toString('base64url');
    expect(decodePlanFromHash(`#plan=${badDatePayload}`, 2027)).toEqual({
      ok: false,
      error: 'schema_invalid',
    });

    // Schema invalid: out-of-range legalDays
    const badBudgetPayload = Buffer.from(
      JSON.stringify({ v: 1, year: 2027, legalDays: 999 }),
    ).toString('base64url');
    expect(decodePlanFromHash(`#plan=${badBudgetPayload}`, 2027)).toEqual({
      ok: false,
      error: 'schema_invalid',
    });

    // Schema invalid: >50 lockedDates
    const tooManyLocked = Array.from({ length: 51 }, (_, idx) => ({
      date: `2027-01-${String((idx % 28) + 1).padStart(2, '0')}` as IsoDate,
      label: `Day ${idx}`,
      kind: 'company-off',
    }));
    const badLockedPayload = Buffer.from(
      JSON.stringify({ v: 1, year: 2027, lockedDates: tooManyLocked }),
    ).toString('base64url');
    expect(decodePlanFromHash(`#plan=${badLockedPayload}`, 2027)).toEqual({
      ok: false,
      error: 'schema_invalid',
    });

    // Schema invalid: negative/float/zero day budgets and invalid maxxing fields
    for (const invalidPayload of [
      { v: 1, year: 2027, legalDays: -5 },
      { v: 1, year: 2027, legalDays: 0 },
      { v: 1, year: 2027, adminDays: -1 },
      { v: 1, year: 2027, legalDays: 12.5 },
      { v: 1, year: 2027, maxxingDays: 0 },
      { v: 1, year: 2027, maxxingDays: -3 },
      { v: 1, year: 2027, maxxingDays: 51 },
      { v: 1, year: 2027, maxxingWindowStart: '2027-02-29' },
      { v: 1, year: 2027, maxxingAllowedMonths: [0] },
      { v: 1, year: 2027, maxxingAllowedMonths: [13] },
      { v: 1, year: 2027, maxxingAllowedMonths: [9, 9] },
    ]) {
      const encoded = Buffer.from(JSON.stringify(invalidPayload)).toString('base64url');
      expect(decodePlanFromHash(`#plan=${encoded}`, 2027)).toEqual({
        ok: false,
        error: 'schema_invalid',
      });
    }
  });

  it('round-trips vacaciones-maxxing mode with maxxingDays, maxxingWindowStart and maxxingAllowedMonths cleanly', () => {
    const maxxingProfile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2028),
      optimizationMode: 'vacaciones-maxxing',
      maxxingDays: 13,
      maxxingWindowStart: '2028-09-16',
      maxxingAllowedMonths: [9, 10],
    };

    const hash = encodePlanToHash(maxxingProfile);
    const decoded = decodePlanFromHash(hash, 2028);
    expect(decoded).toEqual({ ok: true, profile: maxxingProfile });
  });
});

describe('versioned localStorage helpers', () => {
  it('saves, loads, and clears versioned sanguche:plan:v1:{year} entries', () => {
    expect(getStorageKey(2027)).toBe('sanguche:plan:v1:2027');
    expect(getStorageKey(2028)).toBe('sanguche:plan:v1:2028');

    const storage = createMemoryStorage();
    expect(loadStoredProfile(2027, storage)).toBeNull();

    const profile: PlannerProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      legalDays: 20,
      region: 'CL-AP',
      optimizationMode: 'vacaciones-maxxing',
      maxxingDays: 12,
      maxxingWindowStart: '2027-09-17',
    };
    expect(saveStoredProfile(profile, storage)).toBe(true);
    expect(loadStoredProfile(2027, storage)).toEqual(profile);
    expect(loadStoredProfile(2028, storage)).toBeNull();

    expect(clearStoredProfile(2027, storage)).toBe(true);
    expect(loadStoredProfile(2027, storage)).toBeNull();
  });

  it('loads legacy v1 localStorage entries that predate maxxingDays and maxxingWindowStart', () => {
    const storage = createMemoryStorage();
    const {
      maxxingDays: _omittedDays,
      maxxingWindowStart: _omittedStart,
      ...legacyProfile
    } = DEFAULT_PLANNER_PROFILE(2027);
    void _omittedDays;
    void _omittedStart;

    storage.setItem(
      getStorageKey(2027),
      JSON.stringify({
        version: 1,
        profile: { ...legacyProfile, legalDays: 18, region: 'CL-VS' },
      }),
    );

    const loaded = loadStoredProfile(2027, storage);
    expect(loaded).toEqual({
      ...DEFAULT_PLANNER_PROFILE(2027),
      legalDays: 18,
      region: 'CL-VS',
      maxxingDays: null,
      maxxingWindowStart: null,
    });
  });

  it('degrades safely on corrupt JSON, schema mismatch, year mismatch, null storage (SSR), and quota errors', () => {
    const storage = createMemoryStorage();
    storage.setItem(getStorageKey(2027), '{corrupt json');
    expect(loadStoredProfile(2027, storage)).toBeNull();

    storage.setItem(getStorageKey(2027), JSON.stringify({ version: 2, profile: {} }));
    expect(loadStoredProfile(2027, storage)).toBeNull();

    // Stored 2028 profile under 2027 key
    storage.setItem(
      getStorageKey(2027),
      JSON.stringify({ version: 1, profile: DEFAULT_PLANNER_PROFILE(2028) }),
    );
    expect(loadStoredProfile(2027, storage)).toBeNull();

    // Explicit null (SSR / disabled storage) and default global storage lookup
    expect(loadStoredProfile(2027, null)).toBeNull();
    expect(saveStoredProfile(DEFAULT_PLANNER_PROFILE(2027), null)).toBe(false);
    expect(clearStoredProfile(2027, null)).toBe(false);
    expect(loadStoredProfile(2027)).toBeNull();
    expect(clearStoredProfile(2027)).toBeTypeOf('boolean');

    // Throwing storage (quota exceeded / privacy mode)
    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(loadStoredProfile(2027, throwingStorage)).toBeNull();
    expect(saveStoredProfile(DEFAULT_PLANNER_PROFILE(2027), throwingStorage)).toBe(false);
    expect(clearStoredProfile(2027, throwingStorage)).toBe(false);
  });
});
