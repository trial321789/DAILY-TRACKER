/** Health screen: editable sections of timestamped slots. */

import { escapeHtml as esc } from '../format.js';
import { ICONS } from '../icons.js';
import { bar } from '../components.js';

function hourOptions(min, max, selected) {
  return Array.from({ length: max - min + 1 }, (_, index) => {
    const hour = min + index;
    const label = hour === 24 ? '12 am' : `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`;
    return `<option value="${hour}" ${Number(selected) === hour ? 'selected' : ''}>${label}</option>`;
  }).join('');
}

function intervalParts(minutes) {
  const value = Math.max(5, Number(minutes) || 60);
  if (value >= 60 && value % 60 === 0) return { value: value / 60, unit: 'hour' };
  return { value, unit: 'min' };
}

function healthEditForm(habit) {
  const isTime = habit.kind === 'time';
  const interval = intervalParts(habit.interval);
  const formName = habit.custom ? 'health-custom-save' : isTime ? 'health-window-save' : 'health-count-save';

  return `
    <form class="health-edit" data-form="${formName}" data-key="${esc(habit.key)}">
      ${habit.custom
        ? `<label class="mini-field">Title
             <input name="title" value="${esc(habit.label)}" maxlength="40" required></label>`
        : ''}
      ${isTime
        ? `<div class="health-edit-row">
             <label class="mini-field">From
               <select name="start">${hourOptions(0, 23, habit.window.start)}</select></label>
             <label class="mini-field">To
               <select name="end">${hourOptions(1, 24, habit.window.end)}</select></label>
           </div>
           <div class="health-edit-row">
             <label class="mini-field">Every
               <input name="interval" type="number" min="1" max="720" value="${interval.value}"></label>
             <label class="mini-field">Unit
               <select name="interval_unit">
                 <option value="min" ${interval.unit === 'min' ? 'selected' : ''}>minute</option>
                 <option value="hour" ${interval.unit === 'hour' ? 'selected' : ''}>hour</option>
               </select></label>
           </div>`
        : `<div class="health-edit-row">
             <label class="mini-field">Slots
               <input name="count" type="number" min="1" max="48" value="${habit.target}"></label>
           </div>`}
      <div class="health-edit-actions">
        <button type="submit">Save</button>
        <button type="button" class="ghost" data-action="health-edit-cancel">Cancel</button>
        ${habit.custom
          ? `<button type="button" class="danger-btn" data-action="health-custom-delete" data-id="${esc(habit.key)}">Delete</button>`
          : ''}
      </div>
    </form>`;
}

function renderHabit(habit, ui) {
  const editing = ui.healthEdit === habit.key;

  return `
    <section class="card habit-card habit-${esc(habit.key)}">
      <div class="habit">
        <div class="habit-body">
          <div class="habit-head-box">
            <div class="habit-top">
              <span class="habit-icon">${habit.icon}</span>
              <span class="habit-title">${esc(habit.label)}</span>
              <span class="habit-right">
                <span class="muted">${habit.value} / ${habit.target}</span>
                <button type="button" class="habit-edit" data-action="health-edit"
                        data-key="${esc(habit.key)}" data-label="${esc(habit.label)}"
                        aria-label="Edit ${esc(habit.label)}">${ICONS.pencil}</button>
                <button type="button" class="habit-edit danger" data-action="health-delete"
                        data-key="${esc(habit.key)}" data-label="${esc(habit.label)}"
                        data-custom="${habit.custom ? '1' : '0'}"
                        aria-label="Delete ${esc(habit.label)}">${ICONS.cross}</button>
              </span>
            </div>
            ${habit.hint ? `<span class="habit-hint muted">${esc(habit.hint)}</span>` : ''}
          </div>
          ${bar(habit.pct)}
          ${editing ? healthEditForm(habit) : ''}
          <div class="health-grid" role="group" aria-label="${esc(habit.label)}">
            ${habit.grid
              .map(
                (cell) => `
              <button class="health-slot ${cell.on ? 'on' : 'off'}" data-action="health-slot"
                      data-key="${esc(habit.key)}" data-slot="${cell.slot}"
                      aria-pressed="${cell.on ? 'true' : 'false'}"
                      aria-label="${esc(habit.label)} ${cell.time} ${cell.on ? 'done' : 'not done'}">
                ${cell.time ? `<span class="slot-time">${cell.time}</span>` : ''}
                ${cell.sub ? `<span class="slot-sub">${cell.sub}</span>` : ''}
              </button>`
              )
              .join('')}
          </div>
        </div>
      </div>
    </section>`;
}

export function renderHealth(view, ui = {}) {
  return `
    ${view.habits.map((habit) => renderHabit(habit, ui)).join('')}
    <section class="card habit-card habit-custom-add">
      <h2>Add section</h2>
      <form class="health-edit" data-form="health-custom-add">
        <label class="mini-field">Title
          <input name="title" placeholder="e.g. Stretch" maxlength="40" required></label>
        <div class="health-edit-row">
          <label class="mini-field">From
            <select name="start">${hourOptions(0, 23, view.defaultWindow.start)}</select></label>
          <label class="mini-field">To
            <select name="end">${hourOptions(1, 24, view.defaultWindow.end)}</select></label>
        </div>
        <div class="health-edit-row">
          <label class="mini-field">Every
            <input name="interval" type="number" min="1" max="720" value="1"></label>
          <label class="mini-field">Unit
            <select name="interval_unit">
              <option value="min">minute</option>
              <option value="hour" selected>hour</option>
            </select></label>
        </div>
        <button type="submit">Add section</button>
        <p class="muted">An icon is picked at random.</p>
      </form>
      ${view.hidden && view.hidden.length
        ? `<div class="hidden-sections">
             <span class="muted">Hidden sections</span>
             ${view.hidden
               .map(
                 (item) => `
               <button type="button" class="hidden-chip" data-action="health-restore" data-key="${esc(item.key)}">
                 ＋ ${esc(item.label)}
               </button>`
               )
               .join('')}
           </div>`
        : ''}
    </section>`;
}
