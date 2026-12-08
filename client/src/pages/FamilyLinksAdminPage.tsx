import React, { useCallback, useEffect, useState } from 'react';
import { Link2, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { FamilyResidentLink, NotificationDelivery, Resident, StaffUser } from '../types';
import { TableSkeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';

export const FamilyLinksAdminPage: React.FC = () => {
  const { showToast } = useToast();
  const [links, setLinks] = useState<FamilyResidentLink[]>([]);
  const [familyUsers, setFamilyUsers] = useState<StaffUser[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [deliveries, setDeliveries] = useState<NotificationDelivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    family_user_id: '',
    resident_id: '',
    relationship: 'Daughter',
    consent_given: true,
    notify_in_app: true,
    notify_whatsapp: true,
    notify_sms: true,
    whatsapp_phone: '',
    sms_phone: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [linksRes, resRes, delRes] = await Promise.all([
        api.get<{ links: FamilyResidentLink[]; familyUsers: StaffUser[] }>('/family/admin/links'),
        api.get<{ residents: Resident[] }>('/residents'),
        api.get<{ deliveries: NotificationDelivery[] }>('/family/admin/deliveries'),
      ]);
      setLinks(linksRes.data.links);
      setFamilyUsers(linksRes.data.familyUsers);
      setResidents(resRes.data.residents);
      setDeliveries(delRes.data.deliveries);
      setForm((prev) => ({
        ...prev,
        family_user_id: prev.family_user_id || (linksRes.data.familyUsers[0] ? String(linksRes.data.familyUsers[0].id) : ''),
        resident_id: prev.resident_id || (resRes.data.residents[0] ? String(resRes.data.residents[0].id) : ''),
        whatsapp_phone: prev.whatsapp_phone || linksRes.data.familyUsers[0]?.phone || '',
        sms_phone: prev.sms_phone || linksRes.data.familyUsers[0]?.phone || '',
      }));
    } catch {
      showToast('error', 'Failed to load family relationships');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.family_user_id || !form.resident_id) {
      showToast('error', 'Select both a family account and a resident');
      return;
    }
    setSaving(true);
    try {
      await api.post('/family/admin/links', {
        ...form,
        family_user_id: Number(form.family_user_id),
        resident_id: Number(form.resident_id),
      });
      showToast('success', 'Family-resident link saved');
      loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not save link';
      showToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const toggleLinkConsent = async (link: FamilyResidentLink) => {
    try {
      await api.patch(`/family/admin/links/${link.id}`, { consent_given: link.consent_given !== 1 });
      showToast('info', 'Consent updated', `${link.family_name} -> ${link.resident_name}`);
      loadAll();
    } catch {
      showToast('error', 'Failed to update consent');
    }
  };

  const handleTestDispatch = async (residentId: number) => {
    try {
      await api.post('/family/admin/test-dispatch', { resident_id: residentId });
      showToast('success', 'Simulated family notification dispatched');
      loadAll();
    } catch {
      showToast('error', 'Could not dispatch test notification');
    }
  };

  const handleRetryDelivery = async (id: number) => {
    try {
      await api.post(`/family/admin/deliveries/${id}/retry`);
      showToast('info', `Delivery #${id} retry executed`);
      loadAll();
    } catch {
      showToast('error', 'Retry failed');
    }
  };

  const linkColumns: DataTableColumn<FamilyResidentLink>[] = [
    {
      key: 'family',
      header: 'Family account',
      render: (l) => (
        <div>
          <p className="font-medium text-ink">{l.family_name}</p>
          <p className="font-mono text-xs text-muted">{l.family_email}</p>
        </div>
      ),
    },
    {
      key: 'resident',
      header: 'Linked resident',
      render: (l) => (
        <div>
          <p className="font-medium text-ink">{l.resident_name}</p>
          <p className="font-mono text-xs text-muted">
            {l.resident_code} · {l.relationship}
          </p>
        </div>
      ),
    },
    {
      key: 'channels',
      header: 'Channels & consent',
      render: (l) => (
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span
            className={`rounded-pill px-2 py-0.5 font-medium ${
              l.consent_given === 1 ? 'bg-success-soft text-success-ink' : 'bg-warning-soft text-warning-ink'
            }`}
          >
            {l.consent_given === 1 ? 'Consent verified' : 'No external consent'}
          </span>
          {l.notify_in_app === 1 && <span className="rounded-pill bg-paper-2 border border-rule px-2 py-0.5">In-App</span>}
          {l.notify_whatsapp === 1 && <span className="rounded-pill bg-paper-2 border border-rule px-2 py-0.5">WhatsApp</span>}
          {l.notify_sms === 1 && <span className="rounded-pill bg-paper-2 border border-rule px-2 py-0.5">SMS</span>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Manage',
      align: 'right',
      render: (l) => (
        <div className="inline-flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => toggleLinkConsent(l)}>
            {l.consent_given === 1 ? 'Revoke consent' : 'Grant consent'}
          </Button>
          <Button variant="quiet" size="sm" onClick={() => handleTestDispatch(l.resident_id)}>
            <Send className="h-3.5 w-3.5" />
            <span>Test alert</span>
          </Button>
        </div>
      ),
    },
  ];

  const deliveryColumns: DataTableColumn<NotificationDelivery>[] = [
    {
      key: 'created',
      header: 'Timestamp',
      render: (d) => <span className="font-mono text-xs text-muted">{d.created_at}</span>,
    },
    {
      key: 'recipient',
      header: 'Recipient',
      render: (d) => (
        <div>
          <p className="font-medium text-ink text-xs">{d.recipient_name || 'Staff/Family'}</p>
          <p className="font-mono text-[11px] text-muted">{d.recipient_contact}</p>
        </div>
      ),
    },
    {
      key: 'channel',
      header: 'Channel / Mode',
      render: (d) => (
        <span className="font-mono text-xs text-ink">
          {d.channel.toUpperCase()} ({d.mode})
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (d) => (
        <span
          className={`inline-flex rounded-pill px-2 py-0.5 font-mono text-[11px] font-medium ${
            d.status === 'failed' ? 'bg-error-soft text-error-ink' : 'bg-success-soft text-success-ink'
          }`}
        >
          {d.status} ({d.attempt_count}x)
        </span>
      ),
    },
    {
      key: 'retry',
      header: 'Action',
      align: 'right',
      render: (d) =>
        d.channel !== 'in_app' ? (
          <Button variant="secondary" size="sm" onClick={() => handleRetryDelivery(d.id)}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </Button>
        ) : (
          <span className="text-xs text-muted">In-app</span>
        ),
    },
  ];

  const inputClass = 'w-full min-h-[38px] rounded-input border border-muted/50 bg-surface px-3 py-2 text-xs text-ink';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display font-bold text-ink">Family Links &amp; Messaging Dispatch</h1>
        <p className="text-sm text-muted">
          Authorize family-resident relationships, manage external WhatsApp/SMS consent, and inspect simulated delivery logs.
        </p>
      </div>

      {loading ? (
        <TableSkeleton />
      ) : (
        <>
          <form onSubmit={handleSaveLink} className="rounded-card border border-rule bg-surface p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-bold text-ink">Link family member to resident</h2>
            </div>

            {familyUsers.length === 0 ? (
              <p className="text-xs text-muted">
                No Family-role accounts exist yet. Create a user with role &ldquo;Family&rdquo; in the Staff directory first.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-ink mb-1">Family user *</label>
                  <select
                    value={form.family_user_id}
                    onChange={(e) => setForm((p) => ({ ...p, family_user_id: e.target.value }))}
                    className={inputClass}
                  >
                    {familyUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.email})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink mb-1">Resident *</label>
                  <select
                    value={form.resident_id}
                    onChange={(e) => setForm((p) => ({ ...p, resident_id: e.target.value }))}
                    className={inputClass}
                  >
                    {residents.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.full_name} ({r.resident_code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink mb-1">Relationship</label>
                  <input
                    value={form.relationship}
                    onChange={(e) => setForm((p) => ({ ...p, relationship: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink mb-1">WhatsApp phone</label>
                  <input
                    value={form.whatsapp_phone}
                    onChange={(e) => setForm((p) => ({ ...p, whatsapp_phone: e.target.value }))}
                    placeholder="+1 (555) 391-4420"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink mb-1">SMS phone</label>
                  <input
                    value={form.sms_phone}
                    onChange={(e) => setForm((p) => ({ ...p, sms_phone: e.target.value }))}
                    placeholder="+1 (555) 391-4420"
                    className={inputClass}
                  />
                </div>
                <div className="flex flex-wrap items-end gap-3 text-xs pb-1">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={form.consent_given}
                      onChange={(e) => setForm((p) => ({ ...p, consent_given: e.target.checked }))}
                      className="h-4 w-4 accent-accent"
                    />
                    <span>Consent verified</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={form.notify_whatsapp}
                      onChange={(e) => setForm((p) => ({ ...p, notify_whatsapp: e.target.checked }))}
                      className="h-4 w-4 accent-accent"
                    />
                    <span>WhatsApp</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={form.notify_sms}
                      onChange={(e) => setForm((p) => ({ ...p, notify_sms: e.target.checked }))}
                      className="h-4 w-4 accent-accent"
                    />
                    <span>SMS</span>
                  </label>
                </div>
              </div>
            )}

            {familyUsers.length > 0 && (
              <div className="flex justify-end">
                <Button variant="primary" size="md" type="submit" disabled={saving}>
                  <ShieldCheck className="h-4 w-4" />
                  <span>{saving ? 'Saving...' : 'Authorize & link resident'}</span>
                </Button>
              </div>
            )}
          </form>

          {links.length === 0 ? (
            <EmptyState
              title="No family links configured"
              description="Link a family user account to a resident above to enable portal and messaging notifications."
            />
          ) : (
            <DataTable
              data={links}
              columns={linkColumns}
              keyExtractor={(l) => l.id}
              ariaLabel="Authorized family resident relationships"
              renderMobileCard={(l) => (
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <div>
                      <p className="font-medium text-ink">{l.family_name}</p>
                      <p className="text-muted">{l.resident_name} ({l.relationship})</p>
                    </div>
                    <span className="font-mono text-accent">{l.consent_given === 1 ? 'Consented' : 'No consent'}</span>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => toggleLinkConsent(l)}>
                      {l.consent_given === 1 ? 'Revoke consent' : 'Grant consent'}
                    </Button>
                    <Button variant="quiet" size="sm" onClick={() => handleTestDispatch(l.resident_id)}>
                      Test alert
                    </Button>
                  </div>
                </div>
              )}
            />
          )}

          <div className="space-y-3">
            <h2 className="font-display font-bold text-ink">Delivery log &amp; retry queue ({deliveries.length})</h2>
            <DataTable
              data={deliveries}
              columns={deliveryColumns}
              keyExtractor={(d) => d.id}
              ariaLabel="Notification delivery log"
              renderMobileCard={(d) => (
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium text-ink">{d.channel.toUpperCase()} ({d.mode})</span>
                    <span className="font-mono text-muted">{d.status} ({d.attempt_count}x)</span>
                  </div>
                  <p className="text-muted">{d.recipient_name || d.recipient_contact}</p>
                </div>
              )}
            />
          </div>
        </>
      )}
    </div>
  );
};
