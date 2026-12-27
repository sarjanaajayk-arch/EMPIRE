import { useEffect, useRef, useState, type MouseEvent } from 'react';

interface RevealContactButtonProps {
  phone: string;
  revealed: boolean;
  onReveal: () => void;
  variant?: 'outline' | 'solid';
  onCallClick?: () => void;
}

function normalizeDialPhone(raw: string): string {
  return raw.replace(/[^0-9+]/g, '');
}

/**
 * Custom horizontal mint scissors SVG whose top & bottom blades
 * visibly open and close as they glide along the dashed cut line.
 */
function AnimatedScissorsSvg() {
  return (
    <svg
      viewBox="0 0 32 24"
      className="h-6 w-7 overflow-visible"
      fill="none"
      aria-hidden="true"
    >
      {/* Top half: upper finger loop + upper cutting blade */}
      <g className="animate-scissor-top">
        <circle
          cx="6.5"
          cy="7"
          r="3.6"
          stroke="#00f2ad"
          strokeWidth="2.1"
          fill="#0b0f0d"
        />
        <path
          d="M9.7 8.7 L29.5 11.4"
          stroke="#00f2ad"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
      </g>

      {/* Bottom half: lower finger loop + lower cutting blade */}
      <g className="animate-scissor-bottom">
        <circle
          cx="6.5"
          cy="17"
          r="3.6"
          stroke="#00f2ad"
          strokeWidth="2.1"
          fill="#0b0f0d"
        />
        <path
          d="M9.7 15.3 L29.5 12.6"
          stroke="#00f2ad"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
      </g>

      {/* Pivot screw */}
      <circle cx="15" cy="12" r="1.4" fill="#eef5f2" />
    </svg>
  );
}

export function RevealContactButton({
  phone,
  revealed,
  onReveal,
  variant = 'outline',
  onCallClick,
}: RevealContactButtonProps) {
  const [animating, setAnimating] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const dial = normalizeDialPhone(phone);

  function handleRevealClick(e: MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();
    if (animating || revealed) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      onReveal();
      return;
    }

    setAnimating(true);
    // Slow deliberate 1.25s cut + tiny beat (100ms) before revealing Call & SMS
    timerRef.current = window.setTimeout(() => {
      setAnimating(false);
      onReveal();
    }, 1350);
  }

  if (revealed) {
    if (!dial) {
      return (
        <span
          onClick={(e) => e.stopPropagation()}
          className="animate-reveal-pop inline-flex h-10 items-center rounded-xl border border-white/10 bg-[#141a18] px-3.5 text-xs font-medium text-[#7f968d] whitespace-nowrap"
        >
          No phone
        </span>
      );
    }

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-reveal-pop inline-flex items-center gap-2 shrink-0"
      >
        <a
          href={`tel:${dial}`}
          onClick={() => onCallClick?.()}
          className="inline-flex h-10 items-center justify-center rounded-xl bg-[#00f2ad] px-4 text-xs font-bold text-[#04140f] transition-colors hover:bg-[#00d99b] whitespace-nowrap"
        >
          Call
        </a>
        <a
          href={`sms:${dial}`}
          className="inline-flex h-10 items-center justify-center rounded-xl border border-white/15 bg-[#161d1a] px-4 text-xs font-semibold text-[#eef5f2] transition-colors hover:border-white/30 hover:bg-[#1f2824] whitespace-nowrap"
        >
          SMS
        </a>
      </div>
    );
  }

  if (animating) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        aria-live="polite"
        aria-label="Revealing contact options"
        className="relative flex h-10 w-[132px] shrink-0 items-center"
      >
        {/* Clean muted gray dashed line cut smoothly right behind the scissor blades */}
        <span className="animate-snip-line block h-0 w-full border-t-2 border-dashed border-[#70847c]" />
        <div className="animate-scissor-track pointer-events-none absolute top-1/2 -translate-y-1/2">
          <AnimatedScissorsSvg />
        </div>
      </div>
    );
  }

  if (variant === 'solid') {
    return (
      <button
        type="button"
        onClick={handleRevealClick}
        className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-[#00f2ad] px-5 text-xs font-bold text-[#04140f] transition-colors hover:bg-[#00d99b] whitespace-nowrap"
      >
        Reveal Contact
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleRevealClick}
      className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl border border-[#00f2ad]/45 bg-[#091c15] px-4 text-xs font-semibold text-[#00f2ad] transition-colors hover:border-[#00f2ad] hover:bg-[#00f2ad]/10 whitespace-nowrap"
    >
      Reveal Contact
    </button>
  );
}
