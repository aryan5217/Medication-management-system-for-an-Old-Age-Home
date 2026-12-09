import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Eye, Plus, Search, ShieldAlert, Trash2, UserPlus } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AdministrationRecord, Prescription, Resident } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { FoodTimingBadge } from '../components/FoodTimingBadge';
import { ResidentPortalStaffPanel } from '../components/ResidentPortalStaffPanel';
import { Modal } from '../components/Modal';
import { Avatar } from '../components/Avatar';
import { PhotoUploadField } from '../components/PhotoUploadField';
import { TableSkeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { formatAdministeredAt } from '../utils/date';

const emptyForm = {
  full_name: '',
  date_of_birth: '',
  gender: 'Female',
  room_number: '',
  wing: 'East Wing',
  allergies: 'None documented',
  conditions: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  primary_physician: '',
  care_notes: '',
  photo_url: '',
  status: 'Active' as Resident['status'],
};

export const ResidentsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canEdit = user?.role === 'Administrator' || user?.role === 'Manager' || user?.role === 'Nurse';
  const canDelete = user?.role === 'Administrator' || user?.role === 'Manager';

  const [residents, setResidents] = useState<Resident[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [wing, setWing] = useState('All');
  const [status, setStatus] = useState('All');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<{
    resident: Resident;
    prescriptions: Prescription[];
    recentRecords: AdministrationRecord[];
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Resident | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadResidents = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ residents: Resident[] }>('/residents', {
        params: { search: debouncedSearch, wing, status },
      });
      setResidents(data.residents);
    } catch {
      showToast('error', 'Failed to load residents');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, wing, status, showToast]);

  useEffect(() => {
    loadResidents();
  }, [loadResidents]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (r: Resident) => {
    setEditingId(r.id);
    setForm({
      full_name: r.full_name,
      date_of_birth: r.date_of_birth,
      gender: r.gender,
      room_number: r.room_number,
      wing: r.wing,
      allergies: r.allergies,
      conditions: r.conditions,
      emergency_contact_name: r.emergency_contact_name,
      emergency_contact_phone: r.emergency_contact_phone,
      primary_physician: r.primary_physician,
      care_notes: r.care_notes,
      photo_url: r.photo_url || '',
      status: r.status,
    });
    setFormError('');
    setFormOpen(true);
  };

  const openDetail = async (id: number) => {
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const { data } = await api.get(`/residents/${id}`);
      setDetailData(data);
    } catch {
      showToast('error', 'Could not load resident details');
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.full_name.trim() || !form.date_of_birth || !form.room_number.trim() || !form.emergency_contact_name.trim() || !form.emergency_contact_phone.trim() || !form.primary_physician.trim()) {
      setFormError('Please fill in all required resident registration fields.');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await api.put(`/residents/${editingId}`, form);
        showToast('success', 'Resident updated', form.full_name);
      } else {
        await api.post('/residents', form);
        showToast('success', 'Resident registered', form.full_name);
      }
      setFormOpen(false);
      loadResidents();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not save resident.';
      setFormError(msg);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/residents/${deleteTarget.id}`);
      showToast('info', 'Resident archived (Discharged)', `${deleteTarget.full_name} archived; MAR history preserved.`);
      setDeleteTarget(null);
      loadResidents();
    } catch {
      showToast('error', 'Could not archive resident');
    } finally {
      setDeleting(false);
    }
  };

  const inputClass =
    'w-full min-h-[40px] rounded-input border border-muted/50 bg-surface px-3 py-2 text-base sm:text-xs text-ink';

  const columns: DataTableColumn<Resident>[] = [
    {
      key: 'resident',
      header: 'Resident',
      render: (r) => (
        <div className="flex items-center gap-3">
          <Avatar name={r.full_name} photoUrl={r.photo_url} size="sm" />
          <div>
            <p className="font-medium text-ink">{r.full_name}</p>
            <p className="text-xs text-muted">
              <span className="font-mono">{r.resident_code}</span>, DOB <span className="font-mono">{r.date_of_birth}</span>
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'room',
      header: 'Room / Wing',
      render: (r) => (
        <div>
          <p className="font-mono text-xs text-ink">{r.room_number}</p>
          <p className="text-xs text-muted">{r.wing}</p>
        </div>
      ),
    },
    {
      key: 'allergies',
      header: 'Allergies',
      render: (r) => {
        const hasAllergy = r.allergies && r.allergies.toLowerCase() !== 'none documented';
        return hasAllergy ? (
          <span className="inline-flex items-center gap-1 text-warning-ink bg-warning-soft border border-warning/35 rounded-pill px-2.5 py-0.5 text-xs">
            <ShieldAlert className="h-3 w-3 text-warning" />
            {r.allergies}
          </span>
        ) : (
          <span className="text-xs text-muted">None documented</span>
        );
      },
    },
    {
      key: 'physician',
      header: 'Physician',
      render: (r) => <span className="text-xs text-ink">{r.primary_physician}</span>,
    },
    {
      key: 'rx',
      header: 'Active Rx',
      render: (r) => (
        <span className="text-xs text-accent">
          <span className="font-mono">{r.active_rx_count ?? 0}</span> active
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openDetail(r.id)}
            className="rounded-input border border-rule p-1.5 text-ink hover:bg-paper-2 hover:border-accent/50 transition-colors duration-micro"
            title="View clinical profile"
            aria-label={`View profile for ${r.full_name}`}
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => openEdit(r)}
              className="rounded-input border border-rule p-1.5 text-ink hover:bg-paper-2 hover:border-accent/50 transition-colors duration-micro"
              title="Edit resident"
              aria-label={`Edit ${r.full_name}`}
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}
          {canDelete && r.status !== 'Discharged' && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              className="rounded-input border border-rule p-1.5 text-muted hover:bg-error-soft hover:text-error-ink hover:border-error/40 transition-colors duration-micro"
              title="Archive resident (Discharge)"
              aria-label={`Archive ${r.full_name}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-ink">Residents</h1>
          <p className="text-sm text-muted">
            Manage senior resident profiles, verification photos, allergies, care notes, and active prescriptions.
          </p>
        </div>
        {canEdit && (
          <Button variant="primary" size="sm" onClick={openCreate} className="self-start">
            <UserPlus className="h-4 w-4" />
            <span>Register resident</span>
          </Button>
        )}
      </div>

      {/* Search & Filters */}
      <div className="rounded-card border border-rule bg-surface p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            data-search-input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Resident name, ID, room, or physician (/)"
            aria-label="Search residents"
            className="w-full min-h-[40px] rounded-input border border-rule bg-paper-2 pl-10 pr-4 py-2 text-base sm:text-sm text-ink placeholder-muted/70 focus:border-accent focus:outline-none"
          />
        </div>
        <select
          value={wing}
          onChange={(e) => setWing(e.target.value)}
          aria-label="Filter by wing"
          className="min-h-[40px] rounded-input border border-rule bg-surface px-3.5 py-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
        >
          <option value="All">All wings</option>
          <option value="East Wing">East Wing</option>
          <option value="West Wing">West Wing</option>
          <option value="Memory Care">Memory Care</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter by care status"
          className="min-h-[40px] rounded-input border border-rule bg-surface px-3.5 py-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
        >
          <option value="All">All statuses</option>
          <option value="Active">Active</option>
          <option value="Hospitalized">Hospitalized</option>
          <option value="Discharged">Discharged</option>
        </select>
      </div>

      {loading ? (
        <TableSkeleton />
      ) : (
        <DataTable
          data={residents}
          columns={columns}
          keyExtractor={(r) => r.id}
          ariaLabel="Resident Directory"
          emptyState={
            <EmptyState
              title="No residents match these filters"
              description="Clear search or wing filters, or register a new resident into care."
              action={
                canEdit ? (
                  <Button variant="primary" size="sm" onClick={openCreate}>
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Register resident</span>
                  </Button>
                ) : undefined
              }
            />
          }
          renderMobileCard={(r) => {
            const hasAllergy = r.allergies && r.allergies.toLowerCase() !== 'none documented';
            return (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={r.full_name} photoUrl={r.photo_url} size="md" />
                    <div className="min-w-0">
                      <p className="font-medium text-sm text-ink truncate">{r.full_name}</p>
                      <p className="font-mono text-xs text-muted">
                        {r.resident_code}, Rm {r.room_number} ({r.wing})
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span>Physician: {r.primary_physician}</span>
                  <span className="font-mono text-accent tabular-nums">
                    {r.active_rx_count ?? 0} active Rx
                  </span>
                </div>
                {hasAllergy && (
                  <div className="inline-flex items-center gap-1.5 text-warning-ink bg-warning-soft border border-warning/35 rounded-input px-2.5 py-1 text-xs">
                    <ShieldAlert className="h-3.5 w-3.5 text-warning" />
                    <span>Allergy: {r.allergies}</span>
                  </div>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <Button variant="secondary" size="sm" className="flex-1" onClick={() => openDetail(r.id)}>
                    View profile
                  </Button>
                  {canEdit && (
                    <Button variant="secondary" size="sm" onClick={() => openEdit(r)}>
                      Edit
                    </Button>
                  )}
                  {canDelete && (
                    <Button variant="danger" size="sm" onClick={() => setDeleteTarget(r)} aria-label={`Remove ${r.full_name}`}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            );
          }}
        />
      )}

      {/* Register / Edit Resident Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Resident Profile' : 'Register New Resident'}
        subtitle="Maintain accurate photo identification, demographic, allergy, and emergency contact details."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <PhotoUploadField
            name={form.full_name}
            photoUrl={form.photo_url}
            onChange={(url) => setForm({ ...form, photo_url: url })}
            prefix="resident"
            label="Resident verification photo"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Full name *</label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Date of birth *</label>
              <input
                type="date"
                required
                value={form.date_of_birth}
                onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Gender *</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className={inputClass}
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Care status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as Resident['status'] })}
                className={inputClass}
              >
                <option value="Active">Active</option>
                <option value="Hospitalized">Hospitalized</option>
                <option value="Discharged">Discharged</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Room number *</label>
              <input
                type="text"
                required
                value={form.room_number}
                onChange={(e) => setForm({ ...form, room_number: e.target.value })}
                placeholder="104-A"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Wing *</label>
              <select
                value={form.wing}
                onChange={(e) => setForm({ ...form, wing: e.target.value })}
                className={inputClass}
              >
                <option value="East Wing">East Wing</option>
                <option value="West Wing">West Wing</option>
                <option value="Memory Care">Memory Care</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Known allergies</label>
              <input
                type="text"
                value={form.allergies}
                onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Primary physician *</label>
              <input
                type="text"
                required
                value={form.primary_physician}
                onChange={(e) => setForm({ ...form, primary_physician: e.target.value })}
                placeholder="Dr. Julian Mercer"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Emergency contact name *</label>
              <input
                type="text"
                required
                value={form.emergency_contact_name}
                onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Emergency phone *</label>
              <input
                type="text"
                required
                value={form.emergency_contact_phone}
                onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">Medical conditions</label>
            <input
              type="text"
              value={form.conditions}
              onChange={(e) => setForm({ ...form, conditions: e.target.value })}
              placeholder="Hypertension, Type 2 Diabetes"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">Care &amp; administration notes</label>
            <textarea
              rows={2}
              value={form.care_notes}
              onChange={(e) => setForm({ ...form, care_notes: e.target.value })}
              className="w-full rounded-input border border-muted/50 bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            />
          </div>

          {formError && <p className="text-xs text-error-ink">{formError}</p>}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-rule">
            <Button variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={saving}>
              {!saving && <Plus className="h-3.5 w-3.5" />}
              <span>{saving ? 'Saving...' : editingId ? 'Save changes' : 'Register resident'}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Resident Clinical Slide-Over Drawer */}
      <Drawer
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailData ? detailData.resident.full_name : 'Resident Record'}
        subtitle={
          detailData
            ? `${detailData.resident.resident_code} • Room ${detailData.resident.room_number} (${detailData.resident.wing})`
            : ''
        }
      >
        {detailLoading || !detailData ? (
          <div className="py-8 text-center text-xs text-muted">Loading clinical profile…</div>
        ) : (
          <div className="space-y-6 text-xs">
            <div className="flex items-center gap-4 rounded-card bg-paper-2 border border-rule p-4">
              <Avatar
                name={detailData.resident.full_name}
                photoUrl={detailData.resident.photo_url}
                size="xl"
              />
              <div>
                <p className="font-display text-lg font-bold text-ink">
                  {detailData.resident.full_name}
                </p>
                <p className="text-xs text-accent">
                  <span className="font-mono">{detailData.resident.resident_code}</span>, DOB <span className="font-mono">{detailData.resident.date_of_birth}</span> ({detailData.resident.gender})
                </p>
                <p className="text-muted mt-1">
                  Room <span className="font-mono">{detailData.resident.room_number}</span>, {detailData.resident.wing}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-card bg-paper border border-rule p-4">
              <div>
                <span className="text-muted">Conditions:</span>
                <p className="font-medium text-ink mt-0.5">{detailData.resident.conditions || 'None listed'}</p>
              </div>
              <div>
                <span className="text-muted">Allergies:</span>
                <p className="font-medium text-ink mt-0.5">{detailData.resident.allergies}</p>
              </div>
              <div>
                <span className="text-muted">Primary physician:</span>
                <p className="font-medium text-ink mt-0.5">{detailData.resident.primary_physician}</p>
              </div>
              <div>
                <span className="text-muted">Emergency contact:</span>
                <p className="font-medium text-ink mt-0.5">
                  {detailData.resident.emergency_contact_name} ({detailData.resident.emergency_contact_phone})
                </p>
              </div>
              {detailData.resident.care_notes && (
                <div className="sm:col-span-2 pt-2 border-t border-rule">
                  <span className="text-muted">Care notes:</span>
                  <p className="text-ink mt-0.5 leading-relaxed">{detailData.resident.care_notes}</p>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <h3 className="font-display text-sm font-bold text-ink">Prescriptions</h3>
              {detailData.prescriptions.length === 0 ? (
                <p className="text-muted">No prescriptions on file.</p>
              ) : (
                <div className="space-y-2">
                  {detailData.prescriptions.map((rx) => (
                    <div key={rx.id} className="flex items-start justify-between gap-3 rounded-input border border-rule bg-surface px-3.5 py-2.5">
                      <div className="space-y-1">
                        <p className="font-medium text-ink">{rx.medicine_name} ({rx.dosage})</p>
                        <p className="text-muted">{rx.frequency} • {rx.prescribing_doctor}</p>
                        <FoodTimingBadge
                          foodTiming={rx.food_timing}
                          label={rx.food_timing_label}
                          reminder={rx.food_timing_reminder}
                          needsReview={rx.needs_food_review}
                          showReminder
                        />
                      </div>
                      <StatusBadge status={rx.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <h3 className="font-display text-sm font-bold text-ink">Recent MAR entries</h3>
              {detailData.recentRecords.length === 0 ? (
                <p className="text-muted">No administration logs recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {detailData.recentRecords.slice(0, 6).map((rec) => (
                    <div key={rec.id} className="flex items-center justify-between gap-3 rounded-input border border-rule bg-surface px-3.5 py-2">
                      <div>
                        <p className="font-medium text-ink">{rec.medicine_name}</p>
                        <p className="text-muted font-mono text-xs">
                          {formatAdministeredAt(rec.administered_at)} • {rec.administered_by_name}
                        </p>
                      </div>
                      <StatusBadge status={rec.outcome} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <ResidentPortalStaffPanel resident={detailData.resident} />
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Archive resident record"
        description={
          deleteTarget
            ? `Archive ${deleteTarget.full_name} (${deleteTarget.resident_code}) as Discharged? Open schedules and active prescriptions will stop, while legal MAR administration records and audit logs remain preserved.`
            : ''
        }
        confirmLabel="Archive resident"
      />
    </div>
  );
};
