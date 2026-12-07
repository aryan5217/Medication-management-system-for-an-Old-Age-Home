import React from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  size?: 'sm' | 'md';
  loading?: boolean;
}

const variantClasses: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary:
    'bg-accent hover:bg-accent-deep text-accent-ink border border-accent-deep shadow-[inset_0_1px_0_var(--glint),0_2px_0_var(--color-accent-deep)] dark:shadow-none active:translate-y-[2px] active:shadow-none',
  secondary:
    'bg-surface hover:bg-paper-2 text-ink border border-rule shadow-[inset_0_1px_0_var(--glint),0_2px_0_var(--color-rule)] dark:shadow-none active:translate-y-[2px] active:shadow-none',
  quiet:
    'bg-transparent hover:bg-paper-2 text-ink-2 hover:text-ink border border-transparent',
  danger:
    'bg-error-soft hover:bg-error/15 text-error-ink border border-error/35 active:translate-y-[1px]',
};

const sizeClasses: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'min-h-[36px] px-3 text-xs rounded-input gap-1.5',
  md: 'min-h-[40px] px-4 text-xs sm:text-sm rounded-input gap-2',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  loading = false,
  disabled,
  type = 'button',
  className = '',
  children,
  ...rest
}) => {
  const isDisabled = disabled || loading;
  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`app-control inline-flex items-center justify-center font-medium whitespace-nowrap transition-[background-color,transform,box-shadow,color] duration-micro ease-out disabled:opacity-55 disabled:cursor-not-allowed disabled:transform-none ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );
};
