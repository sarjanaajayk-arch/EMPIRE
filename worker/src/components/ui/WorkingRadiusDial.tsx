import { useRef } from 'react';
import { Minus, Plus, Radar } from 'lucide-react';
import { RADIUS_MAX_KM, RADIUS_MIN_KM } from '../../constants/skills';

interface WorkingRadiusDialProps {
  value: number;
  onChange: (nextKm: number) => void;
  min?: number;
  max?: number;
}

const SIZE = 220;
const CX = SIZE / 2;
const CY = SIZE / 2;
const RADIUS = 82;
const START_ANGLE = -215; // degrees (left-bottom)
const END_ANGLE = 35; // degrees (right-bottom)
const SWEEP_DEG = END_ANGLE - START_ANGLE; // 250 degrees

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = degToRad(angleDeg);
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArcFlag = Math.abs(endAngle - startAngle) > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x} ${end.y}`;
}

export function WorkingRadiusDial({
  value,
  onChange,
  min = RADIUS_MIN_KM,
  max = RADIUS_MAX_KM,
}: WorkingRadiusDialProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const clamped = Math.min(max, Math.max(min, Math.round(value)));
  const ratio = (clamped - min) / Math.max(1, max - min);
  const currentAngle = START_ANGLE + ratio * SWEEP_DEG;

  const trackPath = describeArc(CX, CY, RADIUS, START_ANGLE, END_ANGLE);
  const activePath =
    ratio > 0.001
      ? describeArc(CX, CY, RADIUS, START_ANGLE, currentAngle)
      : '';
  const knob = polarToCartesian(CX, CY, RADIUS, currentAngle);

  const ticks = [1, 5, 10, 15, 20];
  const radarScale = 0.28 + ratio * 0.42;

  const updateFromPointer = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * SIZE;
    const py = ((clientY - rect.top) / rect.height) * SIZE;
    let angle = (Math.atan2(py - CY, px - CX) * 180) / Math.PI;
    // Shift angles below the bottom gap into our continuous [-215, 35] arc range
    if (angle > 90) angle -= 360;
    const clampedAngle = Math.min(END_ANGLE, Math.max(START_ANGLE, angle));
    const nextRatio = (clampedAngle - START_ANGLE) / SWEEP_DEG;
    const nextKm = Math.round(min + nextRatio * (max - min));
    onChange(Math.min(max, Math.max(min, nextKm)));
  };

  return (
    <div className="rounded-2xl border border-[#00e09e]/28 bg-[#09120e] p-4 sm:p-5 space-y-4">
      {/* Highlighted Heading */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 rounded-lg border border-[#00e09e]/35 bg-[#00e09e]/12 px-2.5 py-1">
          <Radar className="h-3.5 w-3.5 text-[#00e09e]" aria-hidden="true" />
          <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#00e09e]">
            Working Radius ({min}–{max} km)
          </span>
        </div>
        <span className="font-mono text-sm font-extrabold text-[#00e09e] tabular-nums">
          {clamped} km
        </span>
      </div>

      {/* Interactive Circular Dial */}
      <div className="flex flex-col items-center gap-3">
        <div className="relative flex items-center justify-center">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${SIZE} ${SIZE - 18}`}
            className="h-[192px] w-[212px] touch-none select-none cursor-pointer"
            role="presentation"
            onPointerDown={(e) => {
              draggingRef.current = true;
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              updateFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              updateFromPointer(e.clientX, e.clientY);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
            }}
          >
            <defs>
              <linearGradient id="radiusDialGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#059669" />
                <stop offset="55%" stopColor="#00e09e" />
                <stop offset="100%" stopColor="#86ffda" />
              </linearGradient>
              <radialGradient id="radiusRadarFill" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#00e09e" stopOpacity="0.28" />
                <stop offset="70%" stopColor="#00e09e" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#00e09e" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Inner soft radar disc proportional to radius */}
            <circle
              cx={CX}
              cy={CY}
              r={RADIUS * radarScale}
              fill="url(#radiusRadarFill)"
              stroke="rgba(0,224,158,0.28)"
              strokeWidth="1"
              strokeDasharray="3 4"
            />
            <circle
              cx={CX}
              cy={CY}
              r={RADIUS * 0.72}
              fill="none"
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1"
            />

            {/* Inactive Track */}
            <path
              d={trackPath}
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="12"
              strokeLinecap="round"
            />

            {/* Active Emerald Arc */}
            {activePath && (
              <path
                d={activePath}
                fill="none"
                stroke="url(#radiusDialGrad)"
                strokeWidth="12"
                strokeLinecap="round"
                style={{ filter: 'drop-shadow(0 0 8px rgba(0,224,158,0.48))' }}
              />
            )}

            {/* Tick Marks & Labels */}
            {ticks.map((tick) => {
              const tRatio = (tick - min) / Math.max(1, max - min);
              const tAngle = START_ANGLE + tRatio * SWEEP_DEG;
              const inner = polarToCartesian(CX, CY, RADIUS - 15, tAngle);
              const outer = polarToCartesian(CX, CY, RADIUS - 10, tAngle);
              const labelPos = polarToCartesian(CX, CY, RADIUS + 18, tAngle);
              return (
                <g key={tick}>
                  <line
                    x1={inner.x}
                    y1={inner.y}
                    x2={outer.x}
                    y2={outer.y}
                    stroke={tick <= clamped ? '#00e09e' : 'rgba(255,255,255,0.22)'}
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y + 3}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="600"
                    fill={tick === clamped ? '#00e09e' : '#7c8782'}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Center Readout */}
            <text
              x={CX}
              y={CY - 4}
              textAnchor="middle"
              fontSize="36"
              fontWeight="800"
              fill="#ffffff"
              fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
            >
              {clamped}
            </text>
            <text
              x={CX}
              y={CY + 16}
              textAnchor="middle"
              fontSize="11"
              fontWeight="700"
              letterSpacing="1.6"
              fill="#00e09e"
              fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
            >
              KM RADIUS
            </text>

            {/* Draggable Knob */}
            <circle
              cx={knob.x}
              cy={knob.y}
              r="11"
              fill="#00e09e"
              stroke="#041510"
              strokeWidth="3"
              style={{ filter: 'drop-shadow(0 0 10px rgba(0,224,158,0.8))' }}
            />
            <circle cx={knob.x} cy={knob.y} r="3.5" fill="#041510" />
          </svg>
        </div>

        {/* Fine-tune controls + accessible range slider */}
        <div className="flex w-full max-w-sm items-center gap-3">
          <button
            type="button"
            aria-label="Decrease working radius by 1 km"
            disabled={clamped <= min}
            onClick={() => onChange(Math.max(min, clamped - 1))}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-[#121714] text-white transition-colors hover:border-[#00e09e]/50 hover:text-[#00e09e] disabled:opacity-40"
          >
            <Minus className="h-4 w-4" />
          </button>

          <input
            type="range"
            aria-label="Working radius in kilometers"
            min={min}
            max={max}
            value={clamped}
            onChange={(e) => onChange(Number(e.target.value))}
            className="emerald-slider flex-1"
          />

          <button
            type="button"
            aria-label="Increase working radius by 1 km"
            disabled={clamped >= max}
            onClick={() => onChange(Math.min(max, clamped + 1))}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-[#121714] text-white transition-colors hover:border-[#00e09e]/50 hover:text-[#00e09e] disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <p className="text-[11px] text-[#8f9a94] text-center">
          Drag the dial or use the controls to set how far salons can discover you.
        </p>
      </div>
    </div>
  );
}
