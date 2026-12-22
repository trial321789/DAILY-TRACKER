/** Food screen: nutrition, meal sections and entries. */

import { escapeHtml as esc, calories } from '../format.js';

export function renderFood(view) {
  const mealBlock = (meal) => `
    <div class="meal-block">
      <h3 class="meal-title">${esc(meal.meal)}
        <span class="muted">${meal.totals.calories} cal · ${meal.totals.protein} g</span></h3>
      ${meal.items.length
        ? meal.items
            .map(
              (item) => `
        <div class="food-item">
          <div class="food-main">
            <strong>${esc(item.main_food || '(no main)')}</strong>
            ${item.main_qty !== 1 ? ` × ${item.main_qty}` : ''}
            ${item.kolambu ? `<span class="muted"> · ${esc(item.kolambu)}</span>` : ''}
            ${item.side1 ? `<span class="muted"> · ${esc(item.side1)}</span>` : ''}
            ${item.side2 ? `<span class="muted"> · ${esc(item.side2)}</span>` : ''}
            <div class="muted">
              ${item.time ? `${esc(item.time)} · ` : ''}${calories(item.calories)} cal · ${item.protein} g
            </div>
          </div>
          <button class="note-delete" data-action="food-delete" data-id="${esc(item.id)}"
                  title="Delete entry">×</button>
        </div>`
            )
            .join('')
        : '<p class="muted">Nothing logged.</p>'}
      <form class="food-add" data-form="food-add" data-meal="${esc(meal.meal)}">
        ${meal.options.length
          ? `<select name="food">${meal.options
              .map((option) => `<option value="${esc(option.name)}">${esc(option.name)} · ${esc(option.slot)}</option>`)
              .join('')}</select>
             <input name="qty" type="number" min="0.5" step="0.5" value="1" aria-label="Quantity">
             <button type="submit">+</button>`
          : '<span class="muted">No foods for this meal.</span>'}
      </form>
    </div>`;

  const sections = (view.sections || [])
    .map(
      (section) => `
      <section class="card food-section food-section-${esc(section.key)}">
        <h2 class="section-title">${esc(section.label)}
          <span class="muted">${section.totals.calories} cal</span></h2>
        ${section.meals.map(mealBlock).join('')}
      </section>`
    )
    .join('');

  const n = view.nutrition;
  const status = view.empty
    ? '<p class="muted">No food or nutrition record for this day.</p>'
    : `<p class="status-line">${esc(n.status)}</p>`;

  return `
    <section class="card">
      <h2>Nutrition ${n.source === 'computed' ? '<span class="muted">(computed)</span>' : ''}</h2>
      <div class="dash-grid">
        <div class="stat"><span class="stat-value">${calories(n.consumed)}</span><span class="muted">food</span></div>
        <div class="stat"><span class="stat-value">${calories(n.target)}</span><span class="muted">target</span></div>
        <div class="stat"><span class="stat-value">${calories(n.foodDeficit)}</span><span class="muted">food deficit</span></div>
        <div class="stat"><span class="stat-value">${calories(n.workoutBurn)}</span><span class="muted">workout</span></div>
        <div class="stat"><span class="stat-value">${calories(n.watchBurn)}</span><span class="muted">watch</span></div>
        <div class="stat"><span class="stat-value">${calories(n.deficit)}</span><span class="muted">total deficit</span></div>
      </div>
      ${status}
    </section>
    ${sections}`;
}
