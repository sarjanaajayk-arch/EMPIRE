import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  glow?: boolean;
  raised?: boolean;
  children: ReactNode;
}

export function Card({
  glow = false,
  raised = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  const surface = glow
    ? 'bg-[#0b120f] active-glow-card'
    : raised
      ? 'bg-[#121714] border border-white/10'
      : 'bg-[#0d110f] border border-white/8';

  return (
    <div className={`rounded-2xl ${surface} ${className}`} {...rest}>
      {children}
    </div>
  );
}
