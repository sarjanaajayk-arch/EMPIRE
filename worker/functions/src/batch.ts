import { adminDb } from './config';

/**
 * Firestore hard limit is 500 writes per batch.
 * Keep chunks capped at 400 operations to leave headroom for retries and metadata.
 */
export const MAX_SAFE_BATCH_OPS = 400;

export type BatchOperation = (batch: FirebaseFirestore.WriteBatch) => void;

export async function commitOperationsInChunks(
  operations: BatchOperation[],
  maxOpsPerBatch = MAX_SAFE_BATCH_OPS,
): Promise<number> {
  if (operations.length === 0) return 0;
  const chunkSize = Math.min(MAX_SAFE_BATCH_OPS, Math.max(1, Math.floor(maxOpsPerBatch)));
  let committedBatches = 0;

  for (let i = 0; i < operations.length; i += chunkSize) {
    const chunk = operations.slice(i, i + chunkSize);
    const batch = adminDb.batch();
    for (const applyOp of chunk) {
      applyOp(batch);
    }
    await batch.commit();
    committedBatches += 1;
  }
  return committedBatches;
}
