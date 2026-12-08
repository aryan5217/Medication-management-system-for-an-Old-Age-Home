import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, UserCheck } from 'lucide-react';
import { Modal } from './Modal';
import { Avatar } from './Avatar';
import { Button } from './ui/Button';
import { FoodTimingBadge } from './FoodTimingBadge';
import { ScheduleDose } from '../types';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { useAlertBadge } from '../context/AlertBadgeContext';
import { getLocalDateTimeInput, localDateTimeInputToIso } from '../utils/date';

interface DoseAdminModalProps {
  dose: ScheduleDose | null;
  onClose: () => void;
  onRecorded: () => void;
}

export const DoseAdminModal: React.FC<DoseAdminModalProps> = ({ dose, onClose, onRecorded }) => {
  const { showToast } = useToast();
  const { refreshMeta } = useAlertBadge();
  const [outcome, setOutcome] = useState<'Administered' | 'Refused' | 'Withheld'>('Administered');
  const [administeredAt, setAdministeredAt] = useState('');
  const [witnessName, setWitnessName] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (dose) {
      setOutcome('Administered');
      setAdministeredAt(getLocalDateTimeInput());
      setWitnessName('');
      setClinicalNotes('');
      setIdentityConfirmed(false);
      setError('');
    }
  }, [dose]);

  if (!dose) return null;

  const hasAllergy =
    dose.allergies &&
    dose.allergies.toLowerCase() !== 'none documented' &&
    dose.allergies.toLowerCase() !== 'none';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!identityConfirmed) {
      setError('Please confirm the resident identity verification checkbox before recording.');
      return;
    }
    if ((outcome === 'Refused' || outcome === 'Withheld') && !clinicalNotes.trim()) {
      setError(`Please document the clinical reason why this dose was ${outcome.toLowerCase()}.`);
      return;
    }

    const administeredAtIso = localDateTimeInputToIso(administeredAt);
    if (!administeredAtIso) {
      setError('Please enter a valid administration date and time.');
      return;
    }

    setSaving(true);
    try {
      await api.post('/administrations', {
        schedule_id: dose.id,
        outcome,
        administered_at: administeredAtIso,
        witness_name: witnessName,
        clinical_notes: clinicalNotes,
      });
      showToast('success', `Dose marked ${outcome}`, `${dose.resident_name}, ${dose.medicine_name}`);
      refreshMeta();
      onRecorded();
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Could not record administration.';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(dose)}
      onClose={onClose}
      title="Record Medication Administration"
      subtitle={`${dose.resident_name} (${dose.resident_code}) • Room ${dose.room_number}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Visual Identity Verification Banner */}
        <div className="rounded-card border border-accent/25 bg-paper-2 p-3.5 flex items-center gap-3.5">
          <Avatar name={dose.resident_name} photoUrl={dose.resident_photo_url} size="lg" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-accent">
              <UserCheck className="h-3.5 w-3.5" />
              <span>Visual identity check</span>
            </div>
            <p className="font-display text-sm font-bold text-ink truncate mt-0.5">
              {dose.resident_name}
            </p>
            <p className="font-mono text-xs text-muted">
              {dose.resident_code}, Room {dose.room_number} ({dose.wing})
            </p>
            {!dose.resident_photo_url && (
              <p className="text-xs text-muted mt-1">
                No portrait uploaded yet; verify wristband or room chart.
              </p>
            )}
          </div>
        </div>

        {/* Pharmacy Label Clinical Summary */}
        <div className="rounded-card border border-dashed border-rule bg-paper p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-base font-bold text-ink">
              {dose.medicine_name}
            </span>
            <span className="font-mono text-xs text-success-ink bg-success-soft px-2.5 py-0.5 rounded-pill">
              Scheduled {dose.scheduled_time}
            </span>
          </div>
          <div className="text-xs text-muted flex flex-wrap gap-x-4 gap-y-1">
            <span>
              Dose: <strong className="font-mono text-ink">{dose.dosage}</strong>
            </span>
            <span>
              Route: <strong className="text-ink">{dose.route}</strong>
            </span>
            {typeof dose.stock_quantity === 'number' && (
              <span>
                Dispensary:{' '}
                <strong className="font-mono text-ink">
                  {dose.stock_quantity} {dose.stock_unit}
                </strong>
              </span>
            )}
          </div>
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
            <p className="text-xs text-ink bg-surface border border-rule rounded-input px-3 py-2">
              Instruction: {dose.instructions}
            </p>
          )}
          {hasAllergy && (
            <div className="flex items-center gap-2 rounded-input border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning-ink">
              <ShieldAlert className="h-4 w-4 text-warning shrink-0" />
              <span>
                Allergy alert: <strong>{dose.allergies}</strong>
              </span>
            </div>
          )}
        </div>

        {/* Confirm Identity Checkbox */}
        <label className="flex items-start gap-2.5 rounded-input border border-rule bg-surface p-3 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={identityConfirmed}
            onChange={(e) => setIdentityConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-rule accent-accent"
          />
          <span className="text-xs text-ink leading-snug">
            I confirm the resident&apos;s identity ({dose.resident_photo_url ? 'matched against portrait photo' : 'matched against ID/room'}) and verified medication dosage.
          </span>
        </label>

        {/* Outcome Selection */}
        <div>
          <label className="block text-xs font-medium text-ink mb-2">
            Actual administration outcome *
          </label>
          <div className="grid grid-cols-3 gap-2.5">
            {(['Administered', 'Refused', 'Withheld'] as const).map((choice) => {
              const selected = outcome === choice;
              const activeClass =
                choice === 'Administered'
                  ? 'border-accent bg-success-soft text-success-ink'
                  : choice === 'Refused'
                  ? 'border-error bg-error-soft text-error-ink'
                  : 'border-warning bg-warning-soft text-warning-ink';

              return (
                <button
                  key={choice}
                  type="button"
                  onClick={() => setOutcome(choice)}
                  className={`min-h-[40px] rounded-input border px-3 py-2 text-xs font-medium transition-colors duration-micro ${
                    selected
                      ? activeClass
                      : 'border-rule bg-surface text-muted hover:text-ink hover:border-ink/30'
                  }`}
                >
                  {choice}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Actual date &amp; time *
            </label>
            <input
              type="datetime-local"
              required
              value={administeredAt}
              onChange={(e) => setAdministeredAt(e.target.value)}
              className="w-full min-h-[40px] rounded-input border border-muted/50 bg-surface px-3 py-2 text-xs text-ink font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Witness / co-signer (optional)
            </label>
            <input
              type="text"
              value={witnessName}
              onChange={(e) => setWitnessName(e.target.value)}
              placeholder="Marcus Thorne"
              className="w-full min-h-[40px] rounded-input border border-muted/50 bg-surface px-3 py-2 text-xs text-ink"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-ink mb-1">
            Clinical observation notes {outcome !== 'Administered' ? '*' : '(optional)'}
          </label>
          <textarea
            rows={3}
            value={clinicalNotes}
            onChange={(e) => setClinicalNotes(e.target.value)}
            placeholder={
              outcome === 'Administered'
                ? 'Vital signs stable, swallowed comfortably with water.'
                : `Document reason dose was ${outcome.toLowerCase()} and follow-up action...`
            }
            className="w-full rounded-input border border-muted/50 bg-surface px-3 py-2 text-xs text-ink"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-input border border-error/40 bg-error-soft px-3 py-2 text-xs text-error-ink"
          >
            <AlertTriangle className="h-4 w-4 text-error shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-rule">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" loading={saving}>
            {!saving && <CheckCircle2 className="h-3.5 w-3.5" />}
            <span>{saving ? 'Recording...' : 'Confirm & Save MAR'}</span>
          </Button>
        </div>
      </form>
    </Modal>
  );
};
