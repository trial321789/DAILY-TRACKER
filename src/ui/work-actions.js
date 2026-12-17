/**
 * Work screen controllers.
 * ═══════════════════════════════════════════════════════════════════
 * Owns the work-related events: the daily report form, inline table
 * edits, the plan CSV template/import, the month report downloads and
 * the report names. Registered by app.js; nothing here touches the
 * global app lifecycle.
 */

import { todayISO } from '../core/datetime.js';
import { buildWorkMonthCsv, parseWorkCsv } from '../domain/work-csv.js';
import { buildWorkReportCsv, buildWorkReportPdf } from '../domain/work-report.js';
import { saveTextFile } from '../files.js';
import { buildWorkView } from './view-model.js';
import { currentReports, settingJSON } from './action-utils.js';

export function registerWorkActions({
  root,
  store,
  showError,
  clearError,
  setNotice,
  navigate,
  confirmPastDate
}) {
  /* ── clicks ─────────────────────────────────────────────────── */

  root.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    if (action === 'work-view') {
      store.set({ workView: target.dataset.view || 'today' });
      return;
    }

    if (action === 'work-edit') {
      navigate({ date: target.dataset.date });
      store.set({ workView: 'edit' });
      return;
    }

    if (action === 'plan-template') {
      const monthInput = root.querySelector('#plan-month');
      const month = (monthInput && monthInput.value) || String(store.get().route.date || '').slice(0, 7);
      const csv = buildWorkMonthCsv(month);
      if (!csv) {
        showError(new Error('Pick a month first'));
        return;
      }

      try {
        const result = await saveTextFile(`work-plan-${month}.csv`, csv);
        setNotice(`Template saved to ${result.path || month}`);
      } catch (error) {
        showError(error);
      }
      return;
    }

    if (action === 'work-report-download') {
      const format = target.dataset.format === 'pdf' ? 'pdf' : 'csv';
      const { repo, route } = store.get();
      const work = buildWorkView(repo, route.date);

      if (!work.monthToDate.days.length) {
        showError(new Error('No work days this month'));
        return;
      }

      try {
        const content = format === 'pdf'
          ? buildWorkReportPdf(work.month, work.monthToDate.days)
          : buildWorkReportCsv(work.month, work.monthToDate.days);
        const mime = format === 'pdf' ? 'application/pdf' : 'text/csv';
        const result = await saveTextFile(`work-report-${work.month}.${format}`, content, mime);
        setNotice(`Report saved to ${result.path || work.month}`);
      } catch (error) {
        showError(error);
      }
      return;
    }

    if (action === 'work-report-edit') {
      const oldName = target.dataset.name || '';
      const answer = window.prompt('Report name', oldName);
      if (answer === null) return;
      const name = answer.trim();
      if (!name || name === oldName) return;

      const { repo } = store.get();
      const reports = currentReports(repo).map((item) => (item === oldName ? name : item));
      repo.setSetting('work.reports', JSON.stringify(reports));

      const hidden = settingJSON(repo, 'work.reports.hidden', [])
        .map((item) => (item === oldName ? name : item));
      repo.setSetting('work.reports.hidden', JSON.stringify(hidden));

      // Rename it in every work day so history follows.
      for (const day of repo.workDays()) {
        const patch = {};
        if (day.planned_report === oldName) patch.planned_report = name;
        if (day.actual_report === oldName) patch.actual_report = name;
        if (Object.keys(patch).length) await repo.saveWorkDay(day.date, patch);
      }

      store.set({ revision: store.get().revision + 1 });
      return;
    }

    if (action === 'work-report-delete') {
      if (!window.confirm(`Hide the report "${target.dataset.name}"?`)) return;
      const { repo } = store.get();
      const hidden = settingJSON(repo, 'work.reports.hidden', []);
      if (!hidden.includes(target.dataset.name)) hidden.push(target.dataset.name);
      repo.setSetting('work.reports.hidden', JSON.stringify(hidden));
      store.set({ revision: store.get().revision + 1 });
      return;
    }

    if (action === 'work-report-restore') {
      const { repo } = store.get();
      const hidden = settingJSON(repo, 'work.reports.hidden', [])
        .filter((item) => item !== target.dataset.name);
      repo.setSetting('work.reports.hidden', JSON.stringify(hidden));
      store.set({ revision: store.get().revision + 1 });
      return;
    }
  });

  /* ── the daily report form ─────────────────────────────────── */

  root.addEventListener('submit', async (event) => {
    const form = event.target;
    if (form.dataset.form !== 'work-save') return;
    event.preventDefault();

    const { repo, route } = store.get();
    const data = new FormData(form);
    const date = form.dataset.date || route.date;
    if (!confirmPastDate(date)) return;

    const values = {};
    for (const key of [
      'planned_report', 'planned_occurrence',
      'actual_report', 'actual_occurrence',
      'additional_report', 'notes'
    ]) {
      // The Today form has no planned fields; keep the stored ones.
      if (data.has(key)) values[key] = String(data.get(key) || '').trim();
    }

    // skipped: 1 = skipped, 2 = leave (one sheet flag, two tick boxes).
    values.skipped = data.get('leave') ? 2 : data.get('skipped') ? 1 : 0;

    // The actual occurrence counts itself: one per comma/plus separated
    // report, otherwise it follows the plan.
    if (values.actual_report !== undefined) {
      if (!values.actual_report) {
        values.actual_occurrence = '';
      } else if (!values.actual_occurrence) {
        const parts = values.actual_report
          .split(/[,+/]/)
          .map((part) => part.trim())
          .filter(Boolean);
        const stored = typeof repo.workDay === 'function' ? repo.workDay(date) : null;
        const planned = values.planned_occurrence || (stored && stored.planned_occurrence) || '';
        values.actual_occurrence = String(parts.length > 1 ? parts.length : planned || '1');
      }
    }

    // Planning over a day that already has recorded work asks twice.
    if (form.dataset.plan) {
      const existing = typeof repo.workDay === 'function' ? repo.workDay(date) : null;
      if (existing && (existing.actual_report || existing.notes)) {
        if (!window.confirm('This day already has actual work or notes. Overwrite?')) return;
        if (!window.confirm('Really overwrite the recorded actual work and notes?')) return;
      }
    }

    try {
      clearError();
      await repo.saveWorkDay(date, values);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
  });

  /* ── inline edits and the plan upload ──────────────────────── */

  root.addEventListener('change', async (event) => {
    const target = event.target;

    if (target.dataset.action === 'plan-upload' && target.files && target.files[0]) {
      const file = target.files[0];
      try {
        const rows = parseWorkCsv(await file.text());
        if (!rows.length) {
          showError(new Error('No filled rows found in that file'));
          return;
        }
        if (!window.confirm(`Import ${rows.length} rows into your work plan?`)) {
          target.value = '';
          return;
        }

        const { repo } = store.get();
        for (const row of rows) {
          const { date, ...values } = row;
          await repo.saveWorkDay(date, values);
        }

        target.value = '';
        store.set({ revision: store.get().revision + 1 });
        setNotice(`${rows.length} rows imported`);
      } catch (error) {
        showError(error);
      }
      return;
    }

    // Inline work-table edits save when the field loses focus, Excel style.
    if (target.dataset && target.dataset.field) {
      const row = target.closest('tr[data-date]');
      if (!row) return;

      const values = {};
      for (const input of row.querySelectorAll('[data-field]')) {
        values[input.dataset.field] = String(input.value || '').trim();
      }

      const { repo } = store.get();
      try {
        clearError();
        await repo.saveWorkDay(row.dataset.date, values);

        // Patch the status cell instead of re-rendering (keeps focus).
        const badge = row.querySelector('.work-status');
        if (badge) {
          const status = values.actual_report
            ? 'reported'
            : row.dataset.date > todayISO()
              ? 'upcoming'
              : 'pending';
          badge.className = `work-status work-status-${status}`;
          badge.textContent = status;
        }
      } catch (error) {
        showError(error);
      }
    }
  });
}
