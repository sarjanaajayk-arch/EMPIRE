import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import { onMessage } from 'firebase/messaging';
import { auth, db, getFirebaseMessaging } from '../lib/firebase';
import { playNotificationChime } from '../utils/sound';
import {
  authService,
  bootstrapDirectWorker,
  DEFAULT_APP_SETTINGS,
  isFreeTierDirectMode,
  notificationService,
  settingsService,
  workerService,
} from '../services/api';
import { handleFirestoreError, OperationType } from '../services/firestoreErrors';
import type {
  AppSettings,
  AuthSession,
  NotificationItem,
  OnboardingStep,
  WorkerProfile,
} from '../types';

export interface ToastMessage {
  id: string;
  title: string;
  tone: 'success' | 'error' | 'info';
}

interface AuthContextValue {
  ready: boolean;
  session: AuthSession | null;
  worker: WorkerProfile | null;
  settings: AppSettings;
  notifications: NotificationItem[];
  unreadCount: number;
  toasts: ToastMessage[];
  signInWithOtp: (phoneDigits10: string, code: string) => Promise<WorkerProfile>;
  signInWithGoogle: () => Promise<WorkerProfile>;
  signOut: () => Promise<void>;
  requestAccountDeletion: () => Promise<{ status: string; revokedGrants: number }>;
  refreshWorker: () => Promise<void>;
  updateWorkerProfile: (patch: Partial<WorkerProfile>) => Promise<WorkerProfile>;
  completeOnboardingStep: (
    step: OnboardingStep,
    patch: Partial<WorkerProfile>,
  ) => Promise<WorkerProfile>;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  clearAllNotifications: () => Promise<void>;
  triggerLocalAlert: (input: {
    title: string;
    message: string;
    type?: NotificationItem['type'];
    relatedRoute?: string;
    tone?: ToastMessage['tone'];
  }) => void;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  showToast: (title: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [worker, setWorker] = useState<WorkerProfile | null>(null);
  const [settings, setSettings] = useState<AppSettings>({ ...DEFAULT_APP_SETTINGS });
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [serverUnreadCount, setServerUnreadCount] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const bootstrappingRef = useRef(false);
  const settingsRef = useRef<AppSettings>(settings);
  const prevUnreadCountRef = useRef<number | null>(null);
  const knownResponseIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const showToast = useCallback((title: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `tst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, title, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3400);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const triggerLocalAlert = useCallback(
    (input: {
      title: string;
      message: string;
      type?: NotificationItem['type'];
      relatedRoute?: string;
      tone?: ToastMessage['tone'];
    }) => {
      const nowIso = new Date().toISOString();
      const id = `local_notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const item: NotificationItem = {
        id,
        notificationId: id,
        workerId: session?.userId || 'local',
        title: input.title,
        message: input.message,
        type: input.type || 'availability',
        read: false,
        relatedRoute: input.relatedRoute,
        createdAt: nowIso,
      };
      setNotifications((prev) => [item, ...prev]);
      showToast(input.title, input.tone ?? 'success');
      if (settingsRef.current.notificationSounds) {
        playNotificationChime(settingsRef.current.selectedChime);
      }
    },
    [session?.userId, showToast],
  );

  const hydrateWorkerData = useCallback(async (workerId: string) => {
    const [profile, loadedSettings, loadedNotifs] = await Promise.all([
      workerService.getProfile(workerId),
      settingsService.getSettings(workerId),
      notificationService.listNotifications(workerId),
    ]);
    setWorker(profile);
    setSettings(loadedSettings);
    setNotifications(loadedNotifs);
    return profile;
  }, []);

  // Restore real Firebase Auth session (Google Sign-In or Phone Auth) on refresh
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setSession(null);
        setWorker(null);
        setNotifications([]);
        setServerUnreadCount(null);
        setSettings({ ...DEFAULT_APP_SETTINGS });
        setReady(true);
        return;
      }

      // Let an active signInWithGoogle() call finish creating initial owner docs first
      if (bootstrappingRef.current) return;

