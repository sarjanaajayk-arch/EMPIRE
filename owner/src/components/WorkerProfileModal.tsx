import {
  Award,
  Bookmark,
  BookmarkCheck,
  Calendar,
  Clock,
  EyeOff,
  Loader2,
  MapPin,
  MessageSquare,
  Phone,
  Send,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  fetchActiveAvailabilityPost,
  fetchOwnerResponsesForPost,
  sendOwnerAvailabilityResponse,
} from '../services/availabilityPostService';
import type {
  AvailabilityResponse,
  AvailabilityResponseType,
  AvailableWorker,
  WorkerAvailabilityPost,
} from '../types/domain';
import {
  format24To12Hour,
  formatCompactShift,
  formatDisplayDate,
  formatTimestamp,
} from '../utils/time';
import { RevealContactButton } from './RevealContactButton';

interface WorkerProfileModalProps {
  ownerId: string;
  salonName: string;
  worker: AvailableWorker;
  isSaved: boolean;
  saving: boolean;
  onClose: () => void;
  onToggleSave: (worker: AvailableWorker) => Promise<void>;
  onLogCall: (worker: AvailableWorker) => void;
  onToast: (kind: 'success' | 'error', text: string) => void;
}

function normalizeDialPhone(raw: string): string {
  return raw.replace(/[^0-9+]/g, '');
}

