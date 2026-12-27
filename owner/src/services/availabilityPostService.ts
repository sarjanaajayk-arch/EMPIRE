import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AvailabilityPostDraftSchema,
  AvailabilityResponseSchema,
  sanitizeText,
  VALIDATION_LIMITS,
  type AvailabilityPostDraft,
} from '../shared/validation';
import type {
  AvailabilityResponse,
  AvailabilityResponseType,
  AvailableWorker,
  WorkerAvailabilityPost,
} from '../types/domain';
import { format24To12Hour, formatDisplayDate, generateEntityId } from '../utils/time';

export const CANCELLATION_REASON_REPLACED = 'replaced_by_new_post' as const;
export const CANCELLATION_REASON_WORKER = 'worker_cancelled' as const;

export function buildAvailabilitySummary(draft: {
  availableDate: string;
  endDate: string;
  shiftStart: string;
  shiftEnd: string;
  note?: string;
}): string {
  const datePart =
    draft.availableDate && draft.endDate && draft.endDate !== draft.availableDate
      ? `${formatDisplayDate(draft.availableDate)} to ${formatDisplayDate(draft.endDate)}`
      : draft.availableDate
        ? formatDisplayDate(draft.availableDate)
        : 'Available now';
  const shiftPart = `${format24To12Hour(draft.shiftStart)}–${format24To12Hour(draft.shiftEnd)} IST`;
  const notePart = draft.note ? ` · ${draft.note}` : '';
  return sanitizeText(`${datePart} · ${shiftPart}${notePart}`, 240);
}

/**
 * Centralized, concurrency-safe "One Active Post Per Worker" publisher.
 *
 * Uses a Firestore atomic transaction keyed on `/availableWorkers/{workerId}`:
 * - If an active post already exists, cancels it (`status: 'cancelled'`,
 *   `cancellationReason: 'replaced_by_new_post'`, `replacedByPostId`, `cancelledAt`)
 *   in the exact same transaction.
 * - Creates the new active post.
 * - Atomically updates the worker's discovery record pointer (`activeAvailabilityPostId`)
 *   so simultaneous submissions are serialized and can never produce two active posts.
 */
