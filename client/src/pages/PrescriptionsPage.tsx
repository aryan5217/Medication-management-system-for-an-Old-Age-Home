import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardPlus, Edit3, Search } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { InventoryItem, Prescription, Resident } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { FoodTimingBadge } from '../components/FoodTimingBadge';
import { Modal } from '../components/Modal';
import { TableSkeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { getLocalDateString } from '../utils/date';

const frequencyPresets: Record<string, string[]> = {
  'Once Daily': ['08:00'],
  'Once Daily (Evening)': ['21:00'],
  'Twice Daily': ['08:00', '20:00'],
  'Three Times Daily': ['08:00', '14:00', '20:00'],
  'Four Times Daily': ['07:00', '12:00', '17:00', '22:00'],
};

function parseTimes(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const PrescriptionsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canAuthorize =
    user?.role === 'Administrator' ||
    user?.role === 'Manager' ||
    user?.role === 'Nurse' ||
    user?.role === 'Doctor';

  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [statusFilter, setStatusFilter] = useState('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    resident_id: '',
    inventory_id: '',
    medicine_name: '',
    dosage: '',
    route: 'Oral',
    frequency: 'Once Daily',
    timesText: '08:00',
    prescribing_doctor: '',
    instructions: '',
    indication: '',
    food_timing: 'unspecified',
    food_timing_minutes: '',
    start_date: getLocalDateString(),
    end_date: '',
    status: 'Active' as Prescription['status'],
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [rxRes, resRes, invRes] = await Promise.all([
        api.get<{ prescriptions: Prescription[] }>('/prescriptions', {
          params: { search: debouncedSearch, status: statusFilter },
        }),
        api.get<{ residents: Resident[] }>('/residents'),
        api.get<{ items: InventoryItem[] }>('/inventory'),
      ]);
      setPrescriptions(rxRes.data.prescriptions);
      setResidents(resRes.data.residents.filter((r) => r.status === 'Active'));
      setInventory(invRes.data.items);
    } catch {
      showToast('error', 'Failed to load prescriptions');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditingId(null);
    setError('');
    setForm({
      resident_id: residents[0] ? String(residents[0].id) : '',
      inventory_id: '',
      medicine_name: '',
      dosage: '',
      route: 'Oral',
      frequency: 'Once Daily',
      timesText: '08:00',
      prescribing_doctor: residents[0]?.primary_physician || '',
      instructions: '',
      indication: '',
      food_timing: 'unspecified',
      food_timing_minutes: '',
      start_date: getLocalDateString(),
      end_date: '',
      status: 'Active',
    });
    setModalOpen(true);
  };

  const openEdit = (rx: Prescription) => {
    const times = parseTimes(rx.schedule_times);
    setEditingId(rx.id);
    setError('');
    setForm({
      resident_id: String(rx.resident_id),
      inventory_id: rx.inventory_id ? String(rx.inventory_id) : '',
      medicine_name: rx.medicine_name,
      dosage: rx.dosage,
      route: rx.route,
      frequency: rx.frequency,
      timesText: (times.length ? times : ['08:00']).join(', '),
      prescribing_doctor: rx.prescribing_doctor,
      instructions: rx.instructions || '',
      indication: rx.indication || '',
      food_timing: rx.food_timing || 'unspecified',
      food_timing_minutes: rx.food_timing_minutes ? String(rx.food_timing_minutes) : '',
      start_date: rx.start_date,
      end_date: rx.end_date || '',
      status: rx.status,
    });
    setModalOpen(true);
  };

  const handleInventoryPick = (invId: string) => {
    const item = inventory.find((i) => String(i.id) === invId);
    setForm((prev) => ({
      ...prev,
      inventory_id: invId,
      medicine_name: item ? `${item.name} ${item.strength}` : prev.medicine_name,
      dosage: item ? `1 ${item.dosage_form} (${item.strength})` : prev.dosage,
    }));
  };

  const handleFrequencyChange = (freq: string) => {
    const preset = frequencyPresets[freq];
    setForm((prev) => ({
      ...prev,
      frequency: freq,
      timesText: preset ? preset.join(', ') : prev.timesText,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const schedule_times = form.timesText
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^\d{2}:\d{2}$/.test(s));

    if (!form.resident_id || !form.medicine_name.trim() || !form.dosage.trim() || !form.prescribing_doctor.trim() || schedule_times.length === 0) {
      setError('Complete all required fields and provide at least one HH:MM schedule time (e.g., 08:00, 20:00).');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        resident_id: Number(form.resident_id),
        inventory_id: form.inventory_id ? Number(form.inventory_id) : null,
        medicine_name: form.medicine_name.trim(),
        dosage: form.dosage.trim(),
        route: form.route,
        frequency: form.frequency,
        schedule_times,
        prescribing_doctor: form.prescribing_doctor.trim(),
        instructions: form.instructions.trim(),
        indication: form.indication.trim(),
        food_timing: form.food_timing,
        food_timing_minutes: form.food_timing_minutes ? Number(form.food_timing_minutes) : null,
        start_date: form.start_date,
        end_date: form.end_date,
        status: form.status,
      };
      if (editingId) {
        await api.put(`/prescriptions/${editingId}`, payload);
        showToast('success', 'Prescription updated', form.medicine_name);
      } else {
        await api.post('/prescriptions', payload);
        showToast('success', 'Prescription authorized & scheduled', form.medicine_name);
      }
      setModalOpen(false);
      loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not save prescription.';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full min-h-[40px] rounded-input border border-muted/50 bg-surface px-3 py-2 text-base sm:text-xs text-ink disabled:bg-paper-2 disabled:opacity-70';

  const columns: DataTableColumn<Prescription>[] = [
    {
      key: 'code',
      header: 'Rx ID',
      render: (rx) => <span className="font-mono text-xs text-accent">{rx.rx_code}</span>,
    },
    {
      key: 'resident',
      header: 'Resident',
      render: (rx) => (
        <div>
          <p className="font-medium text-ink">{rx.resident_name}</p>
          <p className="text-xs text-muted">
            Room <span className="font-mono">{rx.room_number}</span>
          </p>
        </div>
      ),
    },
    {
      key: 'medication',
      header: 'Medication & dose',
      render: (rx) => (
        <div className="space-y-1">
          <p className="font-medium text-ink">{rx.medicine_name}</p>
          <p className="text-xs text-muted">{rx.dosage} • {rx.route}</p>
          <FoodTimingBadge
            foodTiming={rx.food_timing}
            label={rx.food_timing_label}
            needsReview={rx.needs_food_review}
          />
        </div>
      ),
    },
    {
      key: 'times',
      header: 'Schedule times',
      render: (rx) => {
        const times = parseTimes(rx.schedule_times);
        return (
          <div>
            <p className="text-xs text-ink">{rx.frequency}</p>
            <div className="flex flex-wrap gap-1 mt-1">
              {times.map((t) => (
                <span key={t} className="font-mono text-[11px] rounded bg-success-soft text-success-ink px-1.5 py-0.5">
                  {t}
                </span>
              ))}
            </div>
          </div>
        );
      },
    },
    {
      key: 'prescriber',
      header: 'Prescriber',
      render: (rx) => <span className="text-xs text-ink">{rx.prescribing_doctor}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (rx) => <StatusBadge status={rx.status} />,
    },
    ...(canAuthorize
      ? [
          {
            key: 'edit',
            header: 'Edit',
            align: 'right' as const,
            render: (rx: Prescription) => (
              <button
                type="button"
                onClick={() => openEdit(rx)}
                className="rounded-input border border-rule p-1.5 text-ink hover:bg-paper-2 hover:border-accent/50 transition-colors duration-micro"
                title="Edit prescription"
                aria-label={`Edit ${rx.rx_code}`}
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-ink">Prescriptions</h1>
          <p className="text-sm text-muted">
            Authorized physician orders linked to resident profiles, schedules, and dispensary stock.
          </p>
        </div>
        {canAuthorize && (
          <Button variant="primary" size="sm" onClick={openCreate} className="self-start">
            <ClipboardPlus className="h-4 w-4" />
            <span>Add prescription</span>
          </Button>
        )}
      </div>

      <div className="rounded-card border border-rule bg-surface p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            data-search-input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rx code, resident, medicine, or doctor (/)"
            aria-label="Search prescriptions"
            className="w-full min-h-[40px] rounded-input border border-rule bg-paper-2 pl-10 pr-4 py-2 text-base sm:text-sm text-ink placeholder-muted/70 focus:border-accent focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter prescriptions by status"
          className="min-h-[40px] rounded-input border border-rule bg-surface px-3.5 py-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
        >
          <option value="All">All statuses</option>
          <option value="Active">Active</option>
          <option value="Paused">Paused</option>
          <option value="Completed">Completed</option>
          <option value="Discontinued">Discontinued</option>
        </select>
      </div>

      {loading ? (
        <TableSkeleton />
      ) : (
        <DataTable
          data={prescriptions}
          columns={columns}
          keyExtractor={(rx) => rx.id}
          ariaLabel="Authorized Prescriptions"
          emptyState={
            <EmptyState
              title="No prescriptions match these filters"
              description="Adjust your search query or status filter, or authorize a new prescription order."
              action={
                canAuthorize ? (
                  <Button variant="primary" size="sm" onClick={openCreate}>
                    <ClipboardPlus className="h-3.5 w-3.5" />
                    <span>Add prescription</span>
                  </Button>
                ) : undefined
              }
            />
          }
          renderMobileCard={(rx) => {
            const times = parseTimes(rx.schedule_times);
            return (
              <div className="space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-accent">{rx.rx_code}</span>
                    <p className="font-medium text-sm text-ink mt-0.5">{rx.resident_name}</p>
                    <p className="font-mono text-muted">Rm {rx.room_number}</p>
                  </div>
                  <StatusBadge status={rx.status} />
                </div>

                <div className="rounded-input bg-paper-2 p-3 space-y-1">
                  <p className="font-medium text-ink text-sm">{rx.medicine_name}</p>
                  <p className="text-muted">{rx.dosage} • {rx.route} • {rx.frequency}</p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {times.map((t) => (
                      <span key={t} className="font-mono text-[11px] rounded bg-success-soft text-success-ink px-1.5 py-0.5">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">{rx.prescribing_doctor}</span>
                  {canAuthorize && (
                    <Button variant="secondary" size="sm" onClick={() => openEdit(rx)}>
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </Button>
                  )}
                </div>
              </div>
            );
          }}
        />
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Update Prescription Order' : 'Authorize New Prescription'}
        subtitle="Active prescriptions automatically populate daily medication schedules."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Resident *</label>
              <select
                disabled={Boolean(editingId)}
                value={form.resident_id}
                onChange={(e) => setForm({ ...form, resident_id: e.target.value })}
                className={inputClass}
              >
                {residents.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.full_name} ({r.room_number})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Link dispensary stock (optional)</label>
              <select
                value={form.inventory_id}
                onChange={(e) => handleInventoryPick(e.target.value)}
                className={inputClass}
              >
                <option value="">-- Select medicine from inventory --</option>
                {inventory.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} {i.strength} ({i.quantity} {i.unit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Medicine name &amp; strength *</label>
              <input
                type="text"
                required
                value={form.medicine_name}
                onChange={(e) => setForm({ ...form, medicine_name: e.target.value })}
                placeholder="Lisinopril 10 mg"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Dosage *</label>
              <input
                type="text"
                required
                value={form.dosage}
                onChange={(e) => setForm({ ...form, dosage: e.target.value })}
                placeholder="1 Tablet (10 mg)"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Route</label>
              <select
                value={form.route}
                onChange={(e) => setForm({ ...form, route: e.target.value })}
                className={inputClass}
              >
                <option value="Oral">Oral</option>
                <option value="Inhalation">Inhalation</option>
                <option value="Topical">Topical</option>
                <option value="Subcutaneous">Subcutaneous</option>
                <option value="Ophthalmic">Ophthalmic</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Frequency *</label>
              <select
                value={form.frequency}
                onChange={(e) => handleFrequencyChange(e.target.value)}
                className={inputClass}
              >
                {Object.keys(frequencyPresets).map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Daily times (24h, comma-separated) *</label>
              <input
                type="text"
                required
                value={form.timesText}
                onChange={(e) => setForm({ ...form, timesText: e.target.value })}
                placeholder="08:00, 20:00"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Prescribing doctor *</label>
              <input
                type="text"
                required
                value={form.prescribing_doctor}
                onChange={(e) => setForm({ ...form, prescribing_doctor: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Start date *</label>
              <input
                type="date"
                required
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">End date (optional)</label>
              <input
                type="date"
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Order status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as Prescription['status'] })}
                className={inputClass}
              >
                <option value="Active">Active</option>
                <option value="Paused">Paused</option>
                <option value="Completed">Completed</option>
                <option value="Discontinued">Discontinued</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Food-timing instruction</label>
              <select
                value={form.food_timing}
                onChange={(e) => setForm({ ...form, food_timing: e.target.value })}
                aria-label="Food-timing instruction"
                className={inputClass}
              >
                <option value="unspecified">Not specified (flag for review)</option>
                <option value="before_food">Before food</option>
                <option value="after_food">After food</option>
                <option value="with_food">With food</option>
                <option value="empty_stomach">Empty stomach</option>
                <option value="no_restriction">No food restriction</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Meal offset minutes (optional)</label>
              <input
                type="number"
                min={5}
                max={120}
                value={form.food_timing_minutes}
                onChange={(e) => setForm({ ...form, food_timing_minutes: e.target.value })}
                placeholder="e.g. 30"
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">Clinician-recorded indication / purpose (optional)</label>
            <input
              type="text"
              value={form.indication}
              onChange={(e) => setForm({ ...form, indication: e.target.value })}
              placeholder="e.g., Type 2 diabetes blood sugar management (leave blank if unspecified)"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">Administration instructions</label>
            <textarea
              rows={2}
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              placeholder="Check sitting blood pressure prior to dose; administer with meal."
              className="w-full rounded-input border border-muted/50 bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            />
          </div>

          {error && <p className="text-xs text-error-ink">{error}</p>}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-rule">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={saving}>
              {saving ? 'Saving...' : editingId ? 'Save changes' : 'Authorize prescription'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
