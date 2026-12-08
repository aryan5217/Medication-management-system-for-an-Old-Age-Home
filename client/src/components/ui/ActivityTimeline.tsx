import React from 'react';

export interface ActivityTimelineItem {
  id: string | number;
  icon: React.ComponentType<{ className?: string }>;
  tone?: 'default' | 'accent' | 'warning' | 'error';
  title: string;
  description: string;
  timestamp: string;
  badge?: React.ReactNode;
}

interface ActivityTimelineProps {
  items: ActivityTimelineItem[];
  emptyText?: string;
}

const toneClasses: Record<NonNullable<ActivityTimelineItem['tone']>, string> = {
  default: 'border-rule bg-paper-2 text-muted',
  accent: 'border-accent/35 bg-success-soft text-accent',
  warning: 'border-warning/35 bg-warning-soft text-warning-ink',
  error: 'border-error/35 bg-error-soft text-error',
};

/** Adapted from 21st.dev Activity Feed (id 29394) using Dose Hallmark semantic tokens. */
export const ActivityTimeline: React.FC<ActivityTimelineProps> = ({
  items,
  emptyText = 'No activity events recorded yet.',
}) => {
  if (items.length === 0) {
    return <p className="text-xs text-muted py-3">{emptyText}</p>;
  }

  return (
    <div className="divide-y divide-rule rounded-card border border-rule bg-surface">
      {items.map((item) => {
        const Icon = item.icon;
        const tone = toneClasses[item.tone || 'default'];
        return (
          <div
            key={item.id}
            className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 p-4"
          >
            <div className="flex items-start gap-3 min-w-0">
              <span
                className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-input border ${tone}`}
                aria-hidden="true"
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-ink">{item.title}</p>
                  {item.badge}
                </div>
                <p className="text-xs text-muted leading-relaxed">{item.description}</p>
              </div>
            </div>
            <span className="font-mono text-[11px] text-muted shrink-0 sm:pt-0.5">
              {item.timestamp}
            </span>
          </div>
        );
      })}
    </div>
  );
};