export async function publishWorkerAvailabilityPost(rawDraft: AvailabilityPostDraft): Promise<{
  postId: string;
  cancelledPostId: string | null;
}> {
  const parsed = AvailabilityPostDraftSchema.safeParse(rawDraft);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid availability post details.');
  }
  const draft = parsed.data;
  const newPostId = generateEntityId('avp');
  const workerRef = doc(db, 'availableWorkers', draft.workerId);
  const newPostRef = doc(db, 'workerAvailabilityPosts', newPostId);
  const summary = buildAvailabilitySummary(draft);

  try {
    return await runTransaction(db, async (tx) => {
      const workerSnap = await tx.get(workerRef);
      const workerData = workerSnap.exists() ? (workerSnap.data() as AvailableWorker) : null;
      const prevPostId = workerData?.activeAvailabilityPostId || '';
      let cancelledPostId: string | null = null;

      if (prevPostId && prevPostId !== newPostId) {
        const prevPostRef = doc(db, 'workerAvailabilityPosts', prevPostId);
        const prevPostSnap = await tx.get(prevPostRef);
        if (prevPostSnap.exists()) {
          const prevPost = prevPostSnap.data() as WorkerAvailabilityPost;
          if (prevPost.status === 'active') {
            tx.update(prevPostRef, {
              status: 'cancelled',
              cancelledAt: serverTimestamp(),
              cancellationReason: CANCELLATION_REASON_REPLACED,
              replacedByPostId: newPostId,
              updatedAt: serverTimestamp(),
            });
            cancelledPostId = prevPostId;
          }
        }
      }

      tx.set(newPostRef, {
        postId: newPostId,
        workerId: draft.workerId,
        fullName: sanitizeText(draft.fullName, VALIDATION_LIMITS.OWNER_NAME_MAX),
        skills: Array.from(new Set(draft.skills.map((s) => sanitizeText(s, 40)).filter(Boolean))).slice(
          0,
          VALIDATION_LIMITS.MAX_POST_SKILLS,
        ),
        preferredAreas: Array.from(
          new Set(draft.preferredAreas.map((a) => sanitizeText(a, 60)).filter(Boolean)),
        ).slice(0, 10),
        shiftStart: draft.shiftStart,
        shiftEnd: draft.shiftEnd,
        availableDate: draft.availableDate,
        endDate: draft.endDate || draft.availableDate,
        note: sanitizeText(draft.note, VALIDATION_LIMITS.SUMMARY_MAX),
        status: 'active',
        responsesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const discoveryPayload = {
        workerId: draft.workerId,
        fullName: sanitizeText(draft.fullName, VALIDATION_LIMITS.OWNER_NAME_MAX),
        photoUrl: draft.photoUrl.slice(0, VALIDATION_LIMITS.PHOTO_MAX),
        skills: Array.from(new Set(draft.skills.map((s) => sanitizeText(s, 40)).filter(Boolean))).slice(
          0,
          VALIDATION_LIMITS.MAX_POST_SKILLS,
        ),
        preferredAreas: Array.from(
          new Set(draft.preferredAreas.map((a) => sanitizeText(a, 60)).filter(Boolean)),
        ).slice(0, 10),
        experienceYears: draft.experienceYears,
        distanceKm: draft.distanceKm,
        phone: draft.phone.replace(/[^0-9+\-\s]/g, '').trim().slice(0, VALIDATION_LIMITS.PHONE_MAX),
        availabilityStatus: 'available',
        activeAvailabilityPostId: newPostId,
        activeAvailabilitySummary: summary,
        activeAvailabilityUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (!workerSnap.exists()) {
        tx.set(workerRef, {
          ...discoveryPayload,
          createdAt: serverTimestamp(),
        });
      } else {
        tx.update(workerRef, discoveryPayload);
      }

      return { postId: newPostId, cancelledPostId };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workerAvailabilityPosts/${newPostId}`);
  }
}

/**
 * Cancels the worker's current active post atomically and clears the discovery pointer.
 */
export async function cancelWorkerAvailabilityPost(
  workerId: string,
  postId: string,
): Promise<void> {
  const postRef = doc(db, 'workerAvailabilityPosts', postId);
  const workerRef = doc(db, 'availableWorkers', workerId);
  try {
    await runTransaction(db, async (tx) => {
      const [postSnap, workerSnap] = await Promise.all([tx.get(postRef), tx.get(workerRef)]);
      if (!postSnap.exists()) {
        throw new Error('Availability post not found.');
      }
      const post = postSnap.data() as WorkerAvailabilityPost;
      if (post.workerId !== workerId) {
        throw new Error('You do not have permission to cancel this post.');
      }
      if (post.status !== 'active') {
        throw new Error('This availability post is already closed or cancelled.');
      }

      tx.update(postRef, {
        status: 'cancelled',
        cancelledAt: serverTimestamp(),
        cancellationReason: CANCELLATION_REASON_WORKER,
        updatedAt: serverTimestamp(),
      });

      if (workerSnap.exists()) {
        const worker = workerSnap.data() as AvailableWorker;
        if (worker.activeAvailabilityPostId === postId) {
          tx.update(workerRef, {
            activeAvailabilityPostId: '',
            activeAvailabilitySummary: '',
            activeAvailabilityUpdatedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workerAvailabilityPosts/${postId}`);
  }
}

/**
 * Fetches a single availability post only if it is currently active.
 * Cancelled or replaced posts return `null` so owners cannot respond to stale posts.
 */
export async function fetchActiveAvailabilityPost(
  postId: string,
): Promise<WorkerAvailabilityPost | null> {
  if (!postId) return null;
  const path = `workerAvailabilityPosts/${postId}`;
  try {
    const snap = await getDoc(doc(db, 'workerAvailabilityPosts', postId));
    if (!snap.exists()) return null;
    const data = snap.data() as WorkerAvailabilityPost;
    return data.status === 'active' ? data : null;
  } catch (error) {
    // Firestore rules intentionally deny owner reads on cancelled/replaced posts
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Returns full availability post history (active, cancelled, closed) for a worker's Activity view.
 */
export async function fetchWorkerAvailabilityHistory(
  workerId: string,
): Promise<WorkerAvailabilityPost[]> {
  const path = 'workerAvailabilityPosts';
  try {
    const q = query(
      collection(db, 'workerAvailabilityPosts'),
      where('workerId', '==', workerId),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as WorkerAvailabilityPost)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Lists responses sent by the current owner for a specific availability post ID.
 * Responses belonging to previous cancelled posts are strictly isolated per postId.
 */
export async function fetchOwnerResponsesForPost(
  ownerId: string,
  postId: string,
): Promise<AvailabilityResponse[]> {
  if (!postId) return [];
  const path = `workerAvailabilityPosts/${postId}/responses`;
  try {
    const q = query(
      collection(db, 'workerAvailabilityPosts', postId, 'responses'),
      where('ownerId', '==', ownerId),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AvailabilityResponse)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Atomically submits a salon owner response to a worker's ACTIVE availability post.
 * Rejects immediately (both client-side in transaction and server-side in Firestore rules)
 * if the post was cancelled, closed, or replaced by a newer post.
 */
export async function sendOwnerAvailabilityResponse(params: {
  postId: string;
  workerId: string;
  ownerId: string;
  salonName: string;
  message: string;
  responseType: AvailabilityResponseType;
}): Promise<AvailabilityResponse> {
  const parsed = AvailabilityResponseSchema.safeParse(params);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Please check your response message.');
  }
  const clean = parsed.data;
  const responseId = generateEntityId('res');
  const postRef = doc(db, 'workerAvailabilityPosts', clean.postId);
  const workerRef = doc(db, 'availableWorkers', clean.workerId);
  const responseRef = doc(db, 'workerAvailabilityPosts', clean.postId, 'responses', responseId);

  try {
    await runTransaction(db, async (tx) => {
      const [postSnap, workerSnap] = await Promise.all([tx.get(postRef), tx.get(workerRef)]);
      if (!postSnap.exists()) {
        throw new Error('This availability post is no longer available.');
      }
      const post = postSnap.data() as WorkerAvailabilityPost;
      if (post.status !== 'active') {
        throw new Error(
          'This availability post was cancelled or replaced by a newer post and can no longer accept responses.',
        );
      }
      if (!workerSnap.exists()) {
        throw new Error('This worker is no longer listed as available.');
      }
      const worker = workerSnap.data() as AvailableWorker;
      if (worker.availabilityStatus !== 'available' || worker.activeAvailabilityPostId !== clean.postId) {
        throw new Error(
          'The worker replaced this post with a newer availability update. Please refresh to view their latest post.',
        );
      }

      tx.set(responseRef, {
        responseId,
        postId: clean.postId,
        workerId: clean.workerId,
        ownerId: clean.ownerId,
        salonName: sanitizeText(clean.salonName, VALIDATION_LIMITS.SALON_NAME_MAX),
        message: sanitizeText(clean.message, VALIDATION_LIMITS.SUMMARY_MAX),
        responseType: clean.responseType,
        status: 'sent',
        createdAt: serverTimestamp(),
      });

      tx.update(postRef, {
        responsesCount: (post.responsesCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    });

    return {
      responseId,
      postId: clean.postId,
      workerId: clean.workerId,
      ownerId: clean.ownerId,
      salonName: sanitizeText(clean.salonName, VALIDATION_LIMITS.SALON_NAME_MAX),
      message: sanitizeText(clean.message, VALIDATION_LIMITS.SUMMARY_MAX),
      responseType: clean.responseType,
      status: 'sent',
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('cancelled') ||
        error.message.includes('replaced') ||
        error.message.includes('no longer'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `workerAvailabilityPosts/${clean.postId}/responses/${responseId}`);
  }
}
