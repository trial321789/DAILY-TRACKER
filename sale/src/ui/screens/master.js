/** Master folders: To Do list, food catalogue and report names. */

import { escapeHtml as esc } from '../format.js';
import { ICONS } from '../icons.js';
import { taskRow } from './routine.js';

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

function foodForm(food = {}) {
  return `
    <form class="master-row food-row" data-form="food-save">
      <input type="hidden" name="original" value="${esc(food.name || '')}">
      <div class="master-line">
        <label class="mini-field grow">Name
          <input name="name" value="${esc(food.name || '')}" placeholder="Food name" required maxlength="80"></label>
        <label class="mini-field">Calories
          <input name="calories" type="number" min="0" step="1" value="${Number(food.calories) || 0}"></label>
      </div>
      <div class="master-line">
        <label class="mini-field">Protein (g)
          <input name="protein" type="number" min="0" step="0.1" value="${Number(food.protein) || 0}"></label>
        <label class="mini-field">Default qty
          <input name="default_qty" type="number" min="0" step="0.5" value="${Number(food.default_qty) || 1}"></label>
        <label class="mini-field">Meal types
          <input name="meal_types" value="${esc(food.meal_types || '')}" placeholder="Breakfast, Lunch"></label>
      </div>
      <div class="master-line">
        <label class="mini-field">Category
          <input name="category" value="${esc(food.category || '')}" placeholder="Main"></label>
        <label class="mini-field">Sub category
          <input name="sub_category" value="${esc(food.sub_category || '')}" placeholder="Side1"></label>
        <label class="check">
          <input type="checkbox" name="is_default" ${Number(food.is_default) ? 'checked' : ''}> Default
        </label>
      </div>
      <div class="master-line master-actions">
        <button type="submit">Save</button>
        ${food.name
          ? `<button type="button" class="danger-btn" data-action="food-catalogue-delete" data-name="${esc(food.name)}">Delete</button>`
          : ''}
      </div>
    </form>`;
}

