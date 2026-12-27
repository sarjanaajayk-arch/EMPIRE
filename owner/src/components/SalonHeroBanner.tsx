import { Plus } from 'lucide-react';

const STARS = [
  { left: '8%', top: '18%', size: 2, delay: '0s' },
  { left: '16%', top: '34%', size: 2.5, delay: '0.7s' },
  { left: '25%', top: '14%', size: 2, delay: '1.2s' },
  { left: '37%', top: '26%', size: 1.5, delay: '0.4s' },
  { left: '49%', top: '12%', size: 2.5, delay: '1.5s' },
  { left: '61%', top: '22%', size: 2, delay: '0.9s' },
  { left: '72%', top: '14%', size: 2, delay: '0.2s' },
  { left: '83%', top: '28%', size: 2.5, delay: '1.1s' },
  { left: '91%', top: '16%', size: 1.5, delay: '0.6s' },
  { left: '6%', top: '46%', size: 1.5, delay: '1.4s' },
  { left: '94%', top: '42%', size: 2, delay: '0.3s' },
];

export function SalonHeroBanner({ onOpenPost }: { onOpenPost: () => void }) {
  const signLabel = 'HAIR SALON';

  return (
    <section
      aria-label="Quick Hire Hero"
      className="relative h-[242px] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#010109] shadow-2xl sm:h-[268px] lg:h-[290px]"
    >
      {/* Cross-fading GPU-composited Day / Dusk / Night Sky Layers */}
      <div
        className="animate-salon-sky-night absolute inset-0"
        style={{ background: 'linear-gradient(180deg, #010109 0%, #091024 68%, #101628 100%)' }}
        aria-hidden="true"
      />
      <div
        className="animate-salon-sky-dusk absolute inset-0"
        style={{ background: 'linear-gradient(180deg, #5c4257 0%, #a9878b 62%, #b78d7e 100%)' }}
        aria-hidden="true"
      />
      <div
        className="animate-salon-sky-day absolute inset-0"
        style={{ background: 'linear-gradient(180deg, #58b8e6 0%, #94defa 70%, #b9ecfd 100%)' }}
        aria-hidden="true"
      />

      {/* Twinkling Night Stars */}
      <div className="animate-salon-stars pointer-events-none absolute inset-0" aria-hidden="true">
        {STARS.map((star, idx) => (
          <span
            key={idx}
            className="animate-salon-twinkle absolute rounded-full bg-white"
            style={{
              left: star.left,
              top: star.top,
              width: `${star.size}px`,
              height: `${star.size}px`,
              animationDelay: star.delay,
              boxShadow: '0 0 6px rgba(255,255,255,0.85)',
            }}
          />
        ))}
      </div>

      {/* Sun (left sky arc) */}
      <div
        className="animate-salon-sun pointer-events-none absolute top-[80px] left-[20px] h-10 w-10 rounded-full sm:top-[74px] sm:left-[52px] sm:h-12 sm:w-12"
        style={{
          background: 'radial-gradient(circle, #fff3a1 0%, #ffd24c 58%, #f5a623 100%)',
          boxShadow: '0 0 28px rgba(255, 214, 76, 0.72)',
        }}
        aria-hidden="true"
      />

      {/* Moon (left sky arc at night) */}
      <div
        className="animate-salon-moon pointer-events-none absolute top-[76px] left-[24px] h-9 w-9 rounded-full sm:top-[70px] sm:left-[56px] sm:h-10 sm:w-10"
        style={{
          background: 'radial-gradient(circle at 35% 35%, #ffffff 0%, #dce7fa 70%, #9cb2d9 100%)',
          boxShadow: '0 0 22px rgba(214, 232, 255, 0.65)',
        }}
        aria-hidden="true"
      >
        <span className="absolute top-[22%] left-[52%] h-2 w-2 rounded-full bg-[#b5c7e3]/45" />
        <span className="absolute top-[56%] left-[34%] h-2.5 w-2.5 rounded-full bg-[#b5c7e3]/35" />
      </div>

      {/* Soft Drifting Clouds (visible in day/dusk) */}
      <div className="animate-salon-sky-day pointer-events-none absolute inset-x-0 top-[44px] overflow-hidden" aria-hidden="true">
        <div className="animate-salon-cloud flex items-center gap-16 opacity-65">
          <svg width="68" height="24" viewBox="0 0 68 24" fill="none">
            <path d="M16 22h36a10 10 0 0 0 1-19.95A13 13 0 0 0 28 4a9 9 0 0 0-12 18Z" fill="#eef9ff" />
          </svg>
        </div>
      </div>
      <div className="animate-salon-sky-day pointer-events-none absolute inset-x-0 top-[76px] overflow-hidden" aria-hidden="true">
        <div
          className="animate-salon-cloud-slow flex items-center opacity-50"
          style={{ animationDelay: '-14s' }}
        >
          <svg width="56" height="20" viewBox="0 0 56 20" fill="none">
            <path d="M12 18h32a8 8 0 0 0 0-16 10 10 0 0 0-19 2 7 7 0 0 0-13 14Z" fill="#e6f6ff" />
          </svg>
        </div>
      </div>

      {/* Full-width subtle distant horizon bushes on wide desktop */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-[18px] h-[18px] bg-[#0a2c24]/65"
        aria-hidden="true"
      />

      {/* Sidewalk / Ground Strip */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[18px] border-t border-white/10 bg-[#0b0f13]"
        aria-hidden="true"
      />

      {/* Soft Illuminated Light Spill on Sidewalk (night/open phase) */}
      <div
        className="animate-salon-spill pointer-events-none absolute bottom-0 left-1/2 h-[20px] w-[320px] -translate-x-1/2 rounded-full sm:w-[390px]"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(168, 255, 250, 0.52) 0%, rgba(168, 255, 250, 0.08) 65%, transparent 100%)',
        }}
        aria-hidden="true"
      />

      {/* Central Illustrated Hair Salon Street Scene */}
      <div
        className="animate-salon-building pointer-events-none absolute inset-x-0 bottom-[14px] flex justify-center"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 540 165"
          className="h-[146px] w-[460px] max-w-none shrink-0 sm:h-[164px] sm:w-[540px] lg:h-[178px] lg:w-[580px]"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Left Streetlamp (visible on wider screens) */}
          <g>
            <rect x="28" y="64" width="4" height="96" fill="#1e2932" />
            <path d="M22 64h16l-3-7H25l-3 7Z" fill="#2d3b46" />
            <circle cx="30" cy="65" r="5" fill="#fff2b3" className="animate-salon-sign-glow" />
          </g>

          {/* Right Streetlamp */}
          <g>
            <rect x="508" y="64" width="4" height="96" fill="#1e2932" />
            <path d="M502 64h16l-3-7h-10l-3 7Z" fill="#2d3b46" />
            <circle cx="510" cy="65" r="5" fill="#fff2b3" className="animate-salon-sign-glow" />
          </g>

          {/* Left Stylized Tree */}
          <g className="animate-salon-tree" style={{ animationDelay: '-0.8s' }}>
            <rect x="78" y="102" width="12" height="58" rx="3" fill="#5e3c2a" />
            <circle cx="84" cy="84" r="30" fill="#187759" />
            <circle cx="67" cy="96" r="18" fill="#125b44" />
            <circle cx="96" cy="76" r="18" fill="#28a87a" />
            <circle cx="77" cy="69" r="11" fill="#35be8c" opacity="0.7" />
          </g>

          {/* Right Stylized Tree */}
          <g className="animate-salon-tree" style={{ animationDelay: '-2.1s' }}>
            <rect x="450" y="102" width="12" height="58" rx="3" fill="#5e3c2a" />
            <circle cx="456" cy="84" r="30" fill="#187759" />
            <circle cx="473" cy="96" r="18" fill="#125b44" />
            <circle cx="444" cy="76" r="18" fill="#28a87a" />
            <circle cx="462" cy="69" r="11" fill="#35be8c" opacity="0.7" />
          </g>

          {/* Building Shadow Base */}
          <rect x="114" y="154" width="312" height="7" rx="3" fill="#090c10" opacity="0.7" />

          {/* Main Salon Facade Body */}
          <rect x="120" y="42" width="300" height="118" rx="2" fill="#e6eaec" />

          {/* Lower Burgundy-Terracotta Wainscoting Trim */}
          <rect x="120" y="140" width="300" height="20" fill="#8a3e48" />
          <rect x="120" y="137" width="300" height="4" fill="#6b2e37" />

          {/* Upper Roof Fascia & Signband */}
          <rect x="112" y="24" width="316" height="36" rx="4" fill="#8a3e48" />
          <rect x="112" y="21" width="316" height="6" rx="2" fill="#b35360" />
          <rect x="128" y="31" width="284" height="23" rx="3" fill="#1b141a" />

          {/* HAIR SALON Signboard Text */}
          <text
            x="270"
            y="48"
            textAnchor="middle"
            fill="#fff4f5"
            fontFamily="Space Grotesk, Plus Jakarta Sans, sans-serif"
            fontSize="16"
            fontWeight="700"
            letterSpacing="2.4"
          >
            {signLabel}
          </text>
          <text
            x="270"
            y="48"
            textAnchor="middle"
            fill="#00f2ad"
            fontFamily="Space Grotesk, Plus Jakarta Sans, sans-serif"
            fontSize="16"
            fontWeight="700"
            letterSpacing="2.4"
            opacity="0.22"
            className="animate-salon-sign-glow"
          >
            {signLabel}
          </text>

          {/* Left Storefront Window */}
          <rect x="136" y="88" width="90" height="52" rx="2" fill="#3a4c54" />
          <rect
            x="139"
            y="91"
            width="84"
            height="46"
            rx="1"
            fill="#b8f8f7"
            className="animate-salon-window-glow"
          />
          {/* Left Window Mullions & Diagonal Shine */}
          <path d="M148 137L174 91h10l-26 46h-10Z" fill="#ffffff" opacity="0.28" />
          <rect x="180" y="88" width="3" height="52" fill="#59646b" />
          <rect x="136" y="136" width="90" height="4" fill="#6b2e37" />

          {/* Right Storefront Window */}
          <rect x="314" y="88" width="90" height="52" rx="2" fill="#3a4c54" />
          <rect
            x="317"
            y="91"
            width="84"
            height="46"
            rx="1"
            fill="#b8f8f7"
            className="animate-salon-window-glow"
          />
          {/* Right Window Mullions & Diagonal Shine */}
          <path d="M326 137L352 91h10l-26 46h-10Z" fill="#ffffff" opacity="0.28" />
          <rect x="358" y="88" width="3" height="52" fill="#59646b" />
          <rect x="314" y="136" width="90" height="4" fill="#6b2e37" />

          {/* Left Striped Scalloped Awning */}
          <g>
            {[0, 1, 2, 3, 4, 5, 6].map((idx) => {
              const x = 132 + idx * 14;
              const isRed = idx % 2 === 0;
              return (
                <g key={idx}>
                  <rect
                    x={x}
                    y="66"
                    width="14"
                    height="24"
                    fill={isRed ? '#cb3f49' : '#f4f6f7'}
                  />
                  <circle
                    cx={x + 7}
                    cy="90"
                    r="7"
                    fill={isRed ? '#cb3f49' : '#f4f6f7'}
                  />
                </g>
              );
            })}
            <rect x="132" y="64" width="98" height="4" rx="2" fill="#6b2e37" />
          </g>

          {/* Right Striped Scalloped Awning */}
          <g>
            {[0, 1, 2, 3, 4, 5, 6].map((idx) => {
              const x = 310 + idx * 14;
              const isRed = idx % 2 === 0;
              return (
                <g key={idx}>
                  <rect
                    x={x}
                    y="66"
                    width="14"
                    height="24"
                    fill={isRed ? '#cb3f49' : '#f4f6f7'}
                  />
                  <circle
                    cx={x + 7}
                    cy="90"
                    r="7"
                    fill={isRed ? '#cb3f49' : '#f4f6f7'}
                  />
                </g>
              );
            })}
            <rect x="310" y="64" width="98" height="4" rx="2" fill="#6b2e37" />
          </g>

          {/* Center Double Glass Door */}
          <rect x="242" y="92" width="56" height="68" rx="3" fill="#23313b" />
          <rect x="246" y="96" width="23" height="58" rx="1" fill="#3a5263" />
          <rect x="271" y="96" width="23" height="58" rx="1" fill="#3a5263" />
          <rect
            x="246"
            y="96"
            width="23"
            height="42"
            rx="1"
            fill="#6ee7dc"
            opacity="0.4"
            className="animate-salon-window-glow"
          />
          <rect
            x="271"
            y="96"
            width="23"
            height="42"
            rx="1"
            fill="#6ee7dc"
            opacity="0.4"
            className="animate-salon-window-glow"
          />
          {/* Door Handles */}
          <rect x="264" y="124" width="2.5" height="9" rx="1" fill="#f3dfc1" />
          <rect x="273.5" y="124" width="2.5" height="9" rx="1" fill="#f3dfc1" />
          {/* Tiny OPEN sign on doorway */}
          <rect x="255" y="108" width="12" height="6" rx="1" fill="#0b1814" />
          <rect
            x="257"
            y="110"
            width="8"
            height="2"
            rx="0.5"
            fill="#00f2ad"
            className="animate-salon-sign-glow"
          />

          {/* Mini Spinning Barber Pole beside Door */}
          <defs>
            <clipPath id="barber-pole-clip">
              <rect x="231" y="102" width="7" height="22" rx="3.5" />
            </clipPath>
          </defs>
          <g>
            <rect x="230" y="99" width="9" height="3" rx="1.5" fill="#9fb0ba" />
            <rect x="230" y="124" width="9" height="3" rx="1.5" fill="#9fb0ba" />
            <rect x="231" y="102" width="7" height="22" rx="3.5" fill="#f5f8fa" />
            <g clipPath="url(#barber-pole-clip)">
              <g className="animate-salon-barber">
                <path d="M228 96l14 6M228 106l14 6M228 116l14 6M228 126l14 6" stroke="#d93848" strokeWidth="3.5" />
                <path d="M228 91l14 6M228 101l14 6M228 111l14 6M228 121l14 6" stroke="#2c6eb5" strokeWidth="2.5" />
              </g>
            </g>
          </g>

          {/* Small Potted Plants beside Doorway */}
          <g>
            <rect x="299" y="148" width="10" height="10" rx="1" fill="#a25546" />
            <circle cx="304" cy="144" r="6" fill="#218c67" />
          </g>
        </svg>
      </div>

      {/* Top Interactive CTA Overlay Row (Matches Video Layout) */}
      <div className="relative z-10 flex items-start justify-between gap-2.5 p-3.5 sm:items-center sm:gap-4 sm:p-5">
        {/* Crisp White Speech Bubble Prompt */}
        <div className="animate-salon-bubble relative max-w-[54%] rounded-2xl bg-white px-3.5 py-2.5 text-[#06110e] shadow-lg sm:max-w-xs sm:px-5 sm:py-3">
          <p className="text-[13px] leading-tight font-extrabold tracking-tight sm:text-base">
            Need an extra pair of hands?
          </p>
          {/* Speech Bubble Tail pointing toward Post Quick Hire button */}
          <span
            aria-hidden="true"
            className="absolute top-1/2 -right-[6px] h-3.5 w-3.5 -translate-y-1/2 rotate-45 rounded-[2px] bg-white"
          />
        </div>

        {/* Vibrant Mint + Post Quick Hire Pill Button */}
        <button
          type="button"
          onClick={onOpenPost}
          className="mint-glow inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-[#00f2ad] px-4 text-xs font-extrabold tracking-tight text-[#04140f] transition-transform duration-150 hover:bg-[#00d99b] active:scale-[0.97] sm:h-12 sm:px-6 sm:text-sm whitespace-nowrap"
        >
          <Plus className="h-4 w-4 sm:h-[18px] sm:w-[18px]" strokeWidth={2.8} />
          Post Quick Hire
        </button>
      </div>
    </section>
  );
}
