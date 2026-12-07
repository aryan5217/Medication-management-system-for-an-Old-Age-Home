import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, CheckCircle2, Clock, Package, ShieldAlert, UserCheck } from 'lucide-react';
import { LandingLayout } from '../components/LandingLayout';
import { HairlineBlisterCard } from '../components/HairlineBlisterCard';
import { HairlineDoseTray } from '../components/HairlineDoseTray';
import { useAuth } from '../context/AuthContext';

interface ShiftSlot {
  id: 'morning' | 'afternoon' | 'evening' | 'night';
  label: string;
  window: string;
  tint: string;
  resident: string;
  code: string;
  room: string;
  medicine: string;
  dosage: string;
  time: string;
  note: string;
}

const shiftSlots: ShiftSlot[] = [
  {
    id: 'morning',
    label: 'Morning',
    window: '05:00 – 11:59',
    tint: 'var(--p-tue)',
    resident: 'Arthur Pendelton',
    code: 'RES-1001',
    room: 'Room 104-A • East Wing',
    medicine: 'Lisinopril 10 mg',
    dosage: '1 tablet · Oral',
    time: '08:00',
    note: 'Check sitting blood pressure prior to administration.',
  },
  {
    id: 'afternoon',
    label: 'Afternoon',
    window: '12:00 – 16:59',
    tint: 'var(--p-wed)',
    resident: 'Bernard Okafor',
    code: 'RES-1008',
    room: 'Room 304-B • Memory Care',
    medicine: 'Furosemide 40 mg',
    dosage: '1 tablet · Oral',
    time: '16:00',
    note: 'Avoid late-night dosing to protect restful sleep.',
  },
  {
    id: 'evening',
    label: 'Evening',
    window: '17:00 – 20:59',
    tint: 'var(--p-thu)',
    resident: 'Margaret Holloway',
    code: 'RES-1002',
    room: 'Room 108-B • East Wing',
    medicine: 'Metformin XR 500 mg',
    dosage: '1 extended-release tablet',
    time: '20:00',
    note: 'Administer immediately after evening meal.',
  },
  {
    id: 'night',
    label: 'Night',
    window: '21:00 – 04:59',
    tint: 'var(--p-fri)',
    resident: 'Harriet Foster',
    code: 'RES-1005',
    room: 'Room 301-A • Memory Care',
    medicine: 'Donepezil 10 mg',
    dosage: '1 tablet · Oral',
    time: '22:00',
    note: 'Provide calm verbal reassurance; do not crush tablet.',
  },
];

