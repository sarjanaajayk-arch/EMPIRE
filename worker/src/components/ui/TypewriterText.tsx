import { useEffect, useState } from 'react';

interface TypewriterTextProps {
  text: string;
  /** Milliseconds per character reveal. Defaults to 42ms to match the smooth editorial reveal. */
  speedMs?: number;
  /** Delay before starting the reveal (great for staggering result cards). */
  delayMs?: number;
  className?: string;
  /** Show subtle emerald blinking cursor while typing. */
  showCursor?: boolean;
}

/**
 * Smooth letter-by-letter reveal used for salon names on result cards and salon profile headers.
 * Uses a clean light-regular optical display feel matching the reference video and respects
 * `prefers-reduced-motion`.
 */
export function TypewriterText({
  text,
  speedMs = 42,
  delayMs = 0,
  className = '',
  showCursor = true,
}: TypewriterTextProps) {
  const [visibleCount, setVisibleCount] = useState(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return text.length;
    }
    return 0;
  });

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setVisibleCount(text.length);
      return;
    }

    setVisibleCount(0);
    let intervalId: number | undefined;
    const timeoutId = window.setTimeout(() => {
      let current = 0;
      intervalId = window.setInterval(() => {
        current += 1;
        setVisibleCount(current);
        if (current >= text.length && intervalId !== undefined) {
          window.clearInterval(intervalId);
        }
      }, speedMs);
    }, delayMs);

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
    };
  }, [text, speedMs, delayMs]);

  const isTyping = visibleCount < text.length;
  const shown = text.slice(0, visibleCount);

  return (
    <span className={`inline-block font-normal tracking-[-0.015em] ${className}`} aria-label={text}>
      <span aria-hidden="true">{shown}</span>
      {showCursor && isTyping && (
        <span
          aria-hidden="true"
          className="typewriter-caret ml-[1px] inline-block h-[0.88em] w-[1.5px] translate-y-[0.12em] bg-[#00e09e]"
        />
      )}
    </span>
  );
}
