import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, PackagePlus, Search, SlidersHorizontal } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { InventoryItem } from '../types';
import { Modal } from '../components/Modal';
import { TableSkeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { useDebouncedValue } from '../hooks/useDebouncedValue';

export const InventoryPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canManage = user?.role === 'Administrator' || user?.role === 'Manager' || user?.role === 'Nurse';

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [today, setToday] = useState('');
  const [expiryCutoff, setExpiryCutoff] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [filter, setFilter] = useState('All');

  const [addOpen, setAddOpen] = useState(false);
  const [adjustItem, setAdjustItem] = useState<InventoryItem | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('30');
  const [adjustReason, setAdjustReason] = useState('Pharmacy restock delivery');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [newForm, setNewForm] = useState({
    name: '',
    generic_name: '',
    category: 'Cardiovascular',
    strength: '',
    dosage_form: 'Tablet',
    unit: 'tablets',
    batch_number: '',
    manufacturer: '',
    quantity: '60',
    reorder_level: '30',
    expiry_date: '',
    storage_location: 'Cabinet A, Shelf 1',
  });

  const loadInventory = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{
        items: InventoryItem[];
        today: string;
        expiryCutoff: string;
      }>('/inventory', { params: { search: debouncedSearch, filter } });
      setItems(data.items);
      setToday(data.today);
      setExpiryCutoff(data.expiryCutoff);
    } catch {
      showToast('error', 'Could not load medicine inventory');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, filter, showToast]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!newForm.name.trim() || !newForm.strength.trim() || !newForm.batch_number.trim() || !newForm.expiry_date) {
      setError('Please complete all required medicine and batch fields.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/inventory', {
        ...newForm,
        quantity: Number(newForm.quantity),
        reorder_level: Number(newForm.reorder_level),
      });
      showToast('success', 'Medicine added to inventory', `${newForm.name} ${newForm.strength}`);
      setAddOpen(false);
      setNewForm({
        name: '',
        generic_name: '',
        category: 'Cardiovascular',
        strength: '',
        dosage_form: 'Tablet',
        unit: 'tablets',
        batch_number: '',
        manufacturer: '',
        quantity: '60',
        reorder_level: '30',
        expiry_date: '',
        storage_location: 'Cabinet A, Shelf 1',
      });
      loadInventory();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not add medicine.';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;
    setSaving(true);
    try {
      await api.patch(`/inventory/${adjustItem.id}/adjust`, {
        delta: Number(adjustDelta),
        reason: adjustReason,
      });
      showToast('success', 'Stock updated', `${adjustItem.name} adjusted by ${adjustDelta}`);
      setAdjustItem(null);
      loadInventory();
    } catch {
      showToast('error', 'Failed to adjust stock');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full min-h-[40px] rounded-input border border-muted/50 bg-surface px-3 py-2 text-base sm:text-xs text-ink';

  const columns: DataTableColumn<InventoryItem>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (item) => <span className="font-mono text-xs text-accent">{item.med_code}</span>,
    },
    {
      key: 'medicine',
      header: 'Medicine',
      render: (item) => (
        <div>
          <p className="font-medium text-ink">
            {item.name} {item.strength}
          </p>
          <p className="text-xs text-muted">
            {item.category} • {item.dosage_form}
          </p>
        </div>
      ),
    },
    {
      key: 'batch',
      header: 'Batch & location',
      render: (item) => (
        <div className="text-xs">
          <p className="font-mono text-ink">{item.batch_number}</p>
          <p className="text-muted">{item.storage_location}</p>
        </div>
      ),
    },
    {
      key: 'stock',
      header: 'Stock level',
      render: (item) => {
        const isLow = item.quantity <= item.reorder_level;
        return (
          <div className="text-xs">
            <span className={`font-mono text-sm font-bold ${isLow ? 'text-error' : 'text-ink'}`}>
              {item.quantity}
            </span>{' '}
            <span className="text-muted">{item.unit}</span>
            <span className="block text-[11px] text-muted">Reorder at {item.reorder_level}</span>
          </div>
        );
      },
    },
    {
      key: 'expiry',
      header: 'Expiry date',
      render: (item) => <span className="font-mono text-xs text-ink">{item.expiry_date}</span>,
    },
    {
      key: 'alerts',
      header: 'Status',
      render: (item) => {
        const isLow = item.quantity <= item.reorder_level;
        const isExpired = today && item.expiry_date < today;
        const isExpiring = !isExpired && expiryCutoff && item.expiry_date <= expiryCutoff;
        return (
          <div className="flex flex-wrap gap-1">
            {isLow && (
              <span className="inline-flex items-center gap-1 rounded-pill border border-warning/40 bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning-ink">
                <AlertTriangle className="h-3 w-3 text-warning" />
                Low stock
              </span>
            )}
            {isExpired && (
              <span className="inline-flex items-center rounded-pill border border-error/40 bg-error-soft px-2 py-0.5 text-xs font-medium text-error-ink">
                Expired
              </span>
            )}
            {isExpiring && (
              <span className="inline-flex items-center rounded-pill border border-error/40 bg-error-soft px-2 py-0.5 text-xs font-medium text-error-ink">
                Expiring soon
              </span>
            )}
            {!isLow && !isExpired && !isExpiring && (
              <span className="inline-flex items-center rounded-pill border border-success/30 bg-success-soft px-2 py-0.5 text-xs font-medium text-success-ink">
                Optimal
              </span>
            )}
          </div>
        );
      },
    },
    ...(canManage
      ? [
          {
            key: 'adjust',
            header: 'Adjust',
            align: 'right' as const,
            render: (item: InventoryItem) => (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setAdjustItem(item);
                  setAdjustDelta('30');
                  setAdjustReason('Pharmacy restock delivery');
                }}
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>Restock</span>
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-ink">Medicine Inventory</h1>
          <p className="text-sm text-muted">
            Monitor dispensary stock levels, batch numbers, low-stock thresholds, and upcoming expiry dates.
          </p>
        </div>
        {canManage && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setError('');
              setAddOpen(true);
            }}
            className="self-start"
          >
            <PackagePlus className="h-4 w-4" />
            <span>Add medicine</span>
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
            placeholder="Medicine name, MED code, category, or batch (/)"
            aria-label="Search inventory"
            className="w-full min-h-[40px] rounded-input border border-rule bg-paper-2 pl-10 pr-4 py-2 text-base sm:text-sm text-ink placeholder-muted/70 focus:border-accent focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'All', label: 'All stock' },
            { id: 'LowStock', label: 'Low stock' },
            { id: 'ExpiringSoon', label: 'Expiring soon' },
            { id: 'Expired', label: 'Expired' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-input px-3.5 py-2 text-xs font-medium border transition-colors duration-micro ${
                filter === tab.id
                  ? 'bg-ink text-paper border-ink'
                  : 'bg-paper-2 text-muted border-rule hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <TableSkeleton />
      ) : (
        <DataTable
          data={items}
          columns={columns}
          keyExtractor={(item) => item.id}
          ariaLabel="Dispensary Inventory"
          emptyState={
            <EmptyState
              title="No inventory items match this filter"
              description="Try switching back to All stock or add a new medicine batch to the dispensary."
              action={
                filter !== 'All' ? (
                  <Button variant="secondary" size="sm" onClick={() => setFilter('All')}>
                    Show all stock
                  </Button>
                ) : undefined
              }
            />
          }
          renderMobileCard={(item) => {
            const isLow = item.quantity <= item.reorder_level;
            const isExpired = today && item.expiry_date < today;
            const isExpiring = !isExpired && expiryCutoff && item.expiry_date <= expiryCutoff;
            return (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-accent">{item.med_code}</p>
                    <p className="font-medium text-sm text-ink">
                      {item.name} {item.strength}
                    </p>
                    <p className="text-muted">
                      Batch {item.batch_number}, {item.storage_location}
                    </p>
                  </div>
                  <span className={`font-mono text-sm font-bold tabular-nums ${isLow ? 'text-error' : 'text-ink'}`}>
                    {item.quantity} {item.unit}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-muted">Exp {item.expiry_date}</span>
                  {canManage && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setAdjustItem(item);
                        setAdjustDelta('30');
                        setAdjustReason('Pharmacy restock delivery');
                      }}
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      <span>Restock</span>
                    </Button>
                  )}
                </div>
                {(isLow || isExpired || isExpiring) && (
                  <div className="flex flex-wrap gap-1.5">
                    {isLow && <span className="rounded-pill bg-warning-soft border border-warning/40 px-2 py-0.5 text-xs text-warning-ink">Low stock</span>}
                    {isExpired && <span className="rounded-pill bg-error-soft border border-error/40 px-2 py-0.5 text-xs text-error-ink">Expired</span>}
                    {isExpiring && <span className="rounded-pill bg-error-soft border border-error/40 px-2 py-0.5 text-xs text-error-ink">Expiring soon</span>}
                  </div>
                )}
              </div>
            );
          }}
        />
      )}

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Medicine to Dispensary Inventory"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Medicine name *</label>
              <input type="text" required value={newForm.name} onChange={(e) => setNewForm({ ...newForm, name: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Strength *</label>
              <input type="text" required value={newForm.strength} onChange={(e) => setNewForm({ ...newForm, strength: e.target.value })} placeholder="10 mg" className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Category *</label>
              <input type="text" required value={newForm.category} onChange={(e) => setNewForm({ ...newForm, category: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Dosage form *</label>
              <input type="text" required value={newForm.dosage_form} onChange={(e) => setNewForm({ ...newForm, dosage_form: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Batch number *</label>
              <input type="text" required value={newForm.batch_number} onChange={(e) => setNewForm({ ...newForm, batch_number: e.target.value })} placeholder="BTH-9182K" className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Expiry date *</label>
              <input type="date" required value={newForm.expiry_date} onChange={(e) => setNewForm({ ...newForm, expiry_date: e.target.value })} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Initial quantity *</label>
              <input type="number" min={0} required value={newForm.quantity} onChange={(e) => setNewForm({ ...newForm, quantity: e.target.value })} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Reorder threshold *</label>
              <input type="number" min={1} required value={newForm.reorder_level} onChange={(e) => setNewForm({ ...newForm, reorder_level: e.target.value })} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Unit</label>
              <input type="text" value={newForm.unit} onChange={(e) => setNewForm({ ...newForm, unit: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Storage location</label>
              <input type="text" value={newForm.storage_location} onChange={(e) => setNewForm({ ...newForm, storage_location: e.target.value })} className={inputClass} />
            </div>
          </div>

          {error && <p className="text-xs text-error-ink">{error}</p>}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-rule">
            <Button variant="secondary" size="sm" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={saving}>
              {saving ? 'Saving...' : 'Save medicine'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(adjustItem)}
        onClose={() => setAdjustItem(null)}
        title={adjustItem ? `Adjust stock: ${adjustItem.name} ${adjustItem.strength}` : ''}
        subtitle={adjustItem ? `Current balance: ${adjustItem.quantity} ${adjustItem.unit}` : ''}
      >
        <form onSubmit={handleAdjust} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Quantity change (+ to restock, - to remove damaged/expired)
            </label>
            <input type="number" required value={adjustDelta} onChange={(e) => setAdjustDelta(e.target.value)} className={`${inputClass} text-sm font-mono`} />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Audit reason</label>
            <input type="text" required value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2.5 pt-3 border-t border-rule">
            <Button variant="secondary" size="sm" onClick={() => setAdjustItem(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={saving}>
              {saving ? 'Updating...' : 'Apply adjustment'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
