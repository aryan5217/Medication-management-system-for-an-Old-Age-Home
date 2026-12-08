import React, { useCallback, useEffect, useState } from 'react';
import { Lock, Moon, Save, ShieldCheck, Sun, UserCircle } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { useAlertBadge } from '../context/AlertBadgeContext';
import { PhotoUploadField } from '../components/PhotoUploadField';
import { Button } from '../components/ui/Button';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { AuditLog } from '../types';

export const SettingsPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();
  const { refreshMeta } = useAlertBadge();
  const isAdminOrManager = user?.role === 'Administrator' || user?.role === 'Manager';
  const isStaff = user?.role !== 'Family';

  const [facilitySettings, setFacilitySettings] = useState({
    facility_name: '',
    overdue_grace_minutes: '30',
    expiry_alert_days: '45',
    care_contact_email: '',
    care_contact_phone: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const [myPhoto, setMyPhoto] = useState(user?.photo_url || '');
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [savingPw, setSavingPw] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    setMyPhoto(user?.photo_url || '');
  }, [user?.photo_url]);

  const loadAll = useCallback(async () => {
    if (!isStaff) return;
    try {
      const sRes = await api.get<{ settings: Record<string, string> }>('/settings');
      setFacilitySettings((prev) => ({ ...prev, ...sRes.data.settings }));

      if (isAdminOrManager) {
        const aRes = await api.get<{ logs: AuditLog[] }>('/settings/audit-logs');
        setAuditLogs(aRes.data.logs);
      }
    } catch {
      showToast('error', 'Failed to load settings');
    }
  }, [isAdminOrManager, isStaff, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handlePhotoChange = async (nextUrl: string) => {
    setMyPhoto(nextUrl);
    try {
      await api.patch('/auth/profile', { photo_url: nextUrl });
      await refreshUser();
      showToast('success', nextUrl ? 'Profile photo updated' : 'Profile photo removed');
    } catch {
      showToast('error', 'Could not update profile photo');
    }
  };

  const saveFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.put('/settings', facilitySettings);
      showToast('success', 'Facility thresholds saved');
      refreshMeta();
      loadAll();
    } catch {
      showToast('error', 'Could not save facility settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword.length < 8) {
      showToast('error', 'New password must be at least 8 characters');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      showToast('error', 'New passwords do not match');
      return;
    }
    setSavingPw(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      showToast('success', 'Password updated');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not update password';
      showToast('error', msg);
    } finally {
      setSavingPw(false);
    }
  };

  const inputClass =
    'w-full min-h-[40px] rounded-input border border-muted/50 bg-surface px-3 py-2 text-base sm:text-xs text-ink';

  const auditColumns: DataTableColumn<AuditLog>[] = [
    {
      key: 'timestamp',
      header: 'Timestamp',
      render: (log) => (
        <span className="font-mono text-xs text-muted whitespace-nowrap">{log.created_at}</span>
      ),
    },
    {
      key: 'staff',
      header: 'Staff',
      render: (log) => (
        <div className="whitespace-nowrap">
          <span className="font-medium text-ink text-xs">{log.staff_name}</span>
          <span className="block font-mono text-[11px] text-muted">{log.staff_role}</span>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (log) => (
        <span className="font-mono text-xs text-accent whitespace-nowrap">{log.action}</span>
      ),
    },
    {
      key: 'details',
      header: 'Details',
      render: (log) => <span className="text-xs text-ink">{log.details}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display font-bold text-ink">Settings &amp; Audit Trail</h1>
        <p className="text-sm text-muted">
          Manage workspace appearance mode, your staff profile photo, clinical alert thresholds, and audit logs.
        </p>
      </div>

      {/* Appearance & Personal Profile Photo */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-card border border-rule bg-surface p-6 space-y-4">
          <div className="flex items-center gap-2">
            {theme === 'dark' ? (
              <Moon className="h-4 w-4 text-accent" />
            ) : (
              <Sun className="h-4 w-4 text-accent" />
            )}
            <h2 className="font-display text-base font-bold text-ink">
              Workspace appearance
            </h2>
          </div>
          <p className="text-xs text-muted leading-relaxed">
            Switch between Dose Daylight (morning paper) and low-glare Night-Shift Dark Mode inside the care workspace.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`min-h-[44px] flex items-center justify-center gap-2 rounded-input border px-4 py-2.5 text-xs font-medium transition-colors duration-micro ${
                theme === 'light'
                  ? 'border-accent bg-success-soft text-success-ink'
                  : 'border-rule bg-paper-2 text-muted hover:text-ink'
              }`}
            >
              <Sun className="h-4 w-4" />
              <span>Daylight mode</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`min-h-[44px] flex items-center justify-center gap-2 rounded-input border px-4 py-2.5 text-xs font-medium transition-colors duration-micro ${
                theme === 'dark'
                  ? 'border-accent bg-success-soft text-success-ink'
                  : 'border-rule bg-paper-2 text-muted hover:text-ink'
              }`}
            >
              <Moon className="h-4 w-4" />
              <span>Night-shift dark</span>
            </button>
          </div>
        </div>

        {isStaff && (
          <div className="rounded-card border border-rule bg-surface p-6 space-y-4">
            <div className="flex items-center gap-2">
              <UserCircle className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-bold text-ink">
                My staff photo
              </h2>
            </div>
            <PhotoUploadField
              name={user?.name || 'Staff'}
              photoUrl={myPhoto}
              onChange={handlePhotoChange}
              prefix="staff"
              label={`${user?.name || ''} (${user?.role || ''})`}
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {isAdminOrManager && (
          <form onSubmit={saveFacility} className="rounded-card border border-rule bg-surface p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-bold text-ink">Facility configuration</h2>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1">Care home / residence name</label>
              <input
                type="text"
                value={facilitySettings.facility_name}
                onChange={(e) => setFacilitySettings({ ...facilitySettings, facility_name: e.target.value })}
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Overdue grace window (min)</label>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={facilitySettings.overdue_grace_minutes}
                  onChange={(e) => setFacilitySettings({ ...facilitySettings, overdue_grace_minutes: e.target.value })}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Expiry alert horizon (days)</label>
                <input
                  type="number"
                  min={7}
                  max={180}
                  value={facilitySettings.expiry_alert_days}
                  onChange={(e) => setFacilitySettings({ ...facilitySettings, expiry_alert_days: e.target.value })}
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Care desk email</label>
                <input
                  type="email"
                  value={facilitySettings.care_contact_email}
                  onChange={(e) => setFacilitySettings({ ...facilitySettings, care_contact_email: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Care desk phone</label>
                <input
                  type="text"
                  value={facilitySettings.care_contact_phone}
                  onChange={(e) => setFacilitySettings({ ...facilitySettings, care_contact_phone: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            <Button type="submit" variant="primary" size="sm" loading={savingSettings}>
              {!savingSettings && <Save className="h-3.5 w-3.5" />}
              <span>{savingSettings ? 'Saving...' : 'Save facility settings'}</span>
            </Button>
          </form>
        )}

        <form onSubmit={changePassword} className="rounded-card border border-rule bg-surface p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-accent" />
            <h2 className="font-display text-base font-bold text-ink">Account security</h2>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">Current password</label>
            <input
              type="password"
              required
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">New password (min 8 characters)</label>
            <input
              type="password"
              required
              minLength={8}
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Confirm new password</label>
            <input
              type="password"
              required
              minLength={8}
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
              className={inputClass}
            />
          </div>

          <Button type="submit" variant="secondary" size="sm" loading={savingPw}>
            <span>{savingPw ? 'Updating...' : 'Update password'}</span>
          </Button>
        </form>
      </div>

      {isAdminOrManager && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display font-bold text-ink">Clinical &amp; security audit logs</h2>
            <p className="text-xs text-muted">
              Immutable log of staff logins, prescription updates, MAR recordings, and inventory changes.
            </p>
          </div>
          <DataTable
            data={auditLogs}
            columns={auditColumns}
            keyExtractor={(log) => log.id}
            ariaLabel="Clinical and Security Audit Logs"
            renderMobileCard={(log) => (
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-accent">{log.action}</span>
                  <span className="font-mono text-muted">{log.created_at}</span>
                </div>
                <p className="font-medium text-ink">
                  {log.staff_name} ({log.staff_role})
                </p>
                <p className="text-ink-2">{log.details}</p>
              </div>
            )}
          />
        </section>
      )}
    </div>
  );
};
