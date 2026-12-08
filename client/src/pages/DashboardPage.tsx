import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BarChart3,
  Bell,
  Clock,
  PackageOpen,
  RefreshCw,
  Table2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ScheduleDose } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { FoodTimingBadge } from '../components/FoodTimingBadge';
import { Avatar } from '../components/Avatar';
import { DoseAdminModal } from '../components/DoseAdminModal';
import { DashboardSkeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { formatAdministeredAt } from '../utils/date';
import { EmptyState } from '../components/ui/EmptyState';

interface DashboardData {
  date: string;
  summary: {
    totalResidents: number;
    dosesScheduledToday: number;
    dosesAdministered: number;
    pendingDoses: number;
    dueNowDoses: number;
    overdueDoses: number;
  };
  todaySchedule: ScheduleDose[];
  upcomingReminders: Array<{
    id: number;
    medicine_name: string;
    dosage: string;
    scheduled_time: string;
    status: string;
    resident_name: string;
    room_number: string;
    food_timing?: string;
    food_timing_label?: string;
    food_timing_reminder?: string;
    needs_food_review?: boolean;
  }>;
  overdueAlerts: Array<{
    id: number;
    medicine_name: string;
    scheduled_time: string;
    resident_name: string;
    room_number: string;
  }>;
  activeEscalations?: Array<{
    id: number;
    resident_name: string;
    room_number: string;
    medicine_name: string;
    dosage: string;
    scheduled_for: string;
    current_stage: 1 | 2 | 3;
    caregiver_name?: string | null;
    nurse_name?: string | null;
    doctor_name?: string | null;
  }>;
  inventoryAlerts: Array<{
    id: number;
    med_code: string;
    name: string;
    strength: string;
    quantity: number;
    reorder_level: number;
    unit: string;
    expiry_date: string;
  }>;
  recentActivity: Array<{
    id: number;
    medicine_name: string;
    dosage: string;
    outcome: string;
    administered_at: string;
    administered_by_name: string;
    resident_name: string;
    room_number: string;
  }>;
  adherenceTrend: Array<{
    date: string;
    administered: number;
    overdue: number;
    exceptions: number;
    upcoming: number;
  }>;
}

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDose, setSelectedDose] = useState<ScheduleDose | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [trendView, setTrendView] = useState<'chart' | 'table'>('chart');

  const fetchDashboard = useCallback(async () => {
    setError('');
    try {
      const res = await api.get<DashboardData>('/dashboard');
      setData(res.data);
    } catch {
      setError('Unable to load medication overview from the server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  if (loading) return <DashboardSkeleton />;

  if (error || !data) {
    return (
      <EmptyState
        title="Medication overview unavailable"
        description={error || 'Dashboard data could not be loaded.'}
        icon={<AlertCircle className="h-5 w-5 text-error" />}
        action={
          <Button variant="primary" size="sm" onClick={fetchDashboard}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </Button>
        }
      />
    );
  }

  const summaryCards = [
    {
      label: 'Active residents',
      value: data.summary.totalResidents,
      sub: 'In residence',
      filterKey: null as string | null,
      tone: 'text-ink',
      onClick: () => navigate('/app/residents'),
    },
    {
      label: 'Scheduled today',
      value: data.summary.dosesScheduledToday,
      sub: `Ledger ${data.date}`,
      filterKey: 'All',
      tone: 'text-ink',
      onClick: () => setStatusFilter('All'),
    },
    {
      label: 'Administered',
      value: data.summary.dosesAdministered,
      sub: 'Verified MAR entries',
      filterKey: 'Administered',
      tone: 'text-accent',
      onClick: () => setStatusFilter('Administered'),
    },
    {
      label: 'Pending',
      value: data.summary.pendingDoses,
      sub: `${data.summary.dueNowDoses} due within 60m`,
      filterKey: 'Pending',
      tone: 'text-warning-ink',
      onClick: () => setStatusFilter('Pending'),
    },
    {
      label: 'Overdue',
      value: data.summary.overdueDoses,
      sub: data.summary.overdueDoses > 0 ? 'Needs attention' : 'All past doses logged',
      filterKey: 'Overdue',
      tone: data.summary.overdueDoses > 0 ? 'text-error' : 'text-ink',
      onClick: () => setStatusFilter('Overdue'),
    },
  ];

  const filteredSchedule =
    statusFilter === 'All'
      ? data.todaySchedule
      : data.todaySchedule.filter((s) => s.status === statusFilter);

  const scheduleColumns: DataTableColumn<ScheduleDose>[] = [
    {
      key: 'resident',
      header: 'Resident',
      sortable: true,
      sortValue: (item) => item.resident_name,
      render: (item) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={item.resident_name} photoUrl={item.resident_photo_url} size="sm" />
          <div>
            <p className="font-medium text-ink">{item.resident_name}</p>
            <p className="font-mono text-xs text-muted">{item.resident_code}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'room',
      header: 'Room',
      sortable: true,
      sortValue: (item) => item.room_number,
      render: (item) => <span className="font-mono text-xs text-ink">{item.room_number}</span>,
    },
    {
      key: 'medicine',
      header: 'Medicine',
      sortable: true,
      sortValue: (item) => item.medicine_name,
      render: (item) => (
        <div className="space-y-1">
          <p className="font-medium text-ink">{item.medicine_name}</p>
          <p className="text-xs text-muted">{item.route}</p>
          <FoodTimingBadge
            foodTiming={item.food_timing}
            label={item.food_timing_label}
            needsReview={item.needs_food_review}
          />
        </div>
      ),
    },
    {
      key: 'dosage',
      header: 'Dose',
      render: (item) => <span className="text-xs text-ink-2">{item.dosage}</span>,
    },
    {
      key: 'time',
      header: 'Time',
      sortable: true,
      sortValue: (item) => item.scheduled_time,
      render: (item) => <span className="font-mono text-xs text-ink">{item.scheduled_time}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (item) => item.status,
      render: (item) => <StatusBadge status={item.status} />,
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (item) => {
        const canRecord =
          item.status === 'Scheduled' || item.status === 'Pending' || item.status === 'Overdue' || item.status === 'Missed';
        return canRecord ? (
          <Button variant="primary" size="sm" onClick={() => setSelectedDose(item)}>
            Record
          </Button>
        ) : (
          <span className="text-xs text-muted">
            {item.administered_by_name ? `By ${item.administered_by_name.split(' ')[0]}` : 'Logged'}
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Contextual Operational Header (no greeting headline) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-ink">
            Daily Medication Ledger
          </h1>
          <p className="text-sm text-muted mt-1">
            {data.date} · {user?.name} ({user?.shift})
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button variant="secondary" size="sm" onClick={fetchDashboard}>
            <RefreshCw className="h-3.5 w-3.5 text-accent" />
            <span>Refresh</span>
          </Button>
          <Link
            to="/app/administration"
            className="app-control inline-flex items-center justify-center min-h-[36px] px-3.5 rounded-input bg-accent hover:bg-accent-deep text-accent-ink border border-accent-deep text-xs font-medium shadow-[inset_0_1px_0_var(--glint),0_2px_0_var(--color-accent-deep)] transition-colors duration-micro whitespace-nowrap"
          >
            Open MAR Queue
          </Link>
        </div>
      </div>

      {/* Prominent Active Missed-Dose Escalation Alert Banner */}
      {data.activeEscalations && data.activeEscalations.length > 0 && (
        <section
          aria-label="Active Missed-Dose Escalations"
          className="rounded-card border border-error/45 bg-error-soft p-4 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-error-ink font-display font-bold text-sm">
              <AlertCircle className="h-4 w-4 text-error shrink-0" />
              <span>
                Active missed-dose escalations ({data.activeEscalations.length})
              </span>
            </div>
            <Link
              to="/app/escalations"
              className="text-xs font-medium text-error-ink underline hover:opacity-80"
            >
              Open Escalation Panel
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {data.activeEscalations.slice(0, 4).map((esc) => (
              <div
                key={esc.id}
                className="rounded-input border border-error/30 bg-surface px-3.5 py-2.5 text-xs flex items-start justify-between gap-2"
              >
                <div>
                  <p className="font-medium text-ink">
                    {esc.resident_name} (Rm {esc.room_number}): {esc.medicine_name}
                  </p>
                  <p className="text-muted font-mono text-[11px] mt-0.5">
                    Scheduled {esc.scheduled_for} · Caregiver: {esc.caregiver_name || 'Pending'}
                  </p>
                </div>
                <span className="shrink-0 rounded-pill bg-error-soft text-error-ink px-2 py-0.5 font-mono text-[11px] font-medium">
                  Stage {esc.current_stage}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Interactive KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4" aria-label="Daily Metrics">
        {summaryCards.map((card) => {
          const isSelected = card.filterKey !== null && statusFilter === card.filterKey;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className={`text-left rounded-card border p-4 sm:p-5 transition-colors duration-micro ${
                isSelected
                  ? 'border-accent bg-paper-2'
                  : 'border-rule bg-surface hover:border-accent/50'
              }`}
            >
              <span className="text-xs font-medium text-muted block">{card.label}</span>
              <p className={`font-display text-2xl sm:text-3xl font-semibold mt-2 tabular-nums ${card.tone}`}>
                {card.value}
              </p>
              <p className="text-xs text-muted mt-1">{card.sub}</p>
            </button>
          );
        })}
      </section>

      {/* Main Content + Right Rail */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          <section className="space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
              <div>
                <h2 className="font-display font-semibold text-ink">
                  Today&apos;s scheduled doses
                </h2>
                <p className="text-xs text-muted">
                  Select Record to verify resident identity and log actual administration.
                </p>
              </div>
              <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 shrink-0">
                {['All', 'Overdue', 'Pending', 'Scheduled', 'Administered'].map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`rounded-input px-2.5 py-1.5 text-xs font-medium transition-colors duration-micro whitespace-nowrap ${
                      statusFilter === tab
                        ? 'bg-ink text-paper'
                        : 'bg-paper-2 text-muted hover:text-ink border border-rule'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            <DataTable
              data={filteredSchedule}
              columns={scheduleColumns}
              keyExtractor={(item) => item.id}
              ariaLabel="Today's Medication Schedule"
              emptyState={
                <EmptyState
                  title="No doses match this filter"
                  description="Switch back to All to inspect every scheduled round for today."
                  action={
                    statusFilter !== 'All' ? (
                      <Button variant="secondary" size="sm" onClick={() => setStatusFilter('All')}>
                        Show all doses
                      </Button>
                    ) : undefined
                  }
                />
              }
              renderMobileCard={(item) => {
                const canRecord =
                  item.status === 'Scheduled' || item.status === 'Pending' || item.status === 'Overdue' || item.status === 'Missed';
                return (
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={item.resident_name} photoUrl={item.resident_photo_url} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink truncate">{item.resident_name}</p>
                          <p className="font-mono text-xs text-muted">
                            {item.resident_code}, Rm {item.room_number}
                          </p>
                        </div>
                      </div>
                      <StatusBadge status={item.status} />
                    </div>

                    <div className="flex items-center justify-between text-xs bg-paper-2 rounded-input px-3 py-2.5">
                      <div>
                        <p className="font-medium text-ink">{item.medicine_name}</p>
                        <p className="text-muted">{item.dosage}</p>
                      </div>
                      <span className="font-mono font-medium text-ink tabular-nums">
                        {item.scheduled_time}
                      </span>
                    </div>

                    {canRecord ? (
                      <Button variant="primary" size="sm" className="w-full" onClick={() => setSelectedDose(item)}>
                        Verify &amp; Record
                      </Button>
                    ) : (
                      <p className="text-xs text-muted">
                        {item.administered_by_name ? `Verified by ${item.administered_by_name}` : 'Logged'}
                      </p>
                    )}
                  </div>
                );
              }}
            />
          </section>

          {/* 7-Day Adherence Analytics Chart / Table */}
          <section className="rounded-card border border-rule bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display font-bold text-ink">
                  7-day administration trend
                </h2>
                <p className="text-xs text-muted">
                  Daily administered doses compared with overdue and exception events
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div
                  role="group"
                  aria-label="Trend display mode"
                  className="inline-flex rounded-input border border-rule bg-paper-2 p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={trendView === 'chart'}
                    onClick={() => setTrendView('chart')}
                    aria-label="Chart view"
                    title="Chart view"
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-[6px] transition-colors duration-micro ${
                      trendView === 'chart'
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-pressed={trendView === 'table'}
                    onClick={() => setTrendView('table')}
                    aria-label="Table view"
                    title="Table view"
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-[6px] transition-colors duration-micro ${
                      trendView === 'table'
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <Link to="/app/reports" className="text-xs font-medium text-accent hover:underline whitespace-nowrap">
                  Full reports
                </Link>
              </div>
            </div>

            {trendView === 'chart' ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.adherenceTrend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke="var(--color-rule)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: 'var(--color-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: 'var(--color-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-rule)',
                        color: 'var(--color-ink)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="administered" name="Administered" fill="var(--color-accent)" radius={[2, 2, 0, 0]} maxBarSize={22} />
                    <Bar dataKey="overdue" name="Overdue" fill="var(--color-error)" radius={[2, 2, 0, 0]} maxBarSize={22} />
                    <Bar dataKey="exceptions" name="Refused / Withheld" fill="var(--color-warning)" radius={[2, 2, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-input border border-rule">
                <table className="w-full text-left text-xs border-collapse" aria-label="7-day administration trend table">
                  <thead>
                    <tr className="border-b border-rule bg-paper-2 text-muted font-medium">
                      <th scope="col" className="px-3.5 py-2.5">Date</th>
                      <th scope="col" className="px-3.5 py-2.5 text-right">Administered</th>
                      <th scope="col" className="px-3.5 py-2.5 text-right">Overdue</th>
                      <th scope="col" className="px-3.5 py-2.5 text-right">Exceptions</th>
                      <th scope="col" className="px-3.5 py-2.5 text-right">Upcoming</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {data.adherenceTrend.map((row) => (
                      <tr key={row.date} className="hover:bg-paper-2/60">
                        <th scope="row" className="px-3.5 py-2 font-mono font-medium text-ink">
                          {row.date}
                        </th>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums text-accent">
                          {row.administered}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums text-error">
                          {row.overdue}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums text-warning-ink">
                          {row.exceptions}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums text-muted">
                          {row.upcoming}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right Panel */}
        <div className="xl:col-span-4 space-y-5">
          <section className="rounded-card border border-rule bg-surface p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-sm font-semibold text-ink flex items-center gap-2 whitespace-nowrap">
                <Clock className="h-4 w-4 text-accent shrink-0" />
                <span>Upcoming reminders</span>
              </h2>
              <Link to="/app/schedule" className="text-xs font-medium text-accent hover:underline whitespace-nowrap">
                Schedule
              </Link>
            </div>
            {data.upcomingReminders.length === 0 ? (
              <p className="text-xs text-muted">No remaining scheduled reminders for today.</p>
            ) : (
              <div className="space-y-2">
                {data.upcomingReminders.map((rem) => (
                  <div
                    key={rem.id}
                    className="rounded-input bg-paper-2 px-3.5 py-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-ink truncate">{rem.resident_name}</p>
                        <p className="text-xs text-muted truncate">
                          {rem.medicine_name}, Rm <span className="font-mono">{rem.room_number}</span>
                        </p>
                      </div>
                      <span className="font-mono text-xs font-medium text-accent shrink-0 tabular-nums">
                        {rem.scheduled_time}
                      </span>
                    </div>
                    <FoodTimingBadge
                      foodTiming={rem.food_timing}
                      label={rem.food_timing_label}
                      reminder={rem.food_timing_reminder}
                      needsReview={rem.needs_food_review}
                      showReminder
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-card border border-rule bg-surface p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-ink flex items-center gap-2">
                <Bell className="h-4 w-4 text-error" />
                <span>Active alerts</span>
              </h2>
              <Link to="/app/notifications" className="text-xs font-medium text-accent hover:underline">
                All alerts
              </Link>
            </div>

            <div className="space-y-2.5">
              {data.overdueAlerts.map((alert) => (
                <div
                  key={`ov-${alert.id}`}
                  className="rounded-input border border-error/35 bg-error-soft px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between font-medium text-error-ink">
                    <span>Overdue dose</span>
                    <span className="font-mono tabular-nums">{alert.scheduled_time}</span>
                  </div>
                  <p className="text-ink mt-0.5">
                    {alert.resident_name} (Rm {alert.room_number}): {alert.medicine_name}
                  </p>
                </div>
              ))}

              {data.inventoryAlerts.map((inv) => (
                <div
                  key={`inv-${inv.id}`}
                  className="rounded-input border border-warning/40 bg-warning-soft px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between font-medium text-warning-ink">
                    <span className="flex items-center gap-1.5">
                      <PackageOpen className="h-3.5 w-3.5" />
                      {inv.quantity <= inv.reorder_level ? 'Low stock' : 'Expiring soon'}
                    </span>
                    <span className="font-mono">{inv.med_code}</span>
                  </div>
                  <p className="text-ink mt-0.5">
                    {inv.name} {inv.strength}: {inv.quantity} {inv.unit} left (Exp {inv.expiry_date})
                  </p>
                </div>
              ))}

              {data.overdueAlerts.length === 0 && data.inventoryAlerts.length === 0 && (
                <p className="text-xs text-muted">No active overdue or stock alerts.</p>
              )}
            </div>
          </section>

          <section className="rounded-card border border-rule bg-surface p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-ink">Recent activity</h2>
              <Link to="/app/history" className="text-xs font-medium text-accent hover:underline">
                History
              </Link>
            </div>
            {data.recentActivity.length === 0 ? (
              <p className="text-xs text-muted">No administration entries recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {data.recentActivity.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-start justify-between gap-3 text-xs border-b border-rule last:border-0 pb-2.5 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink truncate">
                        {act.resident_name}: {act.medicine_name}
                      </p>
                      <p className="text-xs text-muted mt-0.5">
                        {act.administered_by_name} at {formatAdministeredAt(act.administered_at)}
                      </p>
                    </div>
                    <StatusBadge status={act.outcome} />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <DoseAdminModal
        dose={selectedDose}
        onClose={() => setSelectedDose(null)}
        onRecorded={fetchDashboard}
      />
    </div>
  );
};
