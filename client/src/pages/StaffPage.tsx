import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, UserPlus } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { StaffRole, StaffUser } from '../types';
import { Modal } from '../components/Modal';
import { Avatar } from '../components/Avatar';
import { PhotoUploadField } from '../components/PhotoUploadField';
import { TableSkeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';

export const StaffPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<StaffUser | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'Nurse' as StaffRole,
    shift: 'Morning (07:00 - 15:00)',
    license_no: '',
    phone: '',
    photo_url: '',
    video_meeting_url: '',
  });

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ staff: StaffUser[] }>('/staff');
      setStaff(data.staff);
    } catch {
      showToast('error', 'Could not load staff directory');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const openCreate = () => {
    setEditingMember(null);
    setError('');
    setForm({
      name: '',
      email: '',
      password: '',
      role: 'Nurse',
      shift: 'Morning (07:00 - 15:00)',
      license_no: '',
      phone: '',
      photo_url: '',
      video_meeting_url: '',
    });
    setModalOpen(true);
  };

  const openEdit = (member: StaffUser) => {
    setEditingMember(member);
    setError('');
    setForm({
      name: member.name,
      email: member.email,
      password: '',
      role: member.role,
      shift: member.shift,
      license_no: member.license_no || '',
      phone: member.phone || '',
      photo_url: member.photo_url || '',
      video_meeting_url: member.video_meeting_url || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (editingMember) {
      if (!form.name.trim()) {
        setError('Staff name is required.');
        return;
      }
      setSaving(true);
      try {
        await api.patch(`/staff/${editingMember.id}`, {
          name: form.name.trim(),
          role: form.role,
          shift: form.shift,
          license_no: form.license_no,
          phone: form.phone,
          photo_url: form.photo_url,
          video_meeting_url: form.video_meeting_url,
        });
        showToast('success', 'Staff profile updated', form.name.trim());
        setModalOpen(false);
        loadStaff();
        if (editingMember.id === user?.id) {
          refreshUser();
        }
      } catch (err: unknown) {
        const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not update staff member.';
        setError(msg);
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!form.name.trim() || !form.email.trim() || form.password.length < 8) {
      setError('Provide full name, work email, and a password of at least 8 characters.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/staff', form);
      showToast('success', 'Staff account created', form.name);
      setModalOpen(false);
      loadStaff();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not create staff account.';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (member: StaffUser) => {
    try {
      await api.patch(`/staff/${member.id}`, { active: !member.active });
      showToast('info', 'Account status updated', member.name);
      loadStaff();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Unable to update status.';
      showToast('error', msg);
    }
  };

  const updateRole = async (member: StaffUser, role: StaffRole) => {
    try {
      await api.patch(`/staff/${member.id}`, { role });
      showToast('success', 'Role updated', `${member.name} is now ${role}`);
      loadStaff();
    } catch {
      showToast('error', 'Unable to update role');
    }
  };

  const inputClass =
    'w-full min-h-[40px] rounded-input border border-muted/50 bg-surface px-3 py-2 text-base sm:text-xs text-ink';

  const columns: DataTableColumn<StaffUser>[] = [
    {
      key: 'code',
      header: 'Staff ID',
      render: (m) => <span className="font-mono text-xs text-accent">{m.staff_code}</span>,
    },
    {
      key: 'member',
      header: 'Staff member',
      render: (m) => (
        <div className="flex items-center gap-3">
          <Avatar name={m.name} photoUrl={m.photo_url} size="sm" />
          <div>
            <p className="font-medium text-ink">{m.name}</p>
            <p className="text-xs text-muted">{m.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (m) => (
        <select
          value={m.role}
          onChange={(e) => updateRole(m, e.target.value as StaffRole)}
          aria-label={`Role for ${m.name}`}
          className="rounded-input border border-muted/50 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink"
        >
          <option value="Administrator">Administrator</option>
          <option value="Nurse">Nurse</option>
          <option value="Caregiver">Caregiver</option>
          <option value="Manager">Manager</option>
          <option value="Doctor">Doctor</option>
          <option value="Family">Family</option>
        </select>
      ),
    },
    {
      key: 'shift',
      header: 'Shift & license',
      render: (m) => (
        <div className="text-xs">
          <p className="text-ink">{m.shift}</p>
          <p className="font-mono text-muted">{m.license_no || 'Not on file'}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (m) => (
        <span
          className={`inline-flex rounded-pill border px-2.5 py-0.5 text-xs font-medium ${
            m.active
              ? 'bg-success-soft text-success-ink border-success/30'
              : 'bg-error-soft text-error-ink border-error/35'
          }`}
        >
          {m.active ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (m) => (
        <div className="inline-flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => openEdit(m)}>
            <Edit3 className="h-3 w-3" />
            <span>Edit</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => toggleActive(m)}>
            {m.active ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-ink">Staff Management</h1>
          <p className="text-sm text-muted">
            Manage staff profiles, identification photos, shifts, and role-based access control.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={openCreate} className="self-start">
          <UserPlus className="h-4 w-4" />
          <span>Add staff member</span>
        </Button>
      </div>

      {loading ? (
        <TableSkeleton />
      ) : (
        <DataTable
          data={staff}
          columns={columns}
          keyExtractor={(m) => m.id}
          ariaLabel="Facility Staff Roster"
          renderMobileCard={(m) => (
            <div className="space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={m.name} photoUrl={m.photo_url} size="md" />
                  <div className="min-w-0">
                    <p className="font-medium text-sm text-ink truncate">{m.name}</p>
                    <p className="text-muted truncate">{m.email}</p>
                    <p className="font-mono text-accent">{m.staff_code}</p>
                  </div>
                </div>
                <span
                  className={`inline-flex rounded-pill border px-2.5 py-0.5 text-xs font-medium shrink-0 ${
                    m.active
                      ? 'bg-success-soft text-success-ink border-success/30'
                      : 'bg-error-soft text-error-ink border-error/35'
                  }`}
                >
                  {m.active ? 'Active' : 'Inactive'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 rounded-input bg-paper-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Role</span>
                  <select
                    value={m.role}
                    onChange={(e) => updateRole(m, e.target.value as StaffRole)}
                    aria-label={`Role for ${m.name}`}
                    className="rounded-input border border-muted/50 bg-surface px-2.5 py-1 text-xs font-medium text-ink"
                  >
                    <option value="Administrator">Administrator</option>
                    <option value="Nurse">Nurse</option>
                    <option value="Caregiver">Caregiver</option>
                    <option value="Manager">Manager</option>
                    <option value="Doctor">Doctor</option>
                    <option value="Family">Family</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Shift</span>
                  <span className="text-ink">{m.shift}</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => openEdit(m)}>
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit / Photo</span>
                </Button>
                <Button variant="secondary" size="sm" onClick={() => toggleActive(m)}>
                  {m.active ? 'Deactivate' : 'Activate'}
                </Button>
              </div>
            </div>
          )}
        />
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingMember ? `Edit staff: ${editingMember.name}` : 'Create staff account'}
        subtitle={editingMember ? `${editingMember.staff_code} • ${editingMember.email}` : 'Add care team member and profile photo.'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <PhotoUploadField
            name={form.name}
            photoUrl={form.photo_url}
            onChange={(url) => setForm({ ...form, photo_url: url })}
            prefix="staff"
            label="Staff profile photo"
          />

          <div>
            <label className="block text-xs font-medium text-ink mb-1">Full name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
            />
          </div>

          {!editingMember && (
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Work email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputClass}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Role *</label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as StaffRole })}
                className={inputClass}
              >
                <option value="Nurse">Nurse</option>
                <option value="Caregiver">Caregiver</option>
                <option value="Manager">Manager</option>
                <option value="Administrator">Administrator</option>
                <option value="Doctor">Doctor</option>
                <option value="Family">Family</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Shift</label>
              <input
                type="text"
                value={form.shift}
                onChange={(e) => setForm({ ...form, shift: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">License / ID</label>
              <input
                type="text"
                value={form.license_no}
                onChange={(e) => setForm({ ...form, license_no: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            {editingMember ? (
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Phone</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className={inputClass}
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Initial password *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className={inputClass}
                />
              </div>
            )}
          </div>

          {editingMember && (
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Video call URL (optional, https://)</label>
              <input
                type="url"
                value={form.video_meeting_url}
                onChange={(e) => setForm({ ...form, video_meeting_url: e.target.value })}
                placeholder="https://meet.example.org/care-room"
                className={inputClass}
              />
            </div>
          )}

          {error && <p className="text-xs text-error-ink">{error}</p>}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-rule">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={saving}>
              {saving ? 'Saving...' : editingMember ? 'Save changes' : 'Create staff'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
