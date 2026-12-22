/** Aims screen. */

import { escapeHtml as esc, dateLabel } from '../format.js';

export function renderAims(view) {
  const entryRow = (entry) => `
    <li class="aim-entry">
      <span class="muted">${esc(entry.date)}</span>
      <span class="aim-entry-text">${esc(entry.text || entry.type)}</span>
      <button class="note-delete" data-action="aim-entry-delete" data-id="${esc(entry.id)}"
              title="Delete entry">×</button>
    </li>`;

  const card = (aim) => `
    <section class="card aim">
      <div class="aim-head">
        <span class="countdown-emoji">${esc(aim.emoji || '🎯')}</span>
        <div>
          <div class="countdown-title">${esc(aim.title)}</div>
          <div class="muted">
            ${aim.countdown_title
              ? `⏳ ${esc(aim.countdown_title)}${aim.countdown_deadline ? ` · ${esc(dateLabel(aim.countdown_deadline))}` : ''}`
              : aim.countdown_deadline
                ? `⏳ ${esc(dateLabel(aim.countdown_deadline))}`
                : 'no countdown'}
            ${aim.startLabel ? ` · started ${esc(aim.startLabel)}` : ''}
          </div>
        </div>
        <span class="badge">${aim.entryCount}</span>
      </div>
      ${aim.notes ? `<p class="muted">${esc(aim.notes)}</p>` : ''}
      <ul class="aim-entries">
        ${aim.entries.length
          ? aim.entries.map(entryRow).join('')
          : '<li class="muted">No entries yet.</li>'}
      </ul>
      <form class="inline-edit" data-form="aim-entry-add" data-aim="${esc(aim.id)}">
        <input name="date" type="date" value="${esc(view.date)}" required>
        <select name="type">
          <option value="step">step</option>
          <option value="note">note</option>
        </select>
        <input name="text" placeholder="Entry" required maxlength="200">
        <button type="submit">+</button>
      </form>
      <details class="inline-edit">
        <summary>Edit aim</summary>
        <form data-form="aim-save" data-id="${esc(aim.id)}">
          <input name="title" value="${esc(aim.title)}" placeholder="Title" required maxlength="120">
          <input name="notes" value="${esc(aim.notes)}" placeholder="Notes" maxlength="300">
          <input name="start_date" type="date" value="${esc(aim.start_date || '')}">
          <button type="submit">Save</button>
        </form>
      </details>
      <div class="row-actions">
        <button data-action="aim-delete" data-id="${esc(aim.id)}">🗑 Delete aim</button>
      </div>
    </section>`;

  return `
    ${view.aims.length ? view.aims.map(card).join('') : '<p class="empty">No aims.</p>'}
    <section class="card">
      <h2>Add aim</h2>
      <form class="inline-edit" data-form="aim-save">
        <input name="title" placeholder="Title" required maxlength="120">
        <input name="notes" placeholder="Notes" maxlength="300">
        <input name="start_date" type="date" value="${esc(view.date)}">
        <button type="submit">Add</button>
      </form>
    </section>`;
}
