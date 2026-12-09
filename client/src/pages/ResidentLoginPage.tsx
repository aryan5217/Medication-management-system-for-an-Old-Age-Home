import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, QrCode, ShieldCheck, UserCheck } from 'lucide-react';
import { Logo } from '../components/Logo';
import { PinKeypad } from '../components/PinKeypad';
import { QrScannerPanel } from '../components/QrScannerPanel';
import { Button } from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';

interface DemoResidentInfo {
  code: string;
  name: string;
  room: string;
}

interface PublicConfigResponse {
  demoMode: boolean;
  demoResidents?: DemoResidentInfo[];
}

export const ResidentLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { loginResident } = useAuth();

  const [mode, setMode] = useState<'pin' | 'qr'>('pin');
  const [residentCode, setResidentCode] = useState('');
  const [pin, setPin] = useState('');
  const [qrChallengeToken, setQrChallengeToken] = useState('');
  const [identifiedResident, setIdentifiedResident] = useState<{
    firstName: string;
    displayName: string;
    residentCode: string;
    roomNumber: string;
    wing: string;
  } | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [demoResidents, setDemoResidents] = useState<DemoResidentInfo[]>([]);
  const [isDemo, setIsDemo] = useState(false);

  useEffect(() => {
    api
      .get<PublicConfigResponse>('/public/config')
      .then(({ data }) => {
        if (data?.demoMode) {
          setIsDemo(true);
          setDemoResidents(data.demoResidents || []);
        }
      })
      .catch(() => {});
  }, []);

  const handleQrTokenDetected = async (qrToken: string) => {
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post<{
        qrChallengeToken: string;
        resident: {
          firstName: string;
          displayName: string;
          residentCode: string;
          roomNumber: string;
          wing: string;
        };
      }>('/resident-auth/qr-identify', { qrToken });

      setQrChallengeToken(data.qrChallengeToken);
      setIdentifiedResident(data.resident);
      setPin('');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Wristband QR could not be verified.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResidentSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');

    if (mode === 'pin' && !residentCode.trim()) {
      setError('Please enter your Resident ID (for example RES-1001).');
      return;
    }
    if (mode === 'qr' && !qrChallengeToken) {
      setError('Please scan or verify your wristband QR code first.');
      return;
    }
    if (pin.length < 4) {
      setError('Please enter your 4 to 6 digit numeric PIN.');
      return;
    }

    setLoading(true);
    try {
      await loginResident({
        residentCode: mode === 'pin' ? residentCode.trim().toUpperCase() : undefined,
        qrChallengeToken: mode === 'qr' ? qrChallengeToken : undefined,
        pin,
      });
      navigate('/app/resident', { replace: true });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Could not sign in. Please verify your Resident ID and PIN.';
      setError(msg);
      setPin('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] dose-paper-grain text-ink flex flex-col justify-between px-4 sm:px-8 py-6">
      <header className="max-w-3xl w-full mx-auto flex items-center justify-between gap-4">
        <Link to="/" className="hover:opacity-85 transition-opacity">
          <Logo surface="light" size="sm" />
        </Link>
        <div className="flex items-center gap-3">
          <Link
            to="/login"
            className="text-sm font-medium text-accent hover:underline whitespace-nowrap"
          >
            Staff Sign In
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Home</span>
          </Link>
        </div>
      </header>

      <main className="my-auto py-8 max-w-xl w-full mx-auto">
        <div className="rounded-card border-2 border-rule bg-surface p-6 sm:p-8 space-y-6 shadow-card">
          <div className="text-center space-y-2">
            <h1 className="font-display text-3xl font-bold text-ink">Resident Health Portal</h1>
            <p className="text-base text-muted">
              Check your medicines, vital readings, personal notes, and speak with your health companion.
            </p>
          </div>

          {/* Method Switcher */}
          <div className="grid grid-cols-2 gap-2 rounded-input bg-paper-2 p-1.5 border border-rule">
            <button
              type="button"
              onClick={() => {
                setMode('pin');
                setError('');
              }}
              className={`min-h-[48px] inline-flex items-center justify-center gap-2 rounded-input text-sm font-semibold transition-colors ${
                mode === 'pin' ? 'bg-accent text-accent-ink' : 'text-ink hover:bg-paper-3'
              }`}
            >
              <KeyRound className="h-4 w-4" />
              <span>Resident ID + PIN</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('qr');
                setError('');
              }}
              className={`min-h-[48px] inline-flex items-center justify-center gap-2 rounded-input text-sm font-semibold transition-colors ${
                mode === 'qr' ? 'bg-accent text-accent-ink' : 'text-ink hover:bg-paper-3'
              }`}
            >
              <QrCode className="h-4 w-4" />
              <span>QR Wristband + PIN</span>
            </button>
          </div>

          {mode === 'qr' && !qrChallengeToken && (
            <div className="space-y-3">
              <div className="rounded-input bg-paper-2 border border-rule p-3 text-xs text-ink-2 flex items-start gap-2">
                <ShieldCheck className="h-4 w-4 text-accent shrink-0 mt-0.5" />
                <span>
                  Step 1: Scan or verify your MedAlert wristband. Step 2: Enter your personal numeric PIN to unlock your records.
                </span>
              </div>
              <QrScannerPanel onTokenDetected={handleQrTokenDetected} loading={loading} />
            </div>
          )}

          {mode === 'qr' && qrChallengeToken && identifiedResident && (
            <div className="rounded-card border-2 border-accent bg-accent-soft/40 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <UserCheck className="h-6 w-6 text-accent shrink-0" />
                <div>
                  <p className="font-display text-lg font-bold text-ink">
                    Wristband Verified: {identifiedResident.displayName}
                  </p>
                  <p className="text-sm text-ink-2">
                    {identifiedResident.residentCode} · Room {identifiedResident.roomNumber}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQrChallengeToken('');
                  setIdentifiedResident(null);
                  setPin('');
                }}
              >
                Change
              </Button>
            </div>
          )}

          {(mode === 'pin' || qrChallengeToken) && (
            <form onSubmit={handleResidentSubmit} className="space-y-6">
              {mode === 'pin' && (
                <div>
                  <label htmlFor="resident-code-input" className="block text-sm font-semibold text-ink mb-2">
                    Your Resident ID
                  </label>
                  <input
                    id="resident-code-input"
                    type="text"
                    value={residentCode}
                    onChange={(e) => setResidentCode(e.target.value.toUpperCase())}
                    placeholder="RES-1001"
                    className="w-full min-h-[52px] rounded-input border-2 border-rule bg-paper px-4 py-3 font-mono text-lg font-semibold text-ink uppercase focus:border-accent"
                  />
                </div>
              )}

              <PinKeypad
                value={pin}
                onChange={setPin}
                onSubmit={() => void handleResidentSubmit()}
                disabled={loading}
                label={
                  identifiedResident
                    ? `Hello ${identifiedResident.firstName} — enter your PIN`
                    : 'Tap your personal numeric PIN'
                }
              />

              {error && (
                <div
                  role="alert"
                  className="rounded-input border border-error/40 bg-error-soft px-4 py-3 text-sm font-medium text-error-ink"
                >
                  {error}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={loading}
                className="w-full min-h-[56px] justify-center text-lg font-bold"
              >
                Open My Health Portal
              </Button>
            </form>
          )}

          {mode === 'qr' && !qrChallengeToken && error && (
            <div
              role="alert"
              className="rounded-input border border-error/40 bg-error-soft px-4 py-3 text-sm font-medium text-error-ink"
            >
              {error}
            </div>
          )}

          {isDemo && demoResidents.length > 0 && (
            <div className="border-t border-rule pt-4 space-y-2.5">
              <p className="text-xs font-semibold text-ink">Demo Mode Residents (Quick ID Fill):</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {demoResidents.map((dr) => (
                  <button
                    key={dr.code}
                    type="button"
                    onClick={() => {
                      setMode('pin');
                      setResidentCode(dr.code);
                      setError('');
                    }}
                    className="rounded-input border border-rule bg-paper-2 hover:border-accent px-3.5 py-2.5 text-left text-sm transition-colors"
                  >
                    <p className="font-semibold text-ink">{dr.name}</p>
                    <p className="font-mono text-xs text-accent">
                      {dr.code} · Room {dr.room}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="max-w-3xl w-full mx-auto text-center text-xs text-muted">
        Need help signing in or resetting your PIN? Ask your floor nurse or caregiver.
      </footer>
    </div>
  );
};