const roles = [
  {
    role: 'Administrators',
    detail: 'Configure grace windows, manage staff accounts and role permissions, and inspect immutable clinical audit logs.',
  },
  {
    role: 'Nurses',
    detail: 'Authorize physician prescriptions, link dispensary batches, sign off MAR administrations, and escalate exceptions.',
  },
  {
    role: 'Caregivers',
    detail: 'Run timed shift rounds, match resident portrait photos at bedside, and record Administered, Refused, or Withheld outcomes.',
  },
  {
    role: 'Managers',
    detail: 'Review 7-to-30 day adherence trends, export resident MAR histories to CSV, and coordinate pharmacy restocks.',
  },
];

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const [verifiedHeroDose, setVerifiedHeroDose] = useState(true);
  const [activeShift, setActiveShift] = useState<ShiftSlot['id']>('morning');

  const currentShift = shiftSlots.find((s) => s.id === activeShift) || shiftSlots[0];

  return (
    <LandingLayout showWindowLight>
      {/* Hero Section (Counter posture, visible cleanly at 1280x800 and 1440x900) */}
      <section aria-label="Hero" className="container py-10 lg:py-14 flex-1 flex items-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center w-full">
          {/* Left 5 columns: Display headline, single sentence, moulded CTAs */}
          <div className="lg:col-span-5 space-y-6">
            <h1 className="font-display text-[2.6rem] sm:text-5xl xl:text-[3.75rem] font-bold tracking-[-0.03em] leading-[1.02] text-ink">
              Every resident dose, verified at bedside.
            </h1>
            <p className="lead text-ink-2">
              Replace paper MAR binders with timed rounds, portrait checks, and stock alerts.
            </p>
            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <Link
                to={user ? '/app/dashboard' : '/login'}
                className="dose-btn dose-btn--primary"
              >
                <span>{user ? 'Open care workspace' : 'Open care portal'}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/features" className="dose-btn">
                <span>Inspect modules</span>
              </Link>
            </div>
            <p className="text-xs text-muted">
              Role-based access for nurses, caregivers, and facility managers.
            </p>
          </div>

          {/* Right 7 columns: Signature Interactive MAR Organiser Counter */}
          <div className="lg:col-span-7 min-w-0">
            <div className="dose-plastic p-5 sm:p-7 space-y-5 shadow-lift" style={{ ['--t' as string]: 'var(--p-thu)' }}>
              {/* 4-Compartment Organiser Strip */}
              <div className="grid grid-cols-4 gap-2 sm:gap-3">
                {[
                  { label: '07:30', tint: 'var(--p-mon)', state: 'Given' },
                  { label: '08:00', tint: 'var(--p-thu)', state: verifiedHeroDose ? 'Given' : 'Due now' },
                  { label: '14:00', tint: 'var(--p-wed)', state: 'Scheduled' },
                  { label: '21:00', tint: 'var(--p-fri)', state: 'Scheduled' },
                ].map((slot) => (
                  <div
                    key={slot.label}
                    className="rounded-input border border-glint/70 p-2.5 sm:p-3 text-left"
                    style={{ background: `color-mix(in oklab, ${slot.tint} 65%, var(--color-surface))` }}
                  >
                    <p className="font-mono text-xs font-medium text-ink">{slot.label}</p>
                    <p className="text-[11px] text-ink-2 mt-0.5 truncate">{slot.state}</p>
                  </div>
                ))}
              </div>

              {/* Pharmacy Label Tear-off Card + Hairline Interactive Blister Strip */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
                <div className="md:col-span-7 rounded-input bg-surface border border-rule shadow-card p-5 sm:p-6 space-y-4 flex flex-col justify-between">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dashed border-rule pb-4">
                    <div className="flex items-center gap-3">
                      <div className="h-11 w-11 rounded-full bg-accent-soft text-success-ink flex items-center justify-center border border-accent/25 shrink-0">
                        <UserCheck className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="font-display text-base font-bold text-ink">Arthur Pendelton</p>
                        <p className="text-xs text-muted">
                          <span className="font-mono">RES-1001</span>, Room <span className="font-mono">104-A</span>, East Wing
                        </p>
                      </div>
                    </div>

                    {verifiedHeroDose ? (
                      <div className="dose-stamp" role="status">
                        <span className="text-[11px] font-medium leading-tight">Given at 08:04</span>
                        <span className="text-[10px] leading-tight">by Nurse Clara</span>
                      </div>
                    ) : (
                      <span className="rounded-pill bg-warning-soft border border-warning/35 px-3 py-1 font-mono text-xs font-medium text-warning-ink">
                        Due at 08:00
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row md:flex-col sm:items-center md:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs text-muted">Morning medication</p>
                      <p className="font-display text-lg font-bold text-ink">Lisinopril 10 mg</p>
                      <p className="text-xs text-ink-2">
                        <span className="font-mono">1 tablet</span> (oral), Allergy: Penicillin
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setVerifiedHeroDose((prev) => !prev)}
                      className={`dose-btn whitespace-nowrap ${verifiedHeroDose ? '' : 'dose-btn--primary'}`}
                    >
                      {verifiedHeroDose ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-success" />
                          <span>Reset demo stamp</span>
                        </>
                      ) : (
                        <>
                          <Check className="h-4 w-4" />
                          <span>Stamp dose given</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="md:col-span-5 flex flex-col justify-between">
                  <HairlineBlisterCard
                    verified={verifiedHeroDose}
                    onToggleVerified={() => setVerifiedHeroDose((prev) => !prev)}
                  />
                </div>
              </div>

              {/* Three Tear-off Verification Slips */}
              <div className="grid grid-cols-3 gap-2.5 text-xs">
                {[
                  { who: 'Nurse Clara', status: verifiedHeroDose ? 'Verified MAR' : 'Awaiting sign-off' },
                  { who: 'Resident ID', status: 'Photo matched' },
                  { who: 'Dispensary', status: verifiedHeroDose ? '141 tablets left' : '142 tablets' },
                ].map((slip) => (
                  <div key={slip.who} className="rounded-input bg-surface/95 border border-rule px-3 py-2.5">
                    <p className="font-medium text-ink truncate">{slip.who}</p>
                    <p className="font-mono text-[11px] text-muted truncate mt-0.5">{slip.status}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Bento Grid of Core Modules */}
      <section className="container py-20 lg:py-28 border-t border-rule space-y-12" aria-label="Core Care Modules">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <h2 className="lg:col-span-6 font-display font-bold text-ink">
            Four modules built around daily rounds
          </h2>
          <p className="lg:col-span-6 lead text-muted lg:text-right">
            Every prescription, scheduled slot, bedside check, and pharmacy cabinet shares one record.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 rounded-card bg-paper-2 p-7 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-2 max-w-lg">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-accent">
                <UserCheck className="h-4 w-4" />
                <span>Resident identity &amp; allergies</span>
              </div>
              <h3 className="font-display text-2xl font-bold text-ink">
                Portrait verification inside every dose modal
              </h3>
              <p className="text-sm text-ink-2 leading-relaxed">
                Shift-relief caregivers see resident photos, room numbers, documented allergies, and physician handling notes before recording any outcome.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { name: 'Arthur Pendelton', meta: 'Rm 104-A · Penicillin allergy' },
                { name: 'Harriet Foster', meta: 'Rm 301-A · Memory Care' },
                { name: 'Walter Brooks', meta: 'Rm 202-A · Inhaler spacer' },
              ].map((r) => (
                <div key={r.name} className="rounded-input bg-surface border border-rule p-3.5">
                  <p className="text-sm font-medium text-ink">{r.name}</p>
                  <p className="font-mono text-xs text-muted mt-1">{r.meta}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 rounded-card bg-surface border border-rule p-7 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-accent">
                <Clock className="h-4 w-4" />
                <span>Grace-window alerts</span>
              </div>
              <h3 className="font-display text-xl font-bold text-ink">
                Live overdue escalation
              </h3>
              <p className="text-sm text-ink-2 leading-relaxed">
                Doses automatically move from Scheduled to Pending 60 minutes prior, and flag Overdue once your residence grace window expires.
              </p>
            </div>
            <div className="rounded-input bg-paper-2 p-4 space-y-2 font-mono text-xs">
              <div className="flex justify-between text-ink">
                <span>60m prior</span>
                <span>Pending</span>
              </div>
              <div className="flex justify-between text-ink">
                <span>+30m grace</span>
                <span className="text-error-ink font-medium">Overdue</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-card bg-surface border border-rule p-7 sm:p-8 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-accent">
              <Package className="h-4 w-4" />
              <span>Dispensary stock &amp; expiry</span>
            </div>
            <h3 className="font-display text-xl font-bold text-ink">
              Stock deducts only when given
            </h3>
            <p className="text-sm text-ink-2 leading-relaxed">
              Refused and withheld doses never subtract inventory. Batches trigger low-stock and expiry warnings ahead of monthly cycles.
            </p>
          </div>

          <div className="lg:col-span-7 rounded-card dose-plastic p-7 sm:p-8 space-y-4" style={{ ['--t' as string]: 'var(--p-wed)' }}>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-ink">
              <ShieldAlert className="h-4 w-4 text-accent" />
              <span>Accountable MAR ledger</span>
            </div>
            <h3 className="font-display text-2xl font-bold text-ink">
              7-to-30 day adherence &amp; CSV audit export
            </h3>
            <p className="text-sm text-ink-2 leading-relaxed max-w-xl">
              Every login, prescription change, MAR sign-off, and stock adjustment writes an immutable timestamped record for clinical directors.
            </p>
          </div>
        </div>
      </section>

      {/* Section 3: Interactive Shift Switcher */}
      <section className="container py-20 lg:py-28 border-t border-rule space-y-10" aria-label="24-Hour Shift Preview">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2">
            <h2 className="font-display font-bold text-ink">One day across four shifts</h2>
            <p className="lead text-muted">
              Select a medication round to preview how caregivers inspect instructions and time slots.
            </p>
          </div>

          <div role="tablist" aria-label="Shift rounds" className="inline-flex flex-wrap gap-2">
            {shiftSlots.map((slot) => {
              const selected = slot.id === activeShift;
              return (
                <button
                  key={slot.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveShift(slot.id)}
                  className={`min-h-[40px] rounded-input px-4 text-xs font-medium border transition-colors duration-micro ${
                    selected
                      ? 'bg-ink text-paper border-ink'
                      : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
                  }`}
                >
                  {slot.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="dose-plastic p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
          style={{ ['--t' as string]: currentShift.tint }}
        >
          <div className="lg:col-span-5">
            <HairlineDoseTray activeShift={activeShift} onSelectShift={setActiveShift} />
          </div>

          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-2">
              <p className="font-mono text-sm text-ink-2 tabular-nums">{currentShift.window}</p>
              <h3 className="font-display text-3xl font-bold text-ink">
                {currentShift.label} medication round
              </h3>
              <p className="text-sm text-ink-2 leading-relaxed">{currentShift.note}</p>
            </div>

            <div className="rounded-card bg-surface border border-rule shadow-card p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 border-b border-rule pb-3">
                <div>
                  <p className="font-display text-base font-bold text-ink">{currentShift.resident}</p>
                  <p className="font-mono text-xs text-muted">{currentShift.code}, {currentShift.room.replace(' • ', ', ')}</p>
                </div>
                <span className="font-mono text-sm font-medium text-accent tabular-nums">{currentShift.time}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-muted">Prescription</p>
                  <p className="font-medium text-ink mt-0.5">{currentShift.medicine}</p>
                </div>
                <div>
                  <p className="text-xs text-muted">Dosage &amp; route</p>
                  <p className="font-mono text-xs text-ink mt-1">{currentShift.dosage}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Role Accountability Rows */}
      <section className="container py-20 lg:py-28 border-t border-rule grid grid-cols-1 lg:grid-cols-12 gap-10" aria-label="Portal Roles">
        <div className="lg:col-span-4 space-y-3">
          <h2 className="font-display font-bold text-ink">Who uses the portal</h2>
          <p className="text-sm text-muted leading-relaxed">
            Clear permissions keep prescription authoring, bedside recording, and facility configuration separated by role.
          </p>
        </div>

        <dl className="lg:col-span-8 divide-y divide-rule border-t border-b border-rule">
          {roles.map((r) => (
            <div key={r.role} className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6 items-baseline">
              <dt className="sm:col-span-4 font-display text-lg font-bold text-ink">{r.role}</dt>
              <dd className="sm:col-span-8 text-sm text-ink-2 leading-relaxed">{r.detail}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Section 5: Statement on Ink Band */}
      <section className="bg-ink text-paper py-20 lg:py-28" aria-label="Operational Principle">
        <div className="container space-y-6">
          <h2 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-[-0.03em] leading-[1.02] text-paper max-w-4xl">
            Scheduled never means given.
          </h2>
          <p className="lead text-accent-soft max-w-2xl">
            A dose enters the Medication Administration Record only after staff confirm resident identity and log Administered, Refused, or Withheld.
          </p>
          <div className="pt-2">
            <Link
              to={user ? '/app/dashboard' : '/login'}
              className="inline-flex items-center gap-2 rounded-input bg-accent text-accent-ink px-5 min-h-[48px] text-sm font-medium hover:bg-accent-deep transition-colors duration-micro"
            >
              <span>{user ? 'Go to care workspace' : 'Sign in to care portal'}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    </LandingLayout>
  );
};
