import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';

export const FUNCTIONS_REGION = process.env.FUNCTIONS_REGION || 'asia-south1';
export const FIRESTORE_DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID ||
  'ai-studio-styleexpert-144e2380-0f1d-48f9-984c-dc185403d22b';
export const STORAGE_BUCKET =
  process.env.STORAGE_BUCKET || 'august-concord-5m2sj.firebasestorage.app';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ storageBucket: STORAGE_BUCKET });

export const adminDb =
  FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
    ? getFirestore(adminApp, FIRESTORE_DATABASE_ID)
    : getFirestore(adminApp);

export const adminAuth = getAuth(adminApp);
export const adminMessaging = getMessaging(adminApp);
export const adminStorage = getStorage(adminApp);

export const JOB_COUNTER_SHARD_COUNT = 10;
export const DEFAULT_WORKER_SETTINGS = {
  jobAlerts: true,
  notificationSounds: true,
  selectedChime: 'match_alert' as const,
  showOnlineStatus: true,
  shareAnalytics: false, // Explicit user-controlled opt-in
  locationAccess: true,
  pushNotifications: false,
  smartMatchEngine: true,
};
