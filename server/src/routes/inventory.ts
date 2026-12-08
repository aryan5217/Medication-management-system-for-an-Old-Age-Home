import { Router } from 'express';
import { addDays, db, formatLocalDate } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'));

router.get('/', (req, res) => {
  const { search = '', filter = 'All' } = req.query as Record<string, string>;
  const today = new Date();
  const todayStr = formatLocalDate(today);

  const expirySetting = db.prepare(`SELECT value FROM settings WHERE key = 'expiry_alert_days'`).get() as { value: string } | undefined;
  const expiryDays = expirySetting ? Number(expirySetting.value) || 45 : 45;
  const expiryCutoff = formatLocalDate(addDays(today, expiryDays));

  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (search.trim()) {
    const q = `%${search.trim().toLowerCase()}%`;
    clauses.push('(lower(name) LIKE ? OR lower(generic_name) LIKE ? OR lower(med_code) LIKE ? OR lower(category) LIKE ? OR lower(batch_number) LIKE ?)');
    params.push(q, q, q, q, q);
  }
  if (filter === 'LowStock') {
    clauses.push('quantity <= reorder_level');
  } else if (filter === 'ExpiringSoon') {
    clauses.push('expiry_date >= ? AND expiry_date <= ?');
    params.push(todayStr, expiryCutoff);
  } else if (filter === 'Expired') {
    clauses.push('expiry_date < ?');
    params.push(todayStr);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const items = db.prepare(`SELECT * FROM inventory ${where} ORDER BY name ASC`).all(...params);

  res.json({ items, today: todayStr, expiryCutoff });
});

router.post('/', requireRole('Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const {
    name,
    generic_name = '',
    category,
    strength,
    dosage_form,
    unit = 'tablets',
    batch_number,
    manufacturer = '',
    quantity,
    reorder_level = 30,
    expiry_date,
    storage_location = 'Main Dispensary Cabinet',
  } = req.body as Record<string, unknown>;

  if (!String(name || '').trim() || !String(category || '').trim() || !String(strength || '').trim() || !String(dosage_form || '').trim() || !String(batch_number || '').trim() || !String(expiry_date || '').trim() || Number(quantity) < 0) {
    res.status(400).json({ error: 'Please complete all required medicine inventory fields.' });
    return;
  }

  const lastRow = db.prepare(`SELECT COALESCE(MAX(id), 0) AS maxId FROM inventory`).get() as { maxId: number };
  const medCode = `MED-${2001 + lastRow.maxId}`;

  const result = db
    .prepare(
      `INSERT INTO inventory (
         med_code, name, generic_name, category, strength, dosage_form, unit,
         batch_number, manufacturer, quantity, reorder_level, expiry_date, storage_location
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      medCode,
      String(name).trim(),
      String(generic_name).trim(),
      String(category).trim(),
      String(strength).trim(),
      String(dosage_form).trim(),
      String(unit).trim() || 'tablets',
      String(batch_number).trim(),
      String(manufacturer).trim(),
      Number(quantity),
      Number(reorder_level) || 30,
      String(expiry_date).trim(),
      String(storage_location).trim() || 'Main Dispensary Cabinet'
    );

  logAudit(req.user!, 'INVENTORY_ADDED', 'inventory', medCode, `Added ${String(name).trim()} (${String(strength).trim()}) — Qty: ${Number(quantity)}.`);
  const created = db.prepare(`SELECT * FROM inventory WHERE id = ?`).get(result.lastInsertRowid);
  res.status(201).json({ item: created });
});

router.patch('/:id/adjust', requireRole('Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM inventory WHERE id = ?`).get(id) as
    | { id: number; med_code: string; name: string; strength: string; quantity: number; unit: string }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }

  const { delta, setQuantity, batch_number, expiry_date, reason = '' } = req.body as {
    delta?: number;
    setQuantity?: number;
    batch_number?: string;
    expiry_date?: string;
    reason?: string;
  };

  const nextQty = typeof setQuantity === 'number' ? Math.max(0, setQuantity) : Math.max(0, existing.quantity + (Number(delta) || 0));

  db.prepare(
    `UPDATE inventory
     SET quantity = ?,
         batch_number = COALESCE(NULLIF(?, ''), batch_number),
         expiry_date = COALESCE(NULLIF(?, ''), expiry_date),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextQty, batch_number?.trim() || '', expiry_date?.trim() || '', id);

  logAudit(
    req.user!,
    'INVENTORY_ADJUSTED',
    'inventory',
    existing.med_code,
    `Adjusted ${existing.name} ${existing.strength} from ${existing.quantity} to ${nextQty} ${existing.unit}. ${reason}`.trim()
  );

  const updated = db.prepare(`SELECT * FROM inventory WHERE id = ?`).get(id);
  res.json({ item: updated });
});

export default router;
