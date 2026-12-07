import React from 'react';

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6" aria-busy="true" aria-label="Loading medication workspace">
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="h-28 rounded-card bg-surface border border-rule p-5 space-y-3">
          <div className="h-3 w-24 rounded bg-paper-3" />
          <div className="h-7 w-14 rounded bg-paper-2" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      <div className="xl:col-span-8 h-96 rounded-card bg-surface border border-rule" />
      <div className="xl:col-span-4 h-96 rounded-card bg-surface border border-rule" />
    </div>
  </div>
);

export const TableSkeleton: React.FC<{ rows?: number }> = ({ rows = 6 }) => (
  <div
    className="rounded-card bg-surface border border-rule p-5 space-y-3"
    aria-busy="true"
    aria-label="Loading records"
  >
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-11 w-full rounded-input bg-paper-2" />
    ))}
  </div>
);
