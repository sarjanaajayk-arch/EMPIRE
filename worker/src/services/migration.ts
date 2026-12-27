import { DEV_STORAGE_KEY, type DevStoreSnapshot } from '../data/mockRepository';
import { fuzzLocationToCoarseCell, normalizeTokens } from '../utils/domain';

export interface MigrationDryRunReport {
  mode: 'dry_run';
  foundLegacyStore: boolean;
  counts: {
    workers: number;
    salons: number;
    jobs: number;
    privateContacts: number;
    applications: number;
    savedJobs: number;
    availabilities: number;
    contactLogs: number;
    notifications: number;
    history: number;
  };
  warnings: string[];
  sampleTransformations: {
    base64ImagesDetected: number;
    jobsWithInternalPayFactorStripped: number;
    workersRequiringUidMapping: number;
    broadcastsFuzzedToCoarseCell: number;
  };
}

/**
 * Non-destructive dry-run migration inspector for legacy `localStorage` data.
 * Does NOT write to Firestore and does NOT clear or mutate localStorage.
 */
export function inspectLegacyLocalStorageDryRun(): MigrationDryRunReport {
  const emptyReport: MigrationDryRunReport = {
    mode: 'dry_run',
    foundLegacyStore: false,
    counts: {
      workers: 0,
      salons: 0,
      jobs: 0,
      privateContacts: 0,
      applications: 0,
      savedJobs: 0,
      availabilities: 0,
      contactLogs: 0,
      notifications: 0,
      history: 0,
    },
    warnings: [],
    sampleTransformations: {
      base64ImagesDetected: 0,
      jobsWithInternalPayFactorStripped: 0,
      workersRequiringUidMapping: 0,
      broadcastsFuzzedToCoarseCell: 0,
    },
  };

  if (typeof window === 'undefined') return emptyReport;
  const raw = window.localStorage.getItem(DEV_STORAGE_KEY);
  if (!raw) return emptyReport;

  try {
    const store = JSON.parse(raw) as DevStoreSnapshot;
    const workers = Object.values(store.workersByPhone ?? {});
    const savedJobsCount = Object.values(store.savedJobIdsByWorker ?? {}).reduce(
      (sum, ids) => sum + ids.length,
      0,
    );
    const historyCount = Object.values(store.historyByWorker ?? {}).reduce(
      (sum, list) => sum + list.length,
      0,
    );
    const availabilities = Object.values(store.availabilities ?? {});

    let base64ImagesDetected = 0;
    for (const w of workers) {
      if (w.photoUrl?.startsWith('data:image/')) base64ImagesDetected += 1;
      for (const c of w.certifications ?? []) {
        if (c.imageUrl?.startsWith('data:image/')) base64ImagesDetected += 1;
      }
    }

    const jobs = store.jobs ?? [];
    const jobsWithInternalPayFactorStripped = jobs.filter(
      (j) => 'internalHourlyPayFactor' in (j as unknown as Record<string, unknown>),
    ).length;

    // Validate fuzzing transformation in memory (read-only)
    let broadcastsFuzzedToCoarseCell = 0;
    for (const b of availabilities) {
      if (b.location) {
        const fuzzed = fuzzLocationToCoarseCell(b.location, 6);
        if (fuzzed.geohash.length === 6) broadcastsFuzzedToCoarseCell += 1;
      }
      normalizeTokens(b.selectedSkills ?? [], 50);
    }

    const warnings: string[] = [];
    if (workers.length > 0) {
      warnings.push(
        'Legacy workers are keyed by phone number and must be mapped to verified Firebase Auth UIDs before import.',
      );
    }
    if (base64ImagesDetected > 0) {
      warnings.push(
        `${base64ImagesDetected} Base64 image(s) detected — upload to Firebase Cloud Storage before writing Firestore documents.`,
      );
    }
    if (jobsWithInternalPayFactorStripped > 0) {
      warnings.push(
        `${jobsWithInternalPayFactorStripped} job(s) contain internalHourlyPayFactor — move strictly into server-only jobInternal/{jobId}.`,
      );
    }
    warnings.push(
      'No production data was written. Legacy localStorage mock data is never migrated automatically.',
    );

    return {
      mode: 'dry_run',
      foundLegacyStore: true,
      counts: {
        workers: workers.length,
        salons: Object.keys(store.salons ?? {}).length,
        jobs: jobs.length,
        privateContacts: Object.keys(store.privateContacts ?? {}).length,
        applications: (store.applications ?? []).length,
        savedJobs: savedJobsCount,
        availabilities: availabilities.length,
        contactLogs: (store.contactLogs ?? []).length,
        notifications: (store.notifications ?? []).length,
        history: historyCount,
      },
      warnings,
      sampleTransformations: {
        base64ImagesDetected,
        jobsWithInternalPayFactorStripped,
        workersRequiringUidMapping: workers.length,
        broadcastsFuzzedToCoarseCell,
      },
    };
  } catch {
    return {
      ...emptyReport,
      warnings: ['Legacy localStorage entry could not be parsed cleanly.'],
    };
  }
}
