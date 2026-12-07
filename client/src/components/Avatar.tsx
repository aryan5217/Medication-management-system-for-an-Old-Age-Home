import React from 'react';

interface AvatarProps {
  name: string;
  photoUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const sizeMap = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-16 w-16 text-lg',
  xl: 'h-20 w-20 text-xl',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const Avatar: React.FC<AvatarProps> = ({ name, photoUrl, size = 'sm', className = '' }) => {
  const dimensions = sizeMap[size];

  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={name}
        className={`${dimensions} shrink-0 rounded-full object-cover border border-rule bg-paper-2 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${dimensions} shrink-0 rounded-full flex items-center justify-center font-display font-bold border border-accent/25 bg-accent-soft text-success-ink ${className}`}
    >
      {getInitials(name)}
    </div>
  );
};
