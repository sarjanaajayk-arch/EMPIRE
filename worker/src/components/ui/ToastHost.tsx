import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export function ToastHost() {
  const { toasts, dismissToast } = useAuth();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-50 flex flex-col gap-2 pointer-events-none"
    >
      {toasts.map((toast) => {
        const icon =
          toast.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-[#00e09e] shrink-0" />
          ) : toast.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
          ) : (
            <Info className="h-4 w-4 text-[#00e09e] shrink-0" />
          );

        const border =
          toast.tone === 'error'
            ? 'border-red-500/35 bg-[#190d0e]/95'
            : toast.tone === 'success'
              ? 'border-[#00e09e]/35 bg-[#0c1612]/95'
              : 'border-white/12 bg-[#111714]/95';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center gap-3 rounded-xl border px-4 py-3 text-sm text-[#f2f5f3] shadow-2xl backdrop-blur-md ${border}`}
          >
            {icon}
            <p className="flex-1 text-xs sm:text-sm leading-snug">{toast.title}</p>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(toast.id)}
              className="rounded-lg p-1 text-[#8f9a94] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