export function renderMaster(view, ui = {}) {
  const folder = ui.masterFolder || '';
  const taskRow = (task = {}) => `
    <details class="master-task">
      <summary>
        <span class="master-task-name">${esc(task.area || 'New task')}</span>
        ${Number(task.burn_calories) ? `<span class="workout-burn">${Number(task.burn_calories)} cal</span>` : ''}
        <span class="muted">${esc(task.planned_time || '')}</span>
      </summary>
      <form class="master-row task-row" data-form="task-save">
        <input type="hidden" name="id" value="${esc(task.id || '')}">
        <label class="mini-field grow">Task name
          <input name="area" value="${esc(task.area || '')}" placeholder="Task name" required maxlength="80"></label>
        <div class="master-line">
          <label class="mini-field">From
            <input name="time_start" type="time" value="${esc(task.range?.start || '')}"></label>
          <label class="mini-field">To
            <input name="time_end" type="time" value="${esc(task.range?.end || '')}"></label>
        </div>
        <div class="master-line day-picker">
          ${WEEKDAYS.map(
            (day) => `<label class="day-chip">
              <input type="checkbox" name="days" value="${day}"
                     ${(task.dayTokens || []).includes(day) ? 'checked' : ''}>
              <span>${day[0]}${day.slice(1).toLowerCase()}</span>
            </label>`
          ).join('')}
        </div>
        <div class="master-line">
          <label class="mini-field">Calories burn
            <input name="burn_calories" type="number" min="0" step="1" value="${Number(task.burn_calories) || 0}"
                   placeholder="0 = not a workout"></label>
          <label class="mini-field">Week
            <select name="week_part">
              <option value="">Every week</option>
              <option value="WeekA" ${task.weekPart === 'WeekA' ? 'selected' : ''}>Week A</option>
              <option value="WeekB" ${task.weekPart === 'WeekB' ? 'selected' : ''}>Week B</option>
            </select>
          </label>
          <label class="mini-field">Alternate with
            <select name="alternate_copy" data-action="copy-alternate">
              <option value="">—</option>
              ${view.alternateOptions
                .filter((option) => option.id !== task.id)
                .map((option) => `<option value="${esc(option.id)}">${esc(option.area)}</option>`)
                .join('')}
            </select>
          </label>
        </div>
        <div class="master-line master-actions">
          <button type="submit">Save</button>
          ${task.id
            ? `<button type="button" class="ghost-btn" data-action="task-workout-toggle"
                       data-id="${esc(task.id)}" data-burn="${Number(task.burn_calories) || 0}">
                 🏋 ${Number(task.burn_calories) ? 'Remove workout' : 'Mark workout'}
               </button>
               <button type="button" class="ghost-btn" data-action="task-copy" data-id="${esc(task.id)}">Copy</button>
               <button type="button" class="danger-btn" data-action="task-delete" data-id="${esc(task.id)}">Delete</button>`
            : ''}
        </div>
      </form>
    </details>`;

  const slides = view.sections
    .filter((section) => section.tasks.length)
    .map(
      (section) => `
      <section class="card master-slide routine-section section-${section.key}">
        <h2 class="section-title">${section.label} <span class="muted">${section.tasks.length}</span>
          <span class="note-arrows">
            <button type="button" data-action="master-prev" aria-label="Previous section">${ICONS.chevronLeft}</button>
            <button type="button" data-action="master-next" aria-label="Next section">${ICONS.chevronRight}</button>
          </span>
        </h2>
        ${section.tasks.map(taskRow).join('')}
      </section>`
    )
    .join('');

  const folderList = `
    <section class="card master-folders">
      <h2>Master data</h2>
      <button class="folder-row" data-action="master-open" data-folder="todo">
        <span class="folder-icon">${ICONS.routine}</span>
        <span class="folder-name">To Do list</span>
        <span class="muted">${view.tasks.length}</span>
        <span class="folder-chevron">${ICONS.chevronRight}</span>
      </button>
      <button class="folder-row" data-action="master-open" data-folder="food">
        <span class="folder-icon">${ICONS.food}</span>
        <span class="folder-name">Food</span>
        <span class="muted">${view.foods.length}</span>
        <span class="folder-chevron">${ICONS.chevronRight}</span>
      </button>
      <button class="folder-row" data-action="master-open" data-folder="work">
        <span class="folder-icon">${ICONS.work}</span>
        <span class="folder-name">Work</span>
        <span class="muted">${view.work.reports.length}</span>
        <span class="folder-chevron">${ICONS.chevronRight}</span>
      </button>
    </section>`;

  if (!folder) return folderList;

  const back = `<button class="folder-back" data-action="master-back">← Master</button>`;

  if (folder === 'work') {
    const work = view.work;

    return `${back}
      <section class="card">
        <h2>Report names <span class="muted">${work.reports.length}</span></h2>
        <p class="muted">These are the reports you can pick in the Edit and Plan tables. Deleting hides one; its work days stay untouched.</p>

        <form class="master-row report-add" data-form="work-report-add">
          <input name="name" placeholder="New report name" maxlength="60" required>
          <button type="submit">Add</button>
        </form>

        ${work.reports.length
          ? work.reports
              .map(
                (name) => `
          <div class="report-row">
            <span class="report-name">${esc(name)}</span>
            <button type="button" class="ghost-btn" data-action="work-report-edit" data-name="${esc(name)}">Edit</button>
            <button type="button" class="danger-btn" data-action="work-report-delete" data-name="${esc(name)}">Delete</button>
          </div>`
              )
              .join('')
          : '<p class="muted">No report names yet.</p>'}

        ${work.hiddenReports.length
          ? `<div class="hidden-sections">
               <span class="muted">Hidden reports</span>
               ${work.hiddenReports
                 .map(
                   (name) => `
                 <button type="button" class="hidden-chip" data-action="work-report-restore" data-name="${esc(name)}">
                   ＋ ${esc(name)}
                 </button>`
                 )
                 .join('')}
             </div>`
          : ''}
      </section>`;
  }

  if (folder === 'food') {
    const foodCard = (food) => `
      <details class="master-task">
        <summary>
          <span class="master-task-name">${esc(food.name)}</span>
          <span class="muted">${food.calories} cal${food.protein ? ` · ${food.protein} g` : ''}</span>
        </summary>
        ${foodForm(food)}
      </details>`;

    const addFood = view.canEditFoods
      ? `<details class="master-group add-food"><summary>＋ Add food</summary>${foodForm()}</details>`
      : '';

    const foodArrows = `
      <span class="note-arrows">
        <button type="button" data-action="master-prev" aria-label="Previous session">${ICONS.chevronLeft}</button>
        <button type="button" data-action="master-next" aria-label="Next session">${ICONS.chevronRight}</button>
      </span>`;

    const sessionCard = (session) => `
      <section class="card food-session-card food-session-${esc(session.key)}">
        <h2 class="food-session-title">${session.label}
          <span class="muted">${session.foods.length}</span>${foodArrows}</h2>
        ${addFood}
        ${session.foods.length
          ? session.foods.map(foodCard).join('')
          : '<p class="muted">Nothing here yet.</p>'}
      </section>`;

    const unassigned = view.unassignedFoods.length
      ? `<section class="card food-session-card">
           <h2 class="food-session-title">NOT ASSIGNED
             <span class="muted">${view.unassignedFoods.length}</span>${foodArrows}</h2>
           ${addFood}
           ${view.unassignedFoods.map(foodCard).join('')}
         </section>`
      : '';

    return `${back}
      <div class="master-carousel">
        <div class="master-track food-track">
          ${view.foodSections.map(sessionCard).join('')}
          ${unassigned}
        </div>
      </div>`;
  }

  return `${back}
    ${slides
      ? `<div class="master-carousel"><div class="master-track">${slides}</div></div>`
      : '<p class="empty">No tasks.</p>'}
    ${view.canEditTasks ? `<section class="card"><h2>New task</h2>${taskRow()}</section>` : ''}`;
}
