/**
 * Guided tour steps.
 * ═══════════════════════════════════════════════════════════════════
 * Each step points at one control on the screen and explains what
 * tapping it does. `tab` is switched to before the step is shown;
 * `target` is the CSS selector of the element to highlight.
 *
 * Pure data + helpers: the app does the highlighting and the overlay.
 */

export const TOUR_STEPS = Object.freeze([
  {
    title: 'The menu',
    text: 'Tap here to open every screen: Profile, Notifications, Help and Settings.',
    target: '[data-action="toggle-menu"]'
  },
  {
    title: 'Your screens',
    text: 'Each tab is one part of the day: To Do, Health, Workout, Food, Notes, Reminders, Countdown, Aims, Work and Master.',
    target: '[data-action="switch-tab"][data-tab="routine"]'
  },
  {
    title: 'Pick the day',
    text: 'Change this date to fill in yesterday or to plan a future day.',
    target: '[data-action="change-date"]'
  },
  {
    title: 'Tick a task',
    text: 'Tap the circle to cycle a task: Yes → No → Partial → empty.',
    target: '[data-action="cycle-status"]',
    tab: 'routine'
  },
  {
    title: 'Health',
    text: 'Tap a slot to tick it, or drag across slots to tick a whole range.',
    target: '[data-action="health-slot"]',
    tab: 'health'
  },
  {
    title: 'Workout',
    text: 'Log your activity and steps here; a saved workout also counts its burn.',
    target: '[data-form="activity-save"]',
    tab: 'workout'
  },
  {
    title: 'Food',
    text: 'Pick a food, set the quantity and tap + to add it to that meal.',
    target: '[data-form="food-add"]',
    tab: 'food'
  },
  {
    title: 'Notes',
    text: 'Write a note under a category; tap the note afterwards to change its status.',
    target: '[data-form="note-add"]',
    tab: 'notes'
  },
  {
    title: 'Reminders',
    text: 'Add a reminder with its date and time - it will pop up when the time comes.',
    target: '[data-form="calendar-save"]',
    tab: 'rem'
  },
  {
    title: 'Master data',
    text: 'Everything you can edit lives in Master: open a folder to change your To Do list, the food list or the work report names.',
    target: '[data-action="master-open"][data-folder="todo"]',
    tab: 'master'
  },
  {
    title: 'Reminder popups',
    text: 'This is how a reminder appears. The stick man drinks water for a water reminder and walks out of the PC for a break. Nothing is sent while the tour runs - use the Test buttons to preview.',
    target: '[data-tour="notif-preview"]',
    page: 'notifications/style',
    demo: 'animation'
  },
  {
    title: 'Settings',
    text: 'Updates, the alarm test, the home-screen widget and your backup live here.',
    target: '[data-action="check-updates"]',
    page: 'settings'
  },
  {
    title: 'Help is always here',
    text: 'This is Help / Tutorial, always in the menu. Tap Start guided tour to walk through the app again.',
    target: '[data-action="tour-start"]',
    page: 'help'
  }
]);

/** Clamp a tour index into the step list. */
export function clampStep(index, total = TOUR_STEPS.length) {
  const value = Math.trunc(Number(index) || 0);
  return Math.max(0, Math.min(total - 1, value));
}

/** Step data for the overlay (with position), or null when not running. */
export function tourStep(index) {
  if (index === null || index === undefined) return null;
  const i = clampStep(index);
  return { ...TOUR_STEPS[i], index: i, total: TOUR_STEPS.length };
}

/**
 * Target rect -> the spotlight box: padded and clamped to the viewport
 * so the cut-out never extends past the screen.
 */
export function spotlightRect(rect, padding = 8, viewport = {}) {
  const width = Number(viewport.width) || 0;
  const height = Number(viewport.height) || 0;

  const left = Math.max(0, rect.left - padding);
  const top = Math.max(0, rect.top - padding);
  const right = Math.min(width || rect.right + padding, rect.right + padding);
  const bottom = Math.min(height || rect.bottom + padding, rect.bottom + padding);

  return {
    left,
    top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top)
  };
}
