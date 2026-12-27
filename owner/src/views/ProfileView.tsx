import {
  ArrowLeft,
  ChevronRight,
  Crosshair,
  Loader2,
  LogOut,
  MapPin,
  PenLine,
  Pencil,
  Plus,
  Settings,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
  UserRound,
  X,
  Zap,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { SalonLocationMap } from '../components/SalonLocationMap';
import { TimePickerGroup } from '../components/TimePickerGroup';
import { extractUserErrorMessage } from '../lib/firebase';
import { locateCurrentBrowserPosition, reverseGeocode } from '../services/locationService';
import {
  addSalonPhoto,
  removeSalonPhoto,
  saveOwnerIdentity,
  saveOwnerSettings,
  saveSalonProfile,
} from '../services/ownerService';
import {
  PREDEFINED_QUICK_HIRE_SKILLS,
  PREDEFINED_SALON_SERVICES,
  VALIDATION_LIMITS,
} from '../shared/validation';
import type {
  LocationMode,
  OwnerPrivateContact,
  OwnerProfile,
  OwnerSettings,
  SalonPhoto,
  SalonProfile,
  TimePeriod,
} from '../types/domain';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
} from '../services/notificationService';
import { compressImageToDataUrl } from '../utils/image';
import { format12HourTo24, parse24To12Parts } from '../utils/time';

interface ProfileViewProps {
  uid: string;
  email: string;
  profile: OwnerProfile | null;
  contact: OwnerPrivateContact | null;
  salon: SalonProfile | null;
  salonPhotos: SalonPhoto[];
  settings: OwnerSettings | null;
  onBack: () => void;
  onRefreshCore: () => Promise<void>;
  onRefreshPhotos: () => Promise<void>;
  onLogout: () => Promise<void>;
  onToast: (kind: 'success' | 'error', text: string) => void;
}

type InfoModalTopic = 'tutorial' | 'help' | 'terms' | 'privacy' | 'contact' | null;

