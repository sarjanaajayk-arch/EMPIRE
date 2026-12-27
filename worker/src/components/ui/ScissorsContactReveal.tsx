import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, MessageSquare, Phone, Scissors } from 'lucide-react';
import type { ContactChannel } from '../../types';
import { buildSafeSmsHref, buildSafeTelHref } from '../../utils/matching';

interface ScissorsContactRevealProps {
  salonName: string;
  label?: string;
  /** Authorized contact numbers fetched from `jobPrivateContacts` ONLY when an active grant exists. */
  contactPhone?: string;
  smsNumber?: string;
  /** First open job ID from this salon so unauthorized workers can apply to unlock real contact. */
  firstOpenJobId?: string;
  /** Optional callback to record real contact activity logs when Call/SMS is tapped. */
  onContactAction?: (channel: ContactChannel) => void;
  /** Align controls left or center. */
  align?: 'center' | 'right' | 'left';
}

/**
 * Interactive contact reveal button styled after the reference video:
 * 1. Outlined button ("View Contacts")
 * 2. On click, transitions into an emerald scissors icon sliding along a dashed cutting line
 * 3. Reveals real Call / SMS actions (or an honest apply-to-unlock link if no contact
 *    grant exists yet — never displays fabricated phone numbers).
 */
export function ScissorsContactReveal({
  salonName,
  label = 'View Contacts',
  contactPhone,
  smsNumber,
  firstOpenJobId,
  onContactAction,
  align = 'center',
}: ScissorsContactRevealProps) {
  const [phase, setPhase] = useState<'idle' | 'snipping' | 'revealed'>('idle');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleRevealClick = () => {
    if (phase !== 'idle') return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setPhase('revealed');
      return;
    }
    setPhase('snipping');
    timerRef.current = window.setTimeout(() => {
      setPhase('revealed');
    }, 640);
  };

  const alignClass =
    align === 'center'
      ? 'justify-center'
      : align === 'right'
        ? 'justify-end'
        : 'justify-start';

  const messageText = `Hi ${salonName}, I found your salon profile on Style Expert and would like to connect about shift opportunities.`;

  if (phase === 'idle') {
    return (
      <button
        type="button"
        onClick={handleRevealClick}
        className="inline-flex h-10 items-center justify-center rounded-xl border border-white/25 bg-transparent px-4 text-xs font-semibold text-white transition-all hover:border-[#00e09e]/70 hover:text-[#00e09e] active:scale-[0.98]"
      >
        {label}
      </button>
    );
  }

  if (phase === 'snipping') {
    return (
      <div
        role="status"
        aria-label="Revealing salon contact details"
        className="relative flex h-10 w-[184px] items-center overflow-hidden px-2"
      >
        {/* Dashed cutting line that recedes behind the gliding scissors */}
        <div className="scissors-snip-line-mask absolute left-3 right-3 top-1/2 -translate-y-1/2 border-t border-dashed border-white/45" />
        {/* Emerald scissors sliding left-to-right across the entire dashed track */}
        <div className="scissors-snip-glide absolute inset-x-0 top-1/2 flex items-center text-[#00e09e] drop-shadow-[0_0_8px_rgba(0,224,158,0.65)]">
          <Scissors
            className="h-5 w-5"
            style={{ animation: 'scissorsSnipRock 155ms ease-in-out 4' }}
            aria-hidden="true"
          />
        </div>
      </div>
    );
  }

  // Revealed state: real authorized contact actions (Call and SMS only)
  if (contactPhone) {
    const resolvedSms = smsNumber || contactPhone;

    return (
      <div className={`contact-buttons-reveal flex flex-wrap items-center gap-2 ${alignClass}`}>
        <a
          href={buildSafeTelHref(contactPhone)}
          onClick={() => onContactAction?.('call')}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#00e09e] px-4 text-xs font-bold text-[#041510] shadow-[0_0_16px_rgba(0,224,158,0.3)] transition-transform hover:bg-[#00c98e] active:scale-[0.97]"
        >
          <Phone className="h-3.5 w-3.5" aria-hidden="true" />
          Call
        </a>
        <a
          href={buildSafeSmsHref(resolvedSms, messageText)}
          onClick={() => onContactAction?.('sms')}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/18 bg-[#131815] px-4 text-xs font-semibold text-white transition-colors hover:border-white/35 hover:bg-[#1a221e] active:scale-[0.97]"
        >
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
          SMS
        </a>
      </div>
    );
  }

  // Honest unauthorized state — never fabricate fake phone numbers
  return (
    <div
      className={`contact-buttons-reveal flex flex-wrap items-center gap-2.5 rounded-xl border border-white/10 bg-[#101613] px-3.5 py-2.5 text-xs ${alignClass}`}
    >
      <Lock className="h-3.5 w-3.5 shrink-0 text-[#00e09e]" aria-hidden="true" />
      <span className="text-[#c1cbc6]">
        {firstOpenJobId
          ? 'Apply to an open shift at this salon to unlock direct Call and SMS.'
          : 'Salon contact details unlock after you apply to an active shift from this salon.'}
      </span>
      {firstOpenJobId && (
        <Link
          to={`/worker/job/${firstOpenJobId}`}
          className="inline-flex h-8 items-center rounded-lg bg-[#00e09e] px-3 text-[11px] font-bold text-[#041510] transition-colors hover:bg-[#00c98e]"
        >
          Apply to Unlock
        </Link>
      )}
    </div>
  );
}
