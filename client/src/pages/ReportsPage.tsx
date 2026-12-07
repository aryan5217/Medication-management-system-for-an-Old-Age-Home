import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DashboardSkeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';

interface ResidentReportRow {
  id: number;
  resident_code: string;
  full_name: string;
  wing: string;
  room_number: string;
  total_doses: number;
  administered: number;
  overdue: number;
  exceptions: number;
}

interface ReportsData {
  rangeDays: number;
  startDate: string;
  endDate: string;
  kpis: {
    total: number;
    administered: number;
    overdue: number;
    refused: number;
    withheld: number;
    adherenceRate: number;
  };
  dailySeries: Array<{
    label: string;
    scheduled_date: string;
    administered: number;
    overdue: number;
    refused: number;
    withheld: number;
  }>;
  statusTotals: Array<{ status: string; count: number }>;
  residentSummary: ResidentReportRow[];
  inventoryHealth: Array<{
    category: string;
    sku_count: number;
    total_units: number;
    low_stock_count: number;
  }>;
}

const statusToneMap: Record<string, string> = {
  Administered: 'bg-accent',
  Scheduled: 'bg-ink-2',
  Pending: 'bg-muted',
  Overdue: 'bg-error',
  Refused: 'bg-error/75',
  Withheld: 'bg-warning',
};

