import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outlineBrand';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  fullWidth?: boolean;
  children: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap shrink-0 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00e09e] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050706] active:scale-[0.985] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100';

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-[#00e09e] text-[#041510] hover:bg-[#00c98e] brand-btn-glow',
    secondary:
      'bg-[#131815] text-[#f2f5f3] border border-white/10 hover:bg-[#1a221e] hover:border-white/20',
    outlineBrand:
      'bg-[#00e09e]/10 text-[#00e09e] border border-[#00e09e]/40 hover:bg-[#00e09e]/18',
    ghost:
      'bg-transparent text-[#c8d0cc] hover:text-white hover:bg-white/6',
    danger:
      'bg-red-500/12 text-red-400 border border-red-500/25 hover:bg-red-500/20',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'h-9 px-3.5 text-xs rounded-xl',
    md: 'h-11 px-5 text-sm rounded-xl',
    lg: 'h-[50px] px-6 text-sm rounded-2xl tracking-wide',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`${base} ${variants[variant]} ${sizes[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
