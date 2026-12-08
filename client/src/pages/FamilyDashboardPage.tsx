import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ClipboardList,
  MessageSquare,
  Phone,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { FamilyResidentLink, NotificationDelivery } from '../types';
import { Avatar } from '../components/Avatar';
import { StatusBadge } from '../components/StatusBadge';
import { FoodTimingBadge } from '../components/FoodTimingBadge';
import { DashboardSkeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ActivityTimeline, ActivityTimelineItem } from '../components/ui/ActivityTimeline';
import { formatAdministeredAt } from '../utils/date';

interface FamilyOverviewPayload {
  linkedResidents: FamilyResidentLink[];
  todayDoses: Array<{
    id: number;
    resident_id: number;
    medicine_name: string;
    dosage: string;
    scheduled_date: string;
    scheduled_time: string;
    status: string;
    resident_name: string;
    food_timing?: string;
    food_timing_label?: string;
    needs_food_review?: boolean;
  }>;
  recentAdministered: Array<{
    id: number;
    resident_id: number;
    medicine_name: string;
    dosage: string;
    scheduled_for: string;
    administered_at: string;
    resident_name: string;
  }>;
  missedDoses: Array<{
    id: number;
    resident_id: number;
    medicine_name: string;
    dosage: string;
    scheduled_date: string;
    scheduled_time: string;
    status: string;
    resident_name: string;
  }>;
  prescriptions: Array<{
    id: number;
    rx_code: string;
    resident_id: number;
    medicine_name: string;
    dosage: string;
    frequency: string;
    status: string;
    resident_name: string;
    food_timing?: string;
    food_timing_label?: string;
    needs_food_review?: boolean;
  }>;
  deliveries: NotificationDelivery[];
}

const deliveryTone: Record<string, 'accent' | 'warning' | 'error' | 'default'> = {
  sent: 'accent',
  simulated: 'accent',
  failed: 'error',
  skipped_no_consent: 'warning',
  skipped_disabled: 'default',
};

