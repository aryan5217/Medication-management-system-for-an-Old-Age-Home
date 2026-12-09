import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  HeartPulse,
  Lock,
  Phone,
  Pill,
  Plus,
  RefreshCw,
  ShieldAlert,
  Stethoscope,
  Trash2,
  User,
  Users,
  Video,
} from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { useAlertBadge } from '../context/AlertBadgeContext';
import {
  ResidentContactTarget,
  ResidentNeedItem,
  ResidentNote,
  ResidentPortalOverview,
  ResidentSosResponse,
} from '../types';
import { Avatar } from '../components/Avatar';
import { FoodTimingBadge } from '../components/FoodTimingBadge';
import { StatusBadge } from '../components/StatusBadge';
import { ResidentVoiceAssistant } from '../components/ResidentVoiceAssistant';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { formatAdministeredAt } from '../utils/date';

export const ResidentPortalPage: React.FC = () => {
  const { showToast } = useToast();
  const { refreshMeta } = useAlertBadge();

  const [overview, setOverview] = useState<ResidentPortalOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [medFilter, setMedFilter] = useState<'all' | 'taken' | 'pending' | 'missed'>('all');
  const [sosLoading, setSosLoading] = useState(false);
  const [latestSosBanner, setLatestSosBanner] = useState<ResidentSosResponse | null>(null);

  // Personal Notes state
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [notePrivate, setNotePrivate] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [noteSaving, setNoteSaving] = useState(false);
  const [deleteNoteTarget, setDeleteNoteTarget] = useState<ResidentNote | null>(null);

  // My Needs state
  const [needTitle, setNeedTitle] = useState('');
  const [needCategory, setNeedCategory] = useState('assistance');
  const [needUrgency, setNeedUrgency] = useState<'Normal' | 'Soon' | 'Urgent'>('Normal');
  const [needDetails, setNeedDetails] = useState('');
  const [needSaving, setNeedSaving] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<ResidentPortalOverview>('/resident-portal/overview');
      setOverview(data);
      void refreshMeta();
    } catch {
      showToast('error', 'Could not load your portal overview');
    } finally {
      setLoading(false);
    }
  }, [refreshMeta, showToast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleDirectSos = async () => {
    setSosLoading(true);
    try {
      const { data } = await api.post<{ isEmergency: boolean; emergency: ResidentSosResponse }>(
        '/resident-portal/sos',
        { message: 'Resident pressed the urgent SOS help button on their dashboard.' }
      );
      setLatestSosBanner(data.emergency);
      showToast('error', 'Emergency SOS Sent', 'Your Nurse and Doctor have been alerted.');
      void loadOverview();
    } catch {
      showToast('error', 'Could not send SOS online — please call the nurse desk directly.');
    } finally {
      setSosLoading(false);
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) return;
    setNoteSaving(true);
    try {
      if (editingNoteId) {
        await api.patch(`/resident-portal/notes/${editingNoteId}`, {
          title: noteTitle.trim(),
          content: noteContent.trim(),
          is_private: notePrivate,
        });
        showToast('success', 'Note updated');
      } else {
        await api.post('/resident-portal/notes', {
          title: noteTitle.trim(),
          content: noteContent.trim(),
          is_private: notePrivate,
        });
        showToast('success', 'Note saved');
      }
      setNoteTitle('');
      setNoteContent('');
      setNotePrivate(false);
      setEditingNoteId(null);
      void loadOverview();
    } catch {
      showToast('error', 'Could not save personal note');
    } finally {
      setNoteSaving(false);
    }
  };

  const handleDeleteNote = async () => {
    if (!deleteNoteTarget) return;
    try {
      await api.delete(`/resident-portal/notes/${deleteNoteTarget.id}`);
      showToast('success', 'Note removed');
      setDeleteNoteTarget(null);
      void loadOverview();
    } catch {
      showToast('error', 'Could not delete note');
    }
  };

  const handleAddNeed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!needTitle.trim()) return;
    setNeedSaving(true);
    try {
      await api.post('/resident-portal/needs', {
        title: needTitle.trim(),
        category: needCategory,
        urgency: needUrgency,
        details: needDetails.trim(),
      });
      setNeedTitle('');
      setNeedDetails('');
      setNeedUrgency('Normal');
      showToast('success', 'Request added to My Needs');
      void loadOverview();
    } catch {
      showToast('error', 'Could not add request');
    } finally {
      setNeedSaving(false);
    }
  };

  const handleDeleteNeed = async (need: ResidentNeedItem) => {
    try {
      await api.delete(`/resident-portal/needs/${need.id}`);
      showToast('success', 'Request removed');
      void loadOverview();
    } catch {
      showToast('error', 'Could not remove request');
    }
  };

  if (loading && !overview) {
    return (
      <div className="py-16 text-center text-base text-muted">
        Loading your daily health summary…
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="rounded-card border border-rule bg-surface p-8 text-center space-y-4">
        <p className="text-lg font-medium text-ink">Unable to load your health portal.</p>
        <Button onClick={() => void loadOverview()}>Try Again</Button>
      </div>
    );
  }

  const { resident, summary, todayMedicines, latestVital, notes, needs, activeSos, contacts } = overview;
  const firstName = resident.full_name.split(/\s+/)[0] || resident.full_name;

  const filteredMeds = todayMedicines.filter((m) => {
    if (medFilter === 'taken') return m.status === 'Administered' || m.recorded_outcome === 'Administered';
    if (medFilter === 'pending') return m.status === 'Scheduled' || m.status === 'Pending';
    if (medFilter === 'missed') return ['Overdue', 'Missed', 'Refused', 'Withheld'].includes(m.status);
    return true;
  });

  const vitalCards = [
    {
      label: 'Blood Pressure',
      value:
        latestVital && latestVital.systolic_bp !== null && latestVital.diastolic_bp !== null
          ? `${latestVital.systolic_bp}/${latestVital.diastolic_bp} mmHg`
          : 'No reading recorded',
      hasReading: Boolean(latestVital && latestVital.systolic_bp !== null && latestVital.diastolic_bp !== null),
    },
    {
      label: 'Pulse',
      value:
        latestVital && latestVital.pulse_bpm !== null
          ? `${latestVital.pulse_bpm} bpm`
          : 'No reading recorded',
      hasReading: Boolean(latestVital && latestVital.pulse_bpm !== null),
    },
    {
      label: 'Temperature',
      value:
        latestVital && latestVital.temperature_c !== null
          ? `${latestVital.temperature_c} °C`
          : 'No reading recorded',
      hasReading: Boolean(latestVital && latestVital.temperature_c !== null),
    },
    {
      label: 'Blood Glucose',
      value:
        latestVital && latestVital.blood_glucose_mg_dl !== null
          ? `${latestVital.blood_glucose_mg_dl} mg/dL`
          : 'No reading recorded',
      hasReading: Boolean(latestVital && latestVital.blood_glucose_mg_dl !== null),
    },
    {
      label: 'Oxygen Saturation',
      value:
        latestVital && latestVital.oxygen_sat_pct !== null
          ? `${latestVital.oxygen_sat_pct}%`
          : 'No reading recorded',
      hasReading: Boolean(latestVital && latestVital.oxygen_sat_pct !== null),
    },
    {
      label: 'Weight',
      value:
        latestVital && latestVital.weight_kg !== null
          ? `${latestVital.weight_kg} kg`
          : 'No reading recorded',
      hasReading: Boolean(latestVital && latestVital.weight_kg !== null),
    },
  ];

  const contactEntries: Array<{ key: string; icon: React.ReactNode; target: ResidentContactTarget }> = [
    { key: 'doctor', icon: <Stethoscope className="h-6 w-6 text-accent" />, target: contacts.doctor },
    { key: 'nurse', icon: <HeartPulse className="h-6 w-6 text-accent" />, target: contacts.nurse },
    { key: 'caregiver', icon: <User className="h-6 w-6 text-accent" />, target: contacts.caregiver },
    { key: 'family', icon: <Users className="h-6 w-6 text-accent" />, target: contacts.family },
  ];

  return (
    <div className="space-y-8 pb-8">
      {/* 1. Welcome Hero & Immediate SOS Action */}
      <section className="rounded-card border-2 border-rule bg-surface p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-start sm:items-center gap-4">
          <Avatar name={resident.full_name} photoUrl={resident.photo_url} size="xl" />
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
              Welcome, {resident.full_name}
            </h1>
            <p className="text-base text-ink-2">
              Room <span className="font-mono font-semibold">{resident.room_number}</span> · {resident.wing} ·{' '}
              <span className="font-mono">{overview.date}</span>
            </p>
            <p className="text-sm text-muted">
              Allergies: <span className="font-medium text-ink">{resident.allergies || 'None documented'}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => void loadOverview()}
            className="min-h-[52px] text-base"
          >
            <RefreshCw className="h-5 w-5" />
            <span>Refresh</span>
          </Button>
          <Button
            type="button"
            variant="danger"
            size="md"
            loading={sosLoading}
            onClick={() => void handleDirectSos()}
            className="min-h-[56px] px-6 text-base font-bold"
          >
            <ShieldAlert className="h-6 w-6" />
            <span>SOS — Urgent Help</span>
          </Button>
        </div>
      </section>

      {/* Active SOS Notice if triggered via button or AI */}
      {(latestSosBanner || activeSos.length > 0) && (
        <div
          role="alert"
          className="rounded-card border-2 border-error bg-error-soft p-5 space-y-2 text-error-ink"
        >
          <div className="flex items-center gap-2.5 font-display text-lg font-bold">
            <ShieldAlert className="h-6 w-6 shrink-0" />
            <span>
              Urgent Care Alert Active (
              {latestSosBanner
                ? `SOS #${latestSosBanner.sosId} · ${latestSosBanner.notificationMode === 'simulated' ? 'Simulated Delivery' : 'Live Delivery'}`
                : `${activeSos.length} active alert`}
              )
            </span>
          </div>
          <p className="text-base text-ink">
            Your Nurse and Doctor have been notified. Please remain seated comfortably until a team member arrives.
          </p>
        </div>
      )}

      {/* 2. Clear High-Contrast Medicine Status Summary Cards */}
      <section aria-label="Today's Medicine Summary" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setMedFilter('all')}
          className={`rounded-card border-2 p-5 text-left transition-colors ${
            medFilter === 'all' ? 'border-accent bg-paper-2' : 'border-rule bg-surface hover:border-accent/50'
          }`}
        >
          <div className="flex items-center justify-between text-sm font-medium text-muted">
            <span>Today&apos;s Medicines</span>
            <Pill className="h-5 w-5 text-accent" />
          </div>
          <p className="font-display text-3xl font-bold text-ink mt-2 tabular-nums">{summary.totalToday}</p>
          <p className="text-xs text-muted mt-1">Total scheduled today</p>
        </button>

        <button
          type="button"
          onClick={() => setMedFilter('taken')}
          className={`rounded-card border-2 p-5 text-left transition-colors ${
            medFilter === 'taken' ? 'border-success bg-success-soft/60' : 'border-rule bg-surface hover:border-success/60'
          }`}
        >
          <div className="flex items-center justify-between text-sm font-semibold text-success-ink">
            <span>Taken</span>
            <CheckCircle2 className="h-5 w-5 text-success" />
          </div>
          <p className="font-display text-3xl font-bold text-success mt-2 tabular-nums">{summary.takenCount}</p>
          <p className="text-xs text-ink-2 mt-1">Verified in MAR</p>
        </button>

        <button
          type="button"
          onClick={() => setMedFilter('pending')}
          className={`rounded-card border-2 p-5 text-left transition-colors ${
            medFilter === 'pending' ? 'border-warning bg-warning-soft/60' : 'border-rule bg-surface hover:border-warning/60'
          }`}
        >
          <div className="flex items-center justify-between text-sm font-semibold text-warning-ink">
            <span>Pending</span>
            <Clock className="h-5 w-5 text-warning" />
          </div>
          <p className="font-display text-3xl font-bold text-warning-ink mt-2 tabular-nums">{summary.pendingCount}</p>
          <p className="text-xs text-ink-2 mt-1">Upcoming or waiting</p>
        </button>

        <button
          type="button"
          onClick={() => setMedFilter('missed')}
          className={`rounded-card border-2 p-5 text-left transition-colors ${
            medFilter === 'missed' ? 'border-error bg-error-soft/70' : 'border-rule bg-surface hover:border-error/60'
          }`}
        >
          <div className="flex items-center justify-between text-sm font-semibold text-error-ink">
            <span>Missed / Exception</span>
            <AlertCircle className="h-5 w-5 text-error" />
          </div>
          <p className="font-display text-3xl font-bold text-error mt-2 tabular-nums">
            {summary.missedCount + summary.exceptionCount}
          </p>
          <p className="text-xs text-ink-2 mt-1">
            {summary.missedCount} missed · {summary.exceptionCount} refused/held
          </p>
        </button>
      </section>

      {/* 3. Today's Medication Schedule & MAR Outcomes */}
      <section className="rounded-card border border-rule bg-surface p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-ink">Today&apos;s Medicines</h2>
            <p className="text-sm text-muted">
              Shows verified Medication Administration Records only. No dose is marked taken automatically.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['all', 'taken', 'pending', 'missed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setMedFilter(tab)}
                className={`min-h-[40px] rounded-pill border px-4 text-sm font-medium capitalize transition-colors ${
                  medFilter === tab
                    ? 'border-accent bg-accent text-accent-ink'
                    : 'border-rule bg-paper-2 text-ink hover:bg-paper-3'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filteredMeds.length === 0 ? (
          <div className="rounded-input border border-rule bg-paper-2 p-6 text-center text-base text-muted">
            No medicines match this filter today.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredMeds.map((med) => {
              const isTaken = med.status === 'Administered' || med.recorded_outcome === 'Administered';
              const isMissed = med.status === 'Overdue' || med.status === 'Missed';
              return (
                <div
                  key={med.id}
                  className={`rounded-card border-2 p-4 space-y-3 ${
                    isTaken
                      ? 'border-success/40 bg-success-soft/20'
                      : isMissed
                      ? 'border-error/45 bg-error-soft/25'
                      : 'border-rule bg-paper'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-semibold text-accent">{med.scheduled_time}</p>
                      <h3 className="font-display text-lg font-bold text-ink mt-0.5">{med.medicine_name}</h3>
                      <p className="text-sm text-ink-2">
                        {med.dosage} · {med.route}
                      </p>
                    </div>
                    <StatusBadge status={med.status} />
                  </div>

                  <FoodTimingBadge
                    foodTiming={med.food_timing}
                    label={med.food_timing_label}
                    reminder={med.food_timing_reminder}
                    needsReview={med.needs_food_review}
                    showReminder
                  />

                  <div className="text-sm space-y-1 text-ink-2">
                    <p>
                      <span className="font-medium text-ink">Instructions:</span>{' '}
                      {med.instructions || 'Follow prescribed schedule.'}
                    </p>
                    <p>
                      <span className="font-medium text-ink">Purpose:</span>{' '}
                      {med.indication?.trim()
                        ? med.indication
                        : 'Not specified in medication record (confirm with your doctor)'}
                    </p>
                    {med.administered_at && (
                      <p className="font-mono text-xs text-success-ink font-medium pt-1">
                        Recorded {med.recorded_outcome || med.status} at {formatAdministeredAt(med.administered_at)}
                        {med.administered_by_name ? ` by ${med.administered_by_name}` : ''}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. AI Health Assistant + Voice Companion */}
      <ResidentVoiceAssistant
        residentFirstName={firstName}
        onEmergencyTriggered={(sos) => {
          setLatestSosBanner(sos);
          void loadOverview();
        }}
      />

      {/* 5. One-Tap Contact Care Team & Family */}
      <section className="rounded-card border border-rule bg-surface p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="font-display text-xl font-bold text-ink">One-Tap Contact Care &amp; Family</h2>
          <p className="text-sm text-muted">
            Tap Call or Video Call to open your device&apos;s phone or meeting app when contact details are configured.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {contactEntries.map(({ key, icon, target }) => (
            <div
              key={key}
              className="rounded-card border-2 border-rule bg-paper p-4 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <div className="rounded-input bg-paper-2 border border-rule p-2.5 shrink-0">{icon}</div>
                <div className="min-w-0">
                  <p className="text-xs font-mono text-muted">{target.role}</p>
                  <p className="font-display text-base font-bold text-ink leading-snug">{target.name}</p>
                  <p className="text-xs font-mono text-ink-2 mt-0.5">
                    {target.phone ? target.phone : 'No phone number on file'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {target.phone ? (
                  <a
                    href={`tel:${target.phone.replace(/[^\d+]/g, '')}`}
                    className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-input bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink hover:opacity-95"
                  >
                    <Phone className="h-4 w-4" />
                    <span>Call {target.role}</span>
                  </a>
                ) : (
                  <div className="rounded-input border border-rule bg-paper-2 px-3 py-2.5 text-center text-xs text-muted">
                    Phone unavailable — ask facility desk
                  </div>
                )}

                {target.videoUrl ? (
                  <a
                    href={target.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-input border border-rule bg-surface px-4 py-2 text-sm font-medium text-ink hover:border-accent"
                  >
                    <Video className="h-4 w-4 text-accent" />
                    <span>Open Video Call</span>
                  </a>
                ) : (
                  <p className="text-[11px] text-center text-muted">Video link not configured</p>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Recorded Vitals */}
      <section className="rounded-card border border-rule bg-surface p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Activity className="h-5 w-5 text-accent" />
            <div>
              <h2 className="font-display text-xl font-bold text-ink">Latest Recorded Vitals</h2>
              <p className="text-sm text-muted">
                {latestVital
                  ? `Recorded ${formatAdministeredAt(latestVital.recorded_at)}${
                      latestVital.recorded_by_name ? ` by ${latestVital.recorded_by_name}` : ''
                    }`
                  : 'No vitals have been recorded yet.'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {vitalCards.map((v) => (
            <div key={v.label} className="rounded-card border border-rule bg-paper p-4 space-y-1">
              <p className="text-sm font-medium text-muted">{v.label}</p>
              <p
                className={`font-display text-2xl font-bold ${
                  v.hasReading ? 'text-ink tabular-nums' : 'text-muted text-base font-normal'
                }`}
              >
                {v.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 7 & 8. Personal Notes & My Needs List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Personal Notes */}
        <section className="rounded-card border border-rule bg-surface p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-ink">Personal Notes</h2>
              <p className="text-sm text-muted">
                Record how you feel or reminders for yourself or your nurse.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleSaveNote(e)} className="space-y-3 rounded-card border border-rule bg-paper-2 p-4">
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Note title (e.g., Feeling tired after lunch)"
              required
              className="w-full min-h-[48px] rounded-input border border-rule bg-surface px-3.5 py-2.5 text-base text-ink"
            />
            <textarea
              rows={3}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Write your note here…"
              required
              className="w-full rounded-input border border-rule bg-surface px-3.5 py-2.5 text-base text-ink"
            />
            <label className="flex items-center gap-2.5 text-sm text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={notePrivate}
                onChange={(e) => setNotePrivate(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              <Lock className="h-4 w-4 text-muted" />
              <span>Keep private (only visible to you, hidden from care staff)</span>
            </label>
            <div className="flex justify-end gap-2">
              {editingNoteId && (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    setEditingNoteId(null);
                    setNoteTitle('');
                    setNoteContent('');
                    setNotePrivate(false);
                  }}
                >
                  Cancel
                </Button>
              )}
              <Button type="submit" variant="primary" size="md" loading={noteSaving} className="min-h-[48px]">
                <Plus className="h-4 w-4" />
                <span>{editingNoteId ? 'Save Note' : 'Add Note'}</span>
              </Button>
            </div>
          </form>

          <div className="space-y-3">
            {notes.length === 0 ? (
              <p className="text-sm text-muted py-2">You have not written any personal notes yet.</p>
            ) : (
              notes.map((n) => (
                <div key={n.id} className="rounded-card border border-rule bg-paper p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold text-ink">{n.title}</h3>
                        {n.is_private === 1 ? (
                          <span className="inline-flex items-center gap-1 rounded-pill bg-paper-2 border border-rule px-2 py-0.5 text-[11px] font-medium text-muted">
                            <Lock className="h-3 w-3" /> Private
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-pill bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                            Shared with nurse · {n.status}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-ink-2 mt-1">{n.content}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit note ${n.title}`}
                        onClick={() => {
                          setEditingNoteId(n.id);
                          setNoteTitle(n.title);
                          setNoteContent(n.content);
                          setNotePrivate(n.is_private === 1);
                        }}
                        className="rounded-input p-2 text-muted hover:text-ink hover:bg-paper-2"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete note ${n.title}`}
                        onClick={() => setDeleteNoteTarget(n)}
                        className="rounded-input p-2 text-muted hover:text-error hover:bg-error-soft"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {n.staff_response && (
                    <div className="rounded-input bg-paper-2 border border-rule px-3 py-2 text-xs text-ink">
                      <span className="font-semibold text-accent">
                        Reply from {n.responded_by_name || 'Care Team'}:
                      </span>{' '}
                      {n.staff_response}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* My Needs List */}
        <section className="rounded-card border border-rule bg-surface p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-accent" />
            <div>
              <h2 className="font-display text-xl font-bold text-ink">My Needs List</h2>
              <p className="text-sm text-muted">
                Request spectacles, walking assistance, family calls, or comfort items.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleAddNeed(e)} className="space-y-3 rounded-card border border-rule bg-paper-2 p-4">
            <input
              type="text"
              value={needTitle}
              onChange={(e) => setNeedTitle(e.target.value)}
              placeholder="What do you need? (e.g., Need assistance walking)"
              required
              className="w-full min-h-[48px] rounded-input border border-rule bg-surface px-3.5 py-2.5 text-base text-ink"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                aria-label="Need category"
                value={needCategory}
                onChange={(e) => setNeedCategory(e.target.value)}
                className="min-h-[46px] rounded-input border border-rule bg-surface px-3 text-sm text-ink"
              >
                <option value="assistance">Walking / Mobility Help</option>
                <option value="item">Spectacles / Personal Item</option>
                <option value="family">Speak with Family</option>
                <option value="comfort">Comfort / Discomfort</option>
              </select>
              <select
                aria-label="Need urgency"
                value={needUrgency}
                onChange={(e) => setNeedUrgency(e.target.value as 'Normal' | 'Soon' | 'Urgent')}
                className="min-h-[46px] rounded-input border border-rule bg-surface px-3 text-sm text-ink"
              >
                <option value="Normal">Normal</option>
                <option value="Soon">Soon</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
            <input
              type="text"
              value={needDetails}
              onChange={(e) => setNeedDetails(e.target.value)}
              placeholder="Optional extra details…"
              className="w-full min-h-[44px] rounded-input border border-rule bg-surface px-3.5 py-2 text-sm text-ink"
            />
            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="md" loading={needSaving} className="min-h-[48px]">
                <Plus className="h-4 w-4" />
                <span>Send Request to Care Team</span>
              </Button>
            </div>
          </form>

          <div className="space-y-3">
            {needs.length === 0 ? (
              <p className="text-sm text-muted py-2">No active requests in your Needs list.</p>
            ) : (
              needs.map((need) => (
                <div key={need.id} className="rounded-card border border-rule bg-paper p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-bold text-ink">{need.title}</span>
                      <span className="rounded-pill bg-paper-2 border border-rule px-2 py-0.5 text-xs font-medium text-ink-2">
                        {need.urgency}
                      </span>
                      <span className="rounded-pill bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">
                        {need.status}
                      </span>
                    </div>
                    {need.details && <p className="text-sm text-ink-2">{need.details}</p>}
                    {need.staff_note && (
                      <p className="text-xs text-success-ink mt-1">
                        Staff note ({need.resolved_by_name || 'Care Team'}): {need.staff_note}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove need ${need.title}`}
                    onClick={() => void handleDeleteNeed(need)}
                    className="rounded-input p-2 text-muted hover:text-error hover:bg-error-soft shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteNoteTarget)}
        onClose={() => setDeleteNoteTarget(null)}
        onConfirm={() => void handleDeleteNote()}
        title="Delete personal note"
        description={deleteNoteTarget ? `Remove "${deleteNoteTarget.title}" permanently?` : ''}
        confirmLabel="Delete note"
      />
    </div>
  );
};
