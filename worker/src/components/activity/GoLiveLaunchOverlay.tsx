import type { CSSProperties } from 'react';
import { Check, Radio } from 'lucide-react';

interface GoLiveLaunchOverlayProps {
  stage: 'broadcasting' | 'success';
  radiusKm: number;
  workTypeLabel: string;
  matchedSalonCount?: number;
}

const SPARK_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

export function GoLiveLaunchOverlay({
  stage,
  radiusKm,
  workTypeLabel,
  matchedSalonCount,
}: GoLiveLaunchOverlayProps) {
  const isSuccess = stage === 'success';

  return (
    <div
      role="status"
      aria-live="polite"
      className="golive-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[#030605]/88 backdrop-blur-md p-6"
    >
      <div className="relative flex flex-col items-center text-center max-w-sm w-full">
        {/* Expanding radar shockwaves + glowing beacon */}
        <div className="relative flex h-44 w-44 items-center justify-center">
          <span
            aria-hidden="true"
            className="golive-shockwave-1 absolute h-24 w-24 rounded-full border-2 border-[#00e09e]/70"
          />
          <span
            aria-hidden="true"
            className="golive-shockwave-2 absolute h-24 w-24 rounded-full border border-[#00e09e]/50"
          />
          <span
            aria-hidden="true"
            className="golive-shockwave-3 absolute h-24 w-24 rounded-full border border-[#86ffda]/40"
          />

          {/* Celebratory burst particles on success */}
          {isSuccess &&
            SPARK_ANGLES.map((angle, idx) => (
              <span
                key={angle}
                aria-hidden="true"
                className="golive-spark absolute h-2.5 w-2.5 rounded-full bg-[#00e09e]"
                style={
                  {
                    '--spark-angle': `${angle}deg`,
                    animationDelay: `${idx * 22}ms`,
                    boxShadow: '0 0 10px rgba(0,224,158,0.9)',
                  } as CSSProperties
                }
              />
            ))}

          {/* Core beacon badge */}
          <div
            key={stage}
            className="golive-core-pop relative z-10 flex h-20 w-20 items-center justify-center rounded-full bg-[#00e09e] text-[#041510]"
            style={{
              boxShadow:
                '0 0 42px rgba(0, 224, 158, 0.72), 0 0 88px rgba(0, 224, 158, 0.35)',
            }}
          >
            {isSuccess ? (
              <Check className="h-10 w-10 stroke-[3]" aria-hidden="true" />
            ) : (
              <Radio className="h-9 w-9 stroke-[2.2]" aria-hidden="true" />
            )}
          </div>
        </div>

        <div key={`${stage}-copy`} className="golive-text-rise space-y-1.5 mt-2">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#00e09e]">
            {isSuccess ? 'Signal Active' : 'Broadcasting Shift'}
          </p>
          <h3 className="text-2xl font-extrabold tracking-tight text-white">
            {isSuccess ? 'You Are Live!' : 'Going Live Nearby…'}
          </h3>
          <p className="text-xs text-[#b8ccc3] leading-relaxed tabular-nums">
            {isSuccess
              ? `${workTypeLabel} · ${radiusKm} km radius${
                  typeof matchedSalonCount === 'number'
                    ? ` · ${matchedSalonCount} matching ${matchedSalonCount === 1 ? 'salon' : 'salons'}`
                    : ''
                }`
              : `Sending your ${workTypeLabel.toLowerCase()} signal across ${radiusKm} km…`}
          </p>
        </div>
      </div>
    </div>
  );
}
