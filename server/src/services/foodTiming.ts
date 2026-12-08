import { db } from '../db.js';

export type FoodTimingCode =
  | 'before_food'
  | 'after_food'
  | 'with_food'
  | 'empty_stomach'
  | 'no_restriction'
  | 'unspecified';

export const VALID_FOOD_TIMINGS: ReadonlySet<FoodTimingCode> = new Set([
  'before_food',
  'after_food',
  'with_food',
  'empty_stomach',
  'no_restriction',
  'unspecified',
]);

export interface MealScheduleRow {
  id: number;
  meal_key: 'breakfast' | 'lunch' | 'dinner';
  meal_name: string;
  meal_time: string;
  updated_at: string;
}

export function normalizeFoodTiming(raw: unknown): FoodTimingCode {
  if (typeof raw !== 'string') return 'unspecified';
  const cleaned = raw.trim().toLowerCase() as FoodTimingCode;
  return VALID_FOOD_TIMINGS.has(cleaned) ? cleaned : 'unspecified';
}

export function getMealSchedules(): MealScheduleRow[] {
  return db
    .prepare(
      `SELECT id, meal_key, meal_name, meal_time, updated_at
       FROM meal_schedules
       ORDER BY CASE meal_key WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 ELSE 3 END`
    )
    .all() as unknown as MealScheduleRow[];
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => Number.parseInt(n, 10));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function findNearestMeal(scheduledTime: string, meals: MealScheduleRow[]): MealScheduleRow | null {
  if (!/^\d{2}:\d{2}$/.test(scheduledTime) || meals.length === 0) return null;
  const target = toMinutes(scheduledTime);
  let best: MealScheduleRow | null = null;
  let bestDist = Infinity;
  for (const meal of meals) {
    const dist = Math.abs(target - toMinutes(meal.meal_time));
    if (dist <= 150 && dist < bestDist) {
      bestDist = dist;
      best = meal;
    }
  }
  return best;
}

export interface FoodTimingSummary {
  food_timing: FoodTimingCode;
  food_timing_label: string;
  food_timing_reminder: string;
  needs_food_review: boolean;
  nearest_meal_name: string | null;
  nearest_meal_time: string | null;
}

const LABELS: Record<FoodTimingCode, string> = {
  before_food: 'Before food',
  after_food: 'After food',
  with_food: 'With food',
  empty_stomach: 'Empty stomach',
  no_restriction: 'No food restriction',
  unspecified: 'Food timing not specified',
};

export function describeFoodTiming(
  foodTimingRaw: unknown,
  foodTimingMinutes: number | null | undefined,
  scheduledTime: string | undefined,
  meals: MealScheduleRow[]
): FoodTimingSummary {
  const code = normalizeFoodTiming(foodTimingRaw);
  const label = LABELS[code];
  const mins =
    typeof foodTimingMinutes === 'number' && Number.isFinite(foodTimingMinutes) && foodTimingMinutes > 0
      ? Math.round(foodTimingMinutes)
      : null;

  const nearest = scheduledTime ? findNearestMeal(scheduledTime, meals) : null;
  const mealText = nearest ? `${nearest.meal_name.toLowerCase()} (${nearest.meal_time})` : 'meal';

  let reminder: string;
  switch (code) {
    case 'before_food':
      reminder = mins
        ? `Give this medication ${mins} minutes before ${mealText}.`
        : `Give this medication before ${mealText}.`;
      break;
    case 'after_food':
      reminder = mins
        ? `Give this medication ${mins} minutes after ${mealText}.`
        : `Give this medication after ${mealText}.`;
      break;
    case 'with_food':
      reminder = nearest
        ? `Give this medication with ${mealText}.`
        : 'Give this medication with food.';
      break;
    case 'empty_stomach':
      reminder = mins
        ? `Give on an empty stomach (${mins} minutes before ${mealText}).`
        : `Give on an empty stomach (away from ${mealText}).`;
      break;
    case 'no_restriction':
      reminder = 'No food restriction; administer at the scheduled time.';
      break;
    case 'unspecified':
    default:
      reminder = 'Food timing not specified — flagged for clinical review.';
      break;
  }

  return {
    food_timing: code,
    food_timing_label: label,
    food_timing_reminder: reminder,
    needs_food_review: code === 'unspecified',
    nearest_meal_name: nearest ? nearest.meal_name : null,
    nearest_meal_time: nearest ? nearest.meal_time : null,
  };
}
