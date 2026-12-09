import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { Logo } from '../components/Logo';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import { StaffRole } from '../types';

const roleRedirectMap: Record<StaffRole, string> = {
  Administrator: '/app/dashboard',
  Manager: '/app/dashboard',
  Nurse: '/app/dashboard',
  Caregiver: '/app/schedule',
  Doctor: '/app/doctor-reports',
  Family: '/app/family',
  Resident: '/app/resident',
};

interface DemoAccountInfo {
  role: string;
  email: string;
  code: string;
}

interface PublicConfigResponse {
  demoMode: boolean;
  notificationMode?: 'simulated' | 'live';
  demoAccounts?: DemoAccountInfo[];
}

const isBuildDemoMode = import.meta.env.VITE_DEMO_MODE === 'true';

const fallbackDemoStaffCredentials: DemoAccountInfo[] = [
  { role: 'Administrator', email: 'admin@medicare.org', code: 'STF-001' },
  { role: 'Nurse', email: 'nurse@medicare.org', code: 'STF-002' },
  { role: 'Caregiver', email: 'caregiver@medicare.org', code: 'STF-003' },
  { role: 'Manager', email: 'manager@medicare.org', code: 'STF-004' },
  { role: 'Doctor', email: 'doctor@medicare.org', code: 'STF-005' },
  { role: 'Family', email: 'family@medicare.org', code: 'STF-006' },
];

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetStatus, setResetStatus] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [serverDemoConfig, setServerDemoConfig] = useState<PublicConfigResponse>({ demoMode: false });

  useEffect(() => {
    let mounted = true;
    api
      .get<PublicConfigResponse>('/public/config')
      .then(({ data }) => {
        if (mounted && data) {
          setServerDemoConfig(data);
        }
      })
      .catch(() => {
        // Ignore public config fetch failures and keep strict non-demo default
      });
    return () => {
      mounted = false;
    };
  }, []);

  const isDemoMode = serverDemoConfig.demoMode || isBuildDemoMode;
  const demoStaffCredentials =
    serverDemoConfig.demoAccounts && serverDemoConfig.demoAccounts.length > 0
      ? serverDemoConfig.demoAccounts
      : fallbackDemoStaffCredentials;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!identifier.trim() || !password) {
      setError('Please enter your work email or staff ID and password.');
      return;
    }

    setLoading(true);
    try {
      const signedInUser = await login(identifier.trim(), password, rememberMe);
      navigate(roleRedirectMap[signedInUser.role] || '/app/dashboard', { replace: true });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Unable to sign in. Please check your credentials and try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetStatus('');
    setResetLoading(true);
    try {
      const { data } = await api.post<{ message: string }>('/auth/forgot-password', { email: resetEmail });
      setResetStatus(data.message);
    } catch {
      setResetStatus('Unable to submit password reset request right now.');
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] grid grid-cols-1 lg:grid-cols-12 dose-paper-grain text-ink">
      {/* Left Panel: Dose Daylight Care Ledger Context */}
      <aside className="hidden lg:flex lg:col-span-5 xl:col-span-6 relative border-r border-rule bg-paper-2 flex-col justify-between p-10 xl:p-14 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 dose-window-light"
        />
        <div className="relative z-10">
          <Link to="/" className="hover:opacity-85 transition-opacity duration-micro inline-block">
            <Logo surface="light" showTagline />
          </Link>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <div className="dose-plastic p-5 space-y-3" style={{ ['--t' as string]: 'var(--p-thu)' }}>
            <div className="rounded-input bg-surface border border-rule p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-muted">SHIFT HANDOVER</span>
                <span className="inline-flex items-center gap-1 text-success-ink font-medium">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Audit enabled
                </span>
              </div>
              <p className="font-display text-lg font-bold text-ink">
                Every shift handover starts with an accurate MAR.
              </p>
              <p className="text-xs text-ink-2 leading-relaxed">
                Review upcoming rounds, match resident portrait photos before administering doses, and keep dispensary stock ready across every wing.
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Panel: Crisp Morning-Paper Sign-In Form */}
      <div className="lg:col-span-7 xl:col-span-6 flex flex-col justify-between px-5 sm:px-10 md:px-14 py-6 sm:py-8">
        <header className="flex items-center justify-between max-w-md w-full mx-auto lg:max-w-lg">
          <div className="lg:hidden">
            <Link to="/" className="hover:opacity-85 transition-opacity inline-block">
              <Logo surface="light" size="sm" />
            </Link>
          </div>
          <div className="flex items-center gap-3 ml-auto">
            <Link
              to="/resident-login"
              className="text-xs font-semibold text-accent hover:underline"
            >
              Resident PIN / QR Sign-In →
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-medium text-muted hover:text-ink transition-colors duration-micro"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to home</span>
            </Link>
          </div>
        </header>

        <main className="my-auto py-8 w-full max-w-md mx-auto">
          <div className="space-y-2 mb-7">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-ink">
              Care staff sign in
            </h1>
            <p className="text-sm text-muted">
              Enter your facility email or staff ID to open today&apos;s medication schedule.
            </p>
          </div>

          {!forgotOpen ? (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="identifier" className="block text-xs font-medium text-ink mb-1.5">
                  Work email or staff ID
                </label>
                <input
                  id="identifier"
                  type="text"
                  autoComplete="username"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="nurse@medicare.org or STF-002"
                  className="w-full min-h-[48px] rounded-input border border-muted/55 bg-surface px-3.5 py-2.5 text-base sm:text-sm text-ink placeholder-muted/70"
                />
              </div>

              <div>
                <label htmlFor="password" className="block text-xs font-medium text-ink mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full min-h-[48px] rounded-input border border-muted/55 bg-surface px-3.5 py-2.5 pr-11 text-base sm:text-sm text-ink placeholder-muted/70"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-muted hover:text-ink transition-colors duration-micro"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <label className="inline-flex items-center gap-2 text-muted cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-rule accent-accent"
                  />
                  <span>Keep me signed in</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setForgotOpen(true);
                    setResetEmail(identifier.includes('@') ? identifier : '');
                    setResetStatus('');
                  }}
                  className="font-medium text-accent hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-input border border-error/45 bg-error-soft px-3.5 py-2.5 text-xs text-error-ink"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="dose-btn dose-btn--primary w-full justify-center"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{loading ? 'Verifying credentials...' : 'Sign in'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <p className="text-xs text-muted leading-relaxed">
                Enter your registered work email. An administrator alert will be logged to issue a password reset.
              </p>
              <div>
                <label htmlFor="reset-email" className="block text-xs font-medium text-ink mb-1.5">
                  Work email
                </label>
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="nurse@medicare.org"
                  className="w-full min-h-[48px] rounded-input border border-muted/55 bg-surface px-3.5 py-2.5 text-base sm:text-sm text-ink placeholder-muted/70"
                />
              </div>

              {resetStatus && (
                <div
                  role="status"
                  className="rounded-input border border-accent/35 bg-success-soft px-3.5 py-2.5 text-xs text-success-ink"
                >
                  {resetStatus}
                </div>
              )}

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="dose-btn dose-btn--primary flex-1 justify-center"
                >
                  {resetLoading ? 'Submitting...' : 'Request reset'}
                </button>
                <button
                  type="button"
                  onClick={() => setForgotOpen(false)}
                  className="dose-btn"
                >
                  Back
                </button>
              </div>
            </form>
          )}

          {/* Explicit Demo Mode email directory (enabled via server DEMO_MODE=true or dev VITE_DEMO_MODE=true; never exposes passwords) */}
          {isDemoMode && (
            <div className="mt-7 pt-4 border-t border-rule">
              <div className="flex items-center justify-between text-xs font-medium text-ink">
                <span>Demo accounts (6 roles)</span>
                <span className="font-mono text-[11px] text-accent">Simulated notifications</span>
              </div>

              <div className="mt-2.5 space-y-2">
                <p className="text-xs text-muted">
                  Select any role below to fill its work email, then enter the configured demo password to sign in.
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {demoStaffCredentials.map((cred) => (
                    <button
                      key={cred.code}
                      type="button"
                      onClick={() => {
                        setIdentifier(cred.email);
                        setForgotOpen(false);
                        setError('');
                      }}
                      className="flex items-center justify-between rounded-input border border-rule bg-surface hover:border-accent px-3.5 py-2.5 text-left text-xs transition-colors duration-micro"
                    >
                      <span className="font-medium text-ink">{cred.role}</span>
                      <span className="font-mono text-xs text-accent">{cred.email}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>

        <footer className="max-w-md w-full mx-auto text-xs text-muted">
          MedAlert: caring for every dose, protecting every life.
        </footer>
      </div>
    </div>
  );
};
