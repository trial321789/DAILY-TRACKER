/** Reminders and countdown screens. */

import { escapeHtml as esc, parseTimeRange } from '../format.js';
import { ICONS } from '../icons.js';

/** "18:30" -> "6:30 PM" (the stored value stays 24-hour). */
function timeLabel(value) {
  const match = String(value || '').match(/^(\d{1,2})[:.](\d{2})/);
  if (!match) return value || '';
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return value;
  const suffix = hour >= 12 ? 'PM' : 'AM';
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function reminderFields(item = {}, id = '', formId = '') {
  return `
    <form class="rem-form" ${formId ? `id="${formId}"` : ''} data-form="calendar-save"
          ${id ? `data-id="${esc(id)}"` : ''}>
      <div class="form-grid">
        <label class="field full">Title
          <input name="title" value="${esc(item.title || '')}" placeholder="What is it?" required maxlength="120">
        </label>
        <div class="field-pair">
          <label class="field">Date
            <input name="date" type="date" value="${esc(item.date || '')}">
          </label>
          <label class="field">Time
            <input name="time" type="time" value="${esc(parseTimeRange(item.time).start)}">
          </label>
        </div>
        <label class="field">Category
          <select name="type">
            ${['reminder', 'birthday', 'anniversary']
              .map((type) => `<option value="${type}" ${item.type === type ? 'selected' : ''}>${type}</option>`)
              .join('')}
          </select>
        </label>
        <label class="field full">Notes
          <input name="notes" value="${esc(item.notes || '')}" placeholder="Notes" maxlength="300">
        </label>
      </div>
      <div class="rem-options">
        <span class="muted">Choose one or more:</span>
        <label class="check">
          <input type="checkbox" name="remind_opt" value="before" checked>
          Remind me before
          <input class="inline-num" name="remind_min" type="number" min="0" step="1" value="${item.remind_min ?? 15}"> minutes
        </label>
        <label class="check">
          <input type="checkbox" name="remind_opt" value="morning">
          Remind me in the morning (8:00 am fixed)
        </label>
        <label class="check">
          <input type="checkbox" name="remind_opt" value="prevnight">
          Remind me one day before, at night (8:00 pm)
        </label>
        <label class="check">
          <input type="checkbox" name="remind_opt" value="custom">
          Remind me at a custom date &amp; time
          <span class="custom-remind">
            <input name="custom_date" type="date" aria-label="Custom reminder date">
            <input name="custom_time" type="time" aria-label="Custom reminder time">
          </span>
        </label>
      </div>
    </form>`;
}

export function renderReminders(view, ui = {}) {
  const fields = (item, id) => reminderFields(item, id);
  const voiceLanguage = ui.voiceLanguage || 'en-IN';
  const voiceLine = ui.voiceStatus
    ? esc(ui.voiceStatus)
    : 'Say e.g. “remind me at 6 pm to go to market” or “6 maniku market poganum nyabaga paduthu”.';

  const row = (item) => `
    <div class="reminder">
      <span class="reminder-icon">${item.icon}</span>
      <div class="reminder-main">
        <div><strong>${esc(item.title)}</strong></div>
        <div class="muted">${esc(item.label)}${item.time ? ` · ${esc(timeLabel(item.time))}` : ''}${item.month && item.day ? ` · every ${item.day}/${item.month}` : ''}</div>
        ${item.notes ? `<div class="muted">${esc(item.notes)}</div>` : ''}
        <div class="row-actions">
          <span class="reminder-distance ${item.days !== null && item.days < 0 ? 'past' : ''}">${esc(item.distance)}</span>
          <button data-action="calendar-delete" data-id="${esc(item.id)}">🗑 Delete</button>
        </div>
        <details class="inline-edit">
          <summary>Edit</summary>
          ${fields(item, item.id)}
        </details>
      </div>
    </div>`;

  return `
    <section class="card">
      <div class="card-head">
        <h2>Add reminder</h2>
        <button type="submit" form="reminder-add" class="head-btn">Save</button>
      </div>
      <div class="voice-bar">
        <button type="button" class="voice-btn" data-action="voice-reminder">${ICONS.mic} Speak</button>
        <select class="voice-lang" data-action="voice-language" aria-label="Voice language">
          <option value="en-IN" ${voiceLanguage === 'en-IN' ? 'selected' : ''}>English</option>
          <option value="ta-IN" ${voiceLanguage === 'ta-IN' ? 'selected' : ''}>தமிழ்</option>
        </select>
      </div>
      <p class="voice-preview ${ui.voiceStatus ? '' : 'muted'}">${voiceLine}</p>
      ${reminderFields(ui.voiceDraft || {}, '', 'reminder-add')}
    </section>
      <form class="rem-offsets" data-form="reminder-offsets">
        <span class="muted">Ring also:</span>
        <label class="check"><input type="checkbox" name="offset" value="60" ${view.offsets.includes(60) ? 'checked' : ''}> 1 hour</label>
        <label class="check"><input type="checkbox" name="offset" value="30" ${view.offsets.includes(30) ? 'checked' : ''}> 30 min</label>
        <label class="check"><input type="checkbox" name="offset" value="0" ${view.offsets.includes(0) ? 'checked' : ''}> At time</label>
        <button type="submit">Save</button>
      </form>
    <section class="card">
      <h2>Upcoming</h2>
      ${view.upcoming.length ? view.upcoming.map(row).join('') : '<p class="muted">Nothing upcoming.</p>'}
    </section>
    ${view.past.length
      ? `<section class="card"><h2>Past</h2>${view.past.map(row).join('')}</section>`
      : ''}`;
}

export function renderCountdown(view) {
  const card = (item) => `
    <div class="countdown ${item.past ? 'countdown-past' : ''}">
      <span class="countdown-emoji">${esc(item.emoji || '⏳')}</span>
      <div class="countdown-main">
        <div class="countdown-title">${esc(item.title)}</div>
        <div class="muted">${esc(item.label)}${item.status ? ` · ${esc(item.status)}` : ''}</div>
        ${item.notes ? `<div class="muted">${esc(item.notes)}</div>` : ''}
        <div class="row-actions">
          <button data-action="countdown-status" data-id="${esc(item.id)}"
                  data-status="${item.status === 'done' ? 'active' : 'done'}">
            ${item.status === 'done' ? '↩ Reopen' : '✓ Done'}
          </button>
          <button data-action="countdown-delete" data-id="${esc(item.id)}">🗑 Delete</button>
        </div>
        <details class="inline-edit">
          <summary>Edit</summary>
          <form class="cd-form" data-form="countdown-save" data-id="${esc(item.id)}">
            <label class="field">Title
              <input name="title" value="${esc(item.title)}" placeholder="Title" required maxlength="120"></label>
            <label class="field">Date
              <input name="deadline" type="date" value="${esc(item.deadline || '')}"></label>
            <label class="field">Notes
              <input name="notes" value="${esc(item.notes)}" placeholder="Notes" maxlength="300"></label>
            <button type="submit">Save</button>
          </form>
        </details>
      </div>
      <div class="countdown-days">
        <span class="countdown-number">${item.daysLeft === null ? '—' : Math.abs(item.daysLeft)}</span>
        <span class="muted">${item.daysLeft === null ? 'no date' : item.past ? 'days ago' : 'days left'}</span>
      </div>
    </div>`;

  return `
    <section class="card">
      <div class="card-head">
        <h2>Add countdown</h2>
        <button type="submit" form="countdown-add" class="head-btn">Add</button>
      </div>
      <form id="countdown-add" class="cd-form" data-form="countdown-save">
        <label class="field">Title
          <input name="title" placeholder="Title" required maxlength="120"></label>
        <label class="field">Date
          <input name="deadline" type="date"></label>
        <label class="field">Notes
          <input name="notes" placeholder="Notes" maxlength="300"></label>
      </form>
    </section>
    <section class="card">
      ${view.countdowns.length
        ? view.countdowns.map(card).join('')
        : '<p class="muted">No countdowns.</p>'}
    </section>`;
}
