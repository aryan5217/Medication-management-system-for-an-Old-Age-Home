import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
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
import {
  FilterFieldConfig,
  FilterLogicMode,
  SmartFilterBuilder,
  SmartFilterCondition,
  matchesSmartFilters,
} from '../components/ui/SmartFilterBuilder';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { getLocalDateString } from '../utils/date';

type ScheduleFilterKey = 'status' | 'window' | 'wing' | 'allergy';

function getTimeWindow(scheduledTime: string): 'Morning' | 'Afternoon' | 'Evening' | 'Night' {
  const hour = Number.parseInt(scheduledTime.split(':')[0] || '0', 10);
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Afternoon';
  if (hour >= 17 && hour < 21) return 'Evening';
  return 'Night';
}

function hasDocumentedAllergy(allergies: string): boolean {
  const trimmed = (allergies || '').trim().toLowerCase();
  return Boolean(trimmed && trimmed !== 'none' && trimmed !== 'none reported' && trimmed !== 'nkda');
}

export const SchedulePage: React.FC = () => {
  const { showToast } = useToast();
  const [date, setDate] = useState(() => getLocalDateString());
  const [windowFilter, setWindowFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [schedules, setSchedules] = useState<ScheduleDose[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [selectedDose, setSelectedDose] = useState<ScheduleDose | null>(null);
  const [smartFilters, setSmartFilters] = useState<SmartFilterCondition<ScheduleFilterKey>[]>([]);
  const [filterLogic, setFilterLogic] = useState<FilterLogicMode>('and');

  const loadSchedules = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ schedules: ScheduleDose[] }>('/schedules', {
        params: { date, window: windowFilter, status: statusFilter, search: debouncedSearch },
      });
      setSchedules(data.schedules);
    } catch {
      showToast('error', 'Unable to load medication schedule');
    } finally {
      setLoading(false);
    }
  }, [date, windowFilter, statusFilter, debouncedSearch, showToast]);

  useEffect(() => {
    loadSchedules();
  }, [loadSchedules]);

  const filterFields = useMemo<FilterFieldConfig<ScheduleFilterKey>[]>(() => {
    const wings = Array.from(new Set(schedules.map((s) => s.wing).filter(Boolean))).sort();
    return [
      {
        key: 'status',
        label: 'Status',
        searchable: false,
        options: ['Overdue', 'Missed', 'Pending', 'Scheduled', 'Administered', 'Refused', 'Withheld', 'Cancelled'].map((status) => ({
          value: status,
          label: status,
          meta: `${schedules.filter((s) => s.status === status).length}`,
        })),
      },
      {
        key: 'window',
        label: 'Time window',
        searchable: false,
        options: (['Morning', 'Afternoon', 'Evening', 'Night'] as const).map((win) => ({
          value: win,
          label: win,
          meta: `${schedules.filter((s) => getTimeWindow(s.scheduled_time) === win).length}`,
        })),
      },
      {
        key: 'wing',
        label: 'Wing',
        searchable: false,
        options: wings.map((wing) => ({
          value: wing,
          label: wing,
          meta: `${schedules.filter((s) => s.wing === wing).length}`,
        })),
      },
      {
        key: 'allergy',
        label: 'Allergy alert',
        searchable: false,
        options: [
          {
            value: 'documented',
            label: 'Documented allergy',
            meta: `${schedules.filter((s) => hasDocumentedAllergy(s.allergies)).length}`,
          },
          {
            value: 'none',
            label: 'None documented',
            meta: `${schedules.filter((s) => !hasDocumentedAllergy(s.allergies)).length}`,
          },
        ],
      },
    ];
  }, [schedules]);

  const filteredSchedules = useMemo(
    () =>
      schedules.filter((s) =>
        matchesSmartFilters(s, smartFilters, filterLogic, (item, field) => {
          switch (field) {
            case 'status':
              return item.status;
            case 'window':
              return getTimeWindow(item.scheduled_time);
            case 'wing':
              return item.wing;
            case 'allergy':
              return hasDocumentedAllergy(item.allergies) ? 'documented' : 'none';
          }
        }),
      ),
    [schedules, smartFilters, filterLogic],
  );

  const handleSync = async () => {
    setSyncing(true);
    try {
      await api.post('/schedules/sync', { date });
      showToast('success', 'Schedule synchronized', `Active orders synced for ${date}`);
      loadSchedules();
    } catch {
      showToast('error', 'Failed to synchronize schedule');
    } finally {
      setSyncing(false);
    }
  };

  const columns: DataTableColumn<ScheduleDose>[] = [
    {
      key: 'time',
      header: 'Time',
      sortable: true,
      sortValue: (s) => s.scheduled_time,
      render: (s) => <span className="font-mono text-xs font-medium text-ink">{s.scheduled_time}</span>,
    },
    {
      key: 'resident',
      header: 'Resident',
      sortable: true,
      sortValue: (s) => s.resident_name,
      render: (s) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={s.resident_name} photoUrl={s.resident_photo_url} size="sm" />
          <div>
            <p className="font-medium text-ink">{s.resident_name}</p>
            <p className="font-mono text-xs text-muted">{s.resident_code}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'room',
      header: 'Room / Wing',
      sortable: true,
      sortValue: (s) => `${s.wing}-${s.room_number}`,
      render: (s) => (
        <div className="text-xs">
          <span className="font-mono text-ink">{s.room_number}</span>
          <span className="block text-muted">{s.wing}</span>
        </div>
      ),
    },
    {
      key: 'medicine',
      header: 'Medicine & dose',
      sortable: true,
      sortValue: (s) => s.medicine_name,
      render: (s) => (
        <div>
          <p className="font-medium text-ink">{s.medicine_name}</p>
          <p className="text-xs text-muted">{s.dosage}</p>
        </div>
      ),
    },
    {
      key: 'instructions',
      header: 'Food timing & instructions',
      render: (s) => (
        <div className="space-y-1 max-w-[260px]">
          <FoodTimingBadge
            foodTiming={s.food_timing}
            label={s.food_timing_label}
            reminder={s.food_timing_reminder}
            needsReview={s.needs_food_review}
            showReminder
          />
          {s.instructions && (
            <span className="text-xs text-muted block truncate" title={s.instructions}>
              {s.instructions}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (s) => s.status,
      render: (s) => <StatusBadge status={s.status} />,
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (s) => {
        const canRecord = s.status === 'Scheduled' || s.status === 'Pending' || s.status === 'Overdue' || s.status === 'Missed';
        return canRecord ? (
          <Button variant="primary" size="sm" onClick={() => setSelectedDose(s)}>
            Record dose
          </Button>
        ) : (
          <span className="text-xs text-muted">
            {s.administered_by_name ? `Verified by ${s.administered_by_name}` : 'Completed'}
          </span>
        );
      },
    },
  ];

  const controlClass =
    'min-h-[40px] rounded-input border border-rule bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-accent focus:outline-none';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-ink">Medication Schedule</h1>
          <p className="text-sm text-muted">
            Daily time-windowed round schedule with real-time overdue monitoring.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={handleSync} loading={syncing} className="self-start">
          {!syncing && <RefreshCw className="h-3.5 w-3.5 text-accent" />}
          <span>Sync active orders</span>
        </Button>
      </div>

      <div className="rounded-card border border-rule bg-surface p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            data-search-input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Resident, room, or medicine (/)"
            aria-label="Search schedule"
            className="w-full min-h-[40px] rounded-input border border-rule bg-paper-2 pl-10 pr-3 py-2 text-sm sm:text-xs text-ink placeholder-muted/70 focus:border-accent focus:outline-none"
          />
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Schedule date"
          className={`${controlClass} font-mono`}
        />
        <select
          value={windowFilter}
          onChange={(e) => setWindowFilter(e.target.value)}
          aria-label="Filter by time window"
          className={controlClass}
        >
          <option value="All">All time windows</option>
          <option value="Morning">Morning (05:00 to 11:59)</option>
          <option value="Afternoon">Afternoon (12:00 to 16:59)</option>
          <option value="Evening">Evening (17:00 to 20:59)</option>
          <option value="Night">Night (21:00 to 04:59)</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className={controlClass}
        >
          <option value="All">All statuses</option>
          <option value="Overdue">Overdue</option>
          <option value="Missed">Missed</option>
          <option value="Pending">Pending (due soon)</option>
          <option value="Scheduled">Scheduled</option>
          <option value="Administered">Administered</option>
          <option value="Refused">Refused</option>
          <option value="Withheld">Withheld</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      <SmartFilterBuilder
        fields={filterFields}
        filters={smartFilters}
        onFiltersChange={setSmartFilters}
        logic={filterLogic}
        onLogicChange={setFilterLogic}
        resultsCount={filteredSchedules.length}
        totalCount={schedules.length}
        unitLabel="doses"
      />

      {loading ? (
        <TableSkeleton />
      ) : (
        <DataTable
          data={filteredSchedules}
          columns={columns}
          keyExtractor={(s) => s.id}
          ariaLabel="Daily Medication Schedule"
          emptyState={
            <EmptyState
              title="No doses match these schedule filters"
              description="Try clearing the time window or status filter, or sync active prescriptions for this date."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setWindowFilter('All');
                    setStatusFilter('All');
                    setSearch('');
                    setSmartFilters([]);
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          }
          renderMobileCard={(s) => {
            const canRecord = s.status === 'Scheduled' || s.status === 'Pending' || s.status === 'Overdue' || s.status === 'Missed';
            return (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={s.resident_name} photoUrl={s.resident_photo_url} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">{s.resident_name}</p>
                      <p className="font-mono text-xs text-muted">
                        Rm {s.room_number} ({s.wing})
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
                <div className="space-y-1.5 text-xs rounded-input bg-paper-2 px-3 py-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-ink">{s.medicine_name}</p>
                      <p className="text-muted">{s.dosage}</p>
                    </div>
                    <span className="font-mono font-medium text-ink tabular-nums">
                      {s.scheduled_time}
                    </span>
                  </div>
                  <FoodTimingBadge
                    foodTiming={s.food_timing}
                    label={s.food_timing_label}
                    reminder={s.food_timing_reminder}
                    needsReview={s.needs_food_review}
                    showReminder
                  />
                </div>
                {canRecord ? (
                  <Button variant="primary" size="sm" className="w-full" onClick={() => setSelectedDose(s)}>
                    Verify &amp; Record Dose
                  </Button>
                ) : (
                  <p className="text-xs text-muted">
                    {s.administered_by_name ? `Verified by ${s.administered_by_name}` : 'Completed'}
                  </p>
                )}
              </div>
            );
          }}
        />
      )}

      <DoseAdminModal dose={selectedDose} onClose={() => setSelectedDose(null)} onRecorded={loadSchedules} />
    </div>
  );
};
