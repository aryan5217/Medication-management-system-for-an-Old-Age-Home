import React from 'react';
import { useLocation } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';

interface LogoProps {
  /**
   * Controls which logo contrast variant to render:
   * - 'auto': switches automatically based on active app route + Daylight/Night-Shift theme
   * - 'light': dark-forest emblem + dark ink text for light backgrounds
   * - 'dark': light-mint emblem + light ink text for dark backgrounds (e.g., persistent dark sidebar)
   */
  surface?: 'auto' | 'light' | 'dark';
  /** Deprecated alias kept for backwards safety if referenced externally */
  variant?: 'light' | 'dark';
  stacked?: boolean;
  showTagline?: boolean;
  iconOnly?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const Logo: React.FC<LogoProps> = ({
  surface = 'auto',
  variant,
  stacked = false,
  showTagline = false,
  iconOnly = false,
  size = 'md',
}) => {
  const { theme } = useTheme();
  const location = useLocation();
  const isAppRoute = location.pathname.startsWith('/app');
  const isNightShiftActive = isAppRoute && theme === 'dark';

  // Resolve whether this logo sits on a dark surface
  const isDarkSurface =
    surface === 'dark'
      ? true
      : surface === 'light'
      ? false
      : variant === 'light'
      ? true
      : variant === 'dark'
      ? false
      : isNightShiftActive;

  const logoSrc = isDarkSurface
    ? '/assets/medalert-logo-dark.svg'
    : '/assets/medalert-logo-light.svg';

  const isSidebarTone = surface === 'dark' || variant === 'light';
  const textColor = isSidebarTone ? 'text-sidebar-ink' : 'text-ink';
  const mutedColor = isSidebarTone ? 'text-sidebar-muted' : 'text-muted';

  const iconSize = size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <img
        src={logoSrc}
        alt="MedAlert"
        className={`${iconSize} shrink-0 object-contain`}
        draggable={false}
      />

      {!iconOnly && (
        <div className="flex flex-col leading-none">
          {stacked ? (
            <div className={`font-display font-bold tracking-[-0.03em] leading-[0.98] text-sm ${textColor}`}>
              <div>Med</div>
              <div>Alert</div>
            </div>
          ) : (
            <span className={`font-display font-bold tracking-[-0.03em] text-lg ${textColor}`}>
              MedAlert
            </span>
          )}
          {showTagline && (
            <span className={`text-xs mt-1 ${mutedColor}`}>
              Senior Care Medication Oversight
            </span>
          )}
        </div>
      )}
    </div>
  );
};