export const ReportsPage: React.FC = () => {
  const { showToast } = useToast();
  const [days, setDays] = useState(7);
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<ReportsData>('/reports', { params: { days } });
      setData(res.data);
    } catch {
      showToast('error', 'Failed to load analytics report');
    } finally {
      setLoading(false);
    }
  }, [days, showToast]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const exportSummaryCsv = () => {
    if (!data) return;
    const header = ['Resident Code', 'Resident', 'Wing', 'Room', 'Total Doses', 'Administered', 'Overdue', 'Exceptions'];
    const rows = data.residentSummary.map((r) => [
      r.resident_code,
      `"${r.full_name.replace(/"/g, '""')}"`,
      r.wing,
      r.room_number,
      r.total_doses,
      r.administered,
      r.overdue,
      r.exceptions,
    ]);
    const csv = [header, ...rows].map((row) => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medicare-adherence-report-${data.startDate}-to-${data.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading || !data) return <DashboardSkeleton />;

  const totalStatusCount = Math.max(
    1,
    data.statusTotals.reduce((sum, s) => sum + s.count, 0)
  );

  const summaryColumns: DataTableColumn<ResidentReportRow>[] = [
    {
      key: 'resident',
      header: 'Resident',
      render: (r) => (
        <div>
          <p className="font-medium text-ink">{r.full_name}</p>
          <p className="font-mono text-xs text-muted">{r.resident_code}</p>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Wing / Room',
      render: (r) => <span className="text-xs text-ink-2">{r.wing} • Rm {r.room_number}</span>,
    },
    {
      key: 'total',
      header: 'Scheduled doses',
      align: 'right',
      render: (r) => <span className="font-mono text-xs text-ink tabular-nums">{r.total_doses}</span>,
    },
    {
      key: 'administered',
      header: 'Administered',
      align: 'right',
      render: (r) => <span className="font-mono text-xs font-medium text-accent tabular-nums">{r.administered}</span>,
    },
    {
      key: 'overdue',
      header: 'Overdue',
      align: 'right',
      render: (r) => <span className="font-mono text-xs text-error tabular-nums">{r.overdue}</span>,
    },
    {
      key: 'exceptions',
      header: 'Refused / Withheld',
      align: 'right',
      render: (r) => <span className="font-mono text-xs text-warning-ink tabular-nums">{r.exceptions}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-ink">Reports &amp; Analytics</h1>
          <p className="text-sm text-muted">
            Verified administration adherence, exception tracking, and dispensary metrics ({data.startDate} to {data.endDate}).
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            aria-label="Report date range"
            className="min-h-[36px] rounded-input border border-rule bg-surface px-3.5 py-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
          >
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
          </select>
          <Button variant="primary" size="sm" onClick={exportSummaryCsv}>
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-card border border-rule bg-surface p-5">
          <p className="text-xs text-muted">Observed adherence rate</p>
          <p className="font-display text-3xl font-semibold text-accent mt-2 tabular-nums">{data.kpis.adherenceRate}%</p>
          <p className="text-xs text-muted mt-1">Administered vs resolved/overdue</p>
        </div>
        <div className="rounded-card border border-rule bg-surface p-5">
          <p className="text-xs text-muted">Doses administered</p>
          <p className="font-display text-3xl font-semibold text-ink mt-2 tabular-nums">{data.kpis.administered}</p>
          <p className="text-xs text-muted mt-1">Out of {data.kpis.total} scheduled</p>
        </div>
        <div className="rounded-card border border-rule bg-surface p-5">
          <p className="text-xs text-muted">Overdue events</p>
          <p className="font-display text-3xl font-semibold text-error mt-2 tabular-nums">{data.kpis.overdue}</p>
          <p className="text-xs text-muted mt-1">Missed past grace window</p>
        </div>
        <div className="rounded-card border border-rule bg-surface p-5">
          <p className="text-xs text-muted">Refused / Withheld</p>
          <p className="font-display text-3xl font-semibold text-warning-ink mt-2 tabular-nums">
            {data.kpis.refused + data.kpis.withheld}
          </p>
          <p className="text-xs text-muted mt-1">
            {data.kpis.refused} refused, {data.kpis.withheld} withheld
          </p>
        </div>
      </div>

      {/* Primary Chart + Ranked Status Breakdown (data-viz.md: no pie charts) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-card border border-rule bg-surface p-5">
          <h2 className="font-display font-bold text-ink mb-4">Daily dose outcomes</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.dailySeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="var(--color-rule)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: 'var(--color-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--color-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-rule)',
                    color: 'var(--color-ink)',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="administered" name="Administered" fill="var(--color-accent)" radius={[2, 2, 0, 0]} maxBarSize={20} />
                <Bar dataKey="overdue" name="Overdue" fill="var(--color-error)" radius={[2, 2, 0, 0]} maxBarSize={20} />
                <Bar dataKey="refused" name="Refused" fill="var(--color-error-ink)" radius={[2, 2, 0, 0]} maxBarSize={20} />
                <Bar dataKey="withheld" name="Withheld" fill="var(--color-warning)" radius={[2, 2, 0, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-card border border-rule bg-surface p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-ink">Status distribution</h2>
            <p className="text-xs text-muted">Share of scheduled slots across this window</p>
          </div>

          <div className="space-y-3 my-auto">
            {data.statusTotals.map((s) => {
              const pct = Math.round((s.count / totalStatusCount) * 100);
              const barColor = statusToneMap[s.status] || 'bg-muted';
              return (
                <div key={s.status} className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-ink">{s.status}</span>
                    <span className="font-mono text-muted tabular-nums">
                      {s.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-pill bg-paper-2 overflow-hidden">
                    <div
                      className={`h-full rounded-pill ${barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Resident Adherence Summary */}
      <section className="space-y-3">
        <h2 className="font-display font-bold text-ink">Resident medication summary</h2>
        <DataTable
          data={data.residentSummary}
          columns={summaryColumns}
          keyExtractor={(r) => r.id}
          ariaLabel="Resident Medication Summary"
          renderMobileCard={(r) => (
            <div className="space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium text-sm text-ink">{r.full_name}</p>
                  <p className="font-mono text-muted">{r.resident_code}, {r.wing} Rm {r.room_number}</p>
                </div>
                <span className="font-mono font-medium text-accent tabular-nums">{r.administered}/{r.total_doses}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-input bg-paper-2 px-3 py-2 text-center font-mono tabular-nums">
                <div>
                  <span className="block text-xs text-muted">Admin</span>
                  <span className="font-medium text-accent">{r.administered}</span>
                </div>
                <div>
                  <span className="block text-xs text-muted">Overdue</span>
                  <span className="font-medium text-error">{r.overdue}</span>
                </div>
                <div>
                  <span className="block text-xs text-muted">Exceptions</span>
                  <span className="font-medium text-warning-ink">{r.exceptions}</span>
                </div>
              </div>
            </div>
          )}
        />
      </section>
    </div>
  );
};