export function ProfileView({
  uid,
  email,
  profile,
  contact,
  salon,
  salonPhotos,
  settings,
  onBack,
  onRefreshCore,
  onRefreshPhotos,
  onLogout,
  onToast,
}: ProfileViewProps) {
  // Owner Identity state
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [avatarData, setAvatarData] = useState(profile?.avatarData || '');
  const [countryCode, setCountryCode] = useState(contact?.phoneCountryCode || '+91');
  const [phoneNumber, setPhoneNumber] = useState(contact?.phoneNumber || '');
  const [savingOwner, setSavingOwner] = useState(false);

  // Salon Profile state
  const [salonName, setSalonName] = useState(salon?.name || '');
  const [address, setAddress] = useState(salon?.address || '');
  const [latitude, setLatitude] = useState(salon?.latitude ?? 17.3616);
  const [longitude, setLongitude] = useState(salon?.longitude ?? 78.4867);
  const [locationMode, setLocationMode] = useState<LocationMode>(salon?.locationMode || 'auto');
  const [openHour, setOpenHour] = useState(salon?.openHour || '09');
  const [openMinute, setOpenMinute] = useState(salon?.openMinute || '00');
  const [openPeriod, setOpenPeriod] = useState<TimePeriod>(salon?.openPeriod || 'AM');
  const [closeHour, setCloseHour] = useState(salon?.closeHour || '09');
  const [closeMinute, setCloseMinute] = useState(salon?.closeMinute || '00');
  const [closePeriod, setClosePeriod] = useState<TimePeriod>(salon?.closePeriod || 'PM');
  const [services, setServices] = useState<string[]>(salon?.services || []);
  const [customService, setCustomService] = useState('');
  const [locating, setLocating] = useState(false);
  const [savingSalon, setSavingSalon] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Settings & Info modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [defaultRadiusKm, setDefaultRadiusKm] = useState(settings?.defaultRadiusKm ?? 5);
  const initialStart = parse24To12Parts(settings?.defaultShiftStart || '09:00');
  const initialEnd = parse24To12Parts(settings?.defaultShiftEnd || '21:00');
  const [defaultStartHour, setDefaultStartHour] = useState(initialStart.hour);
  const [defaultStartMinute, setDefaultStartMinute] = useState(initialStart.minute);
  const [defaultStartPeriod, setDefaultStartPeriod] = useState<TimePeriod>(initialStart.period);
  const [defaultEndHour, setDefaultEndHour] = useState(initialEnd.hour);
  const [defaultEndMinute, setDefaultEndMinute] = useState(initialEnd.minute);
  const [defaultEndPeriod, setDefaultEndPeriod] = useState<TimePeriod>(initialEnd.period);
  const [notifPermission, setNotifPermission] = useState(() => getBrowserNotificationPermission());
  const [defaultSkills, setDefaultSkills] = useState<string[]>(
    settings?.defaultSkills?.length ? [...settings.defaultSkills] : ['Hair Cutting', 'Beard Styling', 'Hair Color'],
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [infoTopic, setInfoTopic] = useState<InfoModalTopic>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  async function handleAvatarUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, {
        maxDimension: 360,
        quality: 0.78,
        maxChars: VALIDATION_LIMITS.AVATAR_MAX - 5000,
      });
      setAvatarData(compressed);
      onToast('success', 'Photo selected. Click Save Identity to persist.');
    } catch (err) {
      onToast('error', extractUserErrorMessage(err));
    } finally {
      e.target.value = '';
    }
  }

  async function handleSaveIdentity(e: FormEvent) {
    e.preventDefault();
    setSavingOwner(true);
    try {
      await saveOwnerIdentity({
        ownerId: uid,
        fullName,
        avatarData,
        email,
        phoneNumber,
        phoneCountryCode: countryCode,
        onboardingComplete: true,
        existingProfile: profile,
        existingContact: contact,
      });
      await onRefreshCore();
      onToast('success', 'Owner identity updated.');
    } catch (err) {
      onToast('error', extractUserErrorMessage(err));
    } finally {
      setSavingOwner(false);
    }
  }

  async function handleAutoLocate() {
    setLocating(true);
    try {
      const pos = await locateCurrentBrowserPosition();
      setLatitude(pos.latitude);
      setLongitude(pos.longitude);
      setAddress(pos.address);
      setLocationMode('auto');
      onToast('success', 'Salon address detected from GPS.');
    } catch (err) {
      onToast('error', extractUserErrorMessage(err));
    } finally {
      setLocating(false);
    }
  }

  async function handleMapPinChange(lat: number, lng: number) {
    setLatitude(lat);
    setLongitude(lng);
    const resolved = await reverseGeocode(lat, lng);
    setAddress(resolved);
  }

  function addService(label: string) {
    const clean = label.trim().slice(0, 40);
    if (!clean || services.includes(clean)) return;
    if (services.length >= VALIDATION_LIMITS.MAX_SALON_SERVICES) return;
    setServices((prev) => [...prev, clean]);
  }

  async function handleSaveSalon(e: FormEvent) {
    e.preventDefault();
    setSavingSalon(true);
    try {
      await saveSalonProfile({
        ownerId: uid,
        name: salonName,
        address,
        latitude,
        longitude,
        locationMode,
        openHour,
        openMinute,
        openPeriod,
        closeHour,
        closeMinute,
        closePeriod,
        services,
        photoCount: salonPhotos.length,
        existingSalon: salon,
      });
      await onRefreshCore();
      onToast('success', 'Salon profile saved.');
    } catch (err) {
      onToast('error', extractUserErrorMessage(err));
    } finally {
      setSavingSalon(false);
    }
  }

  async function handleUploadSalonPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!salon) {
      onToast('error', 'Save your salon profile first before uploading photos.');
      e.target.value = '';
      return;
    }
    if (salonPhotos.length >= VALIDATION_LIMITS.MAX_SALON_PHOTOS) {
      onToast('error', 'Maximum 5 salon photos allowed.');
      e.target.value = '';
      return;
    }
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxDimension: 720,
        quality: 0.7,
        maxChars: VALIDATION_LIMITS.PHOTO_MAX - 10000,
      });
      await addSalonPhoto({
        ownerId: uid,
        label: `Pic ${salonPhotos.length + 1}`,
        dataUrl,
        orderIndex: salonPhotos.length,
        newPhotoCount: salonPhotos.length + 1,
      });
      await onRefreshPhotos();
      onToast('success', 'Salon photo uploaded.');
    } catch (err) {
      onToast('error', extractUserErrorMessage(err));
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  }

  async function handleDeletePhoto(photoId: string) {
    try {
      await removeSalonPhoto(uid, photoId, Math.max(0, salonPhotos.length - 1));
      await onRefreshPhotos();
      onToast('success', 'Photo deleted.');
    } catch (err) {
      onToast('error', extractUserErrorMessage(err));
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveOwnerSettings({
        ownerId: uid,
        defaultRadiusKm,
        defaultShiftStart: format12HourTo24(defaultStartHour, defaultStartMinute, defaultStartPeriod),
        defaultShiftEnd: format12HourTo24(defaultEndHour, defaultEndMinute, defaultEndPeriod),
        defaultSkills,
        autoArchiveReplaced: true,
      });
      await onRefreshCore();
      setSettingsOpen(false);
      onToast('success', 'Quick Hire default settings updated.');
    } catch (err) {
      onToast('error', extractUserErrorMessage(err));
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-28">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to home"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#0e1311] text-[#c5d6cf] transition-colors hover:border-[#00f2ad]/40 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h1 className="text-xl font-extrabold tracking-wide text-[#eef5f2] uppercase">Profile</h1>
        <div className="w-10" />
      </div>

      {/* OWNER IDENTITY */}
      <form onSubmit={(e) => void handleSaveIdentity(e)} className="rounded-2xl border border-white/10 bg-[#0d1210] p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-2 text-xs font-bold tracking-wider text-[#eef5f2] uppercase">
          <ShieldCheck className="h-4 w-4 text-[#00f2ad]" />
          Owner Identity
        </div>

        <div className="flex items-center gap-4">
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => void handleAvatarUpload(e)}
          />
          <div className="relative h-16 w-16 shrink-0">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-[#00f2ad]/40 bg-[#090d0b] text-[#00f2ad]">
              {avatarData ? (
                <img src={avatarData} alt="Owner portrait" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
              ) : (
                <UserRound className="h-7 w-7" />
              )}
            </div>
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              aria-label="Edit owner photo"
              className="absolute -right-1.5 -bottom-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#0d1210] bg-[#00f2ad] text-[#04140f]"
            >
              <Pencil className="h-3 w-3" />
            </button>
          </div>
          <div className="text-xs text-[#9ab0a7]">
            <div className="font-semibold tracking-wider text-[#eef5f2] uppercase">Verified Owner Account</div>
            <div className="mt-0.5 text-[#7f968d]">{email}</div>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="profile-owner-name" className="mb-1.5 block text-[11px] font-medium tracking-wider text-[#8fa49c] uppercase">
              Owner Name
            </label>
            <input
              id="profile-owner-name"
              type="text"
              required
              maxLength={VALIDATION_LIMITS.OWNER_NAME_MAX}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/10 bg-[#090d0b] px-3.5 text-sm text-[#eef5f2] focus:border-[#00f2ad] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="profile-owner-phone" className="mb-1.5 block text-[11px] font-medium tracking-wider text-[#8fa49c] uppercase">
              Mobile Number
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#090d0b] px-3">
              <input
                aria-label="Country code"
                type="text"
                maxLength={8}
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="h-11 w-14 bg-transparent font-mono text-sm font-semibold text-[#00f2ad] focus:outline-none"
              />
              <input
                id="profile-owner-phone"
                type="tel"
                maxLength={20}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="Add mobile number"
                className="h-11 flex-1 bg-transparent font-mono text-sm text-[#eef5f2] tabular-nums focus:outline-none"
              />
              <span className="text-[11px] font-semibold tracking-wider text-[#00f2ad] uppercase whitespace-nowrap shrink-0">
                Private
              </span>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={savingOwner}
          className="mt-5 flex h-10 items-center justify-center gap-2 rounded-xl bg-[#0d201a] border border-[#00f2ad]/30 px-5 text-xs font-bold tracking-wider text-[#00f2ad] uppercase transition-colors hover:bg-[#00f2ad] hover:text-[#04140f] disabled:opacity-60"
        >
          {savingOwner && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save Identity
        </button>
      </form>

      {/* SALON PROFILE */}
      <form onSubmit={(e) => void handleSaveSalon(e)} className="rounded-2xl border border-white/10 bg-[#0d1210] p-5 sm:p-6 space-y-6">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#eef5f2] uppercase">
          <Store className="h-4 w-4 text-[#00f2ad]" />
          Salon Profile
        </div>

        <div>
          <label htmlFor="profile-salon-name" className="mb-1.5 block text-[11px] font-medium tracking-wider text-[#8fa49c] uppercase">
            Salon Display Name
          </label>
          <input
            id="profile-salon-name"
            type="text"
            required
            maxLength={VALIDATION_LIMITS.SALON_NAME_MAX}
            value={salonName}
            onChange={(e) => setSalonName(e.target.value)}
            className="h-11 w-full rounded-xl border border-white/10 bg-[#090d0b] px-3.5 text-sm text-[#eef5f2] focus:border-[#00f2ad] focus:outline-none"
          />
        </div>

        <div>
          <div className="mb-2 text-[11px] font-medium tracking-wider text-[#8fa49c] uppercase">
            Working Hours
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TimePickerGroup
              label="OPEN"
              hour={openHour}
              minute={openMinute}
              period={openPeriod}
              onHourChange={setOpenHour}
              onMinuteChange={setOpenMinute}
              onPeriodChange={setOpenPeriod}
            />
            <TimePickerGroup
              label="CLOSE"
              hour={closeHour}
              minute={closeMinute}
              period={closePeriod}
              onHourChange={setCloseHour}
              onMinuteChange={setCloseMinute}
              onPeriodChange={setClosePeriod}
            />
          </div>
        </div>

        {/* Active Services */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-medium tracking-wider text-[#8fa49c] uppercase">
              Active Services
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#00f2ad] tabular-nums">
              {services.length} Active
            </span>
          </div>

          <div className="min-h-16 rounded-xl border border-white/10 bg-[#090d0b] p-3">
            {services.length === 0 ? (
              <p className="py-2 text-center text-[11px] font-medium tracking-wider text-[#5d736a] uppercase">
                No active services added
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {services.map((service) => (
                  <button
                    key={service}
                    type="button"
                    onClick={() => setServices((prev) => prev.filter((s) => s !== service))}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#00f2ad]/35 bg-[#0a2119] px-3 text-xs font-semibold text-[#00f2ad] hover:border-red-500/40 hover:text-red-300"
                  >
                    {service}
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-3 text-[11px] font-medium tracking-wider text-[#7f968d] uppercase">
            Quick Add Predefined
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {PREDEFINED_SALON_SERVICES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => addService(item)}
                className="h-8 rounded-lg border border-white/10 bg-[#141a18] px-3 text-[11px] font-semibold text-[#b8cbc3] transition-colors hover:border-[#00f2ad]/45 hover:text-[#00f2ad]"
              >
                + {item}
              </button>
            ))}
          </div>

          <div className="mt-3 flex gap-2">
            <input
              type="text"
              maxLength={40}
              value={customService}
              onChange={(e) => setCustomService(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addService(customService);
                  setCustomService('');
                }
              }}
              placeholder="Add custom service..."
              className="h-10 flex-1 rounded-xl border border-white/10 bg-[#090d0b] px-3.5 text-sm text-[#eef5f2] placeholder-[#5e736b] focus:border-[#00f2ad] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                addService(customService);
                setCustomService('');
              }}
              aria-label="Add custom service"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#00f2ad] text-[#04140f]"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Salon Photos */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-medium tracking-wider text-[#8fa49c] uppercase">
              Photos ({salonPhotos.length}/5)
            </span>
            <span className="font-mono text-[11px] text-[#00f2ad] tabular-nums">
              {salonPhotos.length}/5 Pics
            </span>
          </div>

          <input
            ref={photoInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => void handleUploadSalonPhoto(e)}
          />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {salonPhotos.map((photo) => (
              <div key={photo.photoId} className="group relative aspect-video overflow-hidden rounded-xl border border-white/10 bg-[#090d0b]">
                <img src={photo.dataUrl} alt={photo.label} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                <span className="absolute bottom-1.5 left-2 font-mono text-[10px] font-semibold text-[#00f2ad]">
                  {photo.label}
                </span>
                <button
                  type="button"
                  onClick={() => void handleDeletePhoto(photo.photoId)}
                  aria-label={`Delete ${photo.label}`}
                  className="absolute top-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-black/75 text-red-400 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {salonPhotos.length < VALIDATION_LIMITS.MAX_SALON_PHOTOS && (
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => photoInputRef.current?.click()}
                className="flex aspect-video flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/20 bg-[#090d0b] text-[#8fa49c] transition-colors hover:border-[#00f2ad] hover:text-[#00f2ad]"
              >
                {uploadingPhoto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                <span className="text-[11px] font-semibold uppercase">Upload Photo</span>
              </button>
            )}
          </div>

          <p className="mt-3 rounded-xl bg-[#00f2ad] px-4 py-2.5 text-xs font-semibold text-[#04140f]">
            Note: Under workforce guidelines, upload at least 2 photos of your salon space. Supports JPG, JPEG, PNG, and WEBP under 20 MB.
          </p>
        </div>

        {/* Salon Location */}
        <div>
          <div className="mb-2 flex items-center gap-2 text-[11px] font-medium tracking-wider text-[#00f2ad] uppercase">
            <MapPin className="h-3.5 w-3.5" />
            Salon Location &amp; Registered Address
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#090d0b] p-1">
            <button
              type="button"
              onClick={() => {
                setLocationMode('auto');
                void handleAutoLocate();
              }}
              className={`flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
                locationMode === 'auto'
                  ? 'bg-[#00f2ad] text-[#04140f]'
                  : 'text-[#9ab0a7] hover:text-[#eef5f2]'
              }`}
            >
              {locating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crosshair className="h-3.5 w-3.5" />}
              Auto Locate on Map
            </button>
            <button
              type="button"
              onClick={() => setLocationMode('manual')}
              className={`flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
                locationMode === 'manual'
                  ? 'bg-[#00f2ad] text-[#04140f]'
                  : 'text-[#9ab0a7] hover:text-[#eef5f2]'
              }`}
            >
              <PenLine className="h-3.5 w-3.5" />
              Manual
            </button>
          </div>

          <div className="mt-3">
            <SalonLocationMap
              latitude={latitude}
              longitude={longitude}
              interactive
              onPositionChange={(lat, lng) => void handleMapPinChange(lat, lng)}
              heightClass="h-44"
            />
          </div>

          <input
            type="text"
            required
            maxLength={VALIDATION_LIMITS.ADDRESS_MAX}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Registered salon address"
            className="mt-3 h-11 w-full rounded-xl border border-white/10 bg-[#090d0b] px-3.5 text-sm text-[#eef5f2] focus:border-[#00f2ad] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={savingSalon}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#00f2ad] text-xs font-extrabold tracking-wider text-[#04140f] uppercase transition-colors hover:bg-[#00d99b] disabled:opacity-60"
        >
          {savingSalon && <Loader2 className="h-4 w-4 animate-spin" />}
          Save Salon Profile
        </button>
      </form>

      {/* Secondary Actions */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="flex h-14 w-full items-center justify-between rounded-2xl border border-white/10 bg-[#0d1210] px-5 text-xs font-bold tracking-wider text-[#eef5f2] uppercase transition-colors hover:border-[#00f2ad]/40"
        >
          <span className="flex items-center gap-3">
            <Settings className="h-4 w-4 text-[#00f2ad]" />
            Settings
          </span>
          <ChevronRight className="h-4 w-4 text-[#7f968d]" />
        </button>

        <button
          type="button"
          onClick={() => setInfoTopic('tutorial')}
          className="flex h-14 w-full items-center justify-between rounded-2xl border border-[#00f2ad]/25 bg-[#091813] px-5 text-xs font-bold tracking-wider text-[#00f2ad] uppercase transition-colors hover:border-[#00f2ad]"
        >
          <span className="flex items-center gap-3">
            <Zap className="h-4 w-4" fill="currentColor" />
            Watch Quick Start Tutorial
          </span>
          <ChevronRight className="h-4 w-4" />
        </button>

        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ['help', 'Help & Support'],
              ['terms', 'Terms & Conditions'],
              ['privacy', 'Privacy Policy'],
              ['contact', 'Contact Support'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setInfoTopic(key)}
              className="flex h-12 items-center justify-center rounded-xl border border-white/10 bg-[#0d1210] px-3 text-[11px] font-semibold tracking-wider text-[#c5d6cf] uppercase transition-colors hover:border-white/25 hover:text-white"
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void onLogout()}
          className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl border border-red-500/25 bg-[#150c0c] text-xs font-bold tracking-wider text-red-400 uppercase transition-colors hover:bg-red-500/15"
        >
          <LogOut className="h-4 w-4" />
          Secure Logout
        </button>
      </div>

      {/* Quick Hire Defaults Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
          <form onSubmit={(e) => void handleSaveSettings(e)} className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#0e1311] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#eef5f2]">Quick Hire Defaults</h3>
              <button type="button" onClick={() => setSettingsOpen(false)} className="rounded-lg p-1.5 text-[#8fa49c] hover:bg-white/10">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#8fa49c]">Default Search Radius ({defaultRadiusKm} km)</label>
              <input type="range" min={1} max={10} value={defaultRadiusKm} onChange={(e) => setDefaultRadiusKm(Number(e.target.value))} className="mint-slider w-full" />
            </div>
            <div className="space-y-2">
              <div className="text-xs text-[#8fa49c]">Default Shift Timings (IST · 12-hour)</div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TimePickerGroup
                  label="START"
                  hour={defaultStartHour}
                  minute={defaultStartMinute}
                  period={defaultStartPeriod}
                  onHourChange={setDefaultStartHour}
                  onMinuteChange={setDefaultStartMinute}
                  onPeriodChange={setDefaultStartPeriod}
                />
                <TimePickerGroup
                  label="END"
                  hour={defaultEndHour}
                  minute={defaultEndMinute}
                  period={defaultEndPeriod}
                  onHourChange={setDefaultEndHour}
                  onMinuteChange={setDefaultEndMinute}
                  onPeriodChange={setDefaultEndPeriod}
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#090d0b] px-3.5 py-3">
              <div>
                <div className="text-xs font-semibold text-[#eef5f2]">Mobile Expiry Alerts</div>
                <div className="text-[11px] text-[#7f968d]">
                  {notifPermission === 'granted' && 'Enabled — you will be alerted before posts auto-delete.'}
                  {notifPermission === 'denied' && 'Blocked in browser settings.'}
                  {notifPermission === 'default' && 'Get notified before a Quick Hire post expires.'}
                  {notifPermission === 'unsupported' && 'Browser notifications are not supported on this device.'}
                </div>
              </div>
              {notifPermission === 'default' ? (
                <button
                  type="button"
                  onClick={async () => {
                    const result = await requestBrowserNotificationPermission();
                    setNotifPermission(result);
                    if (result === 'granted') {
                      onToast('success', 'Mobile alerts enabled for post expiry.');
                    } else if (result === 'denied') {
                      onToast('error', 'Notification permission was blocked.');
                    }
                  }}
                  className="h-8 shrink-0 rounded-lg border border-[#00f2ad]/35 bg-[#0d201a] px-3 text-[11px] font-semibold text-[#00f2ad] transition-colors hover:bg-[#00f2ad] hover:text-[#04140f]"
                >
                  Enable Alerts
                </button>
              ) : (
                <span
                  className={`shrink-0 text-[11px] font-semibold uppercase ${
                    notifPermission === 'granted' ? 'text-[#00f2ad]' : 'text-[#7f968d]'
                  }`}
                >
                  {notifPermission === 'granted' ? 'Granted' : notifPermission === 'denied' ? 'Blocked' : 'Unavailable'}
                </span>
              )}
            </div>
            <div>
              <div className="mb-2 text-xs text-[#8fa49c]">Default Skills for One-Tap Quick Hire</div>
              <div className="flex flex-wrap gap-1.5">
                {PREDEFINED_QUICK_HIRE_SKILLS.map((skill) => {
                  const active = defaultSkills.includes(skill);
                  return (
                    <button
                      key={skill}
                      type="button"
                      onClick={() =>
                        setDefaultSkills((prev) =>
                          prev.includes(skill)
                            ? prev.length > 1
                              ? prev.filter((s) => s !== skill)
                              : prev
                            : [...prev, skill].slice(0, 15),
                        )
                      }
                      className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold ${
                        active
                          ? 'border-[#00f2ad] bg-[#0b261d] text-[#00f2ad]'
                          : 'border-white/10 bg-[#141a18] text-[#9ab0a7]'
                      }`}
                    >
                      {skill}
                    </button>
                  );
                })}
              </div>
            </div>
            <button type="submit" disabled={savingSettings} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#00f2ad] text-xs font-bold tracking-wider text-[#04140f] uppercase">
              {savingSettings && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Defaults
            </button>
          </form>
        </div>
      )}

      {/* Info / Tutorial Modal */}
      {infoTopic && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0e1311] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#eef5f2] uppercase">
                {infoTopic === 'tutorial' && 'Quick Start Tutorial'}
                {infoTopic === 'help' && 'Help & Support'}
                {infoTopic === 'terms' && 'Terms & Conditions'}
                {infoTopic === 'privacy' && 'Privacy Policy'}
                {infoTopic === 'contact' && 'Contact Support'}
              </h3>
              <button type="button" onClick={() => setInfoTopic(null)} className="rounded-lg p-1.5 text-[#8fa49c] hover:bg-white/10">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#b2c4bd]">
              {infoTopic === 'tutorial' && (
                <>
                  <p>1. Set your default Quick Hire skills, shift hours, and search radius under Profile &gt; Settings.</p>
                  <p>2. Tap Post Quick Hire from Home for instant one-tap staffing or customize dates, timings, and optional experience.</p>
                  <p>3. Use Command Center to manage active posts, track applicants, save trusted professionals, and log calls.</p>
                </>
              )}
              {infoTopic === 'help' && (
                <p>Keep your salon address accurate on the map so Quick Hire radius filtering matches nearby professionals. All deleted and replaced posts are preserved inside your Secure Audit Archive.</p>
              )}
              {infoTopic === 'terms' && (
                <p>This owner portal is dedicated strictly to temporary salon staffing via Quick Hire. Owners remain responsible for verifying licenses, work eligibility, and shift terms directly with candidates.</p>
              )}
              {infoTopic === 'privacy' && (
                <p>Your phone number and email are isolated in a private owner-only contact document secured by Firestore rules. Other accounts cannot read your contact details, rosters, call logs, or audit archive.</p>
              )}
              {infoTopic === 'contact' && (
                <p>For onboarding assistance or account questions, contact your salon operations administrator or configure your team support channel in the production deployment.</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setInfoTopic(null)}
              className="mt-5 h-10 w-full rounded-xl bg-[#00f2ad] text-xs font-bold tracking-wider text-[#04140f] uppercase"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
