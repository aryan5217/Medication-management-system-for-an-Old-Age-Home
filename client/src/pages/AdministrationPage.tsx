import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { ScheduleDose } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { FoodTimingBadge } from '../components/FoodTimingBadge';
import { Avatar } from '../components/Avatar';
import { DoseAdminModal } from '../components/DoseAdminModal';
import { TableSkeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { getLocalDateString } from '../utils/date';

export const AdministrationPage: React.FC = () => {
  const { showToast } = useToast();
  const [queue, setQueue] = useState<ScheduleDose[]>([]);
  const [completed, setCompleted] = useState<ScheduleDose[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDose, setSelectedDose] = useState<ScheduleDose | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const todayStr = getLocalDateString();
      const { data } = await api.get<{ schedules: ScheduleDose[] }>('/schedules', {
        params: { date: todayStr },
      });
      const open = data.schedules.filter((s) =>
        ['Overdue', 'Missed', 'Pending', 'Scheduled'].includes(s.status)
      );
      open.sort((a, b) => {
        const rank: Record<string, number> = { Overdue: 1, Missed: 1, Pending: 2, Scheduled: 3 };
        return (rank[a.status] || 4) - (rank[b.status] || 4) || a.scheduled_time.localeCompare(b.scheduled_time);
      });
      setQueue(open);
      setCompleted(
        data.schedules.filter((s) => ['Administered', 'Refused', 'Withheld'].includes(s.status))
      );
    } catch {
      showToast('error', 'Failed to load MAR queue');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const completedColumns: DataTableColumn<ScheduleDose>[] = [
    {
      key: 'resident',
      header: 'Resident',
      render: (c) => (
        <div className="flex items-center gap-2">
          <Avatar name={c.resident_name} photoUrl={c.resident_photo_url} size="xs" />
          <span className="font-medium text-ink">{c.resident_name}</span>
        </div>
      ),
    },
    {
      key: 'medicine',
      header: 'Medicine',
      render: (c) => <span className="text-ink">{c.medicine_name}</span>,
    },
    {
      key: 'scheduled',
      header: 'Scheduled',
      render: (c) => <span className="font-mono text-xs text-ink">{c.scheduled_time}</span>,
    },
    {
      key: 'outcome',
      header: 'Outcome',
      render: (c) => <StatusBadge status={c.status} />,
    },
    {
      key: 'staff',
      header: 'Recorded by',
      render: (c) => <span className="text-xs text-muted">{c.administered_by_name}</span>,
    },
    {
      key: 'notes',
      header: 'Notes',
      render: (c) => <span className="text-xs text-muted">{c.clinical_notes || 'No notes'}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display font-bold text-ink">
          Medication Administration (MAR)
        </h1>
        <p className="text-sm text-muted">
          Verify resident portrait &amp; identity, review allergies, and record actual dose outcomes in real time.
        </p>
      </div>

      {loading ? (
        <TableSkeleton />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="font-display font-bold text-ink flex items-center gap-2">
              <Clock className="h-4 w-4 text-accent" />
              <span>Actionable doses today ({queue.length})</span>
            </h2>

            {queue.length === 0 ? (
              <EmptyState
                title="All doses for today have been addressed"
                description="Every scheduled resident dose for today now carries a verified MAR entry."
                icon={<CheckCircle2 className="h-5 w-5 text-success" />}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {queue.map((dose) => {
                  const hasAllergy = dose.allergies && dose.allergies.toLowerCase() !== 'none documented';
                  return (
                    <div
                      key={dose.id}
                      className={`rounded-card border bg-surface p-5 flex flex-col justify-between gap-4 ${
                        dose.status === 'Overdue' ? 'border-error/55' : 'border-rule'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar name={dose.resident_name} photoUrl={dose.resident_photo_url} size="md" />
                            <div className="min-w-0">
                              <p className="font-display text-base font-bold text-ink truncate">
                                {dose.resident_name}
                              </p>
                              <p className="font-mono text-xs text-muted">
                                {dose.resident_code}, Rm {dose.room_number} ({dose.wing})
                              </p>
                            </div>
                          </div>
                          <StatusBadge status={dose.status} />
                        </div>

                        <div className="rounded-input bg-paper-2 border border-dashed border-rule p-3 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-ink">
                              {dose.medicine_name}
                            </span>
                            <span className="font-mono text-xs font-medium text-accent shrink-0">
                              {dose.scheduled_time}
                            </span>
                          </div>
                          <p className="text-xs text-muted">
                            {dose.dosage}, {dose.route}
                          </p>
                          <div className="pt-1">
                            <FoodTimingBadge
                              foodTiming={dose.food_timing}
                              label={dose.food_timing_label}
                              reminder={dose.food_timing_reminder}
                              needsReview={dose.needs_food_review}
                              showReminder
                            />
                          </div>
                          {dose.instructions && (
                            <p className="text-xs text-ink-2 pt-1.5 mt-1 border-t border-rule">
                              {dose.instructions}
                            </p>
                          )}
                        </div>

                        {hasAllergy && (
                          <div className="flex items-center gap-1.5 text-xs text-warning-ink bg-warning-soft border border-warning/35 rounded-input px-2.5 py-1.5">
                            <ShieldAlert className="h-3.5 w-3.5 text-warning shrink-0" />
                            <span>Allergy: {dose.allergies}</span>
                          </div>
                        )}
                      </div>

                      <Button
                        variant="primary"
                        size="md"
                        className="w-full"
                        onClick={() => setSelectedDose(dose)}
                      >
                        Verify &amp; Record
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {completed.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display font-bold text-ink">
                Verified today ({completed.length})
              </h2>
              <DataTable
                data={completed}
                columns={completedColumns}
                keyExtractor={(c) => c.id}
                ariaLabel="Verified doses today"
                renderMobileCard={(c) => (
                  <div className="space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar name={c.resident_name} photoUrl={c.resident_photo_url} size="xs" />
                        <span className="font-medium text-sm text-ink truncate">{c.resident_name}</span>
                      </div>
                      <StatusBadge status={c.status} />
                    </div>
                    <div className="flex items-center justify-between text-ink-2">
                      <span>{c.medicine_name}</span>
                      <span className="font-mono">{c.scheduled_time}</span>
                    </div>
                    <p className="text-muted">
                      {c.administered_by_name} {c.clinical_notes ? `· ${c.clinical_notes}` : ''}
                    </p>
                  </div>
                )}
              />
            </section>
          )}
        </>
      )}

      <DoseAdminModal dose={selectedDose} onClose={() => setSelectedDose(null)} onRecorded={loadQueue} />
    </div>
  );
};
