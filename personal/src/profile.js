/**
 * User profile.
 * ═══════════════════════════════════════════════════════════════════
 * Stored in the settings table (so it survives reinstalls with the
 * backup) and used by the first-launch onboarding. Pure helpers only.
 */

export const PROFILE_DEFAULTS = Object.freeze({
  name: '',
  accent: 'blue',
  done: false
});

export const ACCENTS = Object.freeze([
  { key: 'blue', label: 'Blue', swatch: '#3b82f6' },
  { key: 'green', label: 'Green', swatch: '#22c55e' },
  { key: 'violet', label: 'Violet', swatch: '#8b5cf6' },
  { key: 'orange', label: 'Orange', swatch: '#f97316' }
]);

export function normalizeProfile(raw) {
  const value = raw && typeof raw === 'object' ? raw : {};
  const done = value.done === true || value.done === 1 || value.done === '1' || value.done === 'true';

  return {
    name: String(value.name || '').trim().slice(0, 24),
    accent: ACCENTS.some((accent) => accent.key === value.accent)
      ? value.accent
      : PROFILE_DEFAULTS.accent,
    done
  };
}

export function greeting(name) {
  const clean = String(name || '').trim();
  return clean ? `Hi, ${clean}` : 'Hi there';
}
