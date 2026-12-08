import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { AdministrationRecord } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { Avatar } from '../components/Avatar';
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
import { formatAdministeredAt, getLocalDateString } from '../utils/date';

type HistoryFilterKey = 'outcome' | 'staff' | 'wing' | 'medicine' | 'witness';

export const HistoryPage: React.FC = () => {
  const { showToast } = useToast();
  const [records, setRecords] = useState<AdministrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [outcome, setOutcome] = useState('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [smartFilters, setSmartFilters] = useState<SmartFilterCondition<HistoryFilterKey>[]>([]);
  const [filterLogic, setFilterLogic] = useState<FilterLogicMode>('and');

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ records: AdministrationRecord[] }>('/administrations', {
        params: { search: debouncedSearch, outcome, fromDate, toDate },
      });
      setRecords(data.records);
    } catch {
      showToast('error', 'Could not load medication history');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, outcome, fromDate, toDate, showToast]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const filterFields = useMemo<FilterFieldConfig<HistoryFilterKey>[]>(() => {
    const countMap = (getter: (r: AdministrationRecord) => string) => {
      const map = new Map<string, number>();
      for (const r of records) {
        const val = getter(r);
        if (!val) continue;
        map.set(val, (map.get(val) || 0) + 1);
      }
      return Array.from(map.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([value, count]) => ({ value, label: value, meta: `${count}` }));
    };

    const staffOptions = countMap((r) => r.administered_by_name);
    const wingOptions = countMap((r) => r.wing || 'Unassigned');
    const medicineOptions = countMap((r) => r.medicine_name);

    return [
      {
        key: 'outcome',
        label: 'Outcome',
        searchable: false,
        options: ['Administered', 'Refused', 'Withheld'].map((status) => ({
          value: status,
          label: status,
          meta: `${records.filter((r) => r.outcome === status).length}`,
        })),
      },
      {
        key: 'staff',
        label: 'Recorded by',
        options: staffOptions,
      },
      {
        key: 'wing',
        label: 'Wing',
        searchable: false,
        options: wingOptions,
      },
      {
        key: 'medicine',
        label: 'Medicine',
        options: medicineOptions,
      },
      {
        key: 'witness',
        label: 'Verification',
        searchable: false,
        options: [
          {
            value: 'witnessed',
            label: 'Witnessed',
            meta: `${records.filter((r) => Boolean(r.witness_name)).length}`,
          },
          {
            value: 'single',
            label: 'Single clinician',
            meta: `${records.filter((r) => !r.witness_name).length}`,
          },
        ],
      },
    ];
  }, [records]);

  const filteredRecords = useMemo(
    () =>
      records.filter((r) =>
        matchesSmartFilters(r, smartFilters, filterLogic, (item, field) => {
          switch (field) {
            case 'outcome':
              return item.outcome;
            case 'staff':
              return item.administered_by_name;
            case 'wing':
              return item.wing || 'Unassigned';
            case 'medicine':
              return item.medicine_name;
            case 'witness':
              return item.witness_name ? 'witnessed' : 'single';
          }
        }),
      ),
    [records, smartFilters, filterLogic],
  );

  const exportCsv = () => {
    const header = ['Resident ID', 'Resident', 'Room', 'Medicine', 'Dosage', 'Scheduled For', 'Outcome', 'Administered At', 'Staff', 'Notes'];
    const rows = filteredRecords.map((r) => [
      r.resident_code || '',
      r.resident_name || '',
      r.room_number || '',
      r.medicine_name,
      r.dosage,
      r.scheduled_for,
      r.outcome,
      formatAdministeredAt(r.administered_at),
      r.administered_by_name,
      (r.clinical_notes || '').replace(/"/g, '""'),
    ]);
    const csv = [header, ...rows].map((row) => row.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medicare-mar-history-${getLocalDateString()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: DataTableColumn<AdministrationRecord>[] = [
    {
      key: 'timestamp',
      header: 'Administered at',
      sortable: true,
      sortValue: (r) => r.administered_at,
      render: (r) => (
        <div className="text-xs text-ink">
          <span className="font-mono">{formatAdministeredAt(r.administered_at)}</span>
          <span className="block text-[11px] text-muted">
            Scheduled <span className="font-mono">{r.scheduled_for}</span>
          </span>
        </div>
      ),
    },
    {
      key: 'resident',
      header: 'Resident',
      sortable: true,
      sortValue: (r) => r.resident_name || '',
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={r.resident_name || 'Resident'} photoUrl={r.resident_photo_url} size="sm" />
          <div>
            <p className="font-medium text-ink">{r.resident_name}</p>
            <p className="text-xs text-muted">
              <span className="font-mono">{r.resident_code}</span>, Room <span className="font-mono">{r.room_number}</span>
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'medicine',
      header: 'Medicine & dose',
      sortable: true,
      sortValue: (r) => r.medicine_name,
      render: (r) => (
        <div>
          <p className="font-medium text-ink text-xs">{r.medicine_name}</p>
          <p className="text-xs text-muted">{r.dosage}</p>
        </div>
      ),
    },
    {
      key: 'outcome',
      header: 'Outcome',
      sortable: true,
      sortValue: (r) => r.outcome,
      render: (r) => <StatusBadge status={r.outcome} />,
    },
    {
      key: 'staff',
      header: 'Recorded by',
      sortable: true,
      sortValue: (r) => r.administered_by_name,
      render: (r) => (
        <div className="text-xs text-ink">
          {r.administered_by_name}
          {r.witness_name && (
            <span className="block text-[11px] text-muted">Witness: {r.witness_name}</span>
          )}
        </div>
      ),
    },
    {
      key: 'notes',
      header: 'Clinical notes',
      render: (r) => (
        <span className="text-xs text-muted max-w-[240px] block">{r.clinical_notes || 'No notes'}</span>
      ),
    },
  ];

  const controlClass =
    'min-h-[40px] rounded-input border border-rule bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-accent focus:outline-none';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-ink">Medication History</h1>
          <p className="text-sm text-muted">
            Permanent clinical administration record across all dates and shifts.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={exportCsv}
          disabled={filteredRecords.length === 0}
          className="self-start"
        >
          <Download className="h-3.5 w-3.5 text-accent" />
          <span>Export CSV</span>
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
            placeholder="Resident, medicine, or nurse (/)"
            aria-label="Search administration history"
            className="w-full min-h-[40px] rounded-input border border-rule bg-paper-2 pl-10 pr-3 py-2 text-base sm:text-xs text-ink placeholder-muted/70 focus:border-accent focus:outline-none"
          />
        </div>
        <select
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
          aria-label="Filter by outcome"
          className={controlClass}
        >
          <option value="All">All outcomes</option>
          <option value="Administered">Administered</option>
          <option value="Refused">Refused</option>
          <option value="Withheld">Withheld</option>
        </select>
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          aria-label="From date"
          className={`${controlClass} font-mono`}
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          aria-label="To date"
          className={`${controlClass} font-mono`}
        />
      </div>

      <SmartFilterBuilder
        fields={filterFields}
        filters={smartFilters}
        onFiltersChange={setSmartFilters}
        logic={filterLogic}
        onLogicChange={setFilterLogic}
        resultsCount={filteredRecords.length}
        totalCount={records.length}
        unitLabel="entries"
      />

      {loading ? (
        <TableSkeleton />
      ) : (
        <DataTable
          data={filteredRecords}
          columns={columns}
          keyExtractor={(r) => r.id}
          ariaLabel="MAR History Ledger"
          pageSize={15}
          emptyState={
            <EmptyState
              title="No administration records match these filters"
              description="Widen your date range or clear the filter criteria to inspect earlier shifts."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setOutcome('All');
                    setFromDate('');
                    setToDate('');
                    setSmartFilters([]);
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          }
          renderMobileCard={(r) => (
            <div className="space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={r.resident_name || 'Resident'} photoUrl={r.resident_photo_url} size="sm" />
                  <div className="min-w-0">
                    <p className="font-medium text-sm text-ink truncate">{r.resident_name}</p>
                    <p className="font-mono text-muted">
                      {r.resident_code}, Rm {r.room_number}
                    </p>
                  </div>
                </div>
                <StatusBadge status={r.outcome} />
              </div>

              <div className="rounded-input bg-paper-2 px-3 py-2 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-ink">{r.medicine_name}</p>
                  <p className="text-muted">{r.dosage}</p>
                </div>
                <span className="font-mono text-ink shrink-0">
                  {formatAdministeredAt(r.administered_at)}
                </span>
              </div>

              <p className="text-muted">
                {r.administered_by_name}
                {r.witness_name ? ` (Witness: ${r.witness_name})` : ''}
                {r.clinical_notes ? `: ${r.clinical_notes}` : ''}
              </p>
            </div>
          )}
        />
      )}
    </div>
  );
};
