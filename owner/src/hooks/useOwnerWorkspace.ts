import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import { db, extractUserErrorMessage, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_OWNER_SETTINGS,
  fetchOwnerContact,
  fetchOwnerProfile,
  fetchOwnerSettings,
  fetchSalonPhotos,
  fetchSalonProfile,
} from '../services/ownerService';
import type {
  AuditArchiveEntry,
  AvailableWorker,
  CallLogEntry,
  OwnerNotification,
  OwnerPrivateContact,
  OwnerProfile,
  OwnerSettings,
  QuickHirePost,
  SalonPhoto,
  SalonProfile,
  SavedWorker,
} from '../types/domain';

function sortDesc<T extends { createdAt?: { toMillis: () => number } }>(items: T[]): T[] {
  return [...items].sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
}

export interface OwnerWorkspaceState {
  loading: boolean;
  error: string | null;
  profile: OwnerProfile | null;
  contact: OwnerPrivateContact | null;
  salon: SalonProfile | null;
  salonPhotos: SalonPhoto[];
  settings: OwnerSettings | null;
  posts: QuickHirePost[];
  availableWorkers: AvailableWorker[];
  savedWorkers: SavedWorker[];
  callLogs: CallLogEntry[];
  auditEntries: AuditArchiveEntry[];
  notifications: OwnerNotification[];
  refreshCore: () => Promise<void>;
  refreshPhotos: () => Promise<void>;
  clearError: () => void;
}

export function useOwnerWorkspace(uid: string | undefined, authReady: boolean): OwnerWorkspaceState {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<OwnerProfile | null>(null);
  const [contact, setContact] = useState<OwnerPrivateContact | null>(null);
  const [salon, setSalon] = useState<SalonProfile | null>(null);
  const [salonPhotos, setSalonPhotos] = useState<SalonPhoto[]>([]);
  const [settings, setSettings] = useState<OwnerSettings | null>(null);
  const [posts, setPosts] = useState<QuickHirePost[]>([]);
  const [availableWorkers, setAvailableWorkers] = useState<AvailableWorker[]>([]);
  const [savedWorkers, setSavedWorkers] = useState<SavedWorker[]>([]);
  const [callLogs, setCallLogs] = useState<CallLogEntry[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditArchiveEntry[]>([]);
  const [notifications, setNotifications] = useState<OwnerNotification[]>([]);

  const clearError = useCallback(() => setError(null), []);

  const refreshCore = useCallback(async () => {
    if (!uid) return;
    try {
      const [p, c, s, photos, prefs] = await Promise.all([
        fetchOwnerProfile(uid),
        fetchOwnerContact(uid),
        fetchSalonProfile(uid),
        fetchSalonPhotos(uid).catch(() => [] as SalonPhoto[]),
        fetchOwnerSettings(uid).catch(() => ({ ownerId: uid, ...DEFAULT_OWNER_SETTINGS })),
      ]);
      setProfile(p);
      setContact(c);
      setSalon(s);
      setSalonPhotos(photos);
      setSettings(prefs);
      setError(null);
    } catch (err) {
      setError(extractUserErrorMessage(err, 'Unable to load your salon workspace.'));
    }
  }, [uid]);

  const refreshPhotos = useCallback(async () => {
    if (!uid) return;
    try {
      const photos = await fetchSalonPhotos(uid);
      setSalonPhotos(photos);
    } catch (err) {
      setError(extractUserErrorMessage(err, 'Unable to refresh salon photos.'));
    }
  }, [uid]);

  // Initial load on auth ready
  useEffect(() => {
    if (!authReady) return;
    if (!uid) {
      setProfile(null);
      setContact(null);
      setSalon(null);
      setSalonPhotos([]);
      setSettings(null);
      setPosts([]);
      setAvailableWorkers([]);
      setSavedWorkers([]);
      setCallLogs([]);
      setAuditEntries([]);
      setNotifications([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    void (async () => {
      await refreshCore();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, refreshCore]);

  // Live bounded subscriptions scoped strictly to authenticated owner
  useEffect(() => {
    if (!authReady || !uid) return;

    const postsQuery = query(
      collection(db, 'quickHirePosts'),
      where('ownerId', '==', uid),
      limit(40),
    );
    const unsubPosts = onSnapshot(
      postsQuery,
      (snap) => {
        setPosts(sortDesc(snap.docs.map((d) => d.data() as QuickHirePost)));
      },
      (err) => {
        setError(extractUserErrorMessage(err, 'Unable to sync Quick Hire posts.'));
        handleFirestoreError(err, OperationType.LIST, 'quickHirePosts');
      },
    );

    const availableQuery = query(
      collection(db, 'availableWorkers'),
      where('availabilityStatus', '==', 'available'),
      limit(40),
    );
    const unsubAvailable = onSnapshot(
      availableQuery,
      (snap) => {
        setAvailableWorkers(sortDesc(snap.docs.map((d) => d.data() as AvailableWorker)));
      },
      (err) => {
        setError(extractUserErrorMessage(err, 'Unable to load available professionals.'));
        handleFirestoreError(err, OperationType.LIST, 'availableWorkers');
      },
    );

    const savedQuery = query(
      collection(db, 'owners', uid, 'savedWorkers'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const unsubSaved = onSnapshot(
      savedQuery,
      (snap) => {
        setSavedWorkers(sortDesc(snap.docs.map((d) => d.data() as SavedWorker)));
      },
      (err) => {
        setError(extractUserErrorMessage(err, 'Unable to sync saved roster.'));
      },
    );

    const callsQuery = query(
      collection(db, 'owners', uid, 'callLogs'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const unsubCalls = onSnapshot(
      callsQuery,
      (snap) => {
        setCallLogs(sortDesc(snap.docs.map((d) => d.data() as CallLogEntry)));
      },
      (err) => {
        setError(extractUserErrorMessage(err, 'Unable to sync call logs.'));
      },
    );

    const auditQuery = query(
      collection(db, 'owners', uid, 'auditArchive'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const unsubAudit = onSnapshot(
      auditQuery,
      (snap) => {
        setAuditEntries(sortDesc(snap.docs.map((d) => d.data() as AuditArchiveEntry)));
      },
      (err) => {
        setError(extractUserErrorMessage(err, 'Unable to sync audit archive.'));
      },
    );

    const notifQuery = query(
      collection(db, 'owners', uid, 'notifications'),
      where('ownerId', '==', uid),
      limit(25),
    );
    const unsubNotifs = onSnapshot(
      notifQuery,
      (snap) => {
        setNotifications(sortDesc(snap.docs.map((d) => d.data() as OwnerNotification)));
      },
      (err) => {
        setError(extractUserErrorMessage(err, 'Unable to sync notifications.'));
      },
    );

    return () => {
      unsubPosts();
      unsubAvailable();
      unsubSaved();
      unsubCalls();
      unsubAudit();
      unsubNotifs();
    };
  }, [authReady, uid]);

  return {
    loading,
    error,
    profile,
    contact,
    salon,
    salonPhotos,
    settings,
    posts,
    availableWorkers,
    savedWorkers,
    callLogs,
    auditEntries,
    notifications,
    refreshCore,
    refreshPhotos,
    clearError,
  };
}
