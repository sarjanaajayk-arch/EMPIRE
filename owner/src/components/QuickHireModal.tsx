import { Loader2, X, Zap } from 'lucide-react';
import { format24To12Hour } from '../utils/time';

interface QuickHireModalProps {
  open: boolean;
  skills: string[];
  radiusKm: number;
  shiftStart: string;
  shiftEnd: string;
  hasActivePost?: boolean;
  submitting: boolean;
  onConfirm: () => Promise<void>;
  onEdit: () => void;
  onClose: () => void;
}

export function QuickHireModal({
  open,
  skills,
  radiusKm,
  shiftStart,
  shiftEnd,
  hasActivePost = false,
  submitting,
  onConfirm,
  onEdit,
  onClose,
}: QuickHireModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-hire-modal-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0d1210] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 id="quick-hire-modal-title" className="text-lg font-bold text-[#eef5f2]">
            Quick Hire Request
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Hire dialog"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8fa49c] transition-colors hover:bg-white/10 hover:text-[#eef5f2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-3 rounded-xl border border-white/10 bg-[#080c0a] p-4 text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-[11px] font-medium tracking-wider text-[#7f968d] uppercase">Type</span>
            <span className="font-semibold text-[#eef5f2]">Temporary</span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-[11px] font-medium tracking-wider text-[#7f968d] uppercase">Skills</span>
            <span className="text-right font-semibold text-[#eef5f2]">{skills.join(', ')}</span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-[11px] font-medium tracking-wider text-[#7f968d] uppercase">Radius</span>
            <span className="font-mono font-semibold text-[#eef5f2] tabular-nums">{radiusKm} km</span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-[11px] font-medium tracking-wider text-[#7f968d] uppercase">Shift (IST)</span>
            <span className="font-mono text-xs font-medium text-[#9ab0a7] tabular-nums">
              {format24To12Hour(shiftStart)} - {format24To12Hour(shiftEnd)}
            </span>
          </div>
        </div>

        {hasActivePost && (
          <p className="mt-3 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
            Your current active post will be automatically cancelled and replaced by this new one.
          </p>
        )}

        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void onConfirm()}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#00f2ad] text-xs font-bold tracking-wider text-[#04140f] uppercase transition-colors hover:bg-[#00d99b] disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Publishing...
              </>
            ) : (
              <>
                <Zap className="h-4 w-4" fill="currentColor" />
                Confirm Hire
              </>
            )}
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={onEdit}
            className="flex h-11 w-full items-center justify-center rounded-xl border border-white/10 bg-[#141a18] text-xs font-semibold tracking-wider text-[#c5d6cf] uppercase transition-colors hover:bg-[#1c2421] hover:text-white"
          >
            Edit Requirement
          </button>
        </div>
      </div>
    </div>
  );
}
