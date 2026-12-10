/**
 * Food catalogue rules.
 * Ported from `getFoodDefaults()`: a food becomes a default for a meal
 * slot only when is_default is set and its category/sub-category maps to
 * one of the four slots.
 */

export const MEALS = Object.freeze([
  'Breakfast', 'Morning Break', 'Lunch', 'Evening Snack', 'Dinner'
]);

export const MEAL_TIMES = Object.freeze({
  Breakfast: '08:15',
  'Morning Break': '10:15',
  Lunch: '13:00',
  'Evening Snack': '15:00',
  Dinner: '20:00'
});

export function slotForFood(food) {
  if (!food) return null;
  const category = String(food.category || '').trim();
  const sub = String(food.sub_category ?? food.subCategory ?? '').trim();

  if (category === 'Main') return 'main';
  if (category === 'Gravy' && sub === 'Kolambu') return 'kolambu';
  if (category === 'Side' && sub === 'Side1') return 'side1';
  if (category === 'Side' && sub === 'Side2') return 'side2';
  return null;
}

/**
 * @param {Iterable<object>} foods
 * @returns {Record<string, Record<string,{name:string,qty:number}>>}
 */
export function defaultsFromCatalogue(foods) {
  const out = {};
  MEALS.forEach((meal) => { out[meal] = {}; });

  for (const food of foods || []) {
    if (!food || !(food.is_default ?? food.isDefault)) continue;
    const slot = slotForFood(food);
    if (!slot) continue;

    const mealTypes = String(food.meal_types ?? food.mealType ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);

    for (const meal of mealTypes) {
      if (!out[meal]) continue;
      if (!out[meal][slot]) {
        out[meal][slot] = {
          name: food.name,
          qty: Number(food.default_qty ?? food.defaultQty ?? 1) || 1
        };
      }
    }
  }

  return out;
}

/** Totals for a single meal's entries. */
export function mealTotals(entries) {
  let calories = 0;
  let protein = 0;
  for (const entry of entries || []) {
    calories += Number(entry.calories) || 0;
    protein += Number(entry.protein) || 0;
  }
  return { calories: Math.round(calories), protein: Math.round(protein * 10) / 10 };
}
