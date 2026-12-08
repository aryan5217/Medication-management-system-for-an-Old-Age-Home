import { Router } from 'express';
import { addDays, db, formatLocalDate, syncSchedulesForDate } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('Administrator', 'Manager', 'Nurse', 'Doctor'));

router.get('/', (req, res) => {
  const days = Math.min(30, Math.max(7, Number(req.query.days) || 7));
  const today = new Date();
  const todayStr = formatLocalDate(today);
  syncSchedulesForDate(todayStr);
  const startDate = formatLocalDate(addDays(today, -(days - 1)));

  const dailySeries = db
    .prepare(
      `SELECT
         scheduled_date,
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'Administered' THEN 1 ELSE 0 END) AS administered,
         SUM(CASE WHEN status = 'Overdue' THEN 1 ELSE 0 END) AS overdue,
         SUM(CASE WHEN status = 'Refused' THEN 1 ELSE 0 END) AS refused,
         SUM(CASE WHEN status = 'Withheld' THEN 1 ELSE 0 END) AS withheld,
         SUM(CASE WHEN status IN ('Scheduled', 'Pending') THEN 1 ELSE 0 END) AS pending
       FROM medication_schedules
       WHERE scheduled_date >= ? AND scheduled_date <= ?
       GROUP BY scheduled_date
       ORDER BY scheduled_date ASC`
    )
    .all(startDate, todayStr) as Array<{
    scheduled_date: string;
    total: number;
    administered: number;
    overdue: number;
    refused: number;
    withheld: number;
    pending: number;
  }>;

  const statusTotals = db
    .prepare(
      `SELECT status, COUNT(*) AS count
       FROM medication_schedules
       WHERE scheduled_date >= ? AND scheduled_date <= ?
       GROUP BY status`
    )
    .all(startDate, todayStr) as Array<{ status: string; count: number }>;

  const residentSummary = db
    .prepare(
      `SELECT
         r.id,
         r.resident_code,
         r.full_name,
         r.wing,
         r.room_number,
         COUNT(ms.id) AS total_doses,
         SUM(CASE WHEN ms.status = 'Administered' THEN 1 ELSE 0 END) AS administered,
         SUM(CASE WHEN ms.status = 'Overdue' THEN 1 ELSE 0 END) AS overdue,
         SUM(CASE WHEN ms.status IN ('Refused', 'Withheld') THEN 1 ELSE 0 END) AS exceptions
       FROM residents r
       LEFT JOIN medication_schedules ms
         ON ms.resident_id = r.id
        AND ms.scheduled_date >= ?
        AND ms.scheduled_date <= ?
       WHERE r.status = 'Active'
       GROUP BY r.id
       ORDER BY r.wing ASC, r.room_number ASC`
    )
    .all(startDate, todayStr);

  const inventoryHealth = db
    .prepare(
      `SELECT category,
         COUNT(*) AS sku_count,
         SUM(quantity) AS total_units,
         SUM(CASE WHEN quantity <= reorder_level THEN 1 ELSE 0 END) AS low_stock_count
       FROM inventory
       GROUP BY category
       ORDER BY category ASC`
    )
    .all();

  const totals = dailySeries.reduce(
    (acc, d) => {
      acc.total += d.total;
      acc.administered += d.administered;
      acc.overdue += d.overdue;
      acc.refused += d.refused;
      acc.withheld += d.withheld;
      return acc;
    },
    { total: 0, administered: 0, overdue: 0, refused: 0, withheld: 0 }
  );

  const completedOrMissed = totals.administered + totals.overdue + totals.refused + totals.withheld;
  const adherenceRate = completedOrMissed > 0 ? Math.round((totals.administered / completedOrMissed) * 100) : 0;

  res.json({
    rangeDays: days,
    startDate,
    endDate: todayStr,
    kpis: {
      ...totals,
      adherenceRate,
    },
    dailySeries: dailySeries.map((d) => ({
      ...d,
      label: d.scheduled_date.slice(5),
    })),
    statusTotals,
    residentSummary,
    inventoryHealth,
  });
});

export default router;
