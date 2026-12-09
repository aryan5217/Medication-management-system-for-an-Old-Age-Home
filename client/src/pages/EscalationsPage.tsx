import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Save, ShieldAlert } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { MissedDoseEscalation, NotificationDelivery, ResidentSosEventRecord } from '../types';
import { TableSkeleton } from '../components/Skeleton';
import { Modal } from '../components/Modal';
import { Button } from '../components/ui/Button';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { ActivityTimeline, ActivityTimelineItem } from '../components/ui/ActivityTimeline';

interface EscalationsPayload {
  escalations: MissedDoseEscalation[];
  config: {
    escalation_stage2_interval_minutes: string;
    escalation_stage3_interval_minutes: string;
    escalation_auto_enabled: string;
  };
  deliveries: NotificationDelivery[];
  sosEvents?: ResidentSosEventRecord[];
}

const stageLabels: Record<number, string> = {
  1: 'Stage 1 · Caregiver',
  2: 'Stage 2 · Head Nurse',
  3: 'Stage 3 · Doctor & Family',
};

function formatElapsed(isoStart: string): string {
  const ms = Date.now() - Date.parse(isoStart);
  if (!Number.isFinite(ms) || ms < 0) return '0m';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

export const EscalationsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canConfig = user?.role === 'Administrator' || user?.role === 'Manager';
  const canResolve = ['Administrator', 'Manager', 'Nurse', 'Doctor'].includes(user?.role || '');

  const [data, setData] = useState<EscalationsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [stage2Mins, setStage2Mins] = useState('15');
  const [stage3Mins, setStage3Mins] = useState('15');
  const [savingConfig, setSavingConfig] = useState(false);

  const [resolveTarget, setResolveTarget] = useState<MissedDoseEscalation | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [resolving, setResolving] = useState(false);

  const handleAcknowledgeSos = async (sosId: number) => {
    try {
      await api.post(`/escalations/sos/${sosId}/acknowledge`);
      showToast('success', 'Resident SOS acknowledged');
      loadEscalations();
    } catch {
      showToast('error', 'Failed to acknowledge SOS');
    }
  };

  const handleResolveSos = async (sosId: number) => {
    try {
      await api.post(`/escalations/sos/${sosId}/resolve`, {
        resolution_note: 'Resident assessed clinically and alert resolved by care team.',
      });
      showToast('success', 'Resident SOS resolved');
      loadEscalations();
    } catch {
      showToast('error', 'Failed to resolve SOS');
    }
  };

  const loadEscalations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<EscalationsPayload>('/escalations');
      setData(res.data);
      setStage2Mins(res.data.config.escalation_stage2_interval_minutes || '15');
      setStage3Mins(res.data.config.escalation_stage3_interval_minutes || '15');
    } catch {
      showToast('error', 'Failed to load missed-dose escalations');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadEscalations();
  }, [loadEscalations]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await api.put('/escalations/config', {
        escalation_stage2_interval_minutes: Number(stage2Mins),
        escalation_stage3_interval_minutes: Number(stage3Mins),
        escalation_auto_enabled: true,
      });
      showToast('success', 'Escalation intervals updated');
      loadEscalations();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not save config';
      showToast('error', msg);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveTarget || !resolutionNote.trim()) {
      showToast('error', 'Clinical resolution note is required');
      return;
    }
    setResolving(true);
    try {
      await api.post(`/escalations/${resolveTarget.id}/resolve`, {
        resolution_note: resolutionNote.trim(),
      });
      showToast('success', 'Escalation resolved');
      setResolveTarget(null);
      setResolutionNote('');
      loadEscalations();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not resolve escalation';
      showToast('error', msg);
    } finally {
      setResolving(false);
    }
  };

  const columns: DataTableColumn<MissedDoseEscalation>[] = [
    {
      key: 'resident',
      header: 'Resident',
      render: (e) => (
        <div>
          <p className="font-medium text-ink">{e.resident_name}</p>
          <p className="font-mono text-xs text-muted">
            {e.resident_code} · Rm {e.room_number}
          </p>
        </div>
      ),
    },
    {
      key: 'medication',
      header: 'Medication & slot',
      render: (e) => (
        <div>
          <p className="font-medium text-ink">{e.medicine_name}</p>
          <p className="font-mono text-xs text-muted">
            {e.scheduled_for} · {e.dosage}
          </p>
        </div>
      ),
    },
    {
      key: 'stage',
      header: 'Escalation stage',
      render: (e) => (
        <span
          className={`inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-[11px] font-medium ${
            e.current_stage === 3
              ? 'bg-error-soft text-error-ink'
              : e.current_stage === 2
              ? 'bg-warning-soft text-warning-ink'
              : 'bg-paper-2 border border-rule text-ink'
          }`}
        >
          {stageLabels[e.current_stage]}
        </span>
      ),
    },
    {
      key: 'assignees',
      header: 'Assigned chain',
      render: (e) => (
        <div className="text-[11px] text-muted space-y-0.5">
          <p>Caregiver: <span className="text-ink">{e.caregiver_name || 'Unassigned'}</span></p>
          <p>Head Nurse: <span className="text-ink">{e.nurse_name || 'Unassigned'}</span></p>
          <p>Doctor: <span className="text-ink">{e.doctor_name || 'Unassigned'}</span></p>
        </div>
      ),
    },
    {
      key: 'elapsed',
      header: 'Elapsed / Status',
      render: (e) => (
        <div className="text-xs">
          <span className="font-mono text-ink">{formatElapsed(e.stage1_triggered_at)}</span>
          <span className="block text-[11px] text-muted">
            {e.status}
            {e.resolution_note ? `: ${e.resolution_note}` : ''}
          </span>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (e) =>
        e.status === 'Active' && canResolve ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setResolveTarget(e);
              setResolutionNote('');
            }}
          >
            Resolve
          </Button>
        ) : (
          <span className="text-xs text-muted">Closed</span>
        ),
    },
  ];

  const timelineItems: ActivityTimelineItem[] = (data?.deliveries || []).slice(0, 20).map((d) => ({
    id: d.id,
    icon: d.event_type === 'escalation_stage_3' ? ShieldAlert : AlertCircle,
    tone: d.status === 'failed' ? 'error' : d.event_type === 'escalation_stage_1' ? 'warning' : 'error',
    title: `${d.event_type.replace(/_/g, ' ').toUpperCase()} — ${d.recipient_name || d.recipient_contact}`,
    description: `${d.channel.toUpperCase()} (${d.mode}) · ${d.message_preview}${d.error_message ? ` — ${d.error_message}` : ''}`,
    timestamp: d.created_at,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display font-bold text-ink">Missed-Dose Escalation Chain</h1>
        <p className="text-sm text-muted">
          Persistent multi-stage escalation across Caregiver, Head Nurse, and Doctor / consented Family alerts.
        </p>
      </div>

      {loading || !data ? (
        <TableSkeleton />
      ) : (
        <>
          <form onSubmit={handleSaveConfig} className="rounded-card border border-rule bg-surface p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">
                  Stage 1 → Stage 2 interval (Head Nurse, minutes)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  disabled={!canConfig}
                  value={stage2Mins}
                  onChange={(e) => setStage2Mins(e.target.value)}
                  className="w-full min-h-[38px] rounded-input border border-rule bg-paper-2 px-3 font-mono text-xs text-ink disabled:opacity-65"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">
                  Stage 2 → Stage 3 interval (Doctor &amp; Family, minutes)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  disabled={!canConfig}
                  value={stage3Mins}
                  onChange={(e) => setStage3Mins(e.target.value)}
                  className="w-full min-h-[38px] rounded-input border border-rule bg-paper-2 px-3 font-mono text-xs text-ink disabled:opacity-65"
                />
              </div>
            </div>
            {canConfig && (
              <Button variant="primary" size="md" type="submit" disabled={savingConfig}>
                <Save className="h-4 w-4" />
                <span>{savingConfig ? 'Saving...' : 'Save intervals'}</span>
              </Button>
            )}
          </form>

          {data.sosEvents && data.sosEvents.length > 0 && (
            <section className="rounded-card border-2 border-error/40 bg-error-soft/30 p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-error-ink flex items-center gap-2">
                <ShieldAlert className="h-5 w-5" />
                <span>Resident Portal Emergency SOS Alerts</span>
              </h2>
              <div className="space-y-2.5">
                {data.sosEvents.map((sos) => (
                  <div
                    key={sos.id}
                    className="rounded-card border border-rule bg-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-ink">
                          {sos.resident_name} ({sos.resident_code}) · Rm {sos.room_number}
                        </span>
                        <span
                          className={`rounded-pill px-2 py-0.5 font-mono text-[11px] font-semibold ${
                            sos.status === 'Active'
                              ? 'bg-error text-white'
                              : sos.status === 'Acknowledged'
                              ? 'bg-warning-soft text-warning-ink'
                              : 'bg-success-soft text-success-ink'
                          }`}
                        >
                          {sos.status}
                        </span>
                      </div>
                      <p className="text-ink-2">
                        Trigger ({sos.source}): <span className="font-semibold">&quot;{sos.trigger_phrase}&quot;</span>
                      </p>
                      <p className="text-muted font-mono">
                        Nurse: {sos.nurse_name || 'Assigned'} · Doctor: {sos.doctor_name || 'Assigned'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      {sos.status === 'Active' && (
                        <Button size="sm" variant="secondary" onClick={() => void handleAcknowledgeSos(sos.id)}>
                          Acknowledge
                        </Button>
                      )}
                      {sos.status !== 'Resolved' && canResolve && (
                        <Button size="sm" variant="primary" onClick={() => void handleResolveSos(sos.id)}>
                          Resolve SOS
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {data.escalations.length === 0 ? (
            <EmptyState
              title="No active or historical missed-dose escalations"
              description="Overdue doses escalate automatically when unresolved past facility thresholds and stop immediately once addressed."
              icon={<CheckCircle2 className="h-5 w-5 text-accent" />}
            />
          ) : (
            <DataTable
              data={data.escalations}
              columns={columns}
              keyExtractor={(e) => e.id}
              ariaLabel="Missed-dose escalation queue"
              renderMobileCard={(e) => (
                <div className="space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-ink">{e.resident_name}</p>
                      <p className="font-mono text-muted">Rm {e.room_number} · {e.medicine_name}</p>
                    </div>
                    <span className="rounded-pill bg-error-soft px-2 py-0.5 font-mono text-[11px] text-error-ink">
                      {stageLabels[e.current_stage]}
                    </span>
                  </div>
                  <p className="font-mono text-muted">
                    {e.scheduled_for} · Elapsed {formatElapsed(e.stage1_triggered_at)} · {e.status}
                  </p>
                  {e.status === 'Active' && canResolve && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setResolveTarget(e);
                        setResolutionNote('');
                      }}
                    >
                      Resolve
                    </Button>
                  )}
                </div>
              )}
            />
          )}

          <section className="space-y-3">
            <h2 className="font-display font-bold text-ink flex items-center gap-2">
              <Clock className="h-4 w-4 text-accent" />
              <span>Escalation dispatch timeline</span>
            </h2>
            <ActivityTimeline
              items={timelineItems}
              emptyText="No escalation notifications dispatched yet."
            />
          </section>
        </>
      )}

      <Modal
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        title="Resolve Missed-Dose Escalation"
        subtitle={resolveTarget ? `${resolveTarget.resident_name}: ${resolveTarget.medicine_name}` : ''}
      >
        <form onSubmit={handleResolveSubmit} className="space-y-4">
          <p className="text-xs text-muted">
            Resolving stops all subsequent escalation notifications for this scheduled dose and logs an audit entry.
          </p>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Clinical resolution note *</label>
            <textarea
              rows={3}
              required
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder="Document nurse/physician assessment or MAR follow-up action..."
              className="w-full rounded-input border border-muted/50 bg-surface px-3 py-2 text-xs text-ink"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setResolveTarget(null)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={resolving}>
              {resolving ? 'Resolving...' : 'Confirm resolution'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
