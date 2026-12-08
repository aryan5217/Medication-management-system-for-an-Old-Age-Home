import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Printer,
  Stethoscope,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DoctorWeeklyReport } from '../types';
import { DashboardSkeleton } from '../components/Skeleton';
import { HairlineAdherenceBars } from '../components/HairlineAdherenceBars';
import { Button } from '../components/ui/Button';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { formatAdministeredAt, getLocalDateString } from '../utils/date';

interface PermittedResident {
  id: number;
  resident_code: string;
  full_name: string;
  wing: string;
  room_number: string;
  status: string;
  primary_physician: string;
}

function addDaysStr(dateStr: string, offset: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + offset);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export const DoctorReportsPage: React.FC = () => {
  const { showToast } = useToast();
  const todayStr = getLocalDateString();

  const [residents, setResidents] = useState<PermittedResident[]>([]);
  const [residentId, setResidentId] = useState<number | null>(null);
  const [startDate, setStartDate] = useState(() => addDaysStr(todayStr, -6));
  const [endDate, setEndDate] = useState(() => todayStr);
  const [report, setReport] = useState<DoctorWeeklyReport | null>(null);
  const [loadingResidents, setLoadingResidents] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);

  const loadResidents = useCallback(async () => {
    setLoadingResidents(true);
    try {
      const res = await api.get<{ residents: PermittedResident[] }>('/doctor-reports/residents');
      setResidents(res.data.residents);
      if (res.data.residents.length > 0) {
        setResidentId((prev) => prev ?? res.data.residents[0].id);
      }
    } catch {
      showToast('error', 'Could not load permitted residents');
    } finally {
      setLoadingResidents(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadResidents();
  }, [loadResidents]);

  const loadReport = useCallback(async () => {
    if (!residentId) return;
    setLoadingReport(true);
    try {
      const res = await api.get<DoctorWeeklyReport>('/doctor-reports/weekly', {
        params: { residentId, startDate, endDate },
      });
      setReport(res.data);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Could not load weekly adherence report';
      showToast('error', msg);
    } finally {
      setLoadingReport(false);
    }
  }, [residentId, startDate, endDate, showToast]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const exportCsv = () => {
    if (!report) return;
    const header = [
      'Rx Code',
      'Medicine',
      'Dosage',
      'Food Timing',
      'Eligible',
      'Administered',
      'Missed',
      'Pending',
      'Held/Withheld',
      'Refused',
      'Cancelled',
      'Adherence %',
    ];
    const rows = report.medicationBreakdown.map((m) => [
      m.rx_code,
      `"${m.medicine_name.replace(/"/g, '""')}"`,
      `"${m.dosage.replace(/"/g, '""')}"`,
      `"${m.food_timing_label}"`,
      m.eligible,
      m.administered,
      m.missed,
      m.pending,
      m.withheld,
      m.refused,
      m.cancelled,
      m.adherencePct !== null ? `${m.adherencePct}%` : 'N/A',
    ]);
    const csv = [header, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `doctor-weekly-report-${report.resident.resident_code}-${report.period.startDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loadingResidents) return <DashboardSkeleton />;

  if (residents.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display font-bold text-ink">Doctor Weekly Adherence Reports</h1>
          <p className="text-sm text-muted">
            Access is scoped to residents assigned to your physician profile.
          </p>
        </div>
        <EmptyState
          title="No assigned residents found"
          description="No resident records match your primary physician assignment yet."
          icon={<Stethoscope className="h-5 w-5 text-accent" />}
        />
      </div>
    );
  }

  const medColumns: DataTableColumn<DoctorWeeklyReport['medicationBreakdown'][number]>[] = [
    {
      key: 'rx',
      header: 'Medication',
      render: (m) => (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-ink">{m.medicine_name}</span>
            {m.recurringMissed && (
              <span className="inline-flex items-center gap-1 rounded-pill bg-error-soft px-2 py-0.5 text-[11px] font-medium text-error-ink">
                <AlertTriangle className="h-3 w-3" />
                Recurring missed ({m.missed}x)
              </span>
            )}
          </div>
          <p className="font-mono text-xs text-muted">
            {m.rx_code} · {m.dosage} · {m.food_timing_label}
          </p>
        </div>
      ),
    },
    {
      key: 'eligible',
      header: 'Eligible',
      align: 'right',
      render: (m) => <span className="font-mono text-xs text-ink tabular-nums">{m.eligible}</span>,
    },
    {
      key: 'administered',
      header: 'Administered',
      align: 'right',
      render: (m) => <span className="font-mono text-xs text-accent font-medium tabular-nums">{m.administered}</span>,
    },
    {
      key: 'missed',
      header: 'Missed',
      align: 'right',
      render: (m) => (
        <span className={`font-mono text-xs tabular-nums ${m.missed > 0 ? 'text-error font-medium' : 'text-muted'}`}>
          {m.missed}
        </span>
      ),
    },
    {
      key: 'other',
      header: 'Pending / Held / Canc.',
      align: 'right',
      render: (m) => (
        <span className="font-mono text-xs text-muted tabular-nums">
          {m.pending} / {m.withheld} / {m.cancelled}
        </span>
      ),
    },
    {
      key: 'pct',
      header: 'Adherence',
      align: 'right',
      render: (m) => (
        <span className="font-mono text-xs font-semibold text-ink tabular-nums">
          {m.adherencePct !== null ? `${m.adherencePct}%` : 'N/A'}
        </span>
      ),
    },
  ];

  const missedColumns: DataTableColumn<DoctorWeeklyReport['missedHistory'][number]>[] = [
    {
      key: 'when',
      header: 'Scheduled slot',
      render: (m) => (
        <span className="font-mono text-xs text-ink">
          {m.scheduled_date} {m.scheduled_time}
        </span>
      ),
    },
    {
      key: 'med',
      header: 'Medication',
      render: (m) => (
        <div>
          <p className="font-medium text-ink text-xs">{m.medicine_name}</p>
          <p className="text-[11px] text-muted">{m.dosage} · {m.food_timing_label}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (m) => (
        <span className="inline-flex rounded-pill bg-error-soft px-2 py-0.5 text-[11px] font-medium text-error-ink">
          {m.status}
        </span>
      ),
    },
    {
      key: 'notes',
      header: 'Context',
      render: (m) => <span className="text-xs text-muted">{m.notes}</span>,
    },
  ];

  const adminColumns: DataTableColumn<DoctorWeeklyReport['administeredHistory'][number]>[] = [
    {
      key: 'when',
      header: 'Administered at',
      render: (a) => <span className="font-mono text-xs text-ink">{formatAdministeredAt(a.administered_at)}</span>,
    },
    {
      key: 'med',
      header: 'Medication',
      render: (a) => (
        <div>
          <p className="font-medium text-ink text-xs">{a.medicine_name}</p>
          <p className="text-[11px] text-muted">Scheduled {a.scheduled_date} {a.scheduled_time}</p>
        </div>
      ),
    },
    {
      key: 'by',
      header: 'Staff',
      render: (a) => <span className="text-xs text-ink-2">{a.administered_by_name}</span>,
    },
    {
      key: 'notes',
      header: 'Clinical notes',
      render: (a) => <span className="text-xs text-muted">{a.clinical_notes || 'No notes'}</span>,
    },
  ];

  const exceptionColumns: DataTableColumn<NonNullable<DoctorWeeklyReport['exceptionHistory']>[number]>[] = [
    {
      key: 'when',
      header: 'Recorded at',
      render: (ex) => <span className="font-mono text-xs text-ink">{formatAdministeredAt(ex.administered_at)}</span>,
    },
    {
      key: 'med',
      header: 'Medication',
      render: (ex) => (
        <div>
          <p className="font-medium text-ink text-xs">{ex.medicine_name}</p>
          <p className="text-[11px] text-muted">Scheduled {ex.scheduled_date} {ex.scheduled_time}</p>
        </div>
      ),
    },
    {
      key: 'outcome',
      header: 'Outcome',
      render: (ex) => (
        <span
          className={`inline-flex rounded-pill px-2 py-0.5 text-[11px] font-medium ${
            ex.outcome === 'Refused' ? 'bg-error-soft text-error-ink' : 'bg-warning-soft text-warning-ink'
          }`}
        >
          {ex.outcome}
        </span>
      ),
    },
    {
      key: 'notes',
      header: 'Clinical reason & staff',
      render: (ex) => (
        <div className="text-xs">
          <p className="text-ink">{ex.clinical_notes}</p>
          <p className="text-[11px] text-muted">{ex.administered_by_name}</p>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-ink">Doctor Weekly Adherence Report</h1>
          <p className="text-sm text-muted">
            Verified resident medication adherence calculated from eligible scheduled doses and unique MAR records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 no-print">
          <select
            value={residentId ?? ''}
            onChange={(e) => setResidentId(Number(e.target.value))}
            aria-label="Select resident for adherence report"
            className="min-h-[38px] rounded-input border border-rule bg-surface px-3 py-2 text-xs font-medium text-ink"
          >
            {residents.map((r) => (
              <option key={r.id} value={r.id}>
                {r.full_name} ({r.resident_code})
              </option>
            ))}
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Report start date"
            className="min-h-[38px] rounded-input border border-rule bg-surface px-2.5 py-1.5 font-mono text-xs text-ink"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="Report end date"
            className="min-h-[38px] rounded-input border border-rule bg-surface px-2.5 py-1.5 font-mono text-xs text-ink"
          />
          <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!report}>
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </Button>
          <Button variant="primary" size="sm" onClick={() => window.print()} disabled={!report}>
            <Printer className="h-3.5 w-3.5" />
            <span>Print / PDF</span>
          </Button>
        </div>
      </div>

      {loadingReport || !report ? (
        <DashboardSkeleton />
      ) : (
        <>
          {/* Resident Clinical Banner & Formula */}
          <div className="rounded-card border border-rule bg-surface p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-ink">
                  {report.resident.full_name}
                </h2>
                <span className="font-mono text-xs text-accent bg-success-soft px-2 py-0.5 rounded-pill">
                  {report.resident.resident_code}
                </span>
                <span className="text-xs text-muted">
                  {report.resident.wing} · Rm {report.resident.room_number}
                </span>
              </div>
              <p className="text-xs text-muted">
                Reporting window: <strong className="font-mono text-ink">{report.period.startDate}</strong> to{' '}
                <strong className="font-mono text-ink">{report.period.endDate}</strong> · Attending:{' '}
                {report.resident.primary_physician}
              </p>
              <p className="text-[11px] text-muted">{report.summary.eligibilityNote}</p>
            </div>

            <div className="rounded-input border border-rule bg-paper-2 px-4 py-3 shrink-0 text-right">
              <p className="text-[11px] text-muted">Weekly adherence</p>
              <p className="font-display text-3xl font-bold text-accent tabular-nums">
                {report.summary.adherencePercentage !== null ? `${report.summary.adherencePercentage}%` : 'N/A'}
              </p>
              {report.summary.adherenceDelta !== null ? (
                <p className="inline-flex items-center gap-1 font-mono text-[11px] text-ink mt-0.5">
                  {report.summary.adherenceDelta >= 0 ? (
                    <TrendingUp className="h-3.5 w-3.5 text-accent" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5 text-error" />
                  )}
                  <span>
                    {report.summary.adherenceDelta >= 0 ? '+' : ''}
                    {report.summary.adherenceDelta}% vs prev week ({report.summary.previousWeekAdherencePercentage}%)
                  </span>
                </p>
              ) : (
                <p className="font-mono text-[11px] text-muted mt-0.5">No prior-week baseline</p>
              )}
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
            <div className="rounded-card border border-rule bg-surface p-4">
              <p className="text-xs text-muted">Eligible scheduled</p>
              <p className="font-display text-2xl font-semibold text-ink mt-1 tabular-nums">
                {report.summary.totalEligibleScheduledDoses}
              </p>
            </div>
            <div className="rounded-card border border-rule bg-surface p-4">
              <p className="text-xs text-muted">Administered</p>
              <p className="font-display text-2xl font-semibold text-accent mt-1 tabular-nums">
                {report.summary.administeredDoses}
              </p>
            </div>
            <div className="rounded-card border border-rule bg-surface p-4">
              <p className="text-xs text-muted">Missed / overdue</p>
              <p className="font-display text-2xl font-semibold text-error mt-1 tabular-nums">
                {report.summary.missedDoses}
              </p>
            </div>
            <div className="rounded-card border border-rule bg-surface p-4">
              <p className="text-xs text-muted">Pending / future</p>
              <p className="font-display text-2xl font-semibold text-ink mt-1 tabular-nums">
                {report.summary.pendingDoses}
              </p>
            </div>
            <div className="rounded-card border border-rule bg-surface p-4">
              <p className="text-xs text-muted">Held / Refused / Canc.</p>
              <p className="font-display text-2xl font-semibold text-warning-ink mt-1 tabular-nums">
                {report.summary.withheldDoses} / {report.summary.refusedDoses} / {report.summary.cancelledDoses}
              </p>
            </div>
          </div>

          {/* Charts 1 & 2: Hairline Weekly Adherence Figure + Administered vs Missed */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 rounded-card border border-rule bg-surface p-5 space-y-3">
              <div>
                <h2 className="font-display font-bold text-ink">1. Weekly adherence ledger (Hairline)</h2>
                <p className="text-xs text-muted">
                  Real daily adherence heights; dashed creases mark days with missed doses.
                </p>
              </div>
              <HairlineAdherenceBars
                days={report.dailySeries}
                residentName={report.resident.full_name}
              />
            </div>

            <div className="lg:col-span-7 rounded-card border border-rule bg-surface p-5 space-y-3">
              <div>
                <h2 className="font-display font-bold text-ink">2. Administered vs missed doses</h2>
                <p className="text-xs text-muted">Daily outcome counts across {report.period.startDate} to {report.period.endDate}.</p>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.dailySeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="var(--color-rule)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: 'var(--color-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: 'var(--color-muted)', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-rule)',
                        color: 'var(--color-ink)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="administered" name="Administered" fill="var(--color-accent)" radius={[3, 3, 0, 0]} maxBarSize={22} />
                    <Bar dataKey="missed" name="Missed" fill="var(--color-error)" radius={[3, 3, 0, 0]} maxBarSize={22} />
                    <Bar dataKey="withheld" name="Held/Withheld" fill="var(--color-warning)" radius={[3, 3, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Charts 3 & 4: Daily Adherence Trend + Medication-wise Adherence */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-card border border-rule bg-surface p-5 space-y-3">
              <h2 className="font-display font-bold text-ink">3. Daily adherence percentage trend</h2>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={report.dailySeries.filter((d) => d.adherencePct !== null)}
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid stroke="var(--color-rule)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: 'var(--color-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fill: 'var(--color-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-rule)',
                        color: 'var(--color-ink)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="adherencePct"
                      name="Adherence %"
                      stroke="var(--color-accent)"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: 'var(--color-accent)' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-card border border-rule bg-surface p-5 space-y-3">
              <h2 className="font-display font-bold text-ink">4. Medication-wise adherence (%)</h2>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={report.medicationBreakdown.filter((m) => m.adherencePct !== null)}
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid stroke="var(--color-rule)" vertical={false} />
                    <XAxis dataKey="medicine_name" tick={{ fill: 'var(--color-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fill: 'var(--color-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-rule)',
                        color: 'var(--color-ink)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="adherencePct" name="Adherence %" fill="var(--color-accent)" radius={[3, 3, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Medication Breakdown Table */}
          <section className="space-y-3">
            <h2 className="font-display font-bold text-ink">Medication-wise performance &amp; recurring missed flags</h2>
            <DataTable
              data={report.medicationBreakdown}
              columns={medColumns}
              keyExtractor={(m) => m.prescription_id}
              ariaLabel="Medication-wise adherence breakdown"
              renderMobileCard={(m) => (
                <div className="space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-ink">{m.medicine_name}</p>
                      <p className="font-mono text-muted">{m.rx_code} · {m.dosage}</p>
                    </div>
                    <span className="font-mono font-semibold text-ink">
                      {m.adherencePct !== null ? `${m.adherencePct}%` : 'N/A'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 text-muted font-mono">
                    <span>Eligible: {m.eligible}</span>
                    <span className="text-accent">Given: {m.administered}</span>
                    <span className={m.missed > 0 ? 'text-error' : ''}>Missed: {m.missed}</span>
                  </div>
                </div>
              )}
            />
          </section>

          {/* Missed & Administered Histories */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="space-y-3">
              <h2 className="font-display font-bold text-ink flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-error" />
                <span>Missed-dose history ({report.missedHistory.length})</span>
              </h2>
              {report.missedHistory.length === 0 ? (
                <EmptyState
                  title="No missed doses in this period"
                  description="All eligible doses within this reporting window were completed."
                  icon={<CheckCircle2 className="h-5 w-5 text-accent" />}
                />
              ) : (
                <DataTable
                  data={report.missedHistory}
                  columns={missedColumns}
                  keyExtractor={(m) => m.schedule_id}
                  ariaLabel="Missed dose history"
                  renderMobileCard={(m) => (
                    <div className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-medium text-ink">{m.medicine_name}</span>
                        <span className="font-mono text-error">{m.status}</span>
                      </div>
                      <p className="font-mono text-muted">{m.scheduled_date} {m.scheduled_time}</p>
                      <p className="text-muted">{m.notes}</p>
                    </div>
                  )}
                />
              )}
            </section>

            <section className="space-y-3">
              <h2 className="font-display font-bold text-ink flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-accent" />
                <span>Administered MAR log ({report.administeredHistory.length})</span>
              </h2>
              <DataTable
                data={report.administeredHistory}
                columns={adminColumns}
                keyExtractor={(a) => a.schedule_id}
                ariaLabel="Administered dose history"
                renderMobileCard={(a) => (
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium text-ink">{a.medicine_name}</span>
                      <span className="font-mono text-accent">{formatAdministeredAt(a.administered_at)}</span>
                    </div>
                    <p className="text-muted">{a.administered_by_name}</p>
                  </div>
                )}
              />
            </section>
          </div>

          {/* Refused & Held/Withheld Clinical Review Log */}
          <section className="space-y-3">
            <h2 className="font-display font-bold text-ink flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-warning" />
              <span>Refused &amp; held/withheld clinical review ({report.exceptionHistory?.length || 0})</span>
            </h2>
            {!report.exceptionHistory || report.exceptionHistory.length === 0 ? (
              <EmptyState
                title="No refused or held doses recorded"
                description="Any clinical refusal or parameter-based hold documented in MAR appears here for physician review."
              />
            ) : (
              <DataTable
                data={report.exceptionHistory}
                columns={exceptionColumns}
                keyExtractor={(ex) => ex.schedule_id}
                ariaLabel="Refused and held doses clinical review log"
                renderMobileCard={(ex) => (
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium text-ink">{ex.medicine_name}</span>
                      <span className="font-mono text-warning-ink">{ex.outcome}</span>
                    </div>
                    <p className="font-mono text-muted">{formatAdministeredAt(ex.administered_at)}</p>
                    <p className="text-ink">{ex.clinical_notes}</p>
                    <p className="text-muted">Recorded by {ex.administered_by_name}</p>
                  </div>
                )}
              />
            )}
          </section>
        </>
      )}
    </div>
  );
};
