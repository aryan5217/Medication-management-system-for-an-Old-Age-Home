import React from 'react';
import { AlertTriangle, Utensils } from 'lucide-react';
import { FoodTimingCode } from '../types';

interface FoodTimingBadgeProps {
  foodTiming?: FoodTimingCode | string;
  label?: string;
  reminder?: string;
  needsReview?: boolean;
  showReminder?: boolean;
}

export const FoodTimingBadge: React.FC<FoodTimingBadgeProps> = ({
  foodTiming = 'unspecified',
  label,
  reminder,
  needsReview,
  showReminder = false,
}) => {
  const isMissing = needsReview || foodTiming === 'unspecified' || !foodTiming;
  const displayLabel =
    label ||
    (isMissing
      ? 'Food timing not specified'
      : foodTiming === 'before_food'
      ? 'Before food'
      : foodTiming === 'after_food'
      ? 'After food'
      : foodTiming === 'with_food'
      ? 'With food'
      : foodTiming === 'empty_stomach'
      ? 'Empty stomach'
      : 'No food restriction');

  return (
    <div className="space-y-1">
      <span
        className={`inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-0.5 text-[11px] font-medium ${
          isMissing
            ? 'border-warning/40 bg-warning-soft text-warning-ink'
            : 'border-accent/25 bg-paper-2 text-ink-2'
        }`}
      >
        {isMissing ? (
          <AlertTriangle className="h-3 w-3 text-warning shrink-0" />
        ) : (
          <Utensils className="h-3 w-3 text-accent shrink-0" />
        )}
        <span>{displayLabel}</span>
      </span>
      {showReminder && reminder && (
        <p className={`text-xs ${isMissing ? 'text-warning-ink' : 'text-muted'}`}>{reminder}</p>
      )}
    </div>
  );
};
