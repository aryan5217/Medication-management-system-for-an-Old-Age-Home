import React from 'react';

interface StatusBadgeProps {
  status: string;
}

const styleMap: Record<string, string> = {
  Administered: 'bg-success-soft text-success-ink border-success/30',
  Active: 'bg-success-soft text-success-ink border-success/30',
  Optimal: 'bg-success-soft text-success-ink border-success/30',
  Completed: 'bg-success-soft text-success-ink border-success/30',
  Scheduled: 'bg-paper-2 text-ink-2 border-rule',
  Pending: 'bg-warning-soft text-warning-ink border-warning/35',
  Paused: 'bg-paper-3 text-muted border-rule',
  Overdue: 'bg-error-soft text-error-ink border-error/40',
  Missed: 'bg-error-soft text-error-ink border-error/40',
  Cancelled: 'bg-paper-3 text-muted border-rule',
  Expired: 'bg-error-soft text-error-ink border-error/40',
  Discontinued: 'bg-error-soft text-error-ink border-error/40',
  Hospitalized: 'bg-warning-soft text-warning-ink border-warning/35',
  Discharged: 'bg-paper-3 text-muted border-rule',
  Refused: 'bg-error-soft text-error-ink border-error/35',
  Withheld: 'bg-warning-soft text-warning-ink border-warning/35',
  'Low Stock': 'bg-warning-soft text-warning-ink border-warning/35',
  'Expiring Soon': 'bg-error-soft text-error-ink border-error/35',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const classes = styleMap[status] || 'bg-paper-2 text-ink-2 border-rule';
  return (
    <span
      className={`inline-flex items-center rounded-pill border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${classes}`}
    >
      {status}
    </span>
  );
};
