import { Activity, Home, Loader2, UserRound } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppLogo } from './components/AppLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { QuickHireModal } from './components/QuickHireModal';
import { Toast, type ToastMessage } from './components/Toast';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { useOwnerWorkspace } from './hooks/useOwnerWorkspace';
import { extractUserErrorMessage } from './lib/firebase';
import {
  playNotificationSound,
  sendMobileBrowserNotification,
  unlockNotificationAudio,
} from './services/notificationService';
import {
  addSavedWorker,
  clearAllNotifications,
  createNotificationIfMissing,
  createQuickHirePost,
  markAllNotificationsRead,
  processExpiredAndExpiringPosts,
  recordCallLog,
  removeSavedWorker,
} from './services/ownerService';
import type { ActivityTab, AvailableWorker, OwnerRoute, QuickHireDraft } from './types/domain';
import { formatIsoToday } from './utils/time';
import { AuthScreen } from './views/AuthScreen';
import { CommandCenterView } from './views/CommandCenterView';
import { HomeView } from './views/HomeView';
import { OnboardingFlow } from './views/OnboardingFlow';
import { PostQuickHireView } from './views/PostQuickHireView';
import { ProfileView } from './views/ProfileView';

function OwnerShell() {
  const { user, authReady, logout } = useAuth();
  const workspace = useOwnerWorkspace(user?.uid, authReady);

  const [route, setRoute] = useState<OwnerRoute>('home');
  const [activityTab, setActivityTab] = useState<ActivityTab>('activity');
  const [quickConfirmOpen, setQuickConfirmOpen] = useState(false);
  const [submittingPost, setSubmittingPost] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), kind, text });
  }, []);

  const expiryCheckedRef = useRef<string>('');
  useEffect(() => {
    if (!authReady || !user || workspace.loading || workspace.posts.length === 0) return;
    const signature = workspace.posts
      .filter((p) => p.status === 'active' || p.status === 'paused')
      .map((p) => `${p.postId}:${p.endDate}:${p.shiftEnd}`)
      .sort()
      .join('|');
    if (!signature || expiryCheckedRef.current === signature) return;
    expiryCheckedRef.current = signature;

    let cancelled = false;
    void processExpiredAndExpiringPosts(user.uid, workspace.posts)
      .then(({ deletedCount, warnedCount }) => {
        if (cancelled) return;
        if (deletedCount > 0) {
          showToast(
            'success',
            `${deletedCount} expired Quick Hire post${deletedCount === 1 ? '' : 's'} auto-deleted and archived.`,
          );
        } else if (warnedCount > 0) {
          showToast(
            'success',
            `${warnedCount} Quick Hire post${warnedCount === 1 ? '' : 's'} will expire soon and auto-delete.`,
          );
        }
      })
      .catch(() => {
        // Non-blocking background check; allow retry on next post list change
        expiryCheckedRef.current = '';
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, workspace.loading, workspace.posts, showToast]);

  // Unlock Web Audio on first user interaction so worker alert chimes can play reliably.
  useEffect(() => {
    const handleUnlock = () => {
      unlockNotificationAudio();
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  // Alert with sound + notification when applicants increase on an active/paused post.
  const postsInitializedRef = useRef(false);
  const seenApplicantsByPostRef = useRef<Map<string, number>>(new Map());
  useEffect(() => {
    if (!authReady || !user || workspace.loading) return;

    const prevMap = seenApplicantsByPostRef.current;
    const nextMap = new Map<string, number>();

    if (!postsInitializedRef.current) {
      for (const post of workspace.posts) {
        nextMap.set(post.postId, post.applicantsCount || 0);
      }
      seenApplicantsByPostRef.current = nextMap;
      postsInitializedRef.current = true;
      return;
    }

    for (const post of workspace.posts) {
      const currentCount = post.applicantsCount || 0;
      const prevCount = prevMap.get(post.postId) ?? 0;
      nextMap.set(post.postId, currentCount);

      if ((post.status === 'active' || post.status === 'paused') && currentCount > prevCount) {
        const added = currentCount - prevCount;
        const skillsLabel = post.skills.slice(0, 2).join(', ') || 'Quick Hire';
        const message =
          added === 1
            ? `1 new worker applied to your ${skillsLabel} post.`
            : `${added} new workers applied to your ${skillsLabel} post.`;
        playNotificationSound();
        sendMobileBrowserNotification('New Worker for Your Post', message, `app_${post.postId}_${currentCount}`);
        showToast('success', message);
      }
    }

    seenApplicantsByPostRef.current = nextMap;
  }, [authReady, user, workspace.loading, workspace.posts, showToast]);

  // Alert with sound + notification when a new available worker appears while owner has an active post.
  const workersInitializedRef = useRef(false);
  const seenWorkerIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!authReady || !user || workspace.loading) return;

    const freeWorkers = workspace.availableWorkers.filter(
      (w) => w.availabilityStatus === 'available',
    );
    const nextSet = new Set(freeWorkers.map((w) => w.workerId));

    if (!workersInitializedRef.current) {
      seenWorkerIdsRef.current = nextSet;
      workersInitializedRef.current = true;
      return;
    }

    const activePost = workspace.posts.find(
      (p) => p.status === 'active' || p.status === 'paused',
    );
    if (activePost) {
      for (const worker of freeWorkers) {
        if (seenWorkerIdsRef.current.has(worker.workerId)) continue;
        const notifId = `match_${activePost.postId}_${worker.workerId}`.slice(0, 128);
        const skillsLabel = worker.skills.slice(0, 2).join(', ') || 'Salon professional';
        const msg = `${worker.fullName} (${skillsLabel}) is available ${worker.distanceKm} km away for your active post.`;

        playNotificationSound();
        sendMobileBrowserNotification('New Worker Available', msg, notifId);
        showToast('success', `${worker.fullName} is now available for your post.`);
        void createNotificationIfMissing(user.uid, notifId, 'Worker Matched Your Post', msg).catch(
          () => {
            // Non-blocking; UI toast and browser notification already fired.
          },
        );
      }
    }

    seenWorkerIdsRef.current = nextSet;
  }, [authReady, user, workspace.loading, workspace.availableWorkers, workspace.posts, showToast]);

  // Play chime when any new unread Firestore notification arrives after initial load.
  const notifsInitializedRef = useRef(false);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!authReady || !user || workspace.loading) return;

    const nextIds = new Set(workspace.notifications.map((n) => n.notifId));

    if (!notifsInitializedRef.current) {
      seenNotifIdsRef.current = nextIds;
      notifsInitializedRef.current = true;
      return;
    }

    for (const notif of workspace.notifications) {
      if (seenNotifIdsRef.current.has(notif.notifId) || notif.read) continue;
      playNotificationSound();
      if (/worker|candidate|applicant|match/i.test(notif.title)) {
        sendMobileBrowserNotification(notif.title, notif.message, notif.notifId);
      }
    }

    seenNotifIdsRef.current = nextIds;
  }, [authReady, user, workspace.loading, workspace.notifications]);

  if (!authReady || (user && workspace.loading)) {
    return (
      <div className="min-h-screen ambient-hero-bg flex flex-col items-center justify-center gap-4">
        <AppLogo size={44} />
        <div className="flex items-center gap-2 text-xs font-medium tracking-wider text-[#8fa49c] uppercase">
          <Loader2 className="h-4 w-4 animate-spin text-[#00f2ad]" />
          Loading Owner Hub...
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const needsOnboarding = !workspace.profile || !workspace.salon || !workspace.profile.onboardingComplete;
  if (needsOnboarding) {
    return (
      <>
        <OnboardingFlow
          uid={user.uid}
          email={user.email || ''}
          displayNameFallback={user.displayName || ''}
          existingProfile={workspace.profile}
          existingContact={workspace.contact}
          existingSalon={workspace.salon}
          existingPhotos={workspace.salonPhotos}
          onComplete={workspace.refreshCore}
          onToast={showToast}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const defaultSkills = workspace.settings?.defaultSkills?.length
    ? workspace.settings.defaultSkills
    : ['Hair Cutting', 'Beard Styling', 'Hair Color'];
  const defaultRadius = workspace.settings?.defaultRadiusKm ?? 5;
  const defaultShiftStart = workspace.settings?.defaultShiftStart || '09:00';
  const defaultShiftEnd = workspace.settings?.defaultShiftEnd || '21:00';

  const livePostIds = workspace.posts
    .filter((p) => p.status === 'active' || p.status === 'paused')
    .map((p) => p.postId);
  const currentActivePost =
    workspace.posts.find((p) => p.status === 'active' || p.status === 'paused') ?? null;

  async function publishQuickHire(draft: QuickHireDraft) {
    if (!user) return;
    setSubmittingPost(true);
    try {
      const { replacedCount } = await createQuickHirePost({
        ownerId: user.uid,
        salonName: workspace.salon?.name || 'My Salon',
        draft,
        existingLivePostIds: livePostIds,
      });
      setQuickConfirmOpen(false);
      setActivityTab('activity');
      setRoute('activity');
      showToast(
        'success',
        replacedCount > 0
          ? 'Previous post cancelled automatically. Your new Quick Hire post is now live.'
          : 'Quick Hire request is now live in Command Center.',
      );
    } catch (err) {
      const msg = extractUserErrorMessage(err, 'Could not publish Quick Hire post.');
      showToast('error', msg);
      throw err;
    } finally {
      setSubmittingPost(false);
    }
  }

  async function handleConfirmInstantQuickHire() {
    await publishQuickHire({
      workerCount: 1,
      skills: defaultSkills,
      radiusKm: defaultRadius,
      minExperienceYears: 0,
      shiftStart: defaultShiftStart,
      shiftEnd: defaultShiftEnd,
      startDate: formatIsoToday(0),
      endDate: formatIsoToday(1),
    });
  }

  async function handleSaveAvailableWorker(worker: AvailableWorker) {
    if (!user) return;
    try {
      await addSavedWorker({
        ownerId: user.uid,
        workerName: worker.fullName,
        primarySkills: worker.skills,
        experienceYears: worker.experienceYears,
        distanceKm: worker.distanceKm,
        phone: worker.phone,
        notes:
          worker.preferredAreas.length > 0
            ? `Preferred areas: ${worker.preferredAreas.join(', ')}`
            : 'Saved from Home available list',
      });
      showToast('success', `${worker.fullName} saved to your roster.`);
    } catch (err) {
      showToast('error', extractUserErrorMessage(err, 'Unable to save worker profile.'));
    }
  }

  async function handleLogCallFromWorker(worker: AvailableWorker) {
    if (!user) return;
    try {
      const activePost = workspace.posts.find((p) => p.status === 'active');
      await recordCallLog({
        ownerId: user.uid,
        postId: activePost?.postId || '',
        activePostStatus: activePost?.status,
        workerName: worker.fullName,
        phone: worker.phone || 'Not provided',
        outcome: 'connected',
        notes: 'Called from Home available workers list',
      });
      showToast('success', `Call saved to Calls for ${worker.fullName}.`);
    } catch (err) {
      showToast('error', extractUserErrorMessage(err, 'Unable to save call.'));
    }
  }

  return (
    <div className="min-h-screen ambient-hero-bg">
      {/* Main Responsive Viewport */}
      <main className="mx-auto max-w-6xl px-4 pt-5 sm:px-6 lg:pt-6">
        {workspace.error && (
          <div
            role="alert"
            className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200"
          >
            <span>{workspace.error}</span>
            <button
              type="button"
              onClick={workspace.clearError}
              className="font-semibold underline hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {route === 'home' && (
          <HomeView
            ownerId={user.uid}
            profile={workspace.profile}
            salon={workspace.salon}
            availableWorkers={workspace.availableWorkers}
            savedWorkers={workspace.savedWorkers}
            notifications={workspace.notifications}
            onOpenPost={() => setRoute('post')}
            onOpenProfile={() => setRoute('profile')}
            onOpenActivity={(tab = 'activity') => {
              setActivityTab(tab);
              setRoute('activity');
            }}
            onMarkAllRead={async () => {
              await markAllNotificationsRead(user.uid, workspace.notifications);
            }}
            onClearAllNotifications={async () => {
              try {
                await clearAllNotifications(user.uid, workspace.notifications);
                showToast('success', 'All notifications cleared.');
              } catch (err) {
                showToast('error', extractUserErrorMessage(err, 'Could not clear notifications.'));
              }
            }}
            onSaveWorker={handleSaveAvailableWorker}
            onRemoveSavedWorker={async (savedId) => {
              try {
                await removeSavedWorker(user.uid, savedId);
                showToast('success', 'Removed professional from roster.');
              } catch (err) {
                showToast('error', extractUserErrorMessage(err));
              }
            }}
            onLogCallFromWorker={(worker) => void handleLogCallFromWorker(worker)}
            onToast={showToast}
          />
        )}

        {route === 'activity' && (
          <CommandCenterView
            uid={user.uid}
            activeTab={activityTab}
            onTabChange={setActivityTab}
            posts={workspace.posts}
            availableWorkers={workspace.availableWorkers}
            savedWorkers={workspace.savedWorkers}
            callLogs={workspace.callLogs}
            auditEntries={workspace.auditEntries}
            onCreateQuickHire={() => setRoute('post')}
            onToast={showToast}
          />
        )}

        {route === 'post' && (
          <PostQuickHireView
            settings={workspace.settings}
            submitting={submittingPost}
            hasActivePost={Boolean(currentActivePost)}
            onBackHome={() => setRoute('home')}
            onOpenInstantConfirm={() => setQuickConfirmOpen(true)}
            onSubmitDraft={publishQuickHire}
          />
        )}

        {route === 'profile' && (
          <ProfileView
            uid={user.uid}
            email={user.email || ''}
            profile={workspace.profile}
            contact={workspace.contact}
            salon={workspace.salon}
            salonPhotos={workspace.salonPhotos}
            settings={workspace.settings}
            onBack={() => setRoute('home')}
            onRefreshCore={workspace.refreshCore}
            onRefreshPhotos={workspace.refreshPhotos}
            onLogout={logout}
            onToast={showToast}
          />
        )}
      </main>

      {/* Floating Bottom Navigation Dock (visible on mobile and desktop) */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-4 left-1/2 z-40 w-[min(92vw,380px)] -translate-x-1/2 rounded-2xl border border-white/10 bg-[#0d1412]/95 px-2 backdrop-blur-md shadow-2xl"
      >
        <div className="grid grid-cols-3">
          {(
            [
              ['home', 'Home', Home],
              ['activity', 'Your Activity', Activity],
              ['profile', 'Profile', UserRound],
            ] as const
          ).map(([key, label, Icon]) => {
            const active = route === key || (key === 'home' && route === 'post');
            return (
              <button
                key={key}
                type="button"
                onClick={() => setRoute(key)}
                className={`relative flex h-14 flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-[#00f2ad]' : 'text-[#7f968d] hover:text-[#eef5f2]'
                }`}
              >
                {active && (
                  <span className="absolute top-0 h-0.5 w-10 rounded-full bg-[#00f2ad]" aria-hidden="true" />
                )}
                <Icon className="h-4 w-4" />
                <span className="text-[10px] font-semibold tracking-wide whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* One-tap Quick Hire Request Confirmation Modal */}
      <QuickHireModal
        open={quickConfirmOpen}
        skills={defaultSkills}
        radiusKm={defaultRadius}
        shiftStart={defaultShiftStart}
        shiftEnd={defaultShiftEnd}
        hasActivePost={Boolean(currentActivePost)}
        submitting={submittingPost}
        onConfirm={handleConfirmInstantQuickHire}
        onEdit={() => {
          setQuickConfirmOpen(false);
          setRoute('post');
        }}
        onClose={() => setQuickConfirmOpen(false)}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <OwnerShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
