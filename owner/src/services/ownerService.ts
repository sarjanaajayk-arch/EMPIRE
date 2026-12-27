import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_QUICK_HIRE_SKILLS,
  QuickHireDraftSchema,
  VALIDATION_LIMITS,
  sanitizeText,
} from '../shared/validation';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  ApplicantRecord,
  ApplicantStatus,
  AuditAction,
  CallOutcome,
  OwnerNotification,
  OwnerPrivateContact,
  OwnerProfile,
  OwnerSettings,
  QuickHireDraft,
  QuickHirePost,
  QuickHireStatus,
  SalonPhoto,
  SalonProfile,
  SavedWorker,
} from '../types/domain';
import {
  format24To12Hour,
  formatDisplayDate,
  generateEntityId,
  getHoursUntilExpiry,
} from '../utils/time';
import { sendMobileBrowserNotification } from './notificationService';

function buildDateRangeSnapshot(startDate: string, endDate: string): string {
  const start = startDate ? formatDisplayDate(startDate) : 'Immediate';
  const end = endDate ? formatDisplayDate(endDate) : 'Open';
  return `Start ${start} · End ${end}`;
}

export const DEFAULT_OWNER_SETTINGS: Omit<OwnerSettings, 'ownerId' | 'updatedAt'> = {
  defaultRadiusKm: 5,
  defaultShiftStart: '09:00',
  defaultShiftEnd: '21:00',
  defaultSkills: [...DEFAULT_QUICK_HIRE_SKILLS],
  autoArchiveReplaced: true,
};

function sortByCreatedDesc<T extends { createdAt?: { toMillis: () => number } }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const am = a.createdAt?.toMillis?.() ?? 0;
    const bm = b.createdAt?.toMillis?.() ?? 0;
    return bm - am;
  });
}

