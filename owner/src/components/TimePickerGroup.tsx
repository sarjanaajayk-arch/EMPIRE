import type { TimePeriod } from '../types/domain';

interface TimePickerGroupProps {
  label: string;
  hour: string;
  minute: string;
  period: TimePeriod;
  onHourChange: (value: string) => void;
  onMinuteChange: (value: string) => void;
  onPeriodChange: (value: TimePeriod) => void;
}

const HOURS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
const MINUTES = ['00', '15', '30', '45'];

export function TimePickerGroup({
  label,
  hour,
  minute,
  period,
  onHourChange,
  onMinuteChange,
  onPeriodChange,
}: TimePickerGroupProps) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#0b100e] p-3">
      <div className="mb-2 text-[11px] font-medium tracking-wider text-[#8fa49c]">{label}</div>
      <div className="flex items-center gap-2">
        <label className="sr-only">{label} Hour</label>
        <select
          value={hour}
          onChange={(e) => onHourChange(e.target.value)}
          className="h-10 flex-1 rounded-lg border border-white/10 bg-[#121916] px-2 font-mono text-sm font-semibold text-[#eef5f2] tabular-nums focus:border-[#00f2ad] focus:outline-none"
        >
          {HOURS.map((h) => (
            <option key={h} value={h} className="bg-[#0e1311]">
              {h} HR
            </option>
          ))}
        </select>
        <span className="font-mono text-sm text-[#7f968d]">:</span>
        <label className="sr-only">{label} Minute</label>
        <select
          value={MINUTES.includes(minute) ? minute : '00'}
          onChange={(e) => onMinuteChange(e.target.value)}
          className="h-10 flex-1 rounded-lg border border-white/10 bg-[#121916] px-2 font-mono text-sm font-semibold text-[#eef5f2] tabular-nums focus:border-[#00f2ad] focus:outline-none"
        >
          {MINUTES.map((m) => (
            <option key={m} value={m} className="bg-[#0e1311]">
              {m} MIN
            </option>
          ))}
        </select>
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-lg bg-[#121916] p-1">
        {(['AM', 'PM'] as TimePeriod[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPeriodChange(p)}
            className={`h-8 rounded-md text-xs font-semibold tracking-wide transition-colors ${
              period === p
                ? 'bg-[#00f2ad] text-[#04140f]'
                : 'text-[#8fa49c] hover:text-[#eef5f2]'
            }`}
          >
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}
