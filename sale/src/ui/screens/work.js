/** Work screen: daily report plus week / month / edit / plan tables. */

import { escapeHtml as esc } from '../format.js';

function workField(label, name, value, type = 'text') {
  return `
    <label class="field">
      <span>${label}</span>
      <input name="${name}" type="${type}" value="${esc(value ?? '')}">
    </label>`;
}

export function renderWork(view, ui = {}) {
  const active = ui.workView || 'today';
  const d = view.day;

  const segments = [
    ['today', 'Today'], ['week', 'Week'], ['month', 'Month'],
    ['edit', 'Edit'], ['plan', 'Plan']
  ]
    .map(
      ([key, label]) => `
      <button class="segment ${active === key ? 'active' : ''}"
              data-action="work-view" data-view="${key}">${label}</button>`
    )
    .join('');

  const statusBadge = (item) =>
    `<span class="work-status work-status-${esc(item.status)}">${esc(item.status)}</span>`;

  const readRow = (item, index) => `
    <tr class="${item.done ? 'done' : ''} ${item.date === view.today ? 'today' : ''}">
      <td class="row-num">${index + 1}</td>
      <td class="nowrap">${esc(item.date)}</td>
      <td>${esc(item.day_name || '')}</td>
      <td>${esc(item.planned) || '—'}</td>
      <td>${esc(item.actual) || '—'}</td>
      <td>${esc(item.additional_report || '')}</td>
      <td>${esc(item.notes || '')}</td>
      <td>${statusBadge(item)}</td>
    </tr>`;

  const reportSelect = (field, value) => {
    const options = view.reportOptions || [];
    const all = value && !options.includes(value) ? [...options, value] : options;
    return `
      <select class="w-report" data-field="${field}">
        <option value=""></option>
        ${all
          .map((name) => `<option value="${esc(name)}" ${name === value ? 'selected' : ''}>${esc(name)}</option>`)
          .join('')}
      </select>`;
  };

  const editRow = (item, index, { plan = false } = {}) => `
    <tr data-date="${esc(item.date)}" class="work-edit-row ${item.date === view.today ? 'today' : ''}">
      <td class="row-num">${index + 1}</td>
      <td class="nowrap">${esc(item.date)}</td>
      <td>${esc(item.day_name || '')}</td>
      <td>${reportSelect('planned_report', item.planned_report)}</td>
      <td>${reportSelect('actual_report', item.actual_report)}</td>
      <td><input class="w-report" data-field="additional_report" value="${esc(item.additional_report || '')}"></td>
      <td><input class="w-report" data-field="notes" value="${esc(item.notes || '')}"></td>
      <td>${statusBadge(item)}</td>
    </tr>`;

  const table = (days, { editable = false, plan = false } = {}) =>
    days.length
      ? `<p class="scroll-legend">↔ Scroll right to see the full data</p>
         <div class="work-grid-wrap">
           <table class="work-grid">
             <thead>
               <tr>
                 <th>#</th><th>Date</th><th>Day</th><th>Planned</th><th>Actual</th>
                 <th>Additional</th><th>Notes</th><th>Status</th>
               </tr>
             </thead>
             <tbody>
               ${days.map((item, index) => editable ? editRow(item, index, { plan }) : readRow(item, index)).join('')}
             </tbody>
           </table>
         </div>`
      : '<p class="muted">No work days.</p>';

  const reportOptions = `
    <datalist id="work-reports">
      ${(view.reportOptions || []).map((option) => `<option value="${esc(option)}"></option>`).join('')}
    </datalist>`;

  const editor = () =>
    view.canEdit
      ? `<form class="work-form" data-form="work-save">
           <div class="work-readonly">
             <span class="muted">Planned</span>
             <strong>${esc(d.planned_report) || '—'}${d.planned_occurrence ? ` ×${esc(d.planned_occurrence)}` : ''}</strong>
             <span class="muted">edit it from the Edit tab</span>
           </div>
           ${workField('Actual report', 'actual_report', d.actual_report)}
           ${workField('Actual occurrence', 'actual_occurrence', d.actual_occurrence)}
           ${workField('Additional report', 'additional_report', d.additional_report)}
           ${workField('Notes', 'notes', d.notes)}
           <div class="master-line">
             <label class="check"><input type="checkbox" name="skipped" ${d.skippedFlag ? 'checked' : ''}> Skipped</label>
             <label class="check"><input type="checkbox" name="leave" ${d.leave ? 'checked' : ''}> Leave</label>
           </div>
           <button type="submit">Save</button>
         </form>`
      : '<p class="muted">Read-only in this mode.</p>';

  const panels = {
    today: `
      <section class="card">
        <h2>${esc(d.day_name || 'Work day')}${d.skippedFlag ? ' <span class="muted">· skipped</span>' : d.leave ? ' <span class="muted">· leave</span>' : ''}</h2>
        ${editor()}
      </section>`,
    week: `
      <section class="card">
        <h2>This week</h2>
        ${table(view.week.days)}
      </section>`,
    month: `
      <section class="card">
        <h2>${esc(view.month)}</h2>
        <div class="report-tools">
          <button type="button" class="drawer-btn" data-action="work-report-download" data-format="csv">Download Excel</button>
          <button type="button" class="drawer-btn" data-action="work-report-download" data-format="pdf">Download PDF</button>
        </div>
        ${ui.planNotice ? `<p class="notice">${esc(ui.planNotice)}</p>` : ''}
        ${table(view.monthToDate.days)}
      </section>`,
    edit: `
      <section class="card">
        <h2>Edit · ${esc(view.month)}</h2>
        <p class="muted">Tap a field to change it; it saves when you leave the field.</p>
        ${reportOptions}
        ${table(view.monthToDate.days, { editable: true })}
      </section>`,
    plan: `
      <section class="card">
        <h2>Plan · ${esc(view.plan.month)}</h2>
        <p class="muted">The whole upcoming month. Planned and actual reports can be picked from your earlier ones.</p>
        ${reportOptions}
        <div class="plan-tools">
          <label class="field">Template month
            <input id="plan-month" type="month" value="${esc(view.plan.month)}">
          </label>
          <button type="button" class="drawer-btn" data-action="plan-template">Download template</button>
          <label class="import-label">Upload filled
            <input type="file" accept=".csv,text/csv" data-action="plan-upload">
          </label>
        </div>
        ${ui.planNotice ? `<p class="notice">${esc(ui.planNotice)}</p>` : ''}
        ${table(view.plan.days, { editable: true, plan: true })}
      </section>`
  };

  return `
    <div class="segmented">${segments}</div>
    ${panels[active] || panels.today}`;
}
