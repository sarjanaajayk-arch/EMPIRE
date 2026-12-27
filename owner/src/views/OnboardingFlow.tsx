import {
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  Crosshair,
  Loader2,
  MapPin,
  PenLine,
  Store,
  Trash2,
  Upload,
  User,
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
  saveSalonProfile,
} from '../services/ownerService';
import { VALIDATION_LIMITS } from '../shared/validation';
import type {
  LocationMode,
  OwnerPrivateContact,
  OwnerProfile,
  SalonPhoto,
  SalonProfile,
  TimePeriod,
} from '../types/domain';
import { compressImageToDataUrl } from '../utils/image';

interface OnboardingFlowProps {
  uid: string;
  email: string;
  displayNameFallback: string;
  existingProfile: OwnerProfile | null;
  existingContact: OwnerPrivateContact | null;
  existingSalon: SalonProfile | null;
  existingPhotos: SalonPhoto[];
  onComplete: () => Promise<void>;
  onToast: (kind: 'success' | 'error', text: string) => void;
}

export function OnboardingFlow({
  uid,
  email,
  displayNameFallback,
  existingProfile,
  existingContact,
  existingSalon,
  existingPhotos,
  onComplete,
  onToast,
}: OnboardingFlowProps) {
  const initialStep = existingProfile ? 2 : 1;
  const [step, setStep] = useState<1 | 2>(initialStep);

  // Step 1: Owner identity
  const [fullName, setFullName] = useState(existingProfile?.fullName || displayNameFallback || '');
  const [avatarData, setAvatarData] = useState(existingProfile?.avatarData || '');
  const [countryCode, setCountryCode] = useState(existingContact?.phoneCountryCode || '+91');
  const [phoneNumber, setPhoneNumber] = useState(existingContact?.phoneNumber || '');
  const [savingStep1, setSavingStep1] = useState(false);

  // Step 2: Salon profile
  const [salonName, setSalonName] = useState(existingSalon?.name || '');
  const [locationMode, setLocationMode] = useState<LocationMode>(existingSalon?.locationMode || 'auto');
  const [address, setAddress] = useState(existingSalon?.address || '');
  const [latitude, setLatitude] = useState(existingSalon?.latitude ?? 17.3616);
  const [longitude, setLongitude] = useState(existingSalon?.longitude ?? 78.4867);
  const [locating, setLocating] = useState(false);
  const [openHour, setOpenHour] = useState(existingSalon?.openHour || '09');
  const [openMinute, setOpenMinute] = useState(existingSalon?.openMinute || '00');
  const [openPeriod, setOpenPeriod] = useState<TimePeriod>(existingSalon?.openPeriod || 'AM');
  const [closeHour, setCloseHour] = useState(existingSalon?.closeHour || '09');
  const [closeMinute, setCloseMinute] = useState(existingSalon?.closeMinute || '00');
  const [closePeriod, setClosePeriod] = useState<TimePeriod>(existingSalon?.closePeriod || 'PM');
  const [pendingPhotos, setPendingPhotos] = useState<string[]>([]);
  const [savedPhotos, setSavedPhotos] = useState<SalonPhoto[]>(existingPhotos);
  const [savingStep2, setSavingStep2] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const salonPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const totalPhotoCount = savedPhotos.length + pendingPhotos.length;

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, {
        maxDimension: 360,
        quality: 0.78,
        maxChars: VALIDATION_LIMITS.AVATAR_MAX - 5000,
      });
      setAvatarData(compressed);
      setFormError(null);
    } catch (err) {
      setFormError(extractUserErrorMessage(err, 'Unable to process avatar photo.'));
    } finally {
      event.target.value = '';
    }
  }

  async function handleSalonPhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (totalPhotoCount >= VALIDATION_LIMITS.MAX_SALON_PHOTOS) {
      setFormError('Maximum 5 salon photos allowed.');
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, {
        maxDimension: 720,
        quality: 0.7,
        maxChars: VALIDATION_LIMITS.PHOTO_MAX - 10000,
      });
      setPendingPhotos((prev) => [...prev, compressed].slice(0, VALIDATION_LIMITS.MAX_SALON_PHOTOS - savedPhotos.length));
      setFormError(null);
    } catch (err) {
      setFormError(extractUserErrorMessage(err, 'Unable to process salon photo.'));
    } finally {
      event.target.value = '';
    }
  }

  async function handleAutoLocate() {
    setLocating(true);
    setFormError(null);
    try {
      const pos = await locateCurrentBrowserPosition();
      setLatitude(pos.latitude);
      setLongitude(pos.longitude);
      setAddress(pos.address);
      setLocationMode('auto');
      onToast('success', 'Salon coordinates updated from GPS.');
    } catch (err) {
      setFormError(extractUserErrorMessage(err, 'Unable to locate automatically.'));
    } finally {
      setLocating(false);
    }
  }

  async function handleMapPositionChange(lat: number, lng: number) {
    setLatitude(lat);
    setLongitude(lng);
    try {
      const resolved = await reverseGeocode(lat, lng);
      setAddress(resolved);
    } catch {
      // keep existing manual address if geocoder unavailable
    }
  }

  async function handleStep1Submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (!fullName.trim()) {
      setFormError('Please enter your full name.');
      return;
    }
    setSavingStep1(true);
    try {
      await saveOwnerIdentity({
        ownerId: uid,
        fullName,
        avatarData,
        email,
        phoneNumber,
        phoneCountryCode: countryCode,
        onboardingComplete: Boolean(existingProfile?.onboardingComplete),
        existingProfile,
        existingContact,
      });
      setStep(2);
    } catch (err) {
      setFormError(extractUserErrorMessage(err, 'Could not save your owner profile.'));
    } finally {
      setSavingStep1(false);
    }
  }

  async function handleStep2Submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (!salonName.trim()) {
      setFormError('Please enter your salon name.');
      return;
    }
    if (!address.trim()) {
      setFormError('Please locate or enter your salon address.');
      return;
    }
    setSavingStep2(true);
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
        services: existingSalon?.services ?? [],
        photoCount: totalPhotoCount,
        existingSalon,
        markOnboardingComplete: true,
      });

      if (pendingPhotos.length > 0) {
        let count = savedPhotos.length;
        for (const dataUrl of pendingPhotos) {
          const uploaded = await addSalonPhoto({
            ownerId: uid,
            label: `Pic ${count + 1}`,
            dataUrl,
            orderIndex: count,
            newPhotoCount: count + 1,
          });
          setSavedPhotos((prev) => [...prev, uploaded]);
          count += 1;
        }
        setPendingPhotos([]);
      }

      onToast('success', 'Owner hub ready. Launch your first Quick Hire.');
      await onComplete();
    } catch (err) {
      setFormError(extractUserErrorMessage(err, 'Could not save your salon details.'));
    } finally {
      setSavingStep2(false);
    }
  }

  async function handleRemoveSavedPhoto(photoId: string) {
    try {
      const nextCount = Math.max(0, savedPhotos.length - 1 + pendingPhotos.length);
      await removeSalonPhoto(uid, photoId, nextCount);
      setSavedPhotos((prev) => prev.filter((p) => p.photoId !== photoId));
    } catch (err) {
      setFormError(extractUserErrorMessage(err, 'Unable to remove photo.'));
    }
  }

  return (
    <div className="min-h-screen ambient-hero-bg px-4 py-6 sm:px-6">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold tracking-wider text-[#9ab0a7] uppercase transition-colors hover:bg-white/5 hover:text-[#eef5f2]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          ) : (
            <div className="h-10" />
          )}

          {/* Step progress indicator */}
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                step === 1
                  ? 'border-[#00f2ad] bg-[#00f2ad] text-[#04140f]'
                  : 'border-[#00f2ad] bg-[#00f2ad] text-[#04140f]'
              }`}
            >
              {step === 2 ? <Check className="h-4 w-4" strokeWidth={2.75} /> : <User className="h-4 w-4" />}
            </div>
            <div className={`h-0.5 w-10 rounded-full ${step === 2 ? 'bg-[#00f2ad]' : 'bg-white/15'}`} />
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                step === 2
                  ? 'border-[#00f2ad] bg-[#00f2ad] text-[#04140f]'
                  : 'border-white/15 bg-[#121916] text-[#7f968d]'
              }`}
            >
              <Store className="h-4 w-4" />
            </div>
          </div>

          <div className="w-16 text-right font-mono text-[11px] text-[#7f968d] tabular-nums">
            {step}/2
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-200"
          >
            {formError}
          </div>
        )}

        {step === 1 ? (
          <form onSubmit={(e) => void handleStep1Submit(e)} className="rounded-2xl border border-white/10 bg-[#0e1311] p-6 sm:p-8">
            <div className="text-center">
              <h1 className="text-3xl font-bold tracking-tight text-[#eef5f2]">Owner Profile</h1>
              <p className="mt-1.5 text-sm text-[#9ab0a7]">Set up your professional owner identity</p>
            </div>

            <div className="mt-8 flex flex-col items-center">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => void handleAvatarChange(e)}
              />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="group relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[#00f2ad]/55 bg-[#090d0b] transition-colors hover:border-[#00f2ad]"
                aria-label="Upload owner photo"
              >
                {avatarData ? (
                  <img
                    src={avatarData}
                    alt="Owner preview"
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-[#8fa49c] group-hover:text-[#00f2ad]">
                    <Camera className="h-6 w-6" />
                    <span className="text-[11px] font-medium">Add Photo</span>
                  </div>
                )}
              </button>
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="mt-3 text-xs font-medium tracking-wider text-[#8fa49c] uppercase hover:text-[#eef5f2]"
              >
                {avatarData ? 'Change Photo' : 'Upload Photo'}
              </button>
            </div>

            <div className="mt-8 space-y-5">
              <div>
                <label htmlFor="owner-full-name" className="mb-2 block text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
                  Full Name
                </label>
                <input
                  id="owner-full-name"
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.OWNER_NAME_MAX}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="h-12 w-full rounded-xl border border-white/10 bg-[#090d0b] px-4 text-sm text-[#eef5f2] placeholder-[#5e736b] focus:border-[#00f2ad] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="owner-phone" className="mb-2 block text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
                  Business Mobile Number
                </label>
                <div className="flex gap-2">
                  <input
                    aria-label="Country code"
                    type="text"
                    maxLength={8}
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="h-12 w-20 rounded-xl border border-white/10 bg-[#090d0b] px-3 text-center font-mono text-sm text-[#00f2ad] focus:border-[#00f2ad] focus:outline-none"
                  />
                  <input
                    id="owner-phone"
                    type="tel"
                    maxLength={20}
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="Phone number for applicant calls"
                    className="h-12 flex-1 rounded-xl border border-white/10 bg-[#090d0b] px-4 font-mono text-sm text-[#eef5f2] placeholder-[#5e736b] tabular-nums focus:border-[#00f2ad] focus:outline-none"
                  />
                </div>
                <p className="mt-1.5 text-xs text-[#6f857c]">
                  Stored privately in your owner contact vault.
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingStep1}
              className="mt-8 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#00f2ad] text-sm font-bold tracking-wide text-[#04140f] uppercase transition-colors hover:bg-[#00d99b] disabled:opacity-60"
            >
              {savingStep1 ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  Continue
                  <ChevronRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleStep2Submit(e)} className="rounded-2xl border border-white/10 bg-[#0e1311] p-6 sm:p-8">
            <div className="text-center">
              <h1 className="text-3xl font-bold tracking-tight text-[#eef5f2]">Your Salon</h1>
              <p className="mt-1.5 text-sm text-[#9ab0a7]">Help professionals locate and recognize your business</p>
            </div>

            <div className="mt-7 space-y-6">
              <div>
                <label htmlFor="salon-name" className="mb-2 block text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
                  Salon Name
                </label>
                <input
                  id="salon-name"
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.SALON_NAME_MAX}
                  value={salonName}
                  onChange={(e) => setSalonName(e.target.value)}
                  placeholder="Enter salon display name"
                  className="h-12 w-full rounded-xl border border-white/10 bg-[#090d0b] px-4 text-sm text-[#eef5f2] placeholder-[#5e736b] focus:border-[#00f2ad] focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-2 text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
                  Salon Location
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
                    Manual Entry
                  </button>
                </div>

                <div className="mt-3">
                  <SalonLocationMap
                    latitude={latitude}
                    longitude={longitude}
                    interactive
                    onPositionChange={(lat, lng) => void handleMapPositionChange(lat, lng)}
                    heightClass="h-44"
                  />
                </div>

                <div className="mt-3 rounded-xl border border-white/10 bg-[#090d0b] p-3.5">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#8fa49c]">
                    <span className="inline-flex items-center gap-1.5 uppercase tracking-wider font-semibold">
                      <MapPin className="h-3.5 w-3.5 text-[#00f2ad]" />
                      Current Address
                    </span>
                    <span className="font-mono text-[#7f968d] tabular-nums">
                      {latitude.toFixed(4)}, {longitude.toFixed(4)}
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={VALIDATION_LIMITS.ADDRESS_MAX}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street area, landmark, city"
                    className="w-full bg-transparent text-sm font-medium text-[#eef5f2] placeholder-[#5e736b] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="mb-2 text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
                  Working Hours
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <TimePickerGroup
                    label="OPEN (OPENING)"
                    hour={openHour}
                    minute={openMinute}
                    period={openPeriod}
                    onHourChange={setOpenHour}
                    onMinuteChange={setOpenMinute}
                    onPeriodChange={setOpenPeriod}
                  />
                  <TimePickerGroup
                    label="CLOSE (CLOSING)"
                    hour={closeHour}
                    minute={closeMinute}
                    period={closePeriod}
                    onHourChange={setCloseHour}
                    onMinuteChange={setCloseMinute}
                    onPeriodChange={setClosePeriod}
                  />
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
                    Salon Photos ({totalPhotoCount}/5)
                  </span>
                  <span className="font-mono text-[11px] text-[#00f2ad] tabular-nums">
                    {VALIDATION_LIMITS.MAX_SALON_PHOTOS - totalPhotoCount} slots left
                  </span>
                </div>
                <input
                  ref={salonPhotoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleSalonPhotoChange(e)}
                />
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                  {savedPhotos.map((photo) => (
                    <div key={photo.photoId} className="group relative aspect-square overflow-hidden rounded-xl border border-white/10 bg-[#090d0b]">
                      <img src={photo.dataUrl} alt={photo.label} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                      <button
                        type="button"
                        onClick={() => void handleRemoveSavedPhoto(photo.photoId)}
                        aria-label={`Remove ${photo.label}`}
                        className="absolute top-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-black/75 text-red-400 hover:bg-red-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {pendingPhotos.map((src, index) => (
                    <div key={`pending_${index}`} className="group relative aspect-square overflow-hidden rounded-xl border border-[#00f2ad]/35 bg-[#090d0b]">
                      <img src={src} alt={`Selected photo ${index + 1}`} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                      <button
                        type="button"
                        onClick={() => setPendingPhotos((prev) => prev.filter((_, i) => i !== index))}
                        aria-label="Remove pending photo"
                        className="absolute top-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-black/75 text-red-400 hover:bg-red-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {totalPhotoCount < VALIDATION_LIMITS.MAX_SALON_PHOTOS && (
                    <button
                      type="button"
                      onClick={() => salonPhotoInputRef.current?.click()}
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/20 bg-[#090d0b] text-[#8fa49c] transition-colors hover:border-[#00f2ad] hover:text-[#00f2ad]"
                    >
                      <Upload className="h-4 w-4" />
                      <span className="text-[10px] font-semibold uppercase">Upload</span>
                    </button>
                  )}
                </div>
                <p className="mt-2 text-xs text-[#6f857c]">
                  Recommended: add at least 2 photos of your salon chairs or storefront so professionals trust the shift faster.
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingStep2}
              className="mt-8 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#00f2ad] text-sm font-bold tracking-wide text-[#04140f] uppercase transition-colors hover:bg-[#00d99b] disabled:opacity-60"
            >
              {savingStep2 ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving Salon...
                </>
              ) : (
                <>
                  Save & Continue
                  <ChevronRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
