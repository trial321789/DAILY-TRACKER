/** To Do screen: the day split into time sections. */

import { escapeHtml as esc, parseTimeRange, prettyTimeRange } from '../format.js';
import { ICONS, statusIcon } from '../icons.js';
import { bar } from '../components.js';

export function taskRow(task, date) {
  const status = task.status || '';

  if (task.workout) {
    return `
      <div class="task task-workout ${status ? `task-${status.toLowerCase()}` : ''}">
        <button class="task-status" data-action="workout-toggle"
                data-id="${esc(task.workoutId)}" data-status="${esc(status)}"
                title="${esc(task.statusLabel)}">${statusIcon(status)}</button>
        <div class="task-main">
          <div class="task-area">${esc(task.area)}</div>
          <div class="task-category">WORKOUT</div>
          <div class="task-times">
            <span class="time-tag">TIME <b>${esc(prettyTimeRange(task.planned) || '—')}</b></span>
          </div>
        </div>
        <span class="task-label">${esc(task.statusLabel)}</span>
      </div>`;
  }

  const actual = parseTimeRange(task.actual || task.planned);

  return `
    <div class="task ${status ? `task-${status.toLowerCase()}` : ''}">
      <button class="task-status" data-action="cycle-status"
              data-task="${esc(task.id)}" data-date="${esc(date)}"
              data-status="${esc(status)}"
              title="${esc(task.statusLabel)}">${statusIcon(status)}</button>
      <div class="task-main">
        <div class="task-area">${esc(task.area)}</div>
        ${task.category ? `<div class="task-category">${esc(task.category)}</div>` : ''}
        ${task.planned || task.actual
          ? `<div class="task-times">
               <span class="time-tag">PLAN <b>${esc(prettyTimeRange(task.planned) || '—')}</b></span>
               <span class="time-tag actual">ACTUAL <b>${esc(prettyTimeRange(task.actual || task.planned) || '—')}</b></span>
               <button class="time-edit" data-action="edit-actual"
                       title="Edit actual time">${ICONS.pencil}</button>
             </div>
             <form class="actual-form" data-form="actual-save" data-task="${esc(task.id)}" hidden>
               <label class="mini-field">Start
                 <input name="start" type="time" value="${esc(actual.start)}"></label>
               <label class="mini-field">End
                 <input name="end" type="time" value="${esc(actual.end)}"></label>
               <button type="submit">Save &amp; shift next</button>
             </form>`
          : ''}
        ${task.reason ? `<div class="task-reason">${esc(task.reason)}</div>` : ''}
      </div>
      <span class="task-label">${esc(task.statusLabel)}</span>
    </div>`;
}

function header(view) {
  return `
    <header class="hdr">
      <div class="hdr-row">
        <span class="meta">${esc(view.label)}</span>
        ${view.abandoned
          ? `<button class="ghost" data-action="clear-abandon">↩ Undo abandon</button>`
          : `<details class="abandon-menu">
               <summary>⚠️ Abandon</summary>
               <form class="abandon-form" data-form="abandon">
                 <input name="reason" placeholder="Reason" required maxlength="200">
                 <button type="submit">Confirm</button>
               </form>
             </details>`}
      </div>
      <div class="hdr-row">
        <span class="pct">${esc(view.text)}</span>
        ${bar(view.pct)}
      </div>
      ${view.abandoned
        ? `<div class="abandon-banner">⚠️ Day abandoned${view.abandonReason ? `: ${esc(view.abandonReason)}` : ''}</div>`
        : ''}
    </header>`;
}

export function renderRoutine(view) {
  const sections = view.sections
    .filter((section) => section.tasks.length)
    .map(
      (section) => `
      <section class="card routine-section section-${section.key}">
        <h2 class="section-title">${section.label} <span class="muted">${section.tasks.length}</span></h2>
        ${section.tasks.map((task) => taskRow(task, view.header.date)).join('')}
      </section>`
    )
    .join('');

  return `
    ${header(view.header)}
    ${sections || '<p class="empty">No tasks for this day.</p>'}`;
}
