interface ToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: ToggleProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#f2f5f3]">{label}</p>
        {description && (
          <p className="mt-0.5 text-xs text-[#8f9a94] leading-relaxed">{description}</p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00e09e] disabled:opacity-50 ${
          checked
            ? 'bg-[#00e09e] border-[#00e09e]'
            : 'bg-[#1c2320] border-white/12'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full transition-transform duration-150 ${
            checked
              ? 'translate-x-6 bg-[#051812]'
              : 'translate-x-1 bg-[#d8dfdc]'
          }`}
        />
      </button>
    </div>
  );
}
