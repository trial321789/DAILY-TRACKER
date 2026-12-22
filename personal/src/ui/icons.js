/**
 * Inline SVG icons.
 * ═══════════════════════════════════════════════════════════════════
 * Small, dependency-free, stroke-based icons that inherit the text
 * colour. Values are trusted constants, so renderers interpolate them
 * without escaping (never pass user data through here).
 */

const wrap = (body) =>
  `<svg class="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" ` +
  `stroke="currentColor" stroke-width="2" stroke-linecap="round" ` +
  `stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = Object.freeze({
  dashboard: wrap(
    '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/>' +
    '<rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>'
  ),
  routine: wrap(
    '<path d="M9 6h11"/><path d="M9 12h11"/><path d="M9 18h11"/>' +
    '<path d="M4 6l1 1 2-2"/><path d="M4 12l1 1 2-2"/><path d="M4 18l1 1 2-2"/>'
  ),
  health: wrap(
    '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.7-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8z"/>'
  ),
  food: wrap(
    '<path d="M4 3v7a2 2 0 0 0 4 0V3"/><path d="M6 10v11"/>' +
    '<path d="M16 3c-1.5 2-2 4-2 6 0 2 1 3 3 3v9"/>'
  ),
  notes: wrap(
    '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/>' +
    '<path d="M14 3v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/>'
  ),
  rem: wrap(
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4"/>' +
    '<path d="M8 3v4"/><path d="M3 10h18"/><path d="M12 14v3l2 1"/>'
  ),
  countdown: wrap(
    '<path d="M6 2h12"/><path d="M6 22h12"/><path d="M8 2v4l4 4 4-4V2"/>' +
    '<path d="M8 22v-4l4-4 4 4v4"/>'
  ),
  transform: wrap(
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/>' +
    '<circle cx="12" cy="12" r="1"/>'
  ),
  work: wrap(
    '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>' +
    '<path d="M3 12h18"/>'
  ),
  master: wrap(
    '<path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="M2 12l10 5 10-5"/><path d="M2 17l10 5 10-5"/>'
  ),
  leaf: wrap(
    '<path d="M11 20A7 7 0 0 1 4 13c0-5 4-9 9-9 5 0 7 3 7 6 0 5-4 10-9 10z"/>' +
    '<path d="M4 21c3-6 7-9 12-11"/>'
  ),
  calendarGrid: wrap(
    '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4"/><path d="M16 2v4"/>' +
    '<path d="M3 9h18"/>' +
    '<circle cx="8" cy="13" r="1" fill="currentColor" stroke="none"/>' +
    '<circle cx="12" cy="13" r="1" fill="currentColor" stroke="none"/>' +
    '<circle cx="16" cy="13" r="1" fill="currentColor" stroke="none"/>' +
    '<circle cx="8" cy="17" r="1" fill="currentColor" stroke="none"/>' +
    '<circle cx="12" cy="17" r="1" fill="currentColor" stroke="none"/>' +
    '<circle cx="16" cy="17" r="1" fill="currentColor" stroke="none"/>'
  ),
  check: wrap('<path d="M4 12l5 5L20 6"/>'),
  cross: wrap('<path d="M6 6l12 12"/><path d="M18 6L6 18"/>'),
  partial: wrap(
    '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/>'
  ),
  dot: wrap('<circle cx="12" cy="12" r="3"/>'),
  droplet: wrap('<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>'),
  walk: wrap(
    '<path d="M13 4a1.5 1.5 0 1 0 0-.01"/>' +
    '<path d="M10 21l2-6-2-3 1-4 3 2 3 1"/>' +
    '<path d="M8 13l2-2"/>'
  ),
  scissors: wrap(
    '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/>' +
    '<path d="M20 4 8.5 15.5"/><path d="M20 20 8.5 8.5"/>'
  ),
  smile: wrap(
    '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/>' +
    '<path d="M9 9h.01"/><path d="M15 9h.01"/>'
  ),
  tooth: wrap(
    '<path d="M12 5c-2-2-6-2-7 1-1 3 1 6 1 9 0 3 1 5 2 5s2-2 2-4 1-2 2-2 2 0 2 2 1 4 2 4 2-2 2-5c0-3 2-6 1-9-1-3-5-3-7-1z"/>'
  ),
  clock: wrap('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  mic: wrap(
    '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/>' +
    '<path d="M12 17v5"/><path d="M8 22h8"/>'
  ),
  menu: wrap('<path d="M3 6h18"/><path d="M3 12h18"/><path d="M3 18h18"/>'),
  google: wrap(
    '<path d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/>' +
    '<path d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"/>' +
    '<path d="M6.4 14a6 6 0 0 1 0-3.8V7.6H3.1a10 10 0 0 0 0 9l3.3-2.6z"/>' +
    '<path d="M12 6.1c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.6l3.3 2.6C7.2 7.8 9.4 6.1 12 6.1z"/>'
  ),
  workout: wrap(
    '<path d="M6 6v12"/><path d="M18 6v12"/><path d="M3 9v6"/><path d="M21 9v6"/>' +
    '<path d="M6 12h12"/>'
  ),
  gear: wrap(
    '<circle cx="12" cy="12" r="3"/>' +
    '<path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'
  ),
  chevronLeft: wrap('<path d="M15 5l-7 7 7 7"/>'),
  chevronRight: wrap('<path d="M9 5l7 7-7 7"/>'),
  bot: wrap(
    '<rect x="4" y="8" width="16" height="12" rx="3"/><circle cx="9" cy="14" r="1.5"/><circle cx="15" cy="14" r="1.5"/>' +
    '<path d="M12 8V4"/><circle cx="12" cy="3" r="1"/>'
  ),
  user: wrap('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-7 8-7s8 3 8 7"/>'),
  bell: wrap(
    '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/>' +
    '<path d="M13.7 21a2 2 0 0 1-3.4 0"/>'
  ),
  help: wrap(
    '<circle cx="12" cy="12" r="9"/>' +
    '<path d="M9.5 9a2.5 2.5 0 0 1 4.9.8c0 1.7-2.4 2.2-2.4 3.7"/>' +
    '<path d="M12 17h.01"/>'
  ),
  pencil: wrap('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  gift: wrap(
    '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9"/>' +
    '<path d="M12 8v13"/><path d="M12 8S9 3 6.5 4.5 8 8 12 8z"/><path d="M12 8s3-5 5.5-3.5S16 8 12 8z"/>'
  )
});

/** Status circle content for a tracker entry (and the notes statuses). */
export function statusIcon(status) {
  const key = String(status || '').toUpperCase();
  if (key === 'YES' || key === 'DONE') return ICONS.check;
  if (key === 'NO' || key === 'PENDING') return ICONS.cross;
  if (key === 'PARTIAL' || key === 'IGNORED') return ICONS.partial;
  return ICONS.dot;
}
