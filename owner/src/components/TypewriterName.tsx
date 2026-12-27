import { useEffect, useState } from 'react';

interface TypewriterNameProps {
  text: string;
  delayMs?: number;
  speedMs?: number;
  className?: string;
}

/**
 * Renders a worker name in Space Grotesk display font with a smooth
 * character-by-character typewriter reveal and subtle coral cursor bar.
 */
export function TypewriterName({
  text,
  delayMs = 0,
  speedMs = 55,
  className = '',
}: TypewriterNameProps) {
  const [visibleCount, setVisibleCount] = useState(0);
  const [showCursor, setShowCursor] = useState(true);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setVisibleCount(text.length);
      setShowCursor(false);
      return;
    }

    setVisibleCount(0);
    setShowCursor(true);

    let intervalId: number | null = null;
    let hideCursorTimeout: number | null = null;

    const startTimeout = window.setTimeout(() => {
      let idx = 0;
      intervalId = window.setInterval(() => {
        idx += 1;
        setVisibleCount(idx);
        if (idx >= text.length) {
          if (intervalId !== null) window.clearInterval(intervalId);
          hideCursorTimeout = window.setTimeout(() => {
            setShowCursor(false);
          }, 550);
        }
      }, speedMs);
    }, delayMs);

    return () => {
      window.clearTimeout(startTimeout);
      if (intervalId !== null) window.clearInterval(intervalId);
      if (hideCursorTimeout !== null) window.clearTimeout(hideCursorTimeout);
    };
  }, [text, delayMs, speedMs]);

  return (
    <span className={`font-display tracking-tight text-[#f3dfc1] ${className}`}>
      {text.slice(0, visibleCount)}
      {showCursor && (
        <span
          aria-hidden="true"
          className="animate-typing-cursor ml-0.5 inline-block h-[0.95em] w-[2px] align-middle bg-[#e5534b]"
        />
      )}
    </span>
  );
}
