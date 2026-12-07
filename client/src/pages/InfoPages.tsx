import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  PackageCheck,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import { LandingLayout } from '../components/LandingLayout';
import { HairlineMarLedger } from '../components/HairlineMarLedger';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export const AboutPage: React.FC = () => {
  const { user } = useAuth();
  return (
    <LandingLayout showWindowLight>
      <div className="container py-14 lg:py-20 space-y-16">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 space-y-5">
            <h1 className="font-display font-bold text-ink">
              Senior-living medication rounds without paper binders.
            </h1>
            <p className="lead text-ink-2">
              Keep resident allergies, physician orders, and dispensary stock in one ledger.
            </p>
            <div className="pt-2">
              <Link
                to={user ? '/app/dashboard' : '/login'}
                className="dose-btn dose-btn--primary"
              >
                <span>{user ? 'Return to workspace' : 'Sign in to care portal'}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-card bg-paper-2 p-7 space-y-4 border border-rule min-w-0">
            <h2 className="font-display text-xl font-bold text-ink min-w-0">Portal roles</h2>
            <dl className="divide-y divide-rule text-sm">
              <div className="py-3 flex justify-between gap-4">
                <dt className="font-medium text-ink">Administrators</dt>
                <dd className="text-muted text-right">Staff access, thresholds, audit logs</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="font-medium text-ink">Nurses</dt>
                <dd className="text-muted text-right">Prescriptions, MAR sign-offs, stock</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="font-medium text-ink">Caregivers</dt>
                <dd className="text-muted text-right">Shift rounds &amp; photo dose checks</dd>
              </div>
              <div className="pt-3 flex justify-between gap-4">
                <dt className="font-medium text-ink">Managers</dt>
                <dd className="text-muted text-right">Adherence reports &amp; staff rosters</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="border-t border-rule pt-12 space-y-8">
          <h2 className="font-display text-3xl font-bold text-ink">Three operational guarantees</h2>
          <dl className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-2 border-t-2 border-accent pt-4">
              <dt className="font-display text-lg font-bold text-ink">Scheduled never means given</dt>
              <dd className="text-sm text-ink-2 leading-relaxed">
                A dose enters the Medication Administration Record only when staff explicitly verify the resident and log Administered, Refused, or Withheld.
              </dd>
            </div>
            <div className="space-y-2 border-t border-rule pt-4">
              <dt className="font-display text-lg font-bold text-ink">Photo-backed resident checks</dt>
              <dd className="text-sm text-ink-2 leading-relaxed">
                Portrait photos appear beside room assignments and allergy alerts inside the recording modal so shift-relief staff confirm identity visually.
              </dd>
            </div>
            <div className="space-y-2 border-t border-rule pt-4">
              <dt className="font-display text-lg font-bold text-ink">Stock tied to real rounds</dt>
              <dd className="text-sm text-ink-2 leading-relaxed">
                Dispensary quantities deduct only on Administered outcomes and raise alerts when batches drop below reorder thresholds or approach expiry.
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </LandingLayout>
  );
};

const sampleViews = {
  mar: {
    label: 'MAR verification',
    title: 'Morning round, East Wing',
    resident: 'Arthur Pendelton',
    code: 'RES-1001',
    room: 'Room 104-A',
    allergy: 'Penicillin',
    medicine: 'Lisinopril 10 mg',
    dosage: '1 tablet (oral)',
    time: '08:00',
    instruction: 'Check sitting blood pressure prior to administration.',
    status: 'Pending',
  },
  resident: {
    label: 'Resident profile',
    title: 'Clinical record & orders',
    resident: 'Harriet Foster',
    code: 'RES-1005',
    room: 'Room 301-A, Memory Care',
    allergy: 'Codeine',
    medicine: 'Donepezil 10 mg',
    dosage: '1 tablet at bedtime',
    time: '22:00',
    instruction: 'Provide calm verbal reassurance; avoid crushing enteric tablets.',
    status: 'Scheduled',
  },
  inventory: {
    label: 'Stock & expiry',
    title: 'Dispensary alert queue',
    resident: 'Oakridge Main Dispensary',
    code: 'MED-2006',
    room: 'Cabinet C, Respiratory',
    allergy: 'Batch BTH-3380R',
    medicine: 'Tiotropium Inhaler 18 mcg',
    dosage: '18 capsules remaining (reorder at 25)',
    time: 'Expires in 20 days',
    instruction: 'Arrange pharmacy replacement before next monthly cycle.',
    status: 'Low Stock',
  },
};

