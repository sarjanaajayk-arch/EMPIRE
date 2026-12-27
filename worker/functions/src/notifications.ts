import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb, adminMessaging } from './config';

export interface PushNotificationPayload {
  uid: string;
  title: string;
  message: string;
  type: 'application' | 'match' | 'availability' | 'system';
  relatedJobId?: string;
  relatedRoute?: string;
  appId?: 'style_expert' | 'salon_partner';
}

const NINETY_DAYS_MS = 90 * 24 * 3600_000;
const YEAR_MS = 365 * 24 * 3600_000;

export async function createUserNotificationAndPush(payload: PushNotificationPayload): Promise<void> {
  const nowMs = Date.now();
  const notifRef = adminDb
    .collection('users')
    .doc(payload.uid)
    .collection('notifications')
    .doc();

  await adminDb.runTransaction(async (tx) => {
    tx.set(notifRef, {
      notificationId: notifRef.id,
      title: payload.title.slice(0, 160),
      message: payload.message.slice(0, 500),
      type: payload.type,
      read: false,
      ...(payload.relatedJobId ? { relatedJobId: payload.relatedJobId } : {}),
      ...(payload.relatedRoute ? { relatedRoute: payload.relatedRoute } : {}),
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(nowMs + NINETY_DAYS_MS),
    });
    tx.update(adminDb.collection('users').doc(payload.uid), {
      unreadNotificationCount: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  // Best-effort FCM dispatch
  const tokensSnap = await adminDb
    .collection('users')
    .doc(payload.uid)
    .collection('deviceTokens')
    .where('enabled', '==', true)
    .where('appId', '==', payload.appId ?? 'style_expert')
    .limit(20)
    .get();

  const tokens = tokensSnap.docs
    .map((d) => String(d.data().token || ''))
    .filter((t) => t.length > 10);

  if (tokens.length === 0) return;

  try {
    const res = await adminMessaging.sendEachForMulticast({
      tokens,
      notification: {
        title: payload.title,
        body: payload.message,
      },
      data: {
        type: payload.type,
        ...(payload.relatedJobId ? { relatedJobId: payload.relatedJobId } : {}),
        ...(payload.relatedRoute ? { relatedRoute: payload.relatedRoute } : {}),
      },
    });

    // Clean up unregistered tokens
    const staleDeletes: Promise<unknown>[] = [];
    res.responses.forEach((resp, idx) => {
      if (
        !resp.success &&
        resp.error?.code &&
        (resp.error.code.includes('registration-token-not-registered') ||
          resp.error.code.includes('invalid-argument'))
      ) {
        staleDeletes.push(tokensSnap.docs[idx].ref.delete());
      }
    });
    if (staleDeletes.length) await Promise.allSettled(staleDeletes);
  } catch (err) {
    console.warn('FCM send failed:', err);
  }
}

export async function appendUserHistory(
  uid: string,
  entry: {
    type: 'applied' | 'withdrawn' | 'expired' | 'shortlisted' | 'accepted' | 'availability' | 'contact' | 'closed';
    title: string;
    subtitle: string;
    area?: string;
    statusLabel: string;
    jobId?: string;
  },
): Promise<void> {
  const histRef = adminDb.collection('users').doc(uid).collection('history').doc();
  await histRef.set({
    historyId: histRef.id,
    type: entry.type,
    title: entry.title.slice(0, 160),
    subtitle: entry.subtitle.slice(0, 300),
    ...(entry.area ? { area: entry.area.slice(0, 120) } : {}),
    statusLabel: entry.statusLabel.slice(0, 40),
    ...(entry.jobId ? { jobId: entry.jobId } : {}),
    timestamp: FieldValue.serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + YEAR_MS),
  });
}
