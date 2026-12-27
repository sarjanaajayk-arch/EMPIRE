import { useEffect, useState } from 'react';
import { Scissors } from 'lucide-react';

interface SalonTransitionOverlayProps {
  salonName: string;
  onComplete: () => void;
}

/**
 * Brief transition overlay matching video frames 00:08–00:10:
 * Displays an emerald scissors icon rotating & snipping, then morphs into a sleek
 * outlined salon storefront icon before opening the salon profile page.
 */
export function SalonTransitionOverlay({
  salonName,
  onComplete,
}: SalonTransitionOverlayProps) {
  const [stage, setStage] = useState<'scissors' | 'shop'>('scissors');

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onComplete();
      return;
    }

    const shopTimer = window.setTimeout(() => {
      setStage('shop');
    }, 460);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, 960);

    return () => {
      window.clearTimeout(shopTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Opening ${salonName} profile`}
      className="salon-transition-backdrop fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#050706]/96 backdrop-blur-sm"
    >
      <div className="relative flex h-28 w-28 items-center justify-center">
        {stage === 'scissors' ? (
          <div className="salon-transition-scissors flex items-center justify-center text-[#00e09e] drop-shadow-[0_0_24px_rgba(0,224,158,0.55)]">
            <Scissors className="h-16 w-16" strokeWidth={1.7} aria-hidden="true" />
          </div>
        ) : (
          <div className="salon-transition-shop flex items-center justify-center drop-shadow-[0_0_24px_rgba(0,224,158,0.3)]">
            <svg
              viewBox="0 0 88 80"
              className="h-20 w-22"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              {/* Warm peach/cream awning roof matching the video frame 00:10 */}
              <path
                d="M14 34L22 14H66L74 34H14Z"
                stroke="#f2dbc3"
                strokeWidth="3.6"
                strokeLinejoin="round"
              />
              <path d="M27 34L31 14" stroke="#f2dbc3" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M40 34L41.5 14" stroke="#f2dbc3" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M52 34L50 14" stroke="#f2dbc3" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M62 34L58 14" stroke="#f2dbc3" strokeWidth="3.2" strokeLinecap="round" />
              {/* Emerald storefront body, window, and door */}
              <rect
                x="18"
                y="34"
                width="52"
                height="32"
                rx="2"
                stroke="#00e09e"
                strokeWidth="3.6"
                strokeLinejoin="round"
              />
              <rect
                x="26"
                y="42"
                width="16"
                height="13"
                rx="1.5"
                stroke="#00e09e"
                strokeWidth="3.2"
              />
              <path
                d="M50 66V45C50 43.9 50.9 43 52 43H60C61.1 43 62 43.9 62 45V66"
                stroke="#00e09e"
                strokeWidth="3.2"
              />
              {/* Ground baseline */}
              <path
                d="M8 66H80"
                stroke="#00e09e"
                strokeWidth="3.6"
                strokeLinecap="round"
              />
            </svg>
          </div>
        )}
      </div>

      <p className="mt-3 text-sm font-normal tracking-wide text-[#c8d8d1] opacity-90">
        {salonName}
      </p>
    </div>
  );
}
