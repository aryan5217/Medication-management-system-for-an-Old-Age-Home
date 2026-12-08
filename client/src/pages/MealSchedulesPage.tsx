import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, Save, ShieldCheck, Utensils } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { MealSchedule, Prescription } from '../types';
import { FoodTimingBadge } from '../components/FoodTimingBadge';
import { TableSkeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';

export const MealSchedulesPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canConfigure = user?.role === 'Administrator' || user?.role === 'Manager';

  const [meals, setMeals] = useState<MealSchedule[]>([]);
  const [unreviewedRx, setUnreviewedRx] = useState<Prescription[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mealRes, rxRes] = await Promise.all([
        api.get<{ meals: MealSchedule[] }>('/meal-schedules'),
        api.get<{ prescriptions: Prescription[] }>('/prescriptions', { params: { status: 'Active' } }),
      ]);
      setMeals(mealRes.data.meals);
      setUnreviewedRx(rxRes.data.prescriptions.filter((rx) => rx.needs_food_review));
    } catch {
      showToast('error', 'Failed to load meal schedules');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/meal-schedules', {
        meals: meals.map((m) => ({
          meal_key: m.meal_key,
          meal_name: m.meal_name,
          meal_time: m.meal_time,
        })),
      });
      showToast('success', 'Meal schedule saved', 'Prescribed medication times were not changed.');
      loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not update meal schedule';
      showToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display font-bold text-ink">Meal Schedules &amp; Food-Timing Review</h1>
        <p className="text-sm text-muted">
          Configure residence meal windows used to word clinical reminders (without modifying any doctor-prescribed dose times).
        </p>
      </div>

      {loading ? (
        <TableSkeleton />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSave} className="lg:col-span-6 rounded-card border border-rule bg-surface p-6 space-y-5">
            <div className="flex items-center gap-2">
              <Utensils className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-bold text-ink">Facility meal windows</h2>
            </div>

            <div className="rounded-input border border-accent/25 bg-paper-2 p-3 text-xs text-ink-2 flex items-start gap-2">
              <ShieldCheck className="h-4 w-4 text-accent shrink-0 mt-0.5" />
              <span>
                Clinical safety lock: updating breakfast, lunch, or dinner hours updates contextual reminder wording only. It never alters a doctor&apos;s prescribed schedule times or invents food instructions.
              </span>
            </div>

            <div className="space-y-3">
              {meals.map((m, idx) => (
                <div key={m.meal_key} className="rounded-input border border-rule bg-paper-2 p-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <Clock className="h-4 w-4 text-muted" />
                    <div>
                      <p className="text-sm font-medium text-ink">{m.meal_name}</p>
                      <p className="font-mono text-[11px] text-muted">Updated {m.updated_at}</p>
                    </div>
                  </div>
                  <input
                    type="time"
                    value={m.meal_time}
                    disabled={!canConfigure}
                    aria-label={`${m.meal_name} time`}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMeals((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, meal_time: val } : row))
                      );
                    }}
                    className="min-h-[38px] rounded-input border border-rule bg-surface px-3 py-1.5 font-mono text-xs text-ink disabled:opacity-65"
                  />
                </div>
              ))}
            </div>

            {canConfigure ? (
              <Button variant="primary" size="md" type="submit" disabled={saving}>
                <Save className="h-4 w-4" />
                <span>{saving ? 'Saving...' : 'Save meal schedule'}</span>
              </Button>
            ) : (
              <p className="text-xs text-muted">Only Administrators or Managers can modify facility meal windows.</p>
            )}
          </form>

          <div className="lg:col-span-6 rounded-card border border-rule bg-surface p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-ink flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warning" />
                <span>Prescriptions flagged for food-timing review ({unreviewedRx.length})</span>
              </h2>
              <Link to="/app/prescriptions" className="text-xs font-medium text-accent hover:underline">
                Open Prescriptions
              </Link>
            </div>

            {unreviewedRx.length === 0 ? (
              <p className="text-xs text-muted">
                Every active prescription carries an explicit food-timing instruction.
              </p>
            ) : (
              <div className="divide-y divide-rule">
                {unreviewedRx.map((rx) => (
                  <div key={rx.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <p className="font-medium text-ink">
                        {rx.resident_name}: {rx.medicine_name}
                      </p>
                      <p className="text-muted font-mono">
                        {rx.rx_code} · Prescriber: {rx.prescribing_doctor}
                      </p>
                    </div>
                    <FoodTimingBadge
                      foodTiming={rx.food_timing}
                      label={rx.food_timing_label}
                      needsReview={rx.needs_food_review}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
