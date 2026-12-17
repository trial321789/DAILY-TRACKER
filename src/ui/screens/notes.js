/** Notes screen: five note types with statuses. */

import { escapeHtml as esc } from '../format.js';
import { ICONS, statusIcon } from '../icons.js';

export function renderNotes(view) {
  const categories = view.categories
    .map(
      (category) => `
      <section class="card note-category note-cat-${esc(category.key)}">
        <h2>${esc(category.label)} <span class="muted">${category.progress.done}/${category.progress.total}</span>
          <span class="note-arrows">
            <button type="button" data-action="notes-prev" aria-label="Previous notes section">${ICONS.chevronLeft}</button>
            <button type="button" data-action="notes-next" aria-label="Next notes section">${ICONS.chevronRight}</button>
          </span>
        </h2>
        <form class="note-add" data-form="note-add" data-category="${esc(category.key)}">
          <input name="text" placeholder="Add to ${esc(category.label)}" maxlength="300">
          <button type="submit">+</button>
        </form>
        ${category.items.length
          ? category.items
              .map(
                (item, position) => `
          <div class="note ${item.status ? `note-${item.status}` : ''}">
            <button class="note-status" data-action="note-toggle"
                    data-category="${esc(category.key)}" data-position="${position}"
                    title="Cycle status">${statusIcon(item.status)}</button>
            <input class="note-text" value="${esc(item.text)}"
                   data-action="note-edit"
                   data-category="${esc(category.key)}" data-position="${position}"
                   aria-label="${esc(category.label)} item ${position + 1}">
            <button class="note-delete" data-action="note-delete"
                    data-category="${esc(category.key)}" data-position="${position}"
                    title="Delete">×</button>
          </div>`
              )
              .join('')
          : '<p class="muted">Nothing yet.</p>'}
      </section>`
    )
    .join('');

  const history = view.recent
    .map(
      (day) => `
      <details class="history-day" ${day.date === view.date ? 'open' : ''}>
        <summary>${esc(day.label)} <span class="muted">${day.total}</span></summary>
        ${day.items.length
          ? day.items
              .map(
                (item) => `
            <div class="history-note note-cat-${esc(item.category)}">
              <span class="history-text">${esc(item.text)}</span>
            </div>`
              )
              .join('')
          : '<p class="muted">Nothing.</p>'}
      </details>`
    )
    .join('');

  return `
    <div class="notes-carousel"><div class="notes-track">${categories}</div></div>
    <section class="card notes-history">
      <h2>Last 7 days <span class="muted">review</span></h2>
      ${history}
    </section>`;
}
