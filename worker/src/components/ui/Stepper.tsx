import { Check } from 'lucide-react';

interface StepItem {
  step: number;
  label: string;
}

interface StepperProps {
  steps: StepItem[];
  currentStep: number;
  completedSteps?: number[];
  compact?: boolean;
}

export function Stepper({
  steps,
  currentStep,
  completedSteps = [],
  compact = false,
}: StepperProps) {
  const completedSet = new Set(completedSteps);

  return (
    <nav aria-label="Progress" className="w-full">
      <ol className="flex items-center justify-between gap-2">
        {steps.map((item, idx) => {
          const isCompleted = completedSet.has(item.step) || item.step < currentStep;
          const isCurrent = item.step === currentStep;

          return (
            <li key={item.step} className="flex flex-1 items-center last:flex-none">
              <div className="flex flex-col items-center gap-1.5">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold tabular-nums transition-colors ${
                    isCurrent
                      ? 'bg-[#00e09e] border-[#00e09e] text-[#041510] shadow-[0_0_16px_rgba(0,224,158,0.45)]'
                      : isCompleted
                        ? 'bg-[#00e09e]/20 border-[#00e09e] text-[#00e09e]'
                        : 'bg-[#121714] border-white/15 text-[#7c8782]'
                  }`}
                >
                  {isCompleted && !isCurrent ? (
                    <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                  ) : (
                    item.step
                  )}
                </span>
                {!compact && (
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap ${
                      isCurrent ? 'text-[#f2f5f3]' : isCompleted ? 'text-[#00e09e]' : 'text-[#6c7772]'
                    }`}
                  >
                    {item.label}
                  </span>
                )}
              </div>
              {idx < steps.length - 1 && (
                <div
                  aria-hidden="true"
                  className={`mx-2 h-px flex-1 ${
                    !compact ? '-mt-5' : ''
                  } ${item.step < currentStep || isCompleted ? 'bg-[#00e09e]/60' : 'bg-white/12'}`}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
