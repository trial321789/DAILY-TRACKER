/** Workout screen: activity counters, steps and the exercise list. */

import { escapeHtml as esc } from '../format.js';
import { statusIcon } from '../icons.js';

export function renderWorkout(view) {
  const activity = view.activity
    .map(
      (item) => `
      <label class="field">
        <span>${esc(item.label)}</span>
        <input name="${esc(item.key)}" type="number" min="0" step="1" value="${Number(item.value) || 0}">
      </label>`
    )
    .join('');

  const steps = view.steps || { phone: 0, watch: 0, total: 0 };

  const item = (entry) => `
    <div class="workout-item ${entry.status ? `workout-${entry.status.toLowerCase()}` : ''}">
      <button class="workout-status" data-action="workout-toggle"
              data-id="${esc(entry.id)}" data-status="${esc(entry.status)}"
              title="${esc(entry.statusLabel)}">${statusIcon(entry.status)}</button>
      <div class="workout-main">
        <strong>${esc(entry.name)}</strong>
        <span class="muted">${entry.timeLabel ? `${esc(entry.timeLabel)} · ` : ''}${esc(entry.statusLabel)} · tap the circle</span>
      </div>
      <span class="workout-burn">${entry.burn ? `${entry.burn} cal` : ''}</span>
      ${view.canEdit
        ? `<button class="workout-remove" data-action="workout-remove" data-id="${esc(entry.id)}"
                   title="Remove from the list" aria-label="Remove ${esc(entry.name)}">×</button>`
        : ''}
    </div>`;

  const groupCard = (group) => `
    <section class="card">
      <h2>${esc(group.label)} <span class="muted">${group.items.length}</span></h2>
      ${group.items.length ? group.items.map(item).join('') : '<p class="muted">Nothing here yet.</p>'}
    </section>`;

  return `
    <section class="card">
      <div class="card-head">
        <h2>Activity <span class="muted">· ${view.burned} cal done</span></h2>
        <button type="submit" form="activity-form" class="head-btn">Save</button>
      </div>
      <form id="activity-form" class="activity-form" data-form="activity-save">
        <div class="steps-row">
          <div class="steps-field">
            <span class="steps-label">Phone steps
              <button type="button" class="steps-auto" data-action="steps-auto">Auto</button>
            </span>
            <input name="steps_phone" type="number" min="0" step="1" readonly value="${Number(steps.phone) || 0}">
          </div>
          <label class="field">Watch / other
            <input name="steps_watch" type="number" min="0" step="1" value="${Number(steps.watch) || 0}">
          </label>
          <label class="field">Total
            <input name="steps_total" type="number" readonly value="${Number(steps.total) || 0}">
          </label>
        </div>
        <p class="muted small-note">Phone steps are read from the phone sensor — steps you walked while the app was closed are included when you tap Auto. It works offline (no internet needed).</p>
        ${activity}
      </form>
    </section>
    ${view.groups.map(groupCard).join('')}
    ${view.canEdit
      ? `<section class="card">
           <div class="card-head">
             <h2>Add workout</h2>
             <button type="submit" form="workout-add" class="head-btn">Add</button>
           </div>
           <form id="workout-add" class="workout-add" data-form="workout-add">
             <label class="mini-field grow">Exercise
               <input name="name" placeholder="Jumping jacks" required maxlength="60"></label>
             <label class="mini-field">Time
               <input name="time" type="time"></label>
             <label class="mini-field">Type
               <select name="kind">
                 <option value="physical">Physical</option>
                 <option value="mind">Mind</option>
               </select></label>
             <label class="mini-field">Calories
               <input name="burn" type="number" min="0" step="1" value="50"></label>
           </form>
         </section>`
      : ''}`;
}