export const FamilyDashboardPage: React.FC = () => {
  const { showToast } = useToast();
  const [data, setData] = useState<FamilyOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedResidentId, setSelectedResidentId] = useState<number | 'all'>('all');
  const [savingPrefId, setSavingPrefId] = useState<number | null>(null);
  const [phoneDrafts, setPhoneDrafts] = useState<Record<number, { whatsapp: string; sms: string }>>({});

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<FamilyOverviewPayload>('/family/overview');
      setData(res.data);
      const nextDrafts: Record<number, { whatsapp: string; sms: string }> = {};
      for (const link of res.data.linkedResidents) {
        nextDrafts[link.id] = {
          whatsapp: link.whatsapp_phone || '',
          sms: link.sms_phone || '',
        };
      }
      setPhoneDrafts(nextDrafts);
    } catch {
      showToast('error', 'Could not load family care updates');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const updatePreferences = async (
    linkId: number,
    patch: Partial<{
      notify_in_app: boolean;
      notify_whatsapp: boolean;
      notify_sms: boolean;
      whatsapp_phone: string;
      sms_phone: string;
      notify_administered: boolean;
      notify_missed: boolean;
      notify_rx_change: boolean;
      consent_given: boolean;
    }>
  ) => {
    setSavingPrefId(linkId);
    try {
      await api.patch(`/family/preferences/${linkId}`, patch);
      showToast('success', 'Notification preferences updated');
      loadOverview();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Could not update notification preferences.';
      showToast('error', msg);
    } finally {
      setSavingPrefId(null);
    }
  };

  if (loading || !data) return <DashboardSkeleton />;

  if (data.linkedResidents.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display font-bold text-ink">Family Care Portal</h1>
          <p className="text-sm text-muted">
            Updates are strictly scoped to residents authorized and linked by facility administration.
          </p>
        </div>
        <EmptyState
          title="No linked residents on this account"
          description="Ask the residence administrator to link your family account to your relative and record notification consent."
          icon={<ShieldCheck className="h-5 w-5 text-accent" />}
        />
      </div>
    );
  }

  const filterResident = <T extends { resident_id: number }>(rows: T[]) =>
    selectedResidentId === 'all' ? rows : rows.filter((r) => r.resident_id === selectedResidentId);

  const visibleToday = filterResident(data.todayDoses);
  const visibleAdministered = filterResident(data.recentAdministered);
  const visibleMissed = filterResident(data.missedDoses);
  const visibleDeliveries = filterResident(data.deliveries);
  const visibleRx = filterResident(data.prescriptions);

  const deliveryTimeline: ActivityTimelineItem[] = visibleDeliveries.map((d) => ({
    id: d.id,
    icon: d.channel === 'whatsapp' ? MessageSquare : d.channel === 'sms' ? Smartphone : Bell,
    tone: deliveryTone[d.status] || 'default',
    title: `${d.channel.toUpperCase()} (${d.mode === 'simulated' ? 'Simulated' : 'Live'}): ${
      d.medication_name || 'Care update'
    }`,
    description: `${d.dose_info ? `${d.dose_info} · ` : ''}${d.message_preview}${
      d.error_message ? ` (Error: ${d.error_message})` : ''
    }`,
    timestamp: d.created_at,
    badge: (
      <span
        className={`inline-flex items-center rounded-pill px-2 py-0.5 font-mono text-[11px] font-medium ${
          d.status === 'failed'
            ? 'bg-error-soft text-error-ink'
            : 'bg-success-soft text-success-ink'
        }`}
      >
        {d.status === 'simulated' ? 'Simulated OK' : d.status === 'sent' ? 'Delivered' : d.status} (
        {d.attempt_count}x)
      </span>
    ),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-ink">Family Care Portal</h1>
          <p className="text-sm text-muted">
            Medication updates and delivery preferences for your authorized linked resident(s).
          </p>
        </div>

        {data.linkedResidents.length > 1 && (
          <select
            value={selectedResidentId}
            onChange={(e) =>
              setSelectedResidentId(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            aria-label="Filter by linked resident"
            className="min-h-[38px] rounded-input border border-rule bg-surface px-3.5 py-2 text-xs font-medium text-ink"
          >
            <option value="all">All linked residents ({data.linkedResidents.length})</option>
            {data.linkedResidents.map((r) => (
              <option key={r.id} value={r.resident_id}>
                {r.resident_name} ({r.relationship})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Linked Resident Summary Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {data.linkedResidents.map((link) => {
          const draft = phoneDrafts[link.id] || {
            whatsapp: link.whatsapp_phone || '',
            sms: link.sms_phone || '',
          };
          return (
            <div key={link.id} className="rounded-card border border-rule bg-surface p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={link.resident_name || 'Resident'}
                    photoUrl={link.resident_photo_url}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="font-display text-base font-bold text-ink truncate">
                      {link.resident_name}
                    </p>
                    <p className="font-mono text-xs text-muted">
                      {link.resident_code} · Rm {link.room_number} ({link.wing})
                    </p>
                    <p className="text-xs text-muted mt-0.5">
                      Relationship: {link.relationship} · Physician: {link.primary_physician}
                    </p>
                  </div>
                </div>
                <StatusBadge status={link.resident_status || 'Active'} />
              </div>

              {/* Consent & Channel Controls */}
              <div className="rounded-input border border-rule bg-paper-2 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-accent" />
                    <span>
                      External alert consent:{' '}
                      <strong>{link.consent_given === 1 ? 'Enabled' : 'Disabled'}</strong>
                    </span>
                  </span>
                  {link.consent_given === 1 ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={savingPrefId === link.id}
                      onClick={() => updatePreferences(link.id, { consent_given: false })}
                    >
                      Opt out WhatsApp/SMS
                    </Button>
                  ) : (
                    <span className="text-[11px] text-muted">
                      Administrator authorization required to enable external WhatsApp/SMS
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <label className="flex items-center gap-2 rounded-input border border-rule bg-surface px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={link.notify_in_app === 1}
                      disabled={savingPrefId === link.id}
                      onChange={(e) =>
                        updatePreferences(link.id, { notify_in_app: e.target.checked })
                      }
                      className="h-4 w-4 accent-accent"
                    />
                    <span>In-App feed</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-input border border-rule bg-surface px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={link.notify_whatsapp === 1}
                      disabled={savingPrefId === link.id || link.consent_given !== 1}
                      onChange={(e) =>
                        updatePreferences(link.id, { notify_whatsapp: e.target.checked })
                      }
                      className="h-4 w-4 accent-accent"
                    />
                    <span>WhatsApp</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-input border border-rule bg-surface px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={link.notify_sms === 1}
                      disabled={savingPrefId === link.id || link.consent_given !== 1}
                      onChange={(e) =>
                        updatePreferences(link.id, { notify_sms: e.target.checked })
                      }
                      className="h-4 w-4 accent-accent"
                    />
                    <span>SMS alerts</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[11px] text-muted mb-1">WhatsApp number</label>
                    <div className="flex gap-1.5">
                      <input
                        type="tel"
                        value={draft.whatsapp}
                        onChange={(e) =>
                          setPhoneDrafts((prev) => ({
                            ...prev,
                            [link.id]: { ...draft, whatsapp: e.target.value },
                          }))
                        }
                        placeholder="+1 (555) 000-0000"
                        className="w-full min-h-[36px] rounded-input border border-rule bg-surface px-2.5 text-xs text-ink"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-muted mb-1">SMS number</label>
                    <div className="flex gap-1.5">
                      <input
                        type="tel"
                        value={draft.sms}
                        onChange={(e) =>
                          setPhoneDrafts((prev) => ({
                            ...prev,
                            [link.id]: { ...draft, sms: e.target.value },
                          }))
                        }
                        placeholder="+1 (555) 000-0000"
                        className="w-full min-h-[36px] rounded-input border border-rule bg-surface px-2.5 text-xs text-ink"
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={savingPrefId === link.id}
                        onClick={() =>
                          updatePreferences(link.id, {
                            whatsapp_phone: draft.whatsapp,
                            sms_phone: draft.sms,
                          })
                        }
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span>Save</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Missed + Today Schedule + Recently Administered */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-card border border-rule bg-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-ink flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-error" />
                <span>Missed / overdue doses ({visibleMissed.length})</span>
              </h2>
            </div>
            {visibleMissed.length === 0 ? (
              <p className="text-xs text-muted">No missed doses recorded.</p>
            ) : (
              <div className="space-y-2">
                {visibleMissed.slice(0, 8).map((m) => (
                  <div
                    key={m.id}
                    className="rounded-input border border-error/35 bg-error-soft p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-medium text-ink">
                        {m.resident_name}: {m.medicine_name}
                      </p>
                      <p className="text-error-ink font-mono">
                        {m.scheduled_date} @ {m.scheduled_time} · {m.dosage}
                      </p>
                    </div>
                    <StatusBadge status={m.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-card border border-rule bg-surface p-5 space-y-3">
            <h2 className="font-display font-bold text-ink flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-accent" />
              <span>Recently administered ({visibleAdministered.length})</span>
            </h2>
            {visibleAdministered.length === 0 ? (
              <p className="text-xs text-muted">No recent administered doses logged yet.</p>
            ) : (
              <div className="divide-y divide-rule">
                {visibleAdministered.slice(0, 8).map((a) => (
                  <div key={a.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-medium text-ink">
                        {a.medicine_name} ({a.dosage})
                      </p>
                      <p className="text-muted">{a.resident_name}</p>
                    </div>
                    <span className="font-mono text-accent">{formatAdministeredAt(a.administered_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-card border border-rule bg-surface p-5 space-y-3">
            <h2 className="font-display font-bold text-ink flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-accent" />
              <span>Today&apos;s medication status ({visibleToday.length})</span>
            </h2>
            {visibleToday.length === 0 ? (
              <p className="text-xs text-muted">No scheduled doses for today.</p>
            ) : (
              <div className="divide-y divide-rule">
                {visibleToday.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <p className="font-medium text-ink">
                        <span className="font-mono mr-1.5 text-accent">{s.scheduled_time}</span>
                        {s.medicine_name}
                      </p>
                      <p className="text-muted">{s.dosage}</p>
                      <FoodTimingBadge
                        foodTiming={s.food_timing}
                        label={s.food_timing_label}
                        needsReview={s.needs_food_review}
                      />
                    </div>
                    <StatusBadge status={s.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-card border border-rule bg-surface p-5 space-y-3">
            <h2 className="font-display font-bold text-ink">
              Active prescriptions ({visibleRx.length})
            </h2>
            <div className="divide-y divide-rule">
              {visibleRx.map((rx) => (
                <div key={rx.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                  <div className="space-y-1">
                    <p className="font-medium text-ink">
                      {rx.medicine_name} <span className="text-muted">({rx.frequency})</span>
                    </p>
                    <FoodTimingBadge
                      foodTiming={rx.food_timing}
                      label={rx.food_timing_label}
                      needsReview={rx.needs_food_review}
                    />
                  </div>
                  <StatusBadge status={rx.status} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Notification Delivery History */}
      <section className="space-y-3">
        <div>
          <h2 className="font-display font-bold text-ink">Notification history &amp; delivery log</h2>
          <p className="text-xs text-muted">
            External SMS and WhatsApp previews omit sensitive clinical notes; delivery mode (simulated vs live) and retry counts are shown below.
          </p>
        </div>
        <ActivityTimeline
          items={deliveryTimeline}
          emptyText="No family notifications dispatched yet for the selected resident."
        />
      </section>
    </div>
  );
};