      try {
        const currentSession = await authService.getSession();
        if (!currentSession) {
          setSession(null);
          setWorker(null);
          return;
        }
        setSession(currentSession);
        const profile = await hydrateWorkerData(currentSession.userId).catch(() => null);
        if (!profile && isFreeTierDirectMode()) {
          // Recover cleanly if a previous sign-in was interrupted before bootstrap completed
          await bootstrapDirectWorker(firebaseUser);
          await hydrateWorkerData(currentSession.userId);
        }
      } catch (err) {
        console.error('Auth hydration error:', err);
      } finally {
        setReady(true);
      }
    });
    return unsubscribe;
  }, [hydrateWorkerData]);

  // Single minimal realtime listener on users/{uid} for unread notification badge count + sound
  const uid = session?.userId;
  useEffect(() => {
    if (!ready || !uid) return;
    prevUnreadCountRef.current = null;
    const path = `users/${uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const raw = Number(snap.data().unreadNotificationCount ?? 0);
          const count = Number.isFinite(raw) ? raw : 0;
          const prev = prevUnreadCountRef.current;
          prevUnreadCountRef.current = count;
          setServerUnreadCount(count);

          if (prev !== null && count > prev) {
            if (settingsRef.current.notificationSounds) {
              playNotificationChime(settingsRef.current.selectedChime);
            }
            notificationService
              .listNotifications(uid)
              .then((loaded) => {
                setNotifications((existing) => {
                  const locals = existing.filter((n) => n.id.startsWith('local_notif_'));
                  return [...locals, ...loaded];
                });
                const newest = loaded.find((n) => !n.read);
                showToast(
                  newest?.title || 'New salon update on your activity!',
                  'success',
                );
              })
              .catch(() => {
                showToast('New salon update on your activity!', 'success');
              });
          }
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      },
    );
    return unsubscribe;
  }, [ready, uid, showToast]);

  // Realtime listener for new salon responses matching the worker's live availability post
  useEffect(() => {
    if (!ready || !uid) return;
    knownResponseIdsRef.current = null;
    const path = `availabilityBroadcasts/${uid}/responses`;
    const responsesQuery = query(collection(db, path), limit(25));
    const unsubscribe = onSnapshot(
      responsesQuery,
      (snap) => {
        if (knownResponseIdsRef.current === null) {
          knownResponseIdsRef.current = new Set(snap.docs.map((d) => d.id));
          return;
        }
        snap.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          if (knownResponseIdsRef.current?.has(change.doc.id)) return;
          knownResponseIdsRef.current?.add(change.doc.id);
          const data = change.doc.data();
          const salonName = String(data.salonName || 'Nearby Salon');
          const area = String(data.area || '').trim();
          const roleTitle = String(data.roleTitle || '').trim();
          const details = [roleTitle, area].filter(Boolean).join(' · ');
          triggerLocalAlert({
            title: `Salon Match: ${salonName}`,
            message: details
              ? `${salonName} responded to your post (${details}). Tap to view.`
              : `${salonName} responded to your availability post. Tap to view.`,
            type: 'availability',
            relatedRoute: '/worker/activity?tab=availability',
            tone: 'success',
          });
        });
      },
      () => {
        // Non-fatal if worker has no active broadcast responses subcollection yet
      },
    );
    return unsubscribe;
  }, [ready, uid, triggerLocalAlert]);

  // Refresh FCM token and listen for foreground notifications when enabled
  useEffect(() => {
    if (!ready || !uid || !settings.pushNotifications) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

    let cancelled = false;
    let unsubscribeMessage: (() => void) | undefined;

    (async () => {
      await notificationService.registerDeviceToken(uid);
      const messaging = await getFirebaseMessaging();
      if (!messaging || cancelled) return;
      unsubscribeMessage = onMessage(messaging, (payload) => {
        const title = payload.notification?.title || 'Style Expert';
        const body = payload.notification?.body;
        showToast(body ? `${title}: ${body}` : title, 'info');
        if (settings.notificationSounds) {
          playNotificationChime(settings.selectedChime);
        }
        notificationService
          .listNotifications(uid)
          .then((loaded) => {
            if (!cancelled) setNotifications(loaded);
          })
          .catch(() => undefined);
      });
    })().catch(() => undefined);

    return () => {
      cancelled = true;
      unsubscribeMessage?.();
    };
  }, [ready, uid, settings.pushNotifications, settings.notificationSounds, settings.selectedChime, showToast]);

  const signInWithOtp = useCallback(
    async (phoneDigits10: string, code: string) => {
      const result = await authService.verifyOtp(phoneDigits10, code);
      setSession(result.session);
      await hydrateWorkerData(result.worker.id);
      return result.worker;
    },
    [hydrateWorkerData],
  );

  const signInWithGoogle = useCallback(async () => {
    bootstrappingRef.current = true;
    try {
      const result = await authService.signInWithGoogle();
      setSession(result.session);
      await hydrateWorkerData(result.worker.id);
      setReady(true);
      return result.worker;
    } finally {
      bootstrappingRef.current = false;
    }
  }, [hydrateWorkerData]);

  const signOut = useCallback(async () => {
    await authService.signOut();
    setSession(null);
    setWorker(null);
    setNotifications([]);
    setServerUnreadCount(null);
    setSettings({ ...DEFAULT_APP_SETTINGS });
  }, []);

  const requestAccountDeletion = useCallback(async () => {
    const result = await authService.requestAccountDeletion();
    setSession(null);
    setWorker(null);
    setNotifications([]);
    setServerUnreadCount(null);
    setSettings({ ...DEFAULT_APP_SETTINGS });
    return result;
  }, []);

  const refreshWorker = useCallback(async () => {
    if (!session) return;
    await hydrateWorkerData(session.userId);
  }, [hydrateWorkerData, session]);

  const updateWorkerProfile = useCallback(
    async (patch: Partial<WorkerProfile>) => {
      if (!worker) throw new Error('Please sign in first.');
      const updated = await workerService.updateProfile(worker.id, patch);
      setWorker(updated);
      return updated;
    },
    [worker],
  );

  const completeOnboardingStep = useCallback(
    async (step: OnboardingStep, patch: Partial<WorkerProfile>) => {
      if (!worker) throw new Error('Please sign in first.');
      const updated = await workerService.markOnboardingStepComplete(worker.id, step, patch);
      setWorker(updated);
      const loadedNotifs = await notificationService.listNotifications(worker.id);
      setNotifications(loadedNotifs);
      return updated;
    },
    [worker],
  );

  const refreshNotifications = useCallback(async () => {
    if (!worker) return;
    const loaded = await notificationService.listNotifications(worker.id);
    setNotifications(loaded);
  }, [worker]);

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!worker) return;
      const wasUnread = notifications.some((n) => n.id === id && !n.read);
      if (!id.startsWith('local_notif_')) {
        await notificationService.markRead(worker.id, id);
      }
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      if (wasUnread && !id.startsWith('local_notif_')) {
        setServerUnreadCount((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
      }
    },
    [notifications, worker],
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!worker) return;
    await notificationService.markAllRead(worker.id);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    prevUnreadCountRef.current = 0;
    setServerUnreadCount(0);
  }, [worker]);

  const clearAllNotifications = useCallback(async () => {
    if (!worker) return;
    await notificationService.clearAll(worker.id);
    setNotifications([]);
    prevUnreadCountRef.current = 0;
    setServerUnreadCount(0);
  }, [worker]);

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      if (!worker) throw new Error('Please sign in first.');
      const updated = await settingsService.updateSettings(worker.id, patch);
      setSettings(updated);
      return updated;
    },
    [worker],
  );

  const localUnread = notifications.filter((n) => !n.read).length;
  const unreadCount = serverUnreadCount !== null ? Math.max(serverUnreadCount, localUnread) : localUnread;

  return (
    <AuthContext.Provider
      value={{
        ready,
        session,
        worker,
        settings,
        notifications,
        unreadCount,
        toasts,
        signInWithOtp,
        signInWithGoogle,
        signOut,
        requestAccountDeletion,
        refreshWorker,
        updateWorkerProfile,
        completeOnboardingStep,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        clearAllNotifications,
        triggerLocalAlert,
        updateSettings,
        showToast,
        dismissToast,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function getOnboardingRouteForStep(step: OnboardingStep): string {
  switch (step) {
    case 1:
      return '/worker-profile-setup';
    case 2:
      return '/worker-skill-matrix';
    case 3:
      return '/worker-certifications';
    case 4:
      return '/worker-radius-setup';
  }
}
