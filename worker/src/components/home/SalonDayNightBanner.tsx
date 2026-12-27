import { Plus, Radio } from 'lucide-react';

interface SalonDayNightBannerProps {
  isAvailActive: boolean;
  matchedSalonCount?: number;
  onAction: () => void;
}

const STARS = [
  { left: '6%', top: '58%', size: 2, delay: '0s' },
  { left: '16%', top: '18%', size: 2, delay: '0.8s' },
  { left: '24%', top: '38%', size: 1.5, delay: '1.6s' },
  { left: '31%', top: '14%', size: 2.5, delay: '0.4s' },
  { left: '38%', top: '26%', size: 1.5, delay: '2.1s' },
  { left: '47%', top: '12%', size: 2, delay: '1.1s' },
  { left: '54%', top: '24%', size: 1.5, delay: '2.5s' },
  { left: '63%', top: '16%', size: 2, delay: '0.3s' },
  { left: '69%', top: '32%', size: 1.5, delay: '1.8s' },
  { left: '76%', top: '14%', size: 2.5, delay: '0.9s' },
  { left: '84%', top: '44%', size: 2, delay: '2.3s' },
  { left: '92%', top: '56%', size: 2, delay: '1.4s' },
  { left: '95%', top: '22%', size: 1.5, delay: '0.6s' },
  { left: '21%', top: '62%', size: 1.5, delay: '2.8s' },
  { left: '79%', top: '58%', size: 1.5, delay: '0.2s' },
];

