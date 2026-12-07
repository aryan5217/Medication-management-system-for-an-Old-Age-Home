import React from 'react';
import { HairlineEmptyTray } from '../HairlineEmptyTray';

interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}

/**
 * Calm Hairline isometric dispensing-tray illustration paired with plain guidance.
 */
export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, action, icon }) => {
  return (
    <div className="rounded-card border border-rule bg-surface p-10 text-center flex flex-col items-center justify-center gap-3">
      {icon ? (
        <div className="rounded-input bg-paper-2 p-3 text-accent">{icon}</div>
      ) : (
        <HairlineEmptyTray />
      )}
      <div className="space-y-1 max-w-sm">
        <p className="font-display text-base font-bold text-ink">{title}</p>
        <p className="text-xs text-muted leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
};
