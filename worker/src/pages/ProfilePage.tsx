import { useState, type ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  ChevronRight,
  Clock,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { availabilityService, workerService } from '../services/api';
import { storageService } from '../services/storage';
import {
  ALL_PREDEFINED_SKILLS,
  MAX_CERTIFICATIONS,
  MAX_WORKER_AGE,
  MAX_WORK_ZONES,
  RADIUS_MAX_KM,
  RADIUS_MIN_KM,
} from '../constants/skills';
import type { GeoCoordinates, WorkZone, WorkingHours } from '../types';
import { formatDisplayPhone } from '../utils/matching';
import { AppShell } from '../components/layout/AppShell';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { SafeImage } from '../components/ui/SafeImage';
import { Toggle } from '../components/ui/Toggle';
import { LocationMapPicker } from '../components/ui/LocationMapPicker';

export function ProfilePage() {
  const { worker, refreshWorker, updateWorkerProfile, signOut, showToast } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(worker?.fullName || '');
  const [age, setAge] = useState(worker?.age ? String(worker.age) : '');
  const [experienceYears, setExperienceYears] = useState(String(worker?.experienceYears ?? 1));
  const [currentArea, setCurrentArea] = useState(worker?.currentArea || '');
  const [hours, setHours] = useState<WorkingHours>(
    worker?.preferredHours ?? {
      openHour: 9,
      openMinute: 0,
      openPeriod: 'AM',
      closeHour: 8,
      closeMinute: 0,
      closePeriod: 'PM',
    },
  );
  const [customSkill, setCustomSkill] = useState('');
  const [radiusKm, setRadiusKm] = useState(worker?.radiusKm ?? 10);
  const [showMapEditor, setShowMapEditor] = useState(false);
  const [mapCoords, setMapCoords] = useState<GeoCoordinates>(
    worker?.primaryLocation ?? { lat: 17.4126, lng: 78.4482 },
  );
  const [mapAddress, setMapAddress] = useState(worker?.primaryAddress || '');
  const [saving, setSaving] = useState(false);
  const [newZoneLabel, setNewZoneLabel] = useState('');

  if (!worker) return null;

  const handleSaveIdentity = async () => {
    const parsedAge = age ? Number(age) : null;
    const parsedExp = Math.max(0, Number(experienceYears) || 0);
    if (fullName.trim().length < 2) {
      showToast('Full name must be at least 2 characters.', 'error');
      return;
    }
    if (parsedAge !== null && (!Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > MAX_WORKER_AGE)) {
      showToast(`Age must be a whole number between 1 and ${MAX_WORKER_AGE}.`, 'error');
      return;
    }
    const effectiveAge = parsedAge ?? worker.age;
    if (effectiveAge !== null && parsedExp >= effectiveAge) {
      showToast(
        `Experience must be less than your age (max ${Math.max(0, effectiveAge - 1)} years).`,
        'error',
      );
      return;
    }
    if (parsedExp >= MAX_WORKER_AGE) {
      showToast(`Experience must be less than ${MAX_WORKER_AGE} years.`, 'error');
      return;
    }
    setSaving(true);
    try {
      await updateWorkerProfile({
        fullName: fullName.trim(),
        age: effectiveAge,
        experienceYears: parsedExp,
        currentArea: currentArea.trim(),
        preferredHours: hours,
        radiusKm,
      });
      showToast('Profile updated.', 'success');
    } catch {
      showToast('Could not save profile changes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await storageService.uploadWorkerAvatar(worker.id, file);
      await updateWorkerProfile({
        photoUrl: uploaded.downloadUrl,
        photoStoragePath: uploaded.storagePath,
      });
      showToast('Profile photo updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload photo.', 'error');
    }
    e.target.value = '';
  };

  const handleToggleSkill = async (skill: string) => {
    const exists = worker.skills.includes(skill);
    const next = exists
      ? worker.skills.filter((s) => s !== skill)
      : [...worker.skills, skill];
    try {
      await updateWorkerProfile({ skills: next });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update skills.', 'error');
    }
  };

  const handleAddCustomSkill = async () => {
    const clean = customSkill.trim();
    if (!clean) return;
    if (!worker.skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      try {
        await updateWorkerProfile({ skills: [...worker.skills, clean] });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not add skill.', 'error');
        return;
      }
    }
    setCustomSkill('');
  };

  const handleUploadCert = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (worker.certifications.length >= MAX_CERTIFICATIONS) {
      showToast(`Maximum ${MAX_CERTIFICATIONS} certificates allowed.`, 'info');
      return;
    }
    const certId = `cert_${Date.now()}`;
    try {
      const uploaded = await storageService.uploadWorkerCertificate(worker.id, certId, file);
      await workerService.upsertCertification(worker.id, {
        id: certId,
        title: file.name.replace(/\.[^.]+$/, '') || 'Certificate',
        issuer: 'Uploaded Certificate',
        imageUrl: uploaded.downloadUrl,
        storagePath: uploaded.storagePath,
      });
      await refreshWorker();
      showToast('Certificate uploaded securely.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload certificate.', 'error');
    }
    e.target.value = '';
  };

  const handleDeleteCert = async (id: string) => {
    try {
      await workerService.deleteCertification(worker.id, id);
      await refreshWorker();
      showToast('Certificate removed.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove certificate.', 'error');
    }
  };

  const handleToggleAvailability = async (nextActive: boolean) => {
    try {
      const updated = await availabilityService.setAvailabilityStatus(
        worker.id,
        nextActive ? 'active' : 'paused',
      );
      if (!updated) {
        showToast('Publish an availability broadcast first to go live.', 'info');
        navigate('/worker/activity?tab=availability');
        return;
      }
      await refreshWorker();
      showToast(
        nextActive ? 'You are now visible to matching salons.' : 'Availability paused.',
        'info',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not update availability status.',
        'error',
      );
    }
  };

  const handleAddWorkZone = async () => {
    if (worker.workZones.length >= MAX_WORK_ZONES) {
      showToast(`You can save up to ${MAX_WORK_ZONES} preferred work zones.`, 'info');
      return;
    }
    const label = newZoneLabel.trim() || mapAddress.split(',')[0] || 'Work Zone';
    const nextZone: WorkZone = {
      id: `zone_${Date.now()}`,
      label,
      address: mapAddress || `${label}, Hyderabad`,
      coordinates: mapCoords,
      radiusKm,
    };
    try {
      await updateWorkerProfile({ workZones: [...worker.workZones, nextZone] });
      setNewZoneLabel('');
      showToast(`Added "${label}" work zone.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add work zone.', 'error');
    }
  };

  const handleRemoveZone = async (zoneId: string) => {
    try {
      await updateWorkerProfile({
        workZones: worker.workZones.filter((z) => z.id !== zoneId),
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not remove work zone.', 'error');
    }
  };

  const handleLogout = async () => {
    await signOut();
    showToast('Signed out securely.', 'info');
    navigate('/login', { replace: true });
  };

  return (
    <AppShell title="Profile" subtitle="Worker Identity & Zones" showBack backTo="/worker/home">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Identity Card matching screenshot 9 */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#00e09e]">
              <ShieldCheck className="h-4 w-4" />
              Worker Identity
            </span>
            <Button size="sm" variant="outlineBrand" loading={saving} onClick={handleSaveIdentity}>
              Save Changes
            </Button>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0">
              <div className="h-20 w-20 overflow-hidden rounded-2xl border border-white/15 bg-[#121714]">
                <SafeImage
                  src={worker.photoUrl}
                  alt={worker.fullName}
                  fallbackType="avatar"
                  className="h-full w-full"
                />
              </div>
              <label
                aria-label="Change profile photo"
                className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-[#050706] bg-[#00e09e] text-[#041510] hover:bg-[#00c98e]"
              >
                <Pencil className="h-3.5 w-3.5" />
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoChange}
                  className="sr-only"
                />
              </label>
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-base font-extrabold text-white truncate">
                {worker.fullName || 'Salon Professional'}
              </p>
              <p className="text-[11px] uppercase tracking-wider text-[#8f9a94]">
                Verified Style Expert Member
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
            <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8f9a94]">
                Full Name
              </span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="h-11 w-full rounded-xl border border-white/10 bg-[#121714] px-3.5 text-sm text-white focus:border-[#00e09e] focus:outline-none"
              />
            </label>

            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8f9a94]">
                Mobile Number
              </span>
              <div className="flex h-11 items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#121714] px-3.5">
                <span className="font-mono text-sm text-white tabular-nums truncate">
                  {worker.phoneNumber
                    ? formatDisplayPhone(worker.phoneNumber)
                    : 'Not linked (Google Sign-In)'}
                </span>
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-[#00e09e]">
                  {worker.phoneVerified ? 'Verified' : 'Google'}
                </span>
              </div>
            </div>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8f9a94]">
                Age (1–{MAX_WORKER_AGE})
              </span>
              <input
                type="number"
                step={1}
                min={1}
                max={MAX_WORKER_AGE}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="h-11 w-full rounded-xl border border-white/10 bg-[#121714] px-3.5 text-sm text-white focus:border-[#00e09e] focus:outline-none tabular-nums"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8f9a94]">
                Experience (Years)
              </span>
              <input
                type="number"
                step={1}
                min={0}
                max={
                  age && Number(age) >= 1
                    ? Math.max(0, Math.min(MAX_WORKER_AGE - 1, Math.floor(Number(age)) - 1))
                    : MAX_WORKER_AGE - 1
                }
                value={experienceYears}
                onChange={(e) => setExperienceYears(e.target.value)}
                className="h-11 w-full rounded-xl border border-white/10 bg-[#121714] px-3.5 text-sm text-white focus:border-[#00e09e] focus:outline-none tabular-nums"
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8f9a94]">
                Current Working Area
              </span>
              <input
                type="text"
                value={currentArea}
                onChange={(e) => setCurrentArea(e.target.value)}
                className="h-11 w-full rounded-xl border border-white/10 bg-[#121714] px-3.5 text-sm text-white focus:border-[#00e09e] focus:outline-none"
              />
            </label>
          </div>
        </Card>

        {/* Availability Status Card */}
        <Card glow={worker.availabilityActive} className="p-5">
          <Toggle
            checked={worker.availabilityActive}
            onChange={handleToggleAvailability}
            label="Available for Work"
            description="When enabled, nearby salons matching your skills and radius can discover your availability."
          />
        </Card>

        {/* Skills, Hours & Certifications Card matching screenshots 9–10 */}
        <Card className="p-5 space-y-6">
          {/* Working Hours */}
          <div className="space-y-3">
            <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#00e09e]">
              <Clock className="h-4 w-4" />
              Preferred Working Hours
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {(['open', 'close'] as const).map((bound) => {
                const isOpen = bound === 'open';
                const hourVal = isOpen ? hours.openHour : hours.closeHour;
                const minVal = isOpen ? hours.openMinute : hours.closeMinute;
                const periodVal = isOpen ? hours.openPeriod : hours.closePeriod;

                return (
                  <div
                    key={bound}
                    className="rounded-xl border border-white/8 bg-[#121714] p-3 space-y-2.5"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#8f9a94]">
                      {isOpen ? 'Open' : 'Close'}
                    </p>
                    <div className="flex items-center gap-2">
                      <select
                        value={hourVal}
                        onChange={(e) =>
                          setHours((prev) => ({
                            ...prev,
                            [isOpen ? 'openHour' : 'closeHour']: Number(e.target.value),
                          }))
                        }
                        className="h-10 flex-1 rounded-lg border border-white/10 bg-[#080c0a] px-2 text-center font-mono text-xs font-bold text-white tabular-nums"
                      >
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                          <option key={h} value={h}>
                            {String(h).padStart(2, '0')} HR
                          </option>
                        ))}
                      </select>
                      <span className="text-[#6c7772]">:</span>
                      <select
                        value={minVal}
                        onChange={(e) =>
                          setHours((prev) => ({
                            ...prev,
                            [isOpen ? 'openMinute' : 'closeMinute']: Number(e.target.value),
                          }))
                        }
                        className="h-10 flex-1 rounded-lg border border-white/10 bg-[#080c0a] px-2 text-center font-mono text-xs font-bold text-white tabular-nums"
                      >
                        {[0, 15, 30, 45].map((m) => (
                          <option key={m} value={m}>
                            {String(m).padStart(2, '0')} MIN
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['AM', 'PM'] as const).map((period) => (
                        <button
                          key={period}
                          type="button"
                          onClick={() =>
                            setHours((prev) => ({
                              ...prev,
                              [isOpen ? 'openPeriod' : 'closePeriod']: period,
                            }))
                          }
                          className={`h-8 rounded-lg text-xs font-bold ${
                            periodVal === period
                              ? 'bg-[#00e09e] text-[#041510]'
                              : 'bg-[#080c0a] text-[#8f9a94]'
                          }`}
                        >
                          {period}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Skills */}
          <div className="space-y-3 pt-4 border-t border-white/8">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00e09e]">
                Active Skills ({worker.skills.length})
              </span>
            </div>

            <div className="min-h-[60px] rounded-xl border border-white/8 bg-[#101513] p-3">
              {worker.skills.length === 0 ? (
                <p className="text-xs text-[#6c7772] text-center py-2">No active skills added</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {worker.skills.map((skill) => (
                    <button
                      key={skill}
                      type="button"
                      onClick={() => handleToggleSkill(skill)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#00e09e]/14 border border-[#00e09e]/35 px-2.5 py-1.5 text-xs font-semibold text-[#00e09e] hover:bg-[#00e09e]/22"
                    >
                      {skill}
                      <X className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#7c8782]">
                Quick Add Predefined
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ALL_PREDEFINED_SKILLS.filter((s) => !worker.skills.includes(s))
                  .slice(0, 10)
                  .map((skill) => (
                    <button
                      key={skill}
                      type="button"
                      onClick={() => handleToggleSkill(skill)}
                      className="rounded-lg border border-white/10 bg-[#141a17] px-2.5 py-1.5 text-[11px] font-semibold text-[#b4beb9] hover:border-[#00e09e]/45 hover:text-white"
                    >
                      + {skill}
                    </button>
                  ))}
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Add custom skill..."
                value={customSkill}
                onChange={(e) => setCustomSkill(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddCustomSkill()}
                className="h-11 flex-1 rounded-xl border border-white/10 bg-[#121714] px-3.5 text-sm text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none"
              />
              <button
                type="button"
                aria-label="Add custom skill"
                onClick={handleAddCustomSkill}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#00e09e] text-[#041510] hover:bg-[#00c98e]"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Certifications Gallery matching screenshot 10 */}
          <div className="space-y-3 pt-4 border-t border-white/8">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#00e09e]">
                <Award className="h-4 w-4" />
                Certificates ({worker.certifications.length}/{MAX_CERTIFICATIONS})
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {worker.certifications.map((cert) => (
                <div
                  key={cert.id}
                  className="group relative overflow-hidden rounded-xl border border-white/10 bg-[#121714]"
                >
                  <SafeImage
                    src={cert.imageUrl}
                    alt={cert.title}
                    fallbackType="certificate"
                    className="h-28 w-full"
                  />
                  <button
                    type="button"
                    aria-label={`Delete ${cert.title}`}
                    onClick={() => handleDeleteCert(cert.id)}
                    className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-lg bg-black/75 text-red-400 hover:bg-red-500/80 hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <p className="px-2.5 py-2 text-[11px] font-medium text-white truncate">
                    {cert.title}
                  </p>
                </div>
              ))}

              {worker.certifications.length < MAX_CERTIFICATIONS && (
                <label className="flex h-[142px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#00e09e]/45 bg-[#0a1410] text-[#00e09e] hover:border-[#00e09e]">
                  <Plus className="h-5 w-5" />
                  <span className="text-[11px] font-bold uppercase">Upload Photo</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleUploadCert}
                    className="sr-only"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Location, Radius (1–20 km) & Up to 3 Work Zones */}
          <div className="space-y-4 pt-4 border-t border-white/8">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#00e09e]">
                <MapPin className="h-4 w-4" />
                Location &amp; Preferred Work Zones
              </span>
              <span className="font-mono text-xs text-[#8f9a94] tabular-nums">
                {worker.workZones.length}/{MAX_WORK_ZONES} zones
              </span>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#121714] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#7c8782]">
                    Primary Location
                  </p>
                  <p className="text-sm font-semibold text-white truncate">
                    {worker.primaryAddress}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={showMapEditor ? 'secondary' : 'outlineBrand'}
                  onClick={() => {
                    setMapCoords(worker.primaryLocation);
                    setMapAddress(worker.primaryAddress);
                    setShowMapEditor((prev) => !prev);
                  }}
                >
                  {showMapEditor ? 'Close' : 'Edit'}
                </Button>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-white/8">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#98a39e]">Working Radius (1–20 km)</span>
                  <span className="font-mono font-bold text-[#00e09e] tabular-nums">
                    {radiusKm} km
                  </span>
                </div>
                <input
                  type="range"
                  min={RADIUS_MIN_KM}
                  max={RADIUS_MAX_KM}
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                  onMouseUp={() =>
                    updateWorkerProfile({ radiusKm }).catch((err) =>
                      showToast(
                        err instanceof Error ? err.message : 'Could not update radius.',
                        'error',
                      ),
                    )
                  }
                  onTouchEnd={() =>
                    updateWorkerProfile({ radiusKm }).catch((err) =>
                      showToast(
                        err instanceof Error ? err.message : 'Could not update radius.',
                        'error',
                      ),
                    )
                  }
                  className="emerald-slider w-full"
                />
              </div>
            </div>

            {showMapEditor && (
              <div className="space-y-3 rounded-xl border border-[#00e09e]/25 bg-[#09120e] p-3.5">
                <LocationMapPicker
                  compact
                  coordinates={mapCoords}
                  address={mapAddress}
                  radiusKm={radiusKm}
                  showRadiusCircle
                  saveLabel="Save Location"
                  onSave={async (coords, addr) => {
                    try {
                      await updateWorkerProfile({
                        primaryLocation: coords,
                        primaryAddress: addr.trim() || worker.primaryAddress,
                        currentArea: addr.trim() || worker.currentArea,
                        radiusKm,
                      });
                      setShowMapEditor(false);
                      showToast('Location saved.', 'success');
                    } catch (err) {
                      showToast(
                        err instanceof Error ? err.message : 'Could not save location.',
                        'error',
                      );
                    }
                  }}
                  onChange={(coords, addr) => {
                    setMapCoords(coords);
                    setMapAddress(addr);
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  {worker.workZones.length < MAX_WORK_ZONES && (
                    <div className="flex flex-1 min-w-[200px] gap-2">
                      <input
                        type="text"
                        placeholder="Add preferred zone label (e.g. Gachibowli)"
                        value={newZoneLabel}
                        onChange={(e) => setNewZoneLabel(e.target.value)}
                        className="h-9 flex-1 rounded-lg border border-white/10 bg-[#121714] px-3 text-xs text-white"
                      />
                      <Button size="sm" variant="secondary" onClick={handleAddWorkZone}>
                        + Add Zone
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {worker.workZones.length > 0 && (
              <div className="space-y-2">
                {worker.workZones.map((zone) => (
                  <div
                    key={zone.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#121714] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{zone.label}</p>
                      <p className="text-[11px] text-[#8f9a94] truncate tabular-nums">
                        {zone.address} · {zone.radiusKm} km
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${zone.label}`}
                      onClick={() => handleRemoveZone(zone.id)}
                      className="rounded-lg p-1.5 text-red-400 hover:bg-red-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Bottom Navigation Links matching screenshot 11 */}
        <div className="space-y-2.5">
          <Link
            to="/worker/settings"
            className="flex h-14 items-center justify-between rounded-2xl border border-white/8 bg-[#0e1311] px-5 text-xs font-bold uppercase tracking-wider text-white hover:border-[#00e09e]/40"
          >
            <span className="flex items-center gap-3">
              <Settings className="h-4 w-4 text-[#00e09e]" />
              Settings
            </span>
            <ChevronRight className="h-4 w-4 text-[#7c8782]" />
          </Link>

          <Link
            to="/worker/help"
            className="flex h-14 items-center justify-between rounded-2xl border border-[#00e09e]/28 bg-[#0a1812] px-5 text-xs font-bold uppercase tracking-wider text-[#00e09e] hover:bg-[#0e2219]"
          >
            <span className="flex items-center gap-3">
              <Zap className="h-4 w-4" />
              Watch Quick Start Guide
            </span>
            <ChevronRight className="h-4 w-4" />
          </Link>

          <div className="grid grid-cols-2 gap-2.5">
            <Link
              to="/worker/help"
              className="flex h-12 items-center justify-center rounded-xl border border-white/8 bg-[#0e1311] text-[11px] font-bold uppercase tracking-wider text-[#c8d0cc] hover:text-white"
            >
              Help &amp; Support
            </Link>
            <Link
              to="/legal/terms"
              className="flex h-12 items-center justify-center rounded-xl border border-white/8 bg-[#0e1311] text-[11px] font-bold uppercase tracking-wider text-[#c8d0cc] hover:text-white"
            >
              Terms &amp; Conditions
            </Link>
            <Link
              to="/legal/privacy"
              className="flex h-12 items-center justify-center rounded-xl border border-white/8 bg-[#0e1311] text-[11px] font-bold uppercase tracking-wider text-[#c8d0cc] hover:text-white"
            >
              Privacy Policy
            </Link>
            <Link
              to="/worker/help"
              className="flex h-12 items-center justify-center rounded-xl border border-white/8 bg-[#0e1311] text-[11px] font-bold uppercase tracking-wider text-[#c8d0cc] hover:text-white"
            >
              Contact Support
            </Link>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-red-500/20 bg-red-500/8 text-xs font-bold uppercase tracking-wider text-red-400 hover:bg-red-500/15 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Secure Logout
          </button>
        </div>
      </div>
    </AppShell>
  );
}