export function WorkerProfileModal({
  ownerId,
  salonName,
  worker,
  isSaved,
  saving,
  onClose,
  onToggleSave,
  onLogCall,
  onToast,
}: WorkerProfileModalProps) {
  const [contactRevealed, setContactRevealed] = useState(false);
  const [activePost, setActivePost] = useState<WorkerAvailabilityPost | null>(null);
  const [postLoading, setPostLoading] = useState(false);
  const [postUnavailableReason, setPostUnavailableReason] = useState<string | null>(null);
  const [responses, setResponses] = useState<AvailabilityResponse[]>([]);
  const [responseType, setResponseType] = useState<AvailabilityResponseType>('shift_offer');
  const [responseMessage, setResponseMessage] = useState('');
  const [sendingResponse, setSendingResponse] = useState(false);

  const dialPhone = normalizeDialPhone(worker.phone);
  const activePostId = worker.activeAvailabilityPostId || '';
  const certCount =
    typeof worker.certificateCount === 'number'
      ? worker.certificateCount
      : worker.certificates?.length ?? 0;
  const preferredShiftLabel =
    worker.preferredHoursStart && worker.preferredHoursEnd
      ? formatCompactShift(worker.preferredHoursStart, worker.preferredHoursEnd)
      : 'Flexible';

  useEffect(() => {
    if (!activePostId) {
      setActivePost(null);
      setResponses([]);
      setPostUnavailableReason(null);
      return;
    }

    let cancelled = false;
    setPostLoading(true);
    setPostUnavailableReason(null);
    void (async () => {
      try {
        const post = await fetchActiveAvailabilityPost(activePostId);
        if (cancelled) return;
        if (!post) {
          setActivePost(null);
          setResponses([]);
          setPostUnavailableReason('This availability post was cancelled or replaced.');
          return;
        }
        setActivePost(post);
        const ownerReplies = await fetchOwnerResponsesForPost(ownerId, post.postId);
        if (!cancelled) {
          setResponses(ownerReplies);
        }
      } catch {
        if (!cancelled) {
          setActivePost(null);
          setPostUnavailableReason('Unable to verify the worker’s latest availability post.');
        }
      } finally {
        if (!cancelled) setPostLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activePostId, ownerId]);

  async function handleSendResponse(e: FormEvent) {
    e.preventDefault();
    if (!activePost) return;
    setSendingResponse(true);
    try {
      const created = await sendOwnerAvailabilityResponse({
        postId: activePost.postId,
        workerId: worker.workerId,
        ownerId,
        salonName: salonName || 'My Salon',
        message: responseMessage,
        responseType,
      });
      setResponses((prev) => [created, ...prev]);
      setResponseMessage('');
      onToast('success', `Response sent to ${worker.fullName}'s active availability post.`);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'This availability post is no longer accepting responses.';
      onToast('error', message);
      if (message.includes('cancelled') || message.includes('replaced') || message.includes('no longer')) {
        setActivePost(null);
        setPostUnavailableReason(message);
      }
    } finally {
      setSendingResponse(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`${worker.fullName} profile`}
    >
      <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-[#0e1311] p-5 shadow-2xl sm:p-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#00f2ad]/35 bg-[#090d0b] text-[#00f2ad]">
              {worker.photoUrl ? (
                <img
                  src={worker.photoUrl}
                  alt={worker.fullName}
                  className="h-full w-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <UserRound className="h-8 w-8" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase">
                <span className="text-[#00f2ad]">Available</span>
                <span className="text-[#51665e]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[#9ab0a7] tabular-nums">
                  {worker.distanceKm} km away
                </span>
              </div>
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="font-display mt-0.5 truncate text-lg font-bold tracking-tight text-[#f3dfc1]">
                  {worker.fullName}
                </h3>
                {worker.verified && (
                  <ShieldCheck
                    className="h-4 w-4 shrink-0 text-[#00f2ad]"
                    aria-label="Verified Style Expert"
                  />
                )}
              </div>
              <p className="text-xs text-[#8fa49c]">
                {worker.currentWorkingArea
                  ? worker.currentWorkingArea
                  : worker.experienceYears > 0
                    ? `${worker.experienceYears} years experience`
                    : 'Verified salon professional'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close worker profile"
            className="rounded-lg p-2 text-[#8fa49c] transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Profile Details */}
        <div className="mt-5 space-y-4">
          {/* Quick Profile Metrics (mirrors Worker Profile inputs) */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-white/10 bg-[#090d0b] px-3 py-2.5">
              <div className="text-[10px] font-semibold tracking-wider text-[#6f857c] uppercase">
                Experience
              </div>
              <div className="mt-0.5 font-mono text-xs font-bold text-[#eef5f2] tabular-nums">
                {worker.experienceYears > 0 ? `${worker.experienceYears} yrs` : 'Fresher'}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#090d0b] px-3 py-2.5">
              <div className="text-[10px] font-semibold tracking-wider text-[#6f857c] uppercase">
                Age
              </div>
              <div className="mt-0.5 font-mono text-xs font-bold text-[#eef5f2] tabular-nums">
                {typeof worker.age === 'number' && worker.age > 0 ? `${worker.age} yrs` : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#090d0b] px-3 py-2.5">
              <div className="text-[10px] font-semibold tracking-wider text-[#6f857c] uppercase">
                Work Hours
              </div>
              <div className="mt-0.5 font-mono text-[11px] font-bold text-[#00f2ad] tabular-nums">
                {preferredShiftLabel}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#090d0b] px-3 py-2.5">
              <div className="text-[10px] font-semibold tracking-wider text-[#6f857c] uppercase">
                Radius
              </div>
              <div className="mt-0.5 font-mono text-xs font-bold text-[#eef5f2] tabular-nums">
                {worker.workingRadiusKm ? `${worker.workingRadiusKm} km` : `${worker.distanceKm} km`}
              </div>
            </div>
          </div>

          {/* Skills */}
          <div className="rounded-xl border border-white/10 bg-[#090d0b] p-4">
            <div className="mb-2 text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
              Active Skills ({worker.skills.length})
            </div>
            {worker.skills.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {worker.skills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-lg border border-[#00f2ad]/25 bg-[#0b231b] px-3 py-1 text-xs font-semibold text-[#00f2ad]"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#7f968d]">No skills listed.</p>
            )}
          </div>

          {/* Preferred Areas & Current Working Area */}
          <div className="rounded-xl border border-white/10 bg-[#090d0b] p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
              <MapPin className="h-3.5 w-3.5 text-[#00f2ad]" />
              Location &amp; Preferred Work Zones
            </div>
            {worker.currentWorkingArea && (
              <p className="text-xs text-[#dce8e3]">
                <span className="text-[#7f968d]">Current area: </span>
                {worker.currentWorkingArea}
              </p>
            )}
            {worker.preferredAreas.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {worker.preferredAreas.map((area) => (
                  <span
                    key={area}
                    className="rounded-lg border border-white/10 bg-[#141a18] px-3 py-1 text-xs font-medium text-[#dce8e3]"
                  >
                    {area}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#7f968d]">
                Open within {worker.workingRadiusKm ?? worker.distanceKm} km of current location.
              </p>
            )}
          </div>

          {/* Certificates */}
          {certCount > 0 && (
            <div className="rounded-xl border border-[#f3dfc1]/20 bg-[#12110c] p-4">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#f3dfc1] uppercase">
                <Award className="h-3.5 w-3.5 text-[#f3dfc1]" />
                Certificates ({certCount}/6)
              </div>
              {worker.certificates && worker.certificates.some((c) => c.url) ? (
                <div className="grid grid-cols-3 gap-2">
                  {worker.certificates.filter((c) => c.url).slice(0, 6).map((cert, idx) => (
                    <div
                      key={cert.id || idx}
                      className="overflow-hidden rounded-lg border border-white/10 bg-[#090d0b]"
                    >
                      <img
                        src={cert.url}
                        alt={cert.label || `Certificate ${idx + 1}`}
                        className="h-20 w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#d6c9ae]">
                  {certCount} verified training {certCount === 1 ? 'certificate' : 'certificates'} uploaded on worker profile.
                </p>
              )}
            </div>
          )}

          {/* Latest Active Availability Post (Single-Active Rule Enforced) */}
          {activePostId && (
            <div className="rounded-xl border border-[#00f2ad]/20 bg-[#091511] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-wider text-[#00f2ad] uppercase">
                  Active Availability Post
                </span>
                {activePost && (
                  <span className="font-mono text-[10px] text-[#8fa49c] tabular-nums">
                    {activePost.responsesCount} responses
                  </span>
                )}
              </div>

              {postLoading ? (
                <div className="flex items-center gap-2 py-2 text-xs text-[#8fa49c]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00f2ad]" />
                  Checking latest post status...
                </div>
              ) : !activePost ? (
                <p className="text-xs text-amber-300">
                  {postUnavailableReason || 'This availability post is no longer active.'}
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-3 text-xs text-[#dce8e3]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-[#00f2ad]" />
                      {formatDisplayDate(activePost.availableDate)}
                      {activePost.endDate && activePost.endDate !== activePost.availableDate
                        ? ` to ${formatDisplayDate(activePost.endDate)}`
                        : ''}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-[#00f2ad]" />
                      {format24To12Hour(activePost.shiftStart)}–{format24To12Hour(activePost.shiftEnd)} IST
                    </span>
                  </div>
                  {activePost.note && (
                    <p className="text-xs leading-relaxed text-[#a8bdb4]">{activePost.note}</p>
                  )}

                  <form onSubmit={(e) => void handleSendResponse(e)} className="space-y-2 pt-1">
                    <div className="flex gap-2">
                      <select
                        value={responseType}
                        onChange={(e) => setResponseType(e.target.value as AvailabilityResponseType)}
                        aria-label="Response type"
                        className="h-9 rounded-lg border border-white/15 bg-[#090d0b] px-2.5 text-xs font-semibold text-[#00f2ad] focus:border-[#00f2ad] focus:outline-none"
                      >
                        <option value="shift_offer">Shift Offer</option>
                        <option value="call_request">Call Request</option>
                        <option value="message">Message</option>
                      </select>
                      <input
                        type="text"
                        required
                        maxLength={280}
                        value={responseMessage}
                        onChange={(e) => setResponseMessage(e.target.value)}
                        placeholder="Respond to this active post..."
                        className="h-9 flex-1 rounded-lg border border-white/10 bg-[#090d0b] px-3 text-xs text-[#eef5f2] placeholder-[#5e736b] focus:border-[#00f2ad] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={sendingResponse}
                      className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0d201a] border border-[#00f2ad]/35 text-xs font-bold text-[#00f2ad] uppercase transition-colors hover:bg-[#00f2ad] hover:text-[#04140f] disabled:opacity-60"
                    >
                      {sendingResponse ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Respond to Active Post
                    </button>
                  </form>

                  {responses.length > 0 && (
                    <ul className="space-y-1.5 border-t border-white/10 pt-2.5">
                      {responses.map((res) => (
                        <li
                          key={res.responseId}
                          className="flex items-start justify-between gap-2 text-[11px] text-[#9ab0a7]"
                        >
                          <span className="truncate">
                            <strong className="text-[#00f2ad] uppercase">
                              {res.responseType.replace('_', ' ')}
                            </strong>{' '}
                            · {res.message}
                          </span>
                          <span className="font-mono text-[10px] text-[#6f857c] shrink-0">
                            {res.createdAt ? formatTimestamp(res.createdAt) : 'Just now'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}

          {/* Save Profile Toggle */}
          <button
            type="button"
            disabled={saving}
            onClick={() => void onToggleSave(worker)}
            className={`flex h-11 w-full items-center justify-center gap-2 rounded-xl border text-xs font-bold tracking-wider uppercase transition-colors disabled:opacity-60 ${
              isSaved
                ? 'border-[#00f2ad]/45 bg-[#0b231b] text-[#00f2ad]'
                : 'border-white/15 bg-[#121916] text-[#eef5f2] hover:border-[#00f2ad]/45 hover:text-[#00f2ad]'
            }`}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isSaved ? (
              <BookmarkCheck className="h-4 w-4" />
            ) : (
              <Bookmark className="h-4 w-4" />
            )}
            {isSaved ? 'Saved to Roster' : 'Save Worker Profile'}
          </button>

          {/* Reveal Contact Info */}
          <div className="border-t border-white/10 pt-4">
            {!contactRevealed ? (
              <div className="flex justify-center">
                <RevealContactButton
                  phone={worker.phone}
                  revealed={false}
                  variant="solid"
                  onReveal={() => setContactRevealed(true)}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#00f2ad]/25 bg-[#0b1f18] p-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#00f2ad]/35 bg-[#090d0b] text-[#00f2ad]">
                      {worker.photoUrl ? (
                        <img
                          src={worker.photoUrl}
                          alt={worker.fullName}
                          className="h-full w-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <UserRound className="h-6 w-6" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold tracking-wider text-[#8fa49c] uppercase">
                        Contact Details
                      </div>
                      <div className="truncate font-mono text-sm font-bold text-[#eef5f2] tabular-nums">
                        {worker.phone || 'Phone not provided'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setContactRevealed(false)}
                    className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#8fa49c] hover:text-white"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                    Hide
                  </button>
                </div>

                {dialPhone ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    <a
                      href={`tel:${dialPhone}`}
                      onClick={() => onLogCall(worker)}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-[#00f2ad]/35 bg-[#0d201a] text-xs font-bold text-[#00f2ad] uppercase transition-colors hover:bg-[#00f2ad] hover:text-[#04140f]"
                    >
                      <Phone className="h-4 w-4" />
                      Call
                    </a>
                    <a
                      href={`sms:${dialPhone}`}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#141a18] text-xs font-bold text-[#eef5f2] uppercase transition-colors hover:bg-white/10"
                    >
                      <MessageSquare className="h-4 w-4" />
                      SMS
                    </a>
                  </div>
                ) : (
                  <p className="text-xs text-[#7f968d]">
                    No phone number available for this worker yet.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
