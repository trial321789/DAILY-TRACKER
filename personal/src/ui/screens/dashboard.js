/** Dashboard screen: today, heat-map calendar and stats. */

import { escapeHtml as esc } from '../format.js';
import { bar } from '../components.js';

function dateLabelShort(iso) {
  return String(iso || '');
}

function heatColor(value) {
  const p = Math.max(0, Math.min(100, Number(value) || 0));
  // Heat map: deep red at 0%, green at 100%.
  return `hsl(${Math.round(p * 1.2)} 60% 38%)`;
}

export function renderDashboard(view) {
  const month = view.month;
  const stats = month.stats;
  const dayLabel = (day) => (day ? `${day.day} ${month.label.split(' ')[0]}` : '—');

  const cells = [];
  for (let i = 0; i < month.firstDow; i++) cells.push('<span class="heat-cell empty"></span>');
  for (const day of month.days) {
    // Read-only: the calendar shows the month's heat, it never
    // changes the selected date.
    const state = day.future ? 'future' : day.pct === null ? 'none' : '';
    const heat = state === '' ? `style="--heat:${heatColor(day.pct)}"` : '';
    cells.push(`
      <span class="heat-cell ${state}" ${heat}
            title="${esc(day.date)}${day.future ? ' · upcoming' : day.pct === null ? ' · not reported' : ` · ${day.pct}%`}">${day.day}</span>`);
  }

  return `
    <section class="card dash-today">
      <h2>Today · ${esc(view.today.label)}</h2>
      <div class="hdr-row">
        <span class="pct">${esc(view.today.text)}</span>
        ${bar(view.today.pct)}
      </div>
    </section>
    <section class="card">
      <div class="card-head">
        <h2>Calendar</h2>
        <input type="month" class="date-picker month-picker" value="${esc(month.key)}"
               data-action="dash-month" aria-label="Month">
      </div>
      <div class="heat-calendar">
        <div class="heat-head">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter) => `<span>${letter}</span>`).join('')}</div>
        <div class="heat-grid">${cells.join('')}</div>
      </div>
    </section>
    <section class="card">
      <h2>${esc(month.label)} <span class="muted">summary</span></h2>
      <div class="dash-grid month-stats">
        <div class="stat"><span class="stat-value">${stats.tracked}</span><span class="muted">days tracked</span></div>
        <div class="stat"><span class="stat-value">${stats.untracked}</span><span class="muted">days untracked</span></div>
        <div class="stat"><span class="stat-value">${stats.completion}%</span><span class="muted">completion</span></div>
        <div class="stat"><span class="stat-value">${stats.avgDone}</span><span class="muted">avg tasks / day</span></div>
      </div>
      <p class="muted month-summary">
        ${stats.peak ? `Peaked on ${esc(dayLabel(stats.peak))} (${stats.peak.pct}%)` : 'No data yet'}${stats.weak ? ` · improve around ${esc(dayLabel(stats.weak))} (${stats.weak.pct}%)` : ''}
      </p>
    </section>`;
}
