import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  KeyRound,
  MessageSquare,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldOff,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Resident, ResidentNeedItem, ResidentNote, ResidentSosEventRecord, ResidentVitalReading } from '../types';
import { QrWristbandModal } from './QrWristbandModal';
import { Button } from './ui/Button';
import { formatAdministeredAt } from '../utils/date';

interface PortalStatusResponse {
  hasAccount: boolean;
  account: {
    id: number;
    active: number;
    failed_attempts: number;
    locked_until: string | null;
    last_login_at: string | null;
  } | null;
  qrCredentials: Array<{
    id: number;
    token_preview: string;
    label: string;
    active: number;
    revoked_at: string | null;
    created_at: string;
  }>;
}

interface ResidentPortalStaffPanelProps {
  resident: Resident;
}

export const ResidentPortalStaffPanel: React.FC<ResidentPortalStaffPanelProps> = ({ resident }) => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const canManagePortal = ['Administrator', 'Manager', 'Nurse'].includes(user?.role || '');
  const canRecordVitals = ['Administrator', 'Manager', 'Nurse', 'Doctor'].includes(user?.role || '');
  const canRespondNotes = ['Administrator', 'Manager', 'Nurse', 'Caregiver'].includes(user?.role || '');

  const [portal, setPortal] = useState<PortalStatusResponse | null>(null);
  const [customPin, setCustomPin] = useState('');
  const [issuedPinOnce, setIssuedPinOnce] = useState('');
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [issuedQrPayload, setIssuedQrPayload] = useState('');
  const [busyPortal, setBusyPortal] = useState(false);

  const [vitals, setVitals] = useState<ResidentVitalReading[]>([]);
  const [notes, setNotes] = useState<ResidentNote[]>([]);
  const [needs, setNeeds] = useState<ResidentNeedItem[]>([]);
  const [sosEvents, setSosEvents] = useState<ResidentSosEventRecord[]>([]);

  const [vitalsForm, setVitalsForm] = useState({
    systolic_bp: '',
    diastolic_bp: '',
    pulse_bpm: '',
    temperature_c: '',
    blood_glucose_mg_dl: '',
    oxygen_sat_pct: '',
    weight_kg: '',
    notes: '',
  });
  const [savingVitals, setSavingVitals] = useState(false);

  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});

  const loadAll = useCallback(async () => {
    try {
      const requests: Array<Promise<unknown>> = [
        api.get<{ vitals: ResidentVitalReading[] }>(`/residents/${resident.id}/vitals`).then((r) => setVitals(r.data.vitals)),
        api.get<{ notes: ResidentNote[]; needs: ResidentNeedItem[]; sosEvents: ResidentSosEventRecord[] }>(
          `/residents/${resident.id}/notes-and-needs`
        ).then((r) => {
          setNotes(r.data.notes);
          setNeeds(r.data.needs);
          setSosEvents(r.data.sosEvents);
        }),
      ];
      if (canManagePortal) {
        requests.push(
          api.get<PortalStatusResponse>(`/residents/${resident.id}/portal`).then((r) => setPortal(r.data))
        );
      }
      await Promise.all(requests);
    } catch {
      // ignore background drawer fetch errors cleanly
    }
  }, [canManagePortal, resident.id]);

  useEffect(() => {
    setIssuedPinOnce('');
    void loadAll();
  }, [loadAll]);

  const handleCreatePortal = async () => {
    setBusyPortal(true);
    try {
      const payload = customPin.trim() ? { pin: customPin.trim() } : {};
      const { data } = await api.post<{ generatedPin: string }>(`/residents/${resident.id}/portal`, payload);
      setIssuedPinOnce(data.generatedPin);
      setCustomPin('');
      showToast('success', 'Resident portal account created');
      void loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not create portal account';
      showToast('error', msg);
    } finally {
      setBusyPortal(false);
    }
  };

  const handleResetPin = async () => {
    setBusyPortal(true);
    try {
      const payload = customPin.trim() ? { pin: customPin.trim() } : {};
      const { data } = await api.post<{ generatedPin: string }>(`/residents/${resident.id}/portal/reset-pin`, payload);
      setIssuedPinOnce(data.generatedPin);
      setCustomPin('');
      showToast('success', 'Resident PIN reset & lockouts cleared');
      void loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not reset PIN';
      showToast('error', msg);
    } finally {
      setBusyPortal(false);
    }
  };

  const handleTogglePortalStatus = async () => {
    if (!portal?.account) return;
    setBusyPortal(true);
    try {
      await api.patch(`/residents/${resident.id}/portal/status`, {
        active: portal.account.active !== 1,
      });
      showToast('success', portal.account.active === 1 ? 'Portal deactivated' : 'Portal activated');
      void loadAll();
    } catch {
      showToast('error', 'Failed to toggle portal status');
    } finally {
      setBusyPortal(false);
    }
  };

  const handleIssueQr = async () => {
    setBusyPortal(true);
    try {
      const { data } = await api.post<{ qrPayload: string }>(`/residents/${resident.id}/portal/qr`, {
        label: 'Wristband Credential',
      });
      setIssuedQrPayload(data.qrPayload);
      setQrModalOpen(true);
      void loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not generate QR wristband';
      showToast('error', msg);
    } finally {
      setBusyPortal(false);
    }
  };

  const handleRevokeQr = async () => {
    setBusyPortal(true);
    try {
      await api.delete(`/residents/${resident.id}/portal/qr`);
      showToast('success', 'Active QR wristbands revoked');
      void loadAll();
    } catch {
      showToast('error', 'Failed to revoke QR wristbands');
    } finally {
      setBusyPortal(false);
    }
  };

  const handleSaveVitals = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingVitals(true);
    try {
      await api.post(`/residents/${resident.id}/vitals`, vitalsForm);
      setVitalsForm({
        systolic_bp: '',
        diastolic_bp: '',
        pulse_bpm: '',
        temperature_c: '',
        blood_glucose_mg_dl: '',
        oxygen_sat_pct: '',
        weight_kg: '',
        notes: '',
      });
      showToast('success', 'Vital signs recorded');
      void loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not record vitals';
      showToast('error', msg);
    } finally {
      setSavingVitals(false);
    }
  };

  const handleReplyNote = async (noteId: number, status: 'Acknowledged' | 'Resolved') => {
    try {
      await api.patch(`/residents/notes/${noteId}/respond`, {
        staff_response: replyDrafts[noteId] || 'Reviewed by care team.',
        status,
      });
      showToast('success', 'Note response saved');
      void loadAll();
    } catch {
      showToast('error', 'Could not respond to note');
    }
  };

  const handleUpdateNeed = async (needId: number, status: 'In Progress' | 'Completed') => {
    try {
      await api.patch(`/residents/needs/${needId}`, {
        status,
        staff_note: status === 'Completed' ? 'Completed by care team' : 'In progress',
      });
      showToast('success', `Need marked ${status}`);
      void loadAll();
    } catch {
      showToast('error', 'Could not update resident need');
    }
  };

  return (
    <div className="space-y-6 pt-4 border-t border-rule text-xs">
      {/* 1. Resident Portal Access, PIN & QR Wristband Management */}
      {canManagePortal && (
        <div className="space-y-3 rounded-card border border-rule bg-paper p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-ink flex items-center gap-1.5">
              <KeyRound className="h-4 w-4 text-accent" />
              <span>Resident Portal &amp; QR Wristband Access</span>
            </h3>
            {portal?.account && (
              <span
                className={`rounded-pill px-2 py-0.5 text-[11px] font-medium ${
                  portal.account.active === 1
                    ? 'bg-success-soft text-success-ink'
                    : 'bg-error-soft text-error-ink'
                }`}
              >
                {portal.account.active === 1 ? 'Portal Active' : 'Deactivated'}
              </span>
            )}
          </div>

          {issuedPinOnce && (
            <div className="rounded-input border-2 border-accent bg-accent-soft/40 p-3 space-y-1">
              <p className="font-semibold text-ink">Temporary Generated PIN (Shown Once Only)</p>
              <p className="font-mono text-lg font-bold tracking-[0.25em] text-accent">{issuedPinOnce}</p>
              <p className="text-[11px] text-ink-2">
                Share this PIN privately with {resident.full_name}. For security, plaintext PINs are never stored.
              </p>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={customPin}
              onChange={(e) => setCustomPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
              placeholder="Optional 4–6 digit PIN (leave blank to auto-generate)"
              className="flex-1 rounded-input border border-rule bg-surface px-3 py-1.5 font-mono text-xs text-ink"
            />
            {!portal?.hasAccount ? (
              <Button variant="primary" size="sm" loading={busyPortal} onClick={() => void handleCreatePortal()}>
                <Plus className="h-3.5 w-3.5" />
                <span>Create Portal Account</span>
              </Button>
            ) : (
              <Button variant="secondary" size="sm" loading={busyPortal} onClick={() => void handleResetPin()}>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reset PIN</span>
              </Button>
            )}
          </div>

          {portal?.hasAccount && portal.account && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="secondary" size="sm" loading={busyPortal} onClick={() => void handleIssueQr()}>
                <QrCode className="h-3.5 w-3.5 text-accent" />
                <span>
                  {portal.qrCredentials.some((q) => q.active === 1) ? 'Regenerate QR Wristband' : 'Generate QR Wristband'}
                </span>
              </Button>
              {portal.qrCredentials.some((q) => q.active === 1) && (
                <Button variant="secondary" size="sm" loading={busyPortal} onClick={() => void handleRevokeQr()}>
                  <ShieldOff className="h-3.5 w-3.5 text-error" />
                  <span>Revoke Active QR</span>
                </Button>
              )}
              <Button variant="secondary" size="sm" loading={busyPortal} onClick={() => void handleTogglePortalStatus()}>
                <span>{portal.account.active === 1 ? 'Deactivate Portal' : 'Activate Portal'}</span>
              </Button>
            </div>
          )}

          {portal && portal.qrCredentials.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-rule">
              <p className="text-[11px] font-medium text-muted">Issued QR Credentials</p>
              {portal.qrCredentials.slice(0, 3).map((qr) => (
                <div key={qr.id} className="flex items-center justify-between text-[11px] font-mono text-ink-2">
                  <span>{qr.token_preview} ({qr.label})</span>
                  <span className={qr.active === 1 ? 'text-success-ink' : 'text-error-ink'}>
                    {qr.active === 1 ? 'Active' : 'Revoked'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. Clinical Vitals Recording & History */}
      <div className="space-y-3 rounded-card border border-rule bg-paper p-4">
        <h3 className="font-display text-sm font-bold text-ink flex items-center gap-1.5">
          <Activity className="h-4 w-4 text-accent" />
          <span>Resident Vitals</span>
        </h3>

        {canRecordVitals && (
          <form onSubmit={(e) => void handleSaveVitals(e)} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <input
              type="number"
              placeholder="Systolic BP"
              value={vitalsForm.systolic_bp}
              onChange={(e) => setVitalsForm({ ...vitalsForm, systolic_bp: e.target.value })}
              className="rounded-input border border-rule bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
            <input
              type="number"
              placeholder="Diastolic BP"
              value={vitalsForm.diastolic_bp}
              onChange={(e) => setVitalsForm({ ...vitalsForm, diastolic_bp: e.target.value })}
              className="rounded-input border border-rule bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
            <input
              type="number"
              placeholder="Pulse (bpm)"
              value={vitalsForm.pulse_bpm}
              onChange={(e) => setVitalsForm({ ...vitalsForm, pulse_bpm: e.target.value })}
              className="rounded-input border border-rule bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
            <input
              type="number"
              step="0.1"
              placeholder="Temp (°C)"
              value={vitalsForm.temperature_c}
              onChange={(e) => setVitalsForm({ ...vitalsForm, temperature_c: e.target.value })}
              className="rounded-input border border-rule bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
            <input
              type="number"
              step="0.1"
              placeholder="Glucose (mg/dL)"
              value={vitalsForm.blood_glucose_mg_dl}
              onChange={(e) => setVitalsForm({ ...vitalsForm, blood_glucose_mg_dl: e.target.value })}
              className="rounded-input border border-rule bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
            <input
              type="number"
              placeholder="SpO2 (%)"
              value={vitalsForm.oxygen_sat_pct}
              onChange={(e) => setVitalsForm({ ...vitalsForm, oxygen_sat_pct: e.target.value })}
              className="rounded-input border border-rule bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
            <input
              type="number"
              step="0.1"
              placeholder="Weight (kg)"
              value={vitalsForm.weight_kg}
              onChange={(e) => setVitalsForm({ ...vitalsForm, weight_kg: e.target.value })}
              className="rounded-input border border-rule bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
            <input
              type="text"
              placeholder="Observation note"
              value={vitalsForm.notes}
              onChange={(e) => setVitalsForm({ ...vitalsForm, notes: e.target.value })}
              className="col-span-2 rounded-input border border-rule bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
            <div className="col-span-2 sm:col-span-3 flex justify-end">
              <Button type="submit" variant="primary" size="sm" loading={savingVitals}>
                <Plus className="h-3.5 w-3.5" />
                <span>Save Vitals Reading</span>
              </Button>
            </div>
          </form>
        )}

        {vitals.length === 0 ? (
          <p className="text-muted">No reading recorded yet for this resident.</p>
        ) : (
          <div className="space-y-1.5">
            {vitals.slice(0, 3).map((v) => (
              <div key={v.id} className="rounded-input border border-rule bg-surface px-3 py-2 text-[11px] space-y-0.5">
                <p className="font-mono text-muted">
                  {formatAdministeredAt(v.recorded_at)} · {v.recorded_by_name}
                </p>
                <p className="text-ink">
                  {v.systolic_bp !== null && v.diastolic_bp !== null ? `BP ${v.systolic_bp}/${v.diastolic_bp} mmHg · ` : ''}
                  {v.pulse_bpm !== null ? `Pulse ${v.pulse_bpm} bpm · ` : ''}
                  {v.temperature_c !== null ? `Temp ${v.temperature_c}°C · ` : ''}
                  {v.blood_glucose_mg_dl !== null ? `Glucose ${v.blood_glucose_mg_dl} mg/dL · ` : ''}
                  {v.oxygen_sat_pct !== null ? `SpO2 ${v.oxygen_sat_pct}%` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Shared Notes, My Needs & Recent SOS */}
      <div className="space-y-3">
        {sosEvents.filter((s) => s.status !== 'Resolved').length > 0 && (
          <div className="rounded-input border border-error/40 bg-error-soft p-3 text-error-ink flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>Active Resident SOS Event(s) on file — review on Escalations Panel.</span>
          </div>
        )}

        <h3 className="font-display text-sm font-bold text-ink flex items-center gap-1.5">
          <MessageSquare className="h-4 w-4 text-accent" />
          <span>Resident Needs &amp; Shared Notes</span>
        </h3>

        {needs.length === 0 && notes.length === 0 ? (
          <p className="text-muted">No shared notes or needs submitted yet.</p>
        ) : (
          <div className="space-y-2">
            {needs.map((need) => (
              <div key={`need-${need.id}`} className="rounded-input border border-rule bg-surface p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">{need.title}</p>
                    <p className="text-[11px] text-muted">
                      Need ({need.urgency}) · Status: {need.status}
                    </p>
                  </div>
                  {canRespondNotes && need.status !== 'Completed' && (
                    <div className="flex gap-1.5">
                      {need.status === 'Open' && (
                        <Button size="sm" variant="secondary" onClick={() => void handleUpdateNeed(need.id, 'In Progress')}>
                          Start
                        </Button>
                      )}
                      <Button size="sm" variant="primary" onClick={() => void handleUpdateNeed(need.id, 'Completed')}>
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Done</span>
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {notes.map((n) => (
              <div key={`note-${n.id}`} className="rounded-input border border-rule bg-surface p-3 space-y-2">
                <div>
                  <p className="font-semibold text-ink">{n.title}</p>
                  <p className="text-ink-2 mt-0.5">{n.content}</p>
                </div>
                {n.staff_response && (
                  <p className="text-[11px] text-accent">
                    Response ({n.responded_by_name}): {n.staff_response}
                  </p>
                )}
                {canRespondNotes && n.status !== 'Resolved' && (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={replyDrafts[n.id] || ''}
                      onChange={(e) => setReplyDrafts({ ...replyDrafts, [n.id]: e.target.value })}
                      placeholder="Reply to resident..."
                      className="flex-1 rounded-input border border-rule bg-paper px-2.5 py-1 text-xs text-ink"
                    />
                    <Button size="sm" variant="secondary" onClick={() => void handleReplyNote(n.id, 'Resolved')}>
                      Reply
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <QrWristbandModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        residentName={resident.full_name}
        residentCode={resident.resident_code}
        roomNumber={resident.room_number}
        qrPayload={issuedQrPayload}
      />
    </div>
  );
};