export function SalonDayNightBanner({
  isAvailActive,
  matchedSalonCount = 0,
  onAction,
}: SalonDayNightBannerProps) {
  const promptText = isAvailActive
    ? matchedSalonCount > 0
      ? `${matchedSalonCount} salons match your shift`
      : 'Your availability is live!'
    : 'Ready for your next shift?';

  const buttonLabel = isAvailActive ? 'Manage Live' : 'Go Live Now';

  return (
    <section
      aria-label="Style Expert availability spotlight"
      className="relative w-full overflow-hidden rounded-2xl border border-white/10 bg-[#050912] shadow-[0_14px_38px_-20px_rgba(0,0,0,0.9)] h-[182px] sm:h-[208px] lg:h-[222px] select-none"
    >
      {/* Clickable background layer so tapping anywhere opens availability */}
      <button
        type="button"
        onClick={onAction}
        aria-label={isAvailActive ? 'Open live availability broadcast' : 'Start broadcasting your availability'}
        className="absolute inset-0 z-0 w-full h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00e09e]"
      >
        <span className="sr-only">
          {isAvailActive ? 'Manage live availability' : 'Broadcast your availability'}
        </span>
      </button>

      {/* Sky Base: Night */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, #03060d 0%, #070d18 58%, #0d1624 100%)',
        }}
      />

      {/* Sky Layer: Dawn / Dusk Twilight */}
      <div
        aria-hidden="true"
        className="salon-banner-twilight-sky pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, #4d4861 0%, #7d6d82 46%, #bf969e 78%, #d4a696 100%)',
        }}
      />

      {/* Sky Layer: Bright Day */}
      <div
        aria-hidden="true"
        className="salon-banner-day-sky pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, #4eaee8 0%, #7ecbf4 54%, #b6e5fb 100%)',
        }}
      />

      {/* Twinkling Night Stars */}
      <div
        aria-hidden="true"
        className="salon-banner-night-fade pointer-events-none absolute inset-0"
      >
        {STARS.map((star, idx) => (
          <span
            key={idx}
            className="salon-star-twinkle absolute rounded-full bg-white"
            style={{
              left: star.left,
              top: star.top,
              width: `${star.size}px`,
              height: `${star.size}px`,
              animationDelay: star.delay,
              boxShadow: '0 0 6px rgba(255,255,255,0.65)',
            }}
          />
        ))}
      </div>

      {/* Moon (Night & Dusk) */}
      <div
        aria-hidden="true"
        className="salon-banner-moon pointer-events-none absolute left-[6%] sm:left-[9%] top-[33%] sm:top-[28%]"
      >
        <div
          className="relative h-9 w-9 sm:h-11 sm:w-11 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 35% 32%, #ffffff 0%, #e5ebf3 60%, #b9c5d6 100%)',
            boxShadow:
              '0 0 22px rgba(226, 236, 255, 0.52), 0 0 54px rgba(176, 204, 255, 0.25)',
          }}
        >
          <span className="absolute left-2 top-2 h-2 w-2 rounded-full bg-[#b7c3d3]/55" />
          <span className="absolute right-2.5 bottom-2.5 h-2.5 w-2.5 rounded-full bg-[#adb9ca]/45" />
          <span className="absolute left-3.5 bottom-2 h-1.5 w-1.5 rounded-full bg-[#c4cfde]/50" />
        </div>
      </div>

      {/* Sun (Day) */}
      <div
        aria-hidden="true"
        className="salon-banner-sun pointer-events-none absolute left-[6%] sm:left-[9%] top-[34%] sm:top-[29%]"
      >
        <div
          className="h-10 w-10 sm:h-12 sm:w-12 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 38% 35%, #fff69e 0%, #ffd52e 55%, #ffaf1a 100%)',
            boxShadow:
              '0 0 28px rgba(255, 214, 51, 0.78), 0 0 64px rgba(255, 200, 32, 0.42)',
          }}
        />
      </div>

      {/* Drifting Clouds (Day) */}
      <div
        aria-hidden="true"
        className="salon-banner-clouds-layer pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="salon-cloud-drift-a absolute top-[20%] left-0 w-full">
          <div className="relative h-5 w-14 sm:h-6 sm:w-18 rounded-full bg-white/75 blur-[0.3px]">
            <span className="absolute -top-2 left-2.5 h-5 w-5 sm:h-6 sm:w-6 rounded-full bg-white/80" />
            <span className="absolute -top-3 left-5.5 h-6 w-7 sm:h-7 sm:w-8 rounded-full bg-white/85" />
          </div>
        </div>

        <div className="salon-cloud-drift-b absolute top-[41%] right-0 w-full flex justify-end">
          <div className="relative h-4 w-12 sm:h-5 sm:w-16 rounded-full bg-white/65 blur-[0.3px]">
            <span className="absolute -top-2 left-2 h-4 w-4 sm:h-5 sm:w-5 rounded-full bg-white/70" />
            <span className="absolute -top-2.5 left-4.5 h-5 w-6 rounded-full bg-white/75" />
          </div>
        </div>

        <div className="salon-cloud-drift-c absolute top-[30%] left-0 w-full">
          <div className="relative h-3.5 w-11 sm:h-4 sm:w-14 rounded-full bg-white/60 blur-[0.4px]">
            <span className="absolute -top-1.5 left-2 h-3.5 w-4 rounded-full bg-white/65" />
            <span className="absolute -top-2 left-4.5 h-4 w-5 rounded-full bg-white/70" />
          </div>
        </div>
      </div>

      {/* Storefront Scene grounded on sidewalk */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center justify-end"
      >
        <svg
          viewBox="0 0 560 154"
          className="block w-[96%] max-w-[600px] h-[126px] sm:h-[144px] lg:h-[154px]"
          preserveAspectRatio="xMidYMax meet"
        >
          <defs>
            <linearGradient id="salonNightWindowGlow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#d7f7ff" />
              <stop offset="65%" stopColor="#8edcf2" />
              <stop offset="100%" stopColor="#4f99b8" />
            </linearGradient>
            <linearGradient id="salonDayWindow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a9d4ea" />
              <stop offset="100%" stopColor="#65889e" />
            </linearGradient>
            <radialGradient id="lampHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffe794" stopOpacity="0.95" />
              <stop offset="38%" stopColor="#ffd15c" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#ffd15c" stopOpacity="0" />
            </radialGradient>
            <clipPath id="barberPoleClip">
              <rect x="234" y="88" width="9" height="28" rx="4.5" />
            </clipPath>
          </defs>

          {/* Left Streetlamp */}
          <g>
            <rect x="75" y="79" width="4" height="75" rx="1" fill="#18202c" />
            <rect x="72" y="148" width="10" height="6" rx="1" fill="#111722" />
            <circle cx="77" cy="77" r="4.5" fill="#9ea8b8" />
            <g className="salon-banner-night-fade">
              <circle cx="77" cy="77" r="24" fill="url(#lampHalo)" />
              <circle cx="77" cy="77" r="5" fill="#fff2b3" />
            </g>
          </g>

          {/* Right Streetlamp */}
          <g>
            <rect x="481" y="79" width="4" height="75" rx="1" fill="#18202c" />
            <rect x="478" y="148" width="10" height="6" rx="1" fill="#111722" />
            <circle cx="483" cy="77" r="4.5" fill="#9ea8b8" />
            <g className="salon-banner-night-fade">
              <circle cx="483" cy="77" r="24" fill="url(#lampHalo)" />
              <circle cx="483" cy="77" r="5" fill="#fff2b3" />
            </g>
          </g>

          {/* Left Tree */}
          <g>
            <rect x="122" y="114" width="6" height="40" rx="2" fill="#5e3e33" />
            <g className="salon-tree-sway">
              <ellipse cx="125" cy="96" rx="21" ry="25" fill="#2c7f43" />
              <ellipse cx="118" cy="90" rx="11" ry="14" fill="#3da256" opacity="0.72" />
              <ellipse cx="131" cy="103" rx="12" ry="13" fill="#206332" opacity="0.65" />
            </g>
          </g>

          {/* Right Tree */}
          <g>
            <rect x="432" y="114" width="6" height="40" rx="2" fill="#5e3e33" />
            <g className="salon-tree-sway-delayed">
              <ellipse cx="435" cy="96" rx="21" ry="25" fill="#2c7f43" />
              <ellipse cx="429" cy="89" rx="11" ry="14" fill="#3da256" opacity="0.72" />
              <ellipse cx="441" cy="104" rx="12" ry="13" fill="#206332" opacity="0.65" />
            </g>
          </g>

          {/* Main Salon Building Body */}
          <rect x="163" y="42" width="234" height="112" rx="3" fill="#5d4252" />
          {/* Subtle architectural wall shading */}
          <rect x="163" y="72" width="234" height="82" fill="#6b505f" opacity="0.55" />
          {/* Roof Fascia */}
          <rect x="155" y="34" width="250" height="12" rx="3" fill="#463340" />
          <rect x="158" y="37" width="244" height="3" rx="1" fill="#735869" opacity="0.45" />
          {/* Foundation Base Strip */}
          <rect x="160" y="148" width="240" height="6" rx="1" fill="#342630" />

          {/* Side Pillars */}
          <rect x="163" y="68" width="12" height="86" fill="#4e3745" />
          <rect x="385" y="68" width="12" height="86" fill="#4e3745" />

          {/* HAIR SALON Signboard */}
          <rect x="201" y="48" width="158" height="26" rx="4" fill="#18212f" stroke="#2c384b" strokeWidth="1.5" />
          <text
            x="280"
            y="66.5"
            textAnchor="middle"
            fontSize="14"
            fontWeight="800"
            letterSpacing="2.4"
            fill="#f59ab2"
            fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
          >
            HAIR SALON
          </text>
          {/* Neon glow overlay active at night */}
          <text
            x="280"
            y="66.5"
            textAnchor="middle"
            fontSize="14"
            fontWeight="800"
            letterSpacing="2.4"
            fill="#ffd0df"
            fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
            className="salon-banner-night-fade"
            style={{ filter: 'drop-shadow(0 0 6px rgba(244, 114, 182, 0.85))' }}
          >
            HAIR SALON
          </text>

          {/* Left Display Window */}
          <rect x="177" y="88" width="52" height="44" rx="2" fill="url(#salonDayWindow)" stroke="#232d3b" strokeWidth="3" />
          <rect
            x="177"
            y="88"
            width="52"
            height="44"
            rx="2"
            fill="url(#salonNightWindowGlow)"
            stroke="#232d3b"
            strokeWidth="3"
            className="salon-banner-night-fade"
          />
          <rect x="177" y="132" width="52" height="16" fill="#4c3945" />
          <line x1="184" y1="93" x2="195" y2="127" stroke="white" strokeWidth="2" opacity="0.24" />
          <line x1="201" y1="93" x2="207" y2="112" stroke="white" strokeWidth="1.5" opacity="0.18" />

          {/* Right Display Window */}
          <rect x="331" y="88" width="52" height="44" rx="2" fill="url(#salonDayWindow)" stroke="#232d3b" strokeWidth="3" />
          <rect
            x="331"
            y="88"
            width="52"
            height="44"
            rx="2"
            fill="url(#salonNightWindowGlow)"
            stroke="#232d3b"
            strokeWidth="3"
            className="salon-banner-night-fade"
          />
          <rect x="331" y="132" width="52" height="16" fill="#4c3945" />
          <line x1="338" y1="93" x2="349" y2="127" stroke="white" strokeWidth="2" opacity="0.24" />
          <line x1="355" y1="93" x2="361" y2="112" stroke="white" strokeWidth="1.5" opacity="0.18" />

          {/* Left Striped Awning */}
          <g>
            {[0, 1, 2, 3, 4].map((idx) => (
              <rect
                key={`la-${idx}`}
                x={171 + idx * 12.8}
                y="74"
                width="12.8"
                height="20"
                fill={idx % 2 === 0 ? '#e13b3f' : '#f4f6f8'}
              />
            ))}
            {[0, 1, 2, 3, 4].map((idx) => (
              <circle
                key={`lac-${idx}`}
                cx={177.4 + idx * 12.8}
                cy="94"
                r="6.4"
                fill={idx % 2 === 0 ? '#e13b3f' : '#f4f6f8'}
              />
            ))}
            <rect x="171" y="74" width="64" height="3" fill="#000" opacity="0.14" />
          </g>

          {/* Right Striped Awning */}
          <g>
            {[0, 1, 2, 3, 4].map((idx) => (
              <rect
                key={`ra-${idx}`}
                x={325 + idx * 12.8}
                y="74"
                width="12.8"
                height="20"
                fill={idx % 2 === 0 ? '#e13b3f' : '#f4f6f8'}
              />
            ))}
            {[0, 1, 2, 3, 4].map((idx) => (
              <circle
                key={`rac-${idx}`}
                cx={331.4 + idx * 12.8}
                cy="94"
                r="6.4"
                fill={idx % 2 === 0 ? '#e13b3f' : '#f4f6f8'}
              />
            ))}
            <rect x="325" y="74" width="64" height="3" fill="#000" opacity="0.14" />
          </g>

          {/* Animated Barber Pole */}
          <g>
            <rect x="232" y="85" width="13" height="4" rx="1.5" fill="#9ea8b8" />
            <rect x="234" y="88" width="9" height="28" rx="4.5" fill="#f8fafc" />
            <g clipPath="url(#barberPoleClip)">
              <g className="salon-barber-stripes">
                {[-10, 0, 10, 20, 30, 40].map((yPos, idx) => (
                  <polygon
                    key={idx}
                    points={`232,${88 + yPos} 246,${82 + yPos} 246,${86.5 + yPos} 232,${92.5 + yPos}`}
                    fill={idx % 2 === 0 ? '#e13b3f' : '#2563eb'}
                  />
                ))}
              </g>
            </g>
            <rect x="232" y="115" width="13" height="4" rx="1.5" fill="#9ea8b8" />
          </g>

          {/* Double Glass Entrance Doors */}
          <rect x="255" y="87" width="50" height="67" rx="2" fill="#232d3b" />
          <rect x="259" y="92" width="19" height="58" rx="1" fill="#4f6d82" />
          <rect x="282" y="92" width="19" height="58" rx="1" fill="#4f6d82" />
          {/* Warm interior tint at night */}
          <rect
            x="259"
            y="92"
            width="19"
            height="58"
            rx="1"
            fill="#8cd8eb"
            opacity="0.72"
            className="salon-banner-night-fade"
          />
          <rect
            x="282"
            y="92"
            width="19"
            height="58"
            rx="1"
            fill="#8cd8eb"
            opacity="0.72"
            className="salon-banner-night-fade"
          />
          {/* Door Handles */}
          <rect x="274" y="118" width="2.5" height="9" rx="1" fill="#cbd5e1" />
          <rect x="283.5" y="118" width="2.5" height="9" rx="1" fill="#cbd5e1" />

          {/* Glowing OPEN Sign on Left Door */}
          <rect x="261.5" y="101" width="14" height="7" rx="1.5" fill="#041e17" stroke="#00e09e" strokeWidth="0.8" />
          <text
            x="268.5"
            y="106.2"
            textAnchor="middle"
            fontSize="4"
            fontWeight="800"
            fill="#00e09e"
            fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
          >
            OPEN
          </text>
        </svg>

        {/* Full-width sidewalk strip */}
        <div className="h-3 w-full bg-[#19202b] border-t border-white/10" />
      </div>

      {/* Top Overlay Row: Speech Bubble + Glowing Emerald Action Button */}
      <div className="pointer-events-none relative z-10 flex items-start justify-between gap-2 p-3 sm:p-4">
        {/* Speech Bubble */}
        <div className="salon-speech-float relative max-w-[54%] sm:max-w-none rounded-xl bg-white px-3 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-semibold text-[#0a1317] shadow-[0_8px_22px_-6px_rgba(0,0,0,0.45)] leading-snug">
          <span className="block truncate sm:whitespace-nowrap">{promptText}</span>
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 left-5 h-3 w-3 rotate-45 rounded-[2px] bg-white"
          />
        </div>

        {/* Glowing Emerald Primary CTA */}
        <button
          type="button"
          onClick={onAction}
          className="pointer-events-auto inline-flex min-h-[40px] sm:min-h-[44px] items-center gap-1.5 rounded-full bg-[#00e09e] px-3.5 sm:px-5 text-[11px] sm:text-xs font-extrabold text-[#041510] whitespace-nowrap shrink-0 transition-transform duration-150 hover:bg-[#00c98e] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050912]"
          style={{
            boxShadow:
              '0 0 22px rgba(0, 224, 158, 0.55), 0 8px 20px -6px rgba(0, 224, 158, 0.45)',
          }}
        >
          {isAvailActive ? (
            <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Plus className="h-3.5 w-3.5 shrink-0 stroke-[2.5]" aria-hidden="true" />
          )}
          <span>{buttonLabel}</span>
        </button>
      </div>
    </section>
  );
}
