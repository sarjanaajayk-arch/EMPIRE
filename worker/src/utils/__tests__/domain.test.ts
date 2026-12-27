import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canTransitionApplication,
  distanceKmBetween,
  filterBroadcastResponsesByPostType,
  fuzzLocationToCoarseCell,
  getApplicationStatusForJobLifecycle,
  getGeohashBounds,
  getUrgencyRank,
  JOB_COUNTER_SHARD_COUNT,
  makeCompositeId,
  matchesBroadcastWorkType,
  normalizeTokens,
  pickCounterShardId,
  shouldRevokeContactOnTransition,
  timeHHMMToMinutes24,
  validateFinalOnboarding,
  validateOnboardingStep,
  workingHoursToMinutes24,
} from '../domain';
import { inspectLegacyLocalStorageDryRun } from '../../services/migration';
import { DEFAULT_SELECTED_SKILLS } from '../../constants/skills';
import { DEV_STORAGE_KEY } from '../../data/mockRepository';
import type { BroadcastResponse, WorkerProfile } from '../../types';

function makeWorkerDraft(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: 'uid_worker_1',
    role: 'worker',
    phoneNumber: '+919876543210',
    phoneVerified: true,
    fullName: 'Ananya Rao',
    age: 26,
    experienceYears: 4,
    currentArea: 'Banjara Hills',
    photoUrl: '',
    skills: ['Hair Cutting'],
    preferredJobTypes: ['permanent'],
    openToUrgent: true,
    preferredHours: {
      openHour: 9,
      openMinute: 0,
      openPeriod: 'AM',
      closeHour: 8,
      closeMinute: 0,
      closePeriod: 'PM',
      startMinutes24: 540,
      endMinutes24: 1200,
    },
    certifications: [],
    primaryLocation: { lat: 17.4152, lng: 78.4451 },
    primaryAddress: 'Road No. 12, Banjara Hills, Hyderabad',
    radiusKm: 10,
    workZones: [],
    availabilityActive: false,
    onboardingCompleted: false,
    onboardingStep: 1,
    completedSteps: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('makeCompositeId', () => {
  it('is deterministic and prefixed cleanly', async () => {
    const id1 = await makeCompositeId('app', 'worker1', 'job1');
    const id2 = await makeCompositeId('app', 'worker1', 'job1');
    expect(id1).toBe(id2);
    expect(id1.startsWith('app_')).toBe(true);
    expect(id1.length).toBeGreaterThan(16);
  });

  it('prevents underscore-boundary collisions', async () => {
    const a = await makeCompositeId('app', 'a_b', 'c');
    const b = await makeCompositeId('app', 'a', 'b_c');
    expect(a).not.toBe(b);
  });
});

describe('location privacy fuzzing & geospatial helpers', () => {
  it('fuzzes exact coordinates to a coarse precision-6 geohash cell center', () => {
    const exactHome = { lat: 17.415239, lng: 78.445187 };
    const fuzzed = fuzzLocationToCoarseCell(exactHome, 6);

    expect(fuzzed.cellPrecision).toBe(6);
    expect(fuzzed.geohash).toHaveLength(6);
    expect(fuzzed.approxLocation.lat).not.toBe(exactHome.lat);
    expect(fuzzed.approxLocation.lng).not.toBe(exactHome.lng);

    // Distance between exact pin and coarse cell center should stay bounded (< 1.5 km)
    expect(distanceKmBetween(exactHome, fuzzed.approxLocation)).toBeLessThan(1.5);
  });

  it('produces non-empty geohash query bounds', () => {
    const bounds = getGeohashBounds({ lat: 17.4152, lng: 78.4451 }, 10);
    expect(bounds.length).toBeGreaterThan(0);
    for (const [start, end] of bounds) {
      expect(start <= end).toBe(true);
    }
  });
});

describe('urgency ranking & token normalization', () => {
  it('assigns higher numeric urgencyRank to emergency jobs', () => {
    expect(getUrgencyRank('emergency')).toBe(2);
    expect(getUrgencyRank('normal')).toBe(1);
    expect(getUrgencyRank('emergency')).toBeGreaterThan(getUrgencyRank('normal'));
  });

  it('normalizes, deduplicates, and trims skill tokens', () => {
    const out = normalizeTokens(['  Hair Cutting ', 'hair   cutting', '', 'Bridal Makeup']);
    expect(out).toEqual(['hair cutting', 'bridal makeup']);
  });

  it('matches job urgency strictly against broadcast post type', () => {
    expect(matchesBroadcastWorkType('urgent', 'emergency')).toBe(true);
    expect(matchesBroadcastWorkType('urgent', 'normal')).toBe(false);
    expect(matchesBroadcastWorkType('standard', 'normal')).toBe(true);
    expect(matchesBroadcastWorkType('standard', 'emergency')).toBe(false);
    expect(matchesBroadcastWorkType('any', 'emergency')).toBe(true);
    expect(matchesBroadcastWorkType('any', 'normal')).toBe(true);
  });

  it('filters broadcast responses accurately by post type', () => {
    const base: Omit<BroadcastResponse, 'id' | 'postType'> = {
      broadcastId: 'w1',
      workerId: 'w1',
      salonId: 's1',
      ownerId: 'o1',
      salonName: 'Velvet Studio',
      area: 'Banjara Hills',
      matchedSkills: ['Hair Cutting'],
      message: 'Available for shift?',
      status: 'pending',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const items: BroadcastResponse[] = [
      { ...base, id: 'r1', postType: 'urgent' },
      { ...base, id: 'r2', postType: 'standard' },
      { ...base, id: 'r3', postType: 'any' },
    ];
    expect(filterBroadcastResponsesByPostType(items, 'urgent', true).map((r) => r.id)).toEqual([
      'r1',
      'r3',
    ]);
    expect(filterBroadcastResponsesByPostType(items, 'standard', true).map((r) => r.id)).toEqual([
      'r2',
      'r3',
    ]);
    expect(filterBroadcastResponsesByPostType(items, 'urgent', false)).toHaveLength(3);
    expect(filterBroadcastResponsesByPostType(items, 'any', true)).toHaveLength(3);
  });
});

describe('application lifecycle state machine', () => {
  it('allows valid owner/worker/system transitions and blocks illegal ones', () => {
    expect(canTransitionApplication('applied', 'viewed', 'owner')).toBe(true);
    expect(canTransitionApplication('applied', 'shortlisted', 'owner')).toBe(true);
    expect(canTransitionApplication('applied', 'accepted', 'owner')).toBe(true);
    expect(canTransitionApplication('applied', 'accepted', 'worker')).toBe(false);
    expect(canTransitionApplication('applied', 'withdrawn', 'worker')).toBe(true);
    expect(canTransitionApplication('applied', 'withdrawn', 'owner')).toBe(false);
    expect(canTransitionApplication('accepted', 'closed', 'owner')).toBe(true);
    expect(canTransitionApplication('accepted', 'expired', 'system')).toBe(true);
    expect(canTransitionApplication('withdrawn', 'applied', 'worker')).toBe(true);
    expect(canTransitionApplication('rejected', 'accepted', 'owner')).toBe(false);
    expect(canTransitionApplication('closed', 'applied', 'worker')).toBe(false);
    expect(canTransitionApplication('expired', 'applied', 'worker')).toBe(false);
  });

  it('revokes contact authorization on terminal or withdrawn transitions', () => {
    expect(shouldRevokeContactOnTransition('applied')).toBe(false);
    expect(shouldRevokeContactOnTransition('viewed')).toBe(false);
    expect(shouldRevokeContactOnTransition('shortlisted')).toBe(false);
    expect(shouldRevokeContactOnTransition('accepted')).toBe(false);
    expect(shouldRevokeContactOnTransition('withdrawn')).toBe(true);
    expect(shouldRevokeContactOnTransition('rejected')).toBe(true);
    expect(shouldRevokeContactOnTransition('expired')).toBe(true);
    expect(shouldRevokeContactOnTransition('closed')).toBe(true);
  });

  it('maps job lifecycle closures to application statuses', () => {
    expect(getApplicationStatusForJobLifecycle('expired')).toBe('expired');
    expect(getApplicationStatusForJobLifecycle('closed')).toBe('closed');
    expect(getApplicationStatusForJobLifecycle('filled')).toBe('closed');
    expect(getApplicationStatusForJobLifecycle('active')).toBeNull();
  });
});

describe('time conversion helpers', () => {
  it('converts 24h HH:MM strings and 12h working hours to minutes since midnight', () => {
    expect(timeHHMMToMinutes24('09:30')).toBe(570);
    expect(timeHHMMToMinutes24('21:15')).toBe(1275);
    expect(
      workingHoursToMinutes24({
        openHour: 12,
        openMinute: 0,
        openPeriod: 'AM',
        closeHour: 12,
        closeMinute: 30,
        closePeriod: 'PM',
      }),
    ).toEqual({ startMinutes24: 0, endMinutes24: 750 });
  });
});

describe('partial onboarding draft validation vs final completion', () => {
  it('validates step 1 independently without requiring skills or address', () => {
    expect(
      validateOnboardingStep(1, {
        fullName: 'Meera K',
        age: 25,
        experienceYears: 3,
        currentArea: 'Jubilee Hills',
      }).valid,
    ).toBe(true);

    expect(
      validateOnboardingStep(1, {
        fullName: 'Meera K',
        age: 93,
        experienceYears: 10,
        currentArea: 'Jubilee Hills',
      }).valid,
    ).toBe(true);

    expect(
      validateOnboardingStep(1, {
        fullName: 'Meera K',
        age: 101,
        currentArea: 'Jubilee Hills',
      }).valid,
    ).toBe(false);

    expect(
      validateOnboardingStep(1, {
        fullName: 'Meera K',
        age: 30,
        experienceYears: 30,
        currentArea: 'Jubilee Hills',
      }).valid,
    ).toBe(false);

    expect(
      validateOnboardingStep(1, {
        fullName: 'Meera K',
        age: 30,
        experienceYears: 29,
        currentArea: 'Jubilee Hills',
      }).valid,
    ).toBe(true);

    expect(
      validateOnboardingStep(1, {
        fullName: 'Meera K',
        age: 93,
        experienceYears: 40855,
        currentArea: 'Jubilee Hills',
      }).valid,
    ).toBe(false);
  });

  it('pre-selects the 11 default skills', () => {
    expect(DEFAULT_SELECTED_SKILLS).toHaveLength(11);
    expect(DEFAULT_SELECTED_SKILLS).toEqual([
      'Hair Cutting',
      'Beard Styling',
      'Hair Color',
      'Shaving',
      'Kids Haircut',
      'Hair Styling',
      'Beard Trim',
      'Facial',
      'Threading',
      'Saree Draping',
      'Pedicure',
    ]);
  });

  it('validates steps 2, 3, and 4 independently', () => {
    expect(validateOnboardingStep(2, { skills: [] }).valid).toBe(false);
    expect(validateOnboardingStep(2, { skills: ['Facial'] }).valid).toBe(true);
    expect(validateOnboardingStep(3, { certifications: [] }).valid).toBe(true);
    expect(validateOnboardingStep(4, { radiusKm: 25, primaryAddress: 'Abids' }).valid).toBe(false);
    expect(validateOnboardingStep(4, { radiusKm: 10, primaryAddress: 'Abids' }).valid).toBe(true);
  });

  it('enforces final onboarding completeness across required steps', () => {
    expect(validateFinalOnboarding(makeWorkerDraft()).valid).toBe(true);
    expect(validateFinalOnboarding(makeWorkerDraft({ skills: [] })).valid).toBe(false);
    expect(validateFinalOnboarding(makeWorkerDraft({ primaryAddress: '' })).valid).toBe(false);
  });
});

describe('distributed counter shards', () => {
  it('always returns shard_0 through shard_9', () => {
    for (let i = 0; i < 25; i += 1) {
      const shard = pickCounterShardId(i);
      const num = Number(shard.replace('shard_', ''));
      expect(num).toBeGreaterThanOrEqual(0);
      expect(num).toBeLessThan(JOB_COUNTER_SHARD_COUNT);
    }
    expect(pickCounterShardId()).toMatch(/^shard_[0-9]$/);
  });
});

describe('legacy localStorage dry-run migration inspector', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports legacy counts and warnings without mutating localStorage', () => {
    const store = new Map<string, string>();
    store.set(
      DEV_STORAGE_KEY,
      JSON.stringify({
        workersByPhone: {
          '+919876543210': {
            photoUrl: 'data:image/jpeg;base64,AAAA',
            certifications: [],
          },
        },
        jobs: [{ id: 'j1', internalHourlyPayFactor: 320 }],
        salons: {},
        privateContacts: {},
        savedJobIdsByWorker: {},
        applications: [],
        availabilities: {
          w1: {
            location: { lat: 17.4152, lng: 78.4451 },
            selectedSkills: ['Hair Cutting'],
          },
        },
        contactLogs: [],
        notifications: [],
        historyByWorker: {},
      }),
    );

    const setItemSpy = vi.fn();
    const removeItemSpy = vi.fn();

    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: setItemSpy,
        removeItem: removeItemSpy,
      },
    });

    const report = inspectLegacyLocalStorageDryRun();
    expect(report.mode).toBe('dry_run');
    expect(report.foundLegacyStore).toBe(true);
    expect(report.counts.workers).toBe(1);
    expect(report.sampleTransformations.base64ImagesDetected).toBe(1);
    expect(report.sampleTransformations.jobsWithInternalPayFactorStripped).toBe(1);
    expect(report.sampleTransformations.broadcastsFuzzedToCoarseCell).toBe(1);
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(removeItemSpy).not.toHaveBeenCalled();
  });
});
