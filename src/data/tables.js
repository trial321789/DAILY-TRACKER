/**
 * Canonical table column order.
 * Shared by the SQLite writer, the tests and any exporter, so a schema
 * change is a one-line change here plus the DDL.
 */

export const TABLE_COLUMNS = Object.freeze({
  settings: ['key', 'value', 'updated_at'],

  tasks: [
    'id', 'area', 'head', 'sub_category', 'planned_time', 'alternate_days',
    'reference', 'burn_calories', 'archived', 'sort_order', 'created_at', 'updated_at'
  ],

  tracker_entries: [
    'id', 'task_id', 'date', 'status', 'planned_time', 'actual_time', 'reason',
    'created_at', 'updated_at'
  ],

  day_abandons: ['date', 'reason', 'at'],

  work_days: [
    'id', 'date', 'day_name', 'planned_report', 'planned_occurrence',
    'actual_report', 'actual_occurrence', 'additional_report', 'notes', 'skipped',
    'created_at', 'updated_at'
  ],

  foods: [
    'name', 'meal_types', 'category', 'sub_category', 'calories', 'protein',
    'default_qty', 'is_default', 'updated_at'
  ],

  food_entries: [
    'id', 'date', 'meal', 'slot', 'main_food', 'main_qty', 'kolambu', 'kolambu_qty',
    'side1', 'side1_qty', 'side2', 'side2_qty', 'time', 'calories', 'protein',
    'sort_order', 'created_at', 'updated_at'
  ],

  nutrition_days: [
    'date', 'target', 'food_consumed', 'food_deficit', 'workout_burn',
    'watch_burn', 'total_deficit', 'status', 'updated_at'
  ],

  health_days: [
    'date', 'water', 'break_count', 'hair', 'face', 'teeth',
    'water_target', 'break_target', 'hair_target', 'face_target', 'teeth_target',
    'cycling_m', 'cycling_e', 'skipping', 'steps', 'saved_at'
  ],

  health_events: ['id', 'at', 'date', 'type', 'value', 'source'],

  note_items: [
    'id', 'date', 'category', 'position', 'text', 'status', 'created_at', 'updated_at'
  ],

  calendar_items: [
    'id', 'type', 'date', 'time', 'month', 'day', 'title', 'notes',
    'remind_min', 'status', 'last_year', 'event_id', 'updated_at'
  ],

  countdowns: [
    'id', 'emoji', 'title', 'deadline', 'notes', 'status', 'created_at', 'updated_at'
  ],

  aims: [
    'id', 'emoji', 'title', 'notes', 'start_date', 'countdown_id', 'created_at', 'updated_at'
  ],

  aim_entries: ['id', 'aim_id', 'date', 'type', 'text', 'created_at', 'updated_at'],

  streak_overrides: ['date', 'manual', 'at'],

  time_skips: [
    'id', 'date', 'from_time', 'to_time', 'title', 'notes', 'created_at'
  ]
});

/** Insert order that always satisfies foreign keys. */
export const TABLE_ORDER = Object.freeze([
  'settings',
  'tasks',
  'tracker_entries',
  'day_abandons',
  'work_days',
  'foods',
  'food_entries',
  'nutrition_days',
  'health_days',
  'health_events',
  'note_items',
  'calendar_items',
  'countdowns',
  'aims',
  'aim_entries',
  'streak_overrides',
  'time_skips'
]);

/** Delete order (children first) for a clean re-import. */
export const DELETE_ORDER = Object.freeze([...TABLE_ORDER].reverse());