// ---------- Owner Profile & Private Contact ----------
export async function fetchOwnerProfile(ownerId: string): Promise<OwnerProfile | null> {
  const path = `owners/${ownerId}`;
  try {
    const snap = await getDoc(doc(db, 'owners', ownerId));
    return snap.exists() ? (snap.data() as OwnerProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchOwnerContact(ownerId: string): Promise<OwnerPrivateContact | null> {
  const path = `owners/${ownerId}/private/contact`;
  try {
    const snap = await getDoc(doc(db, 'owners', ownerId, 'private', 'contact'));
    return snap.exists() ? (snap.data() as OwnerPrivateContact) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveOwnerIdentity(params: {
  ownerId: string;
  fullName: string;
  avatarData: string;
  email: string;
  phoneNumber: string;
  phoneCountryCode: string;
  onboardingComplete: boolean;
  existingProfile: OwnerProfile | null;
  existingContact: OwnerPrivateContact | null;
}): Promise<void> {
  const cleanName = sanitizeText(params.fullName, VALIDATION_LIMITS.OWNER_NAME_MAX);
  if (!cleanName) {
    throw new Error('Please enter your full name.');
  }
  const cleanAvatar = params.avatarData.slice(0, VALIDATION_LIMITS.AVATAR_MAX);
  const cleanPhone = params.phoneNumber.replace(/[^0-9+\-\s]/g, '').trim().slice(0, VALIDATION_LIMITS.PHONE_MAX);
  const cleanCode = /^\+[0-9]{1,5}$/.test(params.phoneCountryCode.trim())
    ? params.phoneCountryCode.trim()
    : '+91';
  const cleanEmail = params.email.trim().slice(0, VALIDATION_LIMITS.EMAIL_MAX);

  try {
    const batch = writeBatch(db);
    const ownerRef = doc(db, 'owners', params.ownerId);
    if (!params.existingProfile) {
      batch.set(ownerRef, {
        ownerId: params.ownerId,
        fullName: cleanName,
        avatarData: cleanAvatar,
        role: 'owner',
        onboardingComplete: params.onboardingComplete,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(ownerRef, {
        fullName: cleanName,
        avatarData: cleanAvatar,
        onboardingComplete: params.onboardingComplete,
        updatedAt: serverTimestamp(),
      });
    }

    const contactRef = doc(db, 'owners', params.ownerId, 'private', 'contact');
    if (!params.existingContact) {
      batch.set(contactRef, {
        ownerId: params.ownerId,
        email: cleanEmail,
        phoneNumber: cleanPhone,
        phoneCountryCode: cleanCode,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(contactRef, {
        email: cleanEmail,
        phoneNumber: cleanPhone,
        phoneCountryCode: cleanCode,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `owners/${params.ownerId}`);
  }
}

// ---------- Salon Profile & Photos ----------
export async function fetchSalonProfile(ownerId: string): Promise<SalonProfile | null> {
  const path = `salons/${ownerId}`;
  try {
    const snap = await getDoc(doc(db, 'salons', ownerId));
    return snap.exists() ? (snap.data() as SalonProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchSalonPhotos(ownerId: string): Promise<SalonPhoto[]> {
  const path = `salons/${ownerId}/photos`;
  try {
    const q = query(
      collection(db, 'salons', ownerId, 'photos'),
      where('ownerId', '==', ownerId),
      limit(VALIDATION_LIMITS.MAX_SALON_PHOTOS),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as SalonPhoto)
      .sort((a, b) => a.orderIndex - b.orderIndex);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSalonProfile(params: {
  ownerId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  locationMode: 'auto' | 'manual';
  openHour: string;
  openMinute: string;
  openPeriod: 'AM' | 'PM';
  closeHour: string;
  closeMinute: string;
  closePeriod: 'AM' | 'PM';
  services: string[];
  photoCount: number;
  existingSalon: SalonProfile | null;
  markOnboardingComplete?: boolean;
}): Promise<void> {
  const cleanName = sanitizeText(params.name, VALIDATION_LIMITS.SALON_NAME_MAX);
  const cleanAddress = sanitizeText(params.address, VALIDATION_LIMITS.ADDRESS_MAX);
  if (!cleanName) throw new Error('Please enter your salon name.');
  if (!cleanAddress) throw new Error('Please enter your salon address.');

  const cleanServices = Array.from(
    new Set(params.services.map((s) => sanitizeText(s, 40)).filter(Boolean)),
  ).slice(0, VALIDATION_LIMITS.MAX_SALON_SERVICES);

  const clampedLat = Math.max(-90, Math.min(90, Number(params.latitude) || 17.3616));
  const clampedLng = Math.max(-180, Math.min(180, Number(params.longitude) || 78.4867));
  const clampedCount = Math.max(0, Math.min(VALIDATION_LIMITS.MAX_SALON_PHOTOS, params.photoCount));

  try {
    const salonRef = doc(db, 'salons', params.ownerId);
    if (!params.existingSalon) {
      await setDoc(salonRef, {
        ownerId: params.ownerId,
        name: cleanName,
        address: cleanAddress,
        latitude: clampedLat,
        longitude: clampedLng,
        locationMode: params.locationMode,
        openHour: params.openHour,
        openMinute: params.openMinute,
        openPeriod: params.openPeriod,
        closeHour: params.closeHour,
        closeMinute: params.closeMinute,
        closePeriod: params.closePeriod,
        services: cleanServices,
        photoCount: clampedCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(salonRef, {
        name: cleanName,
        address: cleanAddress,
        latitude: clampedLat,
        longitude: clampedLng,
        locationMode: params.locationMode,
        openHour: params.openHour,
        openMinute: params.openMinute,
        openPeriod: params.openPeriod,
        closeHour: params.closeHour,
        closeMinute: params.closeMinute,
        closePeriod: params.closePeriod,
        services: cleanServices,
        photoCount: clampedCount,
        updatedAt: serverTimestamp(),
      });
    }

    if (params.markOnboardingComplete) {
      await updateDoc(doc(db, 'owners', params.ownerId), {
        onboardingComplete: true,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `salons/${params.ownerId}`);
  }
}

export async function addSalonPhoto(params: {
  ownerId: string;
  label: string;
  dataUrl: string;
  orderIndex: number;
  newPhotoCount: number;
}): Promise<SalonPhoto> {
  const photoId = generateEntityId('pic');
  const path = `salons/${params.ownerId}/photos/${photoId}`;
  try {
    const ref = doc(db, 'salons', params.ownerId, 'photos', photoId);
    const record = {
      photoId,
      ownerId: params.ownerId,
      label: sanitizeText(params.label, VALIDATION_LIMITS.PHOTO_LABEL_MAX) || `Photo ${params.orderIndex + 1}`,
      dataUrl: params.dataUrl.slice(0, VALIDATION_LIMITS.PHOTO_MAX),
      orderIndex: Math.max(0, Math.min(4, params.orderIndex)),
      createdAt: serverTimestamp(),
    };
    await setDoc(ref, record);
    await updateDoc(doc(db, 'salons', params.ownerId), {
      photoCount: Math.max(0, Math.min(VALIDATION_LIMITS.MAX_SALON_PHOTOS, params.newPhotoCount)),
      updatedAt: serverTimestamp(),
    });
    return {
      ...record,
      createdAt: undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeSalonPhoto(ownerId: string, photoId: string, newPhotoCount: number): Promise<void> {
  const path = `salons/${ownerId}/photos/${photoId}`;
  try {
    await deleteDoc(doc(db, 'salons', ownerId, 'photos', photoId));
    await updateDoc(doc(db, 'salons', ownerId), {
      photoCount: Math.max(0, Math.min(VALIDATION_LIMITS.MAX_SALON_PHOTOS, newPhotoCount)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Settings ----------
export async function fetchOwnerSettings(ownerId: string): Promise<OwnerSettings> {
  const path = `owners/${ownerId}/settings/preferences`;
  try {
    const snap = await getDoc(doc(db, 'owners', ownerId, 'settings', 'preferences'));
    if (snap.exists()) {
      return snap.data() as OwnerSettings;
    }
    return {
      ownerId,
      ...DEFAULT_OWNER_SETTINGS,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveOwnerSettings(settings: Omit<OwnerSettings, 'updatedAt'>): Promise<void> {
  const path = `owners/${settings.ownerId}/settings/preferences`;
  try {
    const ref = doc(db, 'owners', settings.ownerId, 'settings', 'preferences');
    const existing = await getDoc(ref);
    const cleanSkills = Array.from(
      new Set(settings.defaultSkills.map((s) => sanitizeText(s, 40)).filter(Boolean)),
    ).slice(0, VALIDATION_LIMITS.MAX_POST_SKILLS);

    if (cleanSkills.length === 0) {
      throw new Error('Keep at least one default Quick Hire skill.');
    }

    const payload = {
      defaultRadiusKm: Math.max(1, Math.min(10, Math.round(settings.defaultRadiusKm))),
      defaultShiftStart: settings.defaultShiftStart.slice(0, 10),
      defaultShiftEnd: settings.defaultShiftEnd.slice(0, 10),
      defaultSkills: cleanSkills,
      autoArchiveReplaced: Boolean(settings.autoArchiveReplaced),
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: settings.ownerId,
        ...payload,
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- Audit & Notification Helpers ----------
async function createAuditEntry(params: {
  ownerId: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  summary: string;
  snapshotSkills: string[];
  snapshotRadiusKm: number;
  snapshotDates: string;
}): Promise<void> {
  const archiveId = generateEntityId('aud');
  await setDoc(doc(db, 'owners', params.ownerId, 'auditArchive', archiveId), {
    archiveId,
    ownerId: params.ownerId,
    action: params.action,
    entityType: params.entityType.slice(0, 40),
    entityId: params.entityId.slice(0, 128),
    summary: sanitizeText(params.summary, VALIDATION_LIMITS.SUMMARY_MAX),
    snapshotSkills: params.snapshotSkills.slice(0, VALIDATION_LIMITS.MAX_POST_SKILLS),
    snapshotRadiusKm: Math.max(0, Math.min(100, params.snapshotRadiusKm)),
    snapshotDates: params.snapshotDates.slice(0, 60),
    createdAt: serverTimestamp(),
  });
}

async function createNotification(ownerId: string, title: string, message: string): Promise<void> {
  const notifId = generateEntityId('ntf');
  await setDoc(doc(db, 'owners', ownerId, 'notifications', notifId), {
    notifId,
    ownerId,
    title: sanitizeText(title, VALIDATION_LIMITS.NOTIF_TITLE_MAX),
    message: sanitizeText(message, VALIDATION_LIMITS.NOTIF_MESSAGE_MAX),
    read: false,
    createdAt: serverTimestamp(),
  });
}

export async function createNotificationIfMissing(
  ownerId: string,
  notifId: string,
  title: string,
  message: string,
): Promise<boolean> {
  const ref = doc(db, 'owners', ownerId, 'notifications', notifId);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    return false;
  }
  await setDoc(ref, {
    notifId,
    ownerId,
    title: sanitizeText(title, VALIDATION_LIMITS.NOTIF_TITLE_MAX),
    message: sanitizeText(message, VALIDATION_LIMITS.NOTIF_MESSAGE_MAX),
    read: false,
    createdAt: serverTimestamp(),
  });
  return true;
}

/**
 * Checks active/paused Quick Hire posts against IST coverage end time.
 * - Within 24h of expiry: sends a one-time in-app + mobile notification warning.
 * - Past expiry: automatically archives a 'deleted' record, notifies owner, and deletes the post.
 */
export async function processExpiredAndExpiringPosts(
  ownerId: string,
  posts: QuickHirePost[],
): Promise<{ deletedCount: number; warnedCount: number }> {
  let deletedCount = 0;
  let warnedCount = 0;

  for (const post of posts) {
    if (post.status !== 'active' && post.status !== 'paused') continue;
    const hoursLeft = getHoursUntilExpiry(post.endDate, post.shiftEnd);
    if (hoursLeft === null) continue;

    const skillsLabel = post.skills.slice(0, 3).join(', ') || 'Quick Hire';
    const dateRange = buildDateRangeSnapshot(post.startDate, post.endDate);
    const expiryTimeLabel = `${formatDisplayDate(post.endDate)}, ${format24To12Hour(post.shiftEnd)} IST`;

    if (hoursLeft <= 0) {
      const notifId = `expdel_${post.postId}`.slice(0, 128);
      await createAuditEntry({
        ownerId,
        action: 'deleted',
        entityType: 'quick_hire_post',
        entityId: post.postId,
        summary: `Auto-deleted expired Quick Hire (${skillsLabel}) after coverage ended on ${expiryTimeLabel}.`,
        snapshotSkills: post.skills,
        snapshotRadiusKm: post.radiusKm,
        snapshotDates: dateRange,
      });
      await runTransaction(db, async (tx) => {
        const salonRef = doc(db, 'salons', ownerId);
        const postRef = doc(db, 'quickHirePosts', post.postId);
        const salonSnap = await tx.get(salonRef);
        tx.delete(postRef);
        if (salonSnap.exists() && salonSnap.data()?.activeQuickHirePostId === post.postId) {
          tx.update(salonRef, {
            activeQuickHirePostId: '',
            updatedAt: serverTimestamp(),
          });
        }
      });
      const created = await createNotificationIfMissing(
        ownerId,
        notifId,
        'Quick Hire Post Expired & Deleted',
        `Your post (${skillsLabel}) expired on ${expiryTimeLabel} and was automatically deleted.`,
      );
      if (created) {
        sendMobileBrowserNotification(
          'Quick Hire Post Deleted',
          `Your post (${skillsLabel}) expired on ${expiryTimeLabel} and has been automatically removed.`,
          notifId,
        );
      }
      deletedCount += 1;
    } else if (hoursLeft <= 24) {
      const notifId = `expwarn_${post.postId}`.slice(0, 128);
      const roundedHours = Math.max(1, Math.ceil(hoursLeft));
      const warningText = `Your Quick Hire post (${skillsLabel}) expires in about ${roundedHours} hr${roundedHours === 1 ? '' : 's'} (${expiryTimeLabel}) and will be auto-deleted.`;
      const created = await createNotificationIfMissing(
        ownerId,
        notifId,
        'Post Expiring Soon',
        warningText,
      );
      if (created) {
        sendMobileBrowserNotification('Quick Hire Expiring Soon', warningText, notifId);
        warnedCount += 1;
      }
    }
  }

  return { deletedCount, warnedCount };
}

export async function markNotificationRead(ownerId: string, notif: OwnerNotification): Promise<void> {
  const path = `owners/${ownerId}/notifications/${notif.notifId}`;
  try {
    await updateDoc(doc(db, 'owners', ownerId, 'notifications', notif.notifId), {
      read: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsRead(ownerId: string, items: OwnerNotification[]): Promise<void> {
  const unread = items.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const item of unread) {
      batch.update(doc(db, 'owners', ownerId, 'notifications', item.notifId), { read: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `owners/${ownerId}/notifications`);
  }
}

export async function clearAllNotifications(ownerId: string, items: OwnerNotification[]): Promise<void> {
  if (items.length === 0) return;
  try {
    const chunkSize = 450;
    for (let i = 0; i < items.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const item of items.slice(i, i + chunkSize)) {
        batch.delete(doc(db, 'owners', ownerId, 'notifications', item.notifId));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `owners/${ownerId}/notifications`);
  }
}

// ---------- Quick Hire Posts (Strict One Active Post Per Owner) ----------
export async function createQuickHirePost(params: {
  ownerId: string;
  salonName: string;
  draft: QuickHireDraft;
  existingLivePostIds?: string[];
}): Promise<{ postId: string; replacedCount: number }> {
  const validated = QuickHireDraftSchema.safeParse(params.draft);
  if (!validated.success) {
    throw new Error(validated.error.issues[0]?.message || 'Please check your Quick Hire requirements.');
  }

  const clean = validated.data;
  const postId = generateEntityId('qh');
  const path = `quickHirePosts/${postId}`;

  try {
    const newPostData: Record<string, unknown> = {
      postId,
      ownerId: params.ownerId,
      salonId: params.ownerId,
      salonName: sanitizeText(params.salonName, VALIDATION_LIMITS.SALON_NAME_MAX) || 'My Salon',
      hireType: 'temporary',
      workerCount: 1,
      skills: clean.skills.slice(0, VALIDATION_LIMITS.MAX_POST_SKILLS),
      radiusKm: clean.radiusKm,
      minExperienceYears: clean.minExperienceYears,
      shiftStart: clean.shiftStart,
      shiftEnd: clean.shiftEnd,
      startDate: clean.startDate,
      endDate: clean.endDate,
      status: 'active',
      applicantsCount: 0,
      callsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (typeof clean.maxExperienceYears === 'number') {
      newPostData.maxExperienceYears = clean.maxExperienceYears;
    }
    if (typeof clean.minAge === 'number') {
      newPostData.minAge = clean.minAge;
    }
    if (typeof clean.maxAge === 'number') {
      newPostData.maxAge = clean.maxAge;
    }
    if (clean.aiSummary) {
      newPostData.aiSummary = sanitizeText(clean.aiSummary, VALIDATION_LIMITS.AI_SUMMARY_MAX);
    }

    const dateLabel = buildDateRangeSnapshot(clean.startDate, clean.endDate);
    const createdAuditId = generateEntityId('aud');
    const notifId = generateEntityId('ntf');

    const replacedCount = await runTransaction(db, async (tx) => {
      const salonRef = doc(db, 'salons', params.ownerId);
      const salonSnap = await tx.get(salonRef);
      if (!salonSnap.exists()) {
        throw new Error('Complete your salon profile before posting a Quick Hire.');
      }

      const pointerId = String(salonSnap.data()?.activeQuickHirePostId || '').trim();
      const candidateIds = Array.from(
        new Set(
          [pointerId, ...(params.existingLivePostIds || [])].filter(
            (id): id is string => Boolean(id) && id !== postId,
          ),
        ),
      );

      // Read all candidate previous posts BEFORE any writes (Firestore transaction requirement)
      const prevSnaps = await Promise.all(
        candidateIds.map((id) => tx.get(doc(db, 'quickHirePosts', id))),
      );

      let cancelledPrevCount = 0;
      for (const prevSnap of prevSnaps) {
        if (!prevSnap.exists()) continue;
        const prevData = prevSnap.data() as QuickHirePost;
        if (prevData.status !== 'active' && prevData.status !== 'paused') continue;

        tx.update(prevSnap.ref, {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          cancellationReason: 'replaced_by_new_post',
          replacedByPostId: postId,
          updatedAt: serverTimestamp(),
        });

        const replaceAuditId = generateEntityId('aud');
        tx.set(doc(db, 'owners', params.ownerId, 'auditArchive', replaceAuditId), {
          archiveId: replaceAuditId,
          ownerId: params.ownerId,
          action: 'replaced',
          entityType: 'quick_hire_post',
          entityId: prevData.postId,
          summary: `Auto-cancelled previous post (${prevData.skills.slice(0, 3).join(', ')}) because a new Quick Hire post was published.`,
          snapshotSkills: prevData.skills.slice(0, VALIDATION_LIMITS.MAX_POST_SKILLS),
          snapshotRadiusKm: Math.max(0, Math.min(100, prevData.radiusKm)),
          snapshotDates: buildDateRangeSnapshot(prevData.startDate, prevData.endDate),
          createdAt: serverTimestamp(),
        });

        cancelledPrevCount += 1;
      }

      // Create the new sole active post and atomically move the owner's lock pointer
      tx.set(doc(db, 'quickHirePosts', postId), newPostData);
      tx.update(salonRef, {
        activeQuickHirePostId: postId,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'owners', params.ownerId, 'auditArchive', createdAuditId), {
        archiveId: createdAuditId,
        ownerId: params.ownerId,
        action: 'created',
        entityType: 'quick_hire_post',
        entityId: postId,
        summary: `Launched Quick Hire (${clean.radiusKm} km radius) for ${clean.skills.slice(0, 3).join(', ')}.`,
        snapshotSkills: clean.skills.slice(0, VALIDATION_LIMITS.MAX_POST_SKILLS),
        snapshotRadiusKm: Math.max(0, Math.min(100, clean.radiusKm)),
        snapshotDates: dateLabel.slice(0, 60),
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'owners', params.ownerId, 'notifications', notifId), {
        notifId,
        ownerId: params.ownerId,
        title: cancelledPrevCount > 0 ? 'Previous Post Replaced' : 'Quick Hire Live',
        message:
          cancelledPrevCount > 0
            ? `Your previous post was cancelled. New search active (${clean.radiusKm} km) · ${format24To12Hour(clean.shiftStart)} - ${format24To12Hour(clean.shiftEnd)} IST.`
            : `Temporary search active (${clean.radiusKm} km) · ${format24To12Hour(clean.shiftStart)} - ${format24To12Hour(clean.shiftEnd)} IST.`,
        read: false,
        createdAt: serverTimestamp(),
      });

      return cancelledPrevCount;
    });

    return { postId, replacedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function transitionQuickHireStatus(params: {
  ownerId: string;
  post: QuickHirePost;
  nextStatus: Exclude<QuickHireStatus, 'active'> | 'active';
}): Promise<void> {
  const path = `quickHirePosts/${params.post.postId}`;
  try {
    await runTransaction(db, async (tx) => {
      const postRef = doc(db, 'quickHirePosts', params.post.postId);
      const salonRef = doc(db, 'salons', params.ownerId);
      const [postSnap, salonSnap] = await Promise.all([tx.get(postRef), tx.get(salonRef)]);
      if (!postSnap.exists()) {
        throw new Error('This Quick Hire post no longer exists.');
      }

      const currentStatus = (postSnap.data() as QuickHirePost).status;
      if (currentStatus === 'cancelled' || currentStatus === 'filled' || currentStatus === 'deactivated') {
        throw new Error('This post is already closed and cannot be modified.');
      }

      if (params.nextStatus === 'cancelled') {
        tx.update(postRef, {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          cancellationReason: 'owner_cancelled',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(postRef, {
          status: params.nextStatus,
          updatedAt: serverTimestamp(),
        });
      }

      const isClosing =
        params.nextStatus === 'deactivated' ||
        params.nextStatus === 'filled' ||
        params.nextStatus === 'cancelled';

      if (isClosing && salonSnap.exists() && salonSnap.data()?.activeQuickHirePostId === params.post.postId) {
        tx.update(salonRef, {
          activeQuickHirePostId: '',
          updatedAt: serverTimestamp(),
        });
      }
    });

    const dateLabel = buildDateRangeSnapshot(params.post.startDate, params.post.endDate);

    if (params.nextStatus === 'deactivated' || params.nextStatus === 'filled') {
      await createAuditEntry({
        ownerId: params.ownerId,
        action: params.nextStatus,
        entityType: 'quick_hire_post',
        entityId: params.post.postId,
        summary: `Quick Hire ended (${params.nextStatus}) for ${params.post.skills.slice(0, 3).join(', ')}.`,
        snapshotSkills: params.post.skills,
        snapshotRadiusKm: params.post.radiusKm,
        snapshotDates: dateLabel,
      });
    } else if (params.nextStatus === 'cancelled') {
      await createAuditEntry({
        ownerId: params.ownerId,
        action: 'deactivated',
        entityType: 'quick_hire_post',
        entityId: params.post.postId,
        summary: `Cancelled Quick Hire post (${params.post.skills.slice(0, 3).join(', ')}).`,
        snapshotSkills: params.post.skills,
        snapshotRadiusKm: params.post.radiusKm,
        snapshotDates: dateLabel,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuickHirePost(ownerId: string, post: QuickHirePost): Promise<void> {
  const path = `quickHirePosts/${post.postId}`;
  try {
    await createAuditEntry({
      ownerId,
      action: 'deleted',
      entityType: 'quick_hire_post',
      entityId: post.postId,
      summary: `Deleted Quick Hire post (${post.skills.slice(0, 3).join(', ')}, ${post.radiusKm} km).`,
      snapshotSkills: post.skills,
      snapshotRadiusKm: post.radiusKm,
      snapshotDates: buildDateRangeSnapshot(post.startDate, post.endDate),
    });
    await runTransaction(db, async (tx) => {
      const salonRef = doc(db, 'salons', ownerId);
      const postRef = doc(db, 'quickHirePosts', post.postId);
      const salonSnap = await tx.get(salonRef);
      tx.delete(postRef);
      if (salonSnap.exists() && salonSnap.data()?.activeQuickHirePostId === post.postId) {
        tx.update(salonRef, {
          activeQuickHirePostId: '',
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Applicants ----------
export async function fetchPostApplicants(ownerId: string, postId: string): Promise<ApplicantRecord[]> {
  const path = `quickHirePosts/${postId}/applicants`;
  try {
    const q = query(
      collection(db, 'quickHirePosts', postId, 'applicants'),
      where('ownerId', '==', ownerId),
      limit(50),
    );
    const snap = await getDocs(q);
    return sortByCreatedDesc(snap.docs.map((d) => d.data() as ApplicantRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addApplicantRecord(params: {
  ownerId: string;
  post: QuickHirePost;
  workerName: string;
  skills: string[];
  experienceYears: number;
  distanceKm: number;
  phone: string;
  availabilityNote: string;
}): Promise<ApplicantRecord> {
  const applicantId = generateEntityId('app');
  const path = `quickHirePosts/${params.post.postId}/applicants/${applicantId}`;
  const cleanName = sanitizeText(params.workerName, 80);
  if (!cleanName) throw new Error('Enter candidate name.');

  const cleanSkills = params.skills.map((s) => sanitizeText(s, 40)).filter(Boolean).slice(0, 15);
  if (cleanSkills.length === 0) throw new Error('Add at least one skill.');

  try {
    const payload = {
      applicantId,
      postId: params.post.postId,
      ownerId: params.ownerId,
      workerName: cleanName,
      skills: cleanSkills,
      experienceYears: Math.max(0, Math.min(40, Number(params.experienceYears) || 0)),
      distanceKm: Math.max(0, Math.min(100, Number(params.distanceKm) || 0)),
      phone: params.phone.replace(/[^0-9+\-\s]/g, '').trim().slice(0, 24),
      availabilityNote: sanitizeText(params.availabilityNote, VALIDATION_LIMITS.AVAILABILITY_NOTE_MAX),
      status: 'new' as ApplicantStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await runTransaction(db, async (tx) => {
      const postRef = doc(db, 'quickHirePosts', params.post.postId);
      const salonRef = doc(db, 'salons', params.ownerId);
      const [postSnap, salonSnap] = await Promise.all([tx.get(postRef), tx.get(salonRef)]);
      if (!postSnap.exists()) {
        throw new Error('This Quick Hire post no longer exists.');
      }
      const postData = postSnap.data() as QuickHirePost;
      if (postData.status !== 'active' && postData.status !== 'paused') {
        throw new Error('This Quick Hire post was cancelled or replaced and cannot accept new applicants.');
      }
      const activePointer = String(salonSnap.data()?.activeQuickHirePostId || '').trim();
      if (activePointer && activePointer !== params.post.postId) {
        throw new Error('This Quick Hire post has been replaced by a newer active post.');
      }

      tx.set(doc(db, 'quickHirePosts', params.post.postId, 'applicants', applicantId), payload);
      tx.update(postRef, {
        applicantsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    });

    await createNotification(
      params.ownerId,
      'Candidate Logged',
      `${cleanName} added to your Quick Hire applicant list.`,
    );

    return {
      ...payload,
      createdAt: undefined,
      updatedAt: undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateApplicantStatus(
  ownerId: string,
  postId: string,
  applicantId: string,
  status: ApplicantStatus,
  availabilityNote: string,
  context?: { applicant: ApplicantRecord; post: QuickHirePost },
): Promise<void> {
  const path = `quickHirePosts/${postId}/applicants/${applicantId}`;
  try {
    await updateDoc(doc(db, 'quickHirePosts', postId, 'applicants', applicantId), {
      status,
      availabilityNote: sanitizeText(availabilityNote, VALIDATION_LIMITS.AVAILABILITY_NOTE_MAX),
      updatedAt: serverTimestamp(),
    });
    if (status === 'hired') {
      const workerName = context?.applicant.workerName || 'Applicant';
      const phonePart = context?.applicant.phone ? ` (${context.applicant.phone})` : '';
      const dateRange = context?.post
        ? buildDateRangeSnapshot(context.post.startDate, context.post.endDate)
        : 'Recorded';
      await createAuditEntry({
        ownerId,
        action: 'hired',
        entityType: 'applicant',
        entityId: applicantId,
        summary: `Hired ${workerName}${phonePart} for Quick Hire (${context?.applicant.skills.slice(0, 3).join(', ') || 'General'}).`,
        snapshotSkills: context?.applicant.skills || context?.post.skills || [],
        snapshotRadiusKm: context?.post.radiusKm ?? 0,
        snapshotDates: dateRange,
      });
      await createNotification(
        ownerId,
        'Candidate Hired',
        `${workerName} was marked as hired and logged in Secure Audit Archive.`,
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- Saved Workers ----------
export async function addSavedWorker(params: {
  ownerId: string;
  workerName: string;
  primarySkills: string[];
  experienceYears: number;
  distanceKm: number;
  phone: string;
  notes: string;
}): Promise<SavedWorker> {
  const savedId = generateEntityId('sav');
  const path = `owners/${params.ownerId}/savedWorkers/${savedId}`;
  const cleanName = sanitizeText(params.workerName, 80);
  if (!cleanName) throw new Error('Enter professional name.');

  try {
    const payload = {
      savedId,
      ownerId: params.ownerId,
      workerName: cleanName,
      primarySkills: params.primarySkills.map((s) => sanitizeText(s, 40)).filter(Boolean).slice(0, 15),
      experienceYears: Math.max(0, Math.min(40, Number(params.experienceYears) || 0)),
      distanceKm: Math.max(0, Math.min(100, Number(params.distanceKm) || 0)),
      phone: params.phone.replace(/[^0-9+\-\s]/g, '').trim().slice(0, 24),
      notes: sanitizeText(params.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'owners', params.ownerId, 'savedWorkers', savedId), payload);
    return {
      ...payload,
      createdAt: undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeSavedWorker(ownerId: string, savedId: string): Promise<void> {
  const path = `owners/${ownerId}/savedWorkers/${savedId}`;
  try {
    await deleteDoc(doc(db, 'owners', ownerId, 'savedWorkers', savedId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Call Logs ----------
export async function recordCallLog(params: {
  ownerId: string;
  postId: string;
  activePostStatus?: QuickHireStatus;
  workerName: string;
  phone: string;
  outcome: CallOutcome;
  notes: string;
}): Promise<void> {
  const callId = generateEntityId('call');
  const path = `owners/${params.ownerId}/callLogs/${callId}`;
  const cleanName = sanitizeText(params.workerName, 80);
  const cleanPhone = params.phone.replace(/[^0-9+\-\s]/g, '').trim().slice(0, 24);
  if (!cleanName || !cleanPhone) throw new Error('Enter both name and phone number.');

  try {
    await setDoc(doc(db, 'owners', params.ownerId, 'callLogs', callId), {
      callId,
      ownerId: params.ownerId,
      postId: params.postId.slice(0, 128),
      workerName: cleanName,
      phone: cleanPhone,
      outcome: params.outcome,
      notes: sanitizeText(params.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
    });

    if (
      params.postId &&
      params.activePostStatus &&
      params.activePostStatus !== 'deactivated' &&
      params.activePostStatus !== 'filled' &&
      params.activePostStatus !== 'cancelled'
    ) {
      await updateDoc(doc(db, 'quickHirePosts', params.postId), {
        callsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
