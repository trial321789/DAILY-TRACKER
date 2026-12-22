/**
 * Nutrition maths.
 * ═══════════════════════════════════════════════════════════════════
 * Exact port of `updateNutritionSummary()`:
 *   food_deficit  = target - food_consumed
 *   total_deficit = food_deficit + workout_burn + watch_burn
 * Status bands (the emoji are part of the stored legacy value):
 *   total_deficit >= 500  -> "🔥 ON TRACK"
 *   total_deficit > 0     -> "⚠️ NEED MORE"
 *   otherwise             -> "❌ HIGH DEFICIT NEEDED"
 */

export const DEFAULT_TARGET = 2300;

export const NUTRITION_STATUS = Object.freeze({
  ON_TRACK: '🔥 ON TRACK',
  NEED_MORE: '⚠️ NEED MORE',
  HIGH_DEFICIT_NEEDED: '❌ HIGH DEFICIT NEEDED'
});

export function statusForDeficit(totalDeficit) {
  const value = Number(totalDeficit) || 0;
  if (value >= 500) return NUTRITION_STATUS.ON_TRACK;
  if (value > 0) return NUTRITION_STATUS.NEED_MORE;
  return NUTRITION_STATUS.HIGH_DEFICIT_NEEDED;
}

export function nutritionDay({
  target = DEFAULT_TARGET,
  foodCalories = 0,
  workoutBurn = 0,
  watchBurn = 0
} = {}) {
  const goal = Number(target) || DEFAULT_TARGET;
  const food = Number(foodCalories) || 0;
  const workout = Number(workoutBurn) || 0;
  const watch = Number(watchBurn) || 0;

  const foodDeficit = goal - food;
  const totalDeficit = foodDeficit + workout + watch;

  return {
    target: goal,
    foodConsumed: food,
    foodDeficit,
    workoutBurn: workout,
    watchBurn: watch,
    totalDeficit,
    status: statusForDeficit(totalDeficit)
  };
}

/** Sum a day's food entries. */
export function sumFoodEntries(entries) {
  let calories = 0;
  let protein = 0;
  let count = 0;

  for (const entry of entries || []) {
    calories += Number(entry.calories) || 0;
    protein += Number(entry.protein) || 0;
    count++;
  }

  return {
    calories: Math.round(calories),
    protein: Math.round(protein * 10) / 10,
    count
  };
}
