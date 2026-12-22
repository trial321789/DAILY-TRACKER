/** Workout screen: activity counters, steps and today's exercises. */

import { escapeHtml as esc, prettyTimeRange } from '../format.js';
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

  const item = (task) => `
    <div class="workout-item ${task.status ? `workout-${task.status.toLowerCase()}` : ''}">
      <button class="workout-status" data-action="cycle-status"
              data-task="${esc(task.id)}" data-date="${esc(view.date)}"
              data-status="${esc(task.status)}"
              title="${esc(task.statusLabel)}">${statusIcon(task.status)}</button>
      <div class="workout-main">
        <strong>${esc(task.area)}</strong>
        <span class="muted">${task.planned ? esc(prettyTimeRange(task.planned)) : 'any time'}</span>
      </div>
      <span class="workout-burn">${task.burn ? `${task.burn} cal` : ''}</span>
    </div>`;

  const groupCard = (group) => {
    const list = (items) =>
      items.length
        ? items.map(item).join('')
        : '<p class="muted">Nothing here.</p>';

    return `
      <section class="card">
        <h2>${esc(group.label)}</h2>
        <h3 class="sub-title">Morning · till 12 PM</h3>
        ${list(group.morning)}
        <h3 class="sub-title">Afternoon · 12 PM – 12 AM</h3>
        ${list(group.afternoon)}
      </section>`;
  };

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
        <p class="muted small-note">Phone steps count only while this app is open - the sensor stops when it is closed. It works offline (no internet needed).</p>
        ${activity}
      </form>
    </section>
    <section class="card">
      <div class="card-head">
        <h2>Quick add workout</h2>
        <button type="submit" form="workout-add" class="head-btn">Add</button>
      </div>
      <form id="workout-add" class="workout-add" data-form="workout-add">
        <label class="mini-field grow">Exercise
          <input name="area" placeholder="Push ups" required maxlength="60"></label>
        <label class="mini-field">Time
          <input name="planned_time" type="time"></label>
        <label class="mini-field">Calories
          <input name="burn" type="number" min="0" step="1" value="50"></label>
      </form>
    </section>
    ${view.groups.map(groupCard).join('')}`;
}
