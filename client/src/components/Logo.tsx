import React from 'react';

interface LogoProps {
  variant?: 'light' | 'dark';
  stacked?: boolean;
  showTagline?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const Logo: React.FC<LogoProps> = ({
  variant = 'dark',
  stacked = false,
  showTagline = false,
  size = 'md',
}) => {
  const isSidebarLight = variant === 'light';
  const textColor = isSidebarLight ? 'text-sidebar-ink' : 'text-ink';
  const mutedColor = isSidebarLight ? 'text-sidebar-muted' : 'text-muted';
  const boxFill = isSidebarLight ? 'var(--color-sidebar-2)' : 'var(--color-paper-2)';
  const borderStroke = isSidebarLight ? 'var(--color-sidebar-muted)' : 'var(--color-accent)';
  const heartStroke = isSidebarLight ? 'var(--color-sidebar-ink)' : 'var(--color-accent)';
  const crossStroke = isSidebarLight ? 'var(--color-sidebar-ink)' : 'var(--color-ink)';

  const iconSize = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 44 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconSize} shrink-0`}
        aria-hidden="true"
      >
        <rect
          x="2"
          y="2"
          width="40"
          height="40"
          rx="10"
          fill={boxFill}
          stroke={borderStroke}
          strokeWidth="1.6"
        />
        <path
          d="M22 31.5C22 31.5 12.8 25.8 12.8 18.4C12.8 15.5 15 13.4 17.8 13.4C19.6 13.4 21.1 14.4 22 15.8C22.9 14.4 24.4 13.4 26.2 13.4C29 13.4 31.2 15.5 31.2 18.4C31.2 25.8 22 31.5 22 31.5Z"
          stroke={heartStroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M22 18V24.8M18.6 21.4H25.4"
          stroke={crossStroke}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>

      <div className="flex flex-col leading-none">
        {stacked ? (
          <div className={`font-display font-bold tracking-[-0.03em] leading-[0.98] text-sm ${textColor}`}>
            <div>Medi</div>
            <div>care</div>
          </div>
        ) : (
          <span className={`font-display font-bold tracking-[-0.03em] text-lg ${textColor}`}>
            Medicare
          </span>
        )}
        {showTagline && (
          <span className={`text-xs mt-1 ${mutedColor}`}>
            Senior Care Medication Ledger
          </span>
        )}
      </div>
    </div>
  );
};