const capabilityLedger = [
  {
    icon: Users,
    title: 'Resident registry & allergies',
    detail: 'Wing and room tracking, primary physicians, emergency contacts, and portrait photo verification.',
  },
  {
    icon: ClipboardCheck,
    title: 'Authorized prescriptions',
    detail: 'Physician orders with routes, frequencies, daily clock slots, and special handling instructions.',
  },
  {
    icon: CalendarClock,
    title: 'Time-windowed schedules',
    detail: 'Morning, Afternoon, Evening, and Night views with configurable overdue grace windows.',
  },
  {
    icon: CheckCircle2,
    title: 'MAR outcome logging',
    detail: 'Explicit Administered, Refused, or Withheld entries with timestamp, witness, and clinical notes.',
  },
  {
    icon: BellRing,
    title: 'Missed dose escalations',
    detail: 'Live overdue alerts, 60-minute upcoming queues, and low-stock or expiry warnings.',
  },
  {
    icon: PackageCheck,
    title: 'Inventory, reports & audits',
    detail: '7-to-30 day adherence analytics, CSV exports, RBAC staff rosters, and immutable audit logs.',
  },
];

export const FeaturesPage: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'mar' | 'resident' | 'inventory'>('mar');
  const current = sampleViews[activeTab];

  return (
    <LandingLayout showWindowLight>
      <div className="container py-14 lg:py-20 space-y-14">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-rule pb-8">
          <div className="space-y-3">
            <h1 className="font-display font-bold text-ink">
              Every module built around real nursing-home rounds.
            </h1>
            <p className="lead text-ink-2">
              Preview how Medicare handles identity verification, clinical alerts, and stock tracking.
            </p>
          </div>
          <Link
            to={user ? '/app/dashboard' : '/login'}
            className="dose-btn dose-btn--primary self-start shrink-0"
          >
            <span>Open live workspace</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <section aria-label="Interactive Product Preview" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-4 space-y-3">
            <h2 className="font-display text-2xl font-bold text-ink">Inspect a workflow</h2>
            <p className="text-sm text-muted leading-relaxed">
              Select an operational view to inspect the exact clinical data structure staff work with inside the portal.
            </p>
            <div className="flex flex-col gap-2 pt-2" role="tablist" aria-label="Module previews">
              {(Object.keys(sampleViews) as Array<'mar' | 'resident' | 'inventory'>).map((key) => {
                const selected = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(key)}
                    className={`text-left px-4 py-3 rounded-input border text-sm font-medium transition-colors duration-micro ${
                      selected
                        ? 'border-accent bg-paper-2 text-ink'
                        : 'border-rule bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {sampleViews[key].label}
                  </button>
                );
              })}
            </div>
            <div className="pt-2">
              <HairlineMarLedger activeTab={activeTab} onSelectTab={setActiveTab} />
            </div>
          </div>

          <div className="lg:col-span-8 dose-plastic p-6 sm:p-8 space-y-5" style={{ ['--t' as string]: 'var(--p-thu)' }}>
            <div className="rounded-card bg-surface border border-rule shadow-card p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4">
                <div>
                  <p className="text-xs text-muted">Sample workspace view</p>
                  <h3 className="font-display text-lg font-bold text-ink">{current.title}</h3>
                </div>
                <span className="rounded-pill bg-success-soft border border-success/30 px-3 py-1 text-xs font-medium text-success-ink">
                  {current.status}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-input bg-paper-2 p-4">
                <div className="flex items-center gap-3.5">
                  <div className="h-11 w-11 rounded-full bg-surface text-accent flex items-center justify-center border border-accent/25">
                    <UserCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-display text-base font-bold text-ink">{current.resident}</p>
                    <p className="text-xs text-muted">
                      <span className="font-mono">{current.code}</span>, {current.room}
                    </p>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-input bg-warning-soft border border-warning/35 px-3 py-1.5 text-xs text-warning-ink">
                  <ShieldAlert className="h-3.5 w-3.5 text-warning" />
                  <span>{current.allergy}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="rounded-input border border-rule bg-paper p-4 space-y-1">
                  <p className="text-xs text-muted">Medication &amp; dosage</p>
                  <p className="font-medium text-ink">{current.medicine}</p>
                  <p className="text-xs text-muted">{current.dosage}</p>
                </div>
                <div className="rounded-input border border-rule bg-paper p-4 space-y-1">
                  <p className="text-xs text-muted">Scheduled window</p>
                  <p className="font-mono font-medium text-accent">{current.time}</p>
                  <p className="text-xs text-muted">{current.instruction}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-rule pt-12 space-y-6">
          <h2 className="font-display text-3xl font-bold text-ink">Complete system capabilities</h2>
          <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
            {capabilityLedger.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="border-b border-rule pb-5 flex items-start gap-3.5">
                  <Icon className="h-5 w-5 text-accent shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <dt className="font-display text-base font-bold text-ink">{item.title}</dt>
                    <dd className="text-sm text-ink-2 leading-relaxed">{item.detail}</dd>
                  </div>
                </div>
              );
            })}
          </dl>
        </section>
      </div>
    </LandingLayout>
  );
};

export const HowItWorksPage: React.FC = () => {
  const { user } = useAuth();
  const steps = [
    {
      tint: 'var(--p-mon)',
      title: 'Onboard residents, portraits, and pharmacy stock',
      detail: 'Register residents with wing/room assignments, allergies, and portrait verification photos while logging medicine batches and reorder thresholds.',
    },
    {
      tint: 'var(--p-tue)',
      title: 'Authorize physician prescriptions',
      detail: 'Nurses or administrators enter active orders with routes, frequencies, and daily dosing times. Today’s schedule slots sync automatically without marking doses given.',
    },
    {
      tint: 'var(--p-thu)',
      title: 'Verify and record shift rounds',
      detail: 'Caregivers open Morning, Afternoon, Evening, or Night queues, confirm resident identity visually, and record Administered, Refused, or Withheld outcomes.',
    },
    {
      tint: 'var(--p-fri)',
      title: 'Review adherence and audit logs',
      detail: 'Managers export CSV MAR histories, inspect 7-to-30 day adherence summaries, and review immutable staff action logs.',
    },
  ];

  return (
    <LandingLayout showWindowLight>
      <div className="container py-14 lg:py-20 space-y-12">
        <div className="space-y-4 max-w-3xl">
          <h1 className="font-display font-bold text-ink">
            From physician order to verified bedside care.
          </h1>
          <p className="lead text-ink-2">
            Every step in a 24-hour nursing-home medication cycle leaves a clear, accountable record.
          </p>
        </div>

        <ol className="space-y-4">
          {steps.map((s, idx) => (
            <li
              key={s.title}
              className="dose-plastic p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-4 items-baseline"
              style={{ ['--t' as string]: s.tint }}
            >
              <span className="md:col-span-2 font-display text-3xl font-bold text-ink-2 tabular-nums">
                {idx + 1}
              </span>
              <h2 className="md:col-span-4 font-display text-xl font-bold text-ink">{s.title}</h2>
              <p className="md:col-span-6 text-sm text-ink-2 leading-relaxed">{s.detail}</p>
            </li>
          ))}
        </ol>

        <div>
          <Link to={user ? '/app/dashboard' : '/login'} className="dose-btn dose-btn--primary">
            <span>{user ? 'Open workspace' : 'Sign in to run a shift round'}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </LandingLayout>
  );
};

export const ContactPage: React.FC = () => {
  const [form, setForm] = useState({ name: '', organization: '', email: '', phone: '', message: '' });
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMessage(null);
    try {
      const { data } = await api.post<{ message: string }>('/public/contact', form);
      setStatusMessage({ type: 'success', text: data.message });
      setForm({ name: '', organization: '', email: '', phone: '', message: '' });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not send inquiry. Please verify your details.';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const fieldClass =
    'w-full min-h-[48px] rounded-input border border-muted/55 bg-surface px-3.5 py-2.5 text-base sm:text-sm text-ink placeholder-muted/70 outline-2 outline-transparent -outline-offset-[3px] focus-visible:outline-focus';

  return (
    <LandingLayout showWindowLight>
      <div className="container py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-5 space-y-5">
          <h1 className="font-display font-bold text-ink">
            Support for your residence care team.
          </h1>
          <p className="lead text-ink-2">
            Questions about onboarding an old-age home, configuring staff roles, or migrating MAR records go straight to our care onboarding queue.
          </p>
          <dl className="pt-4 space-y-3 border-t border-rule text-sm">
            <div>
              <dt className="text-xs text-muted">Care desk</dt>
              <dd className="font-mono text-ink mt-0.5">careteam@oakridge-medicare.org</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Support line</dt>
              <dd className="font-mono text-ink mt-0.5">+1 (555) 284-9100</dd>
            </div>
          </dl>
        </div>

        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 rounded-card border border-rule bg-surface shadow-card p-6 sm:p-8 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact-name" className="block text-xs font-medium text-ink mb-1.5">
                Full name (required)
              </label>
              <input
                id="contact-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={fieldClass}
                placeholder="Dr. Sarah Jenkins"
              />
            </div>
            <div>
              <label htmlFor="contact-org" className="block text-xs font-medium text-ink mb-1.5">
                Care home or facility
              </label>
              <input
                id="contact-org"
                type="text"
                value={form.organization}
                onChange={(e) => setForm({ ...form, organization: e.target.value })}
                className={fieldClass}
                placeholder="Oakridge Senior Living"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact-email" className="block text-xs font-medium text-ink mb-1.5">
                Work email (required)
              </label>
              <input
                id="contact-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={fieldClass}
                placeholder="sarah@carehome.org"
              />
            </div>
            <div>
              <label htmlFor="contact-phone" className="block text-xs font-medium text-ink mb-1.5">
                Phone
              </label>
              <input
                id="contact-phone"
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={fieldClass}
                placeholder="+1 (555) 019-2834"
              />
            </div>
          </div>

          <div>
            <label htmlFor="contact-msg" className="block text-xs font-medium text-ink mb-1.5">
              How can we help? (required)
            </label>
            <textarea
              id="contact-msg"
              required
              rows={4}
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              className="w-full rounded-input border border-muted/55 bg-surface px-3.5 py-2.5 text-base sm:text-sm text-ink placeholder-muted/70"
              placeholder="Tell us about your resident capacity and medication workflow goals..."
            />
          </div>

          <div className="min-h-[1.5rem]">
            {statusMessage && (
              <div
                role="status"
                className={`rounded-input border px-4 py-3 text-xs ${
                  statusMessage.type === 'success'
                    ? 'border-success/40 bg-success-soft text-success-ink'
                    : 'border-error/40 bg-error-soft text-error-ink'
                }`}
              >
                {statusMessage.text}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="dose-btn dose-btn--primary"
          >
            {submitting ? 'Sending inquiry...' : 'Send inquiry'}
          </button>
        </form>
      </div>
    </LandingLayout>
  );
};
