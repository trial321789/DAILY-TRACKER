/**
 * Spoken reminder parser.
 * ═══════════════════════════════════════════════════════════════════
 * Turns a transcript into a reminder draft. Deliberately rule-based:
 * it understands explicit times, a few date words and the intent words
 * used for reminders in English, Tamil script and Tanglish. The UI
 * always shows the result before saving.
 *
 * Pure and tested: text + now in, { title, at, date, time } out.
 */

import { MONTH_NAMES, parseISO, toISO, addDays, dayOfWeek } from '../core/datetime.js';

const NUMBER_WORDS = Object.freeze({
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  onnu: 1, rendu: 2, moonu: 3, naalu: 4, anju: 5, aaru: 6, ezhu: 7, ettu: 8, onbadhu: 9, pathu: 10, pathinonnu: 11, pannendu: 12,
  'ஒன்று': 1, 'இரண்டு': 2, 'மூன்று': 3, 'நான்கு': 4, 'ஐந்து': 5, 'ஆறு': 6, 'ஏழு': 7, 'எட்டு': 8, 'ஒன்பது': 9, 'பத்து': 10
});

const TOMORROW_WORDS = ['tomorrow', 'naalai', 'naalaiku', 'நாளை', 'நாளைக்கு'];
const TODAY_WORDS = ['today', 'inniku', 'innaiku', 'இன்று', 'இன்னிக்கு'];
const TONIGHT_WORDS = ['tonight', 'இன்று இரவு'];

const PERIODS = [
  { period: 'am', words: ['morning', 'kaalai', 'kalai', 'காலை'] },
  { period: 'pm', words: ['afternoon', 'mathiyam', 'மதியம்'] },
  { period: 'pm', words: ['evening', 'maalai', 'மாலை'] },
  { period: 'pm', words: ['night', 'iravu', 'இரவு'] }
];

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const INTENT_WORDS = [
  'remind me to', 'remind me', 'remind', 'reminder', 'remember to', 'remember',
  'nyabaga paduthu', 'nyabagam paduthu', 'ninaivu paduthu', 'nyabaga', 'ninaivu',
  'ஞாபகப்படுத்து', 'நினைவூட்டு', 'நினைவு', 'நினைவுபடுத்து'
];

const MONTH_WORDS = MONTH_NAMES.map((name) => name.toLowerCase());

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWord(text, word) {
  return new RegExp(`(^|\\s)${escapeRegExp(word)}(\\s|$)`, 'i').test(text);
}

function firstWord(text, words) {
  return words.find((word) => hasWord(text, word)) || '';
}

function periodOf(text) {
  for (const entry of PERIODS) {
    const word = firstWord(text, entry.words);
    if (word) return { period: entry.period, word };
  }
  return null;
}

function numberValue(token) {
  const value = Number(token);
  if (Number.isFinite(value)) return value;
  return NUMBER_WORDS[String(token).toLowerCase()] ?? null;
}

/** Clock time in the text: { hour, minute, meridian, matched }. */
function findClock(text) {
  let match = text.match(/(\d{1,2})[:.](\d{2})\s*(am|pm)?/);
  if (match) {
    return {
      hour: Number(match[1]), minute: Number(match[2]),
      meridian: match[3] || '', matched: match[0]
    };
  }

  match = text.match(/(\d{1,2})\s*(am|pm)\b/);
  if (match) {
    return { hour: Number(match[1]), minute: 0, meridian: match[2], matched: match[0] };
  }

  match = text.match(/(\d{1,2})\s*(?:maniku|mani|மணிக்கு)/);
  if (match) {
    return { hour: Number(match[1]), minute: 0, meridian: '', matched: match[0] };
  }

  match = text.match(/\bat\s+(\d{1,2})\b/);
  if (match) {
    return { hour: Number(match[1]), minute: 0, meridian: '', matched: match[0] };
  }

  match = text.match(/(\d{1,2})\s*(?:ku|க்கு)\b/);
  if (match) {
    return { hour: Number(match[1]), minute: 0, meridian: '', matched: match[0] };
  }

  const wordPattern = Object.keys(NUMBER_WORDS).map(escapeRegExp).join('|');
  match = text.match(new RegExp(`(${wordPattern})\\s*(am|pm|maniku|mani|மணிக்கு)`, 'i'));
  if (match) {
    const hour = numberValue(match[1]);
    if (hour !== null) {
      const meridian = match[2] === 'am' || match[2] === 'pm' ? match[2] : '';
      return { hour, minute: 0, meridian, matched: match[0] };
    }
  }

  // "evening 6" / "6 evening": a bare hour next to a period word.
  match = text.match(/(\d{1,2})\s*(?:o'?clock)?/);
  if (match && periodOf(text)) {
    return { hour: Number(match[1]), minute: 0, meridian: '', matched: match[0] };
  }

  return null;
}

/** Date in the text: { civil, matched, explicit } or null. */
function findDate(text, today) {
  const tomorrow = firstWord(text, TOMORROW_WORDS);
  if (tomorrow) return { civil: addDays(today, 1), matched: tomorrow, explicit: true };

  if (firstWord(text, TONIGHT_WORDS)) return { civil: today, matched: 'tonight', explicit: false };
  const todayWord = firstWord(text, TODAY_WORDS);
  if (todayWord) return { civil: today, matched: todayWord, explicit: true };

  const weekday = WEEKDAYS.find((day) => hasWord(text, day));
  if (weekday) {
    const target = WEEKDAYS.indexOf(weekday);
    let delta = (target - dayOfWeek(today) + 7) % 7;
    if (delta === 0 && new Date().getHours() >= 12) delta = 7;
    return { civil: addDays(today, delta), matched: weekday, explicit: true };
  }

  // 20 Dec / 20-12 / 20/12/2026
  let match = text.match(/(\d{1,2})[\s./-]+([a-z]{3,9})\.?(?:\s+(\d{4}))?/i);
  if (match) {
    const month = MONTH_WORDS.indexOf(match[2].slice(0, 3));
    if (month >= 0) {
      return {
        civil: { y: Number(match[3] || today.y), m0: month, d: Number(match[1]) },
        matched: match[0],
        explicit: true
      };
    }
  }

  match = text.match(/(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]) - 1;
    let year = Number(match[3] || today.y);
    if (year < 100) year += 2000;
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return { civil: { y: year, m0: month, d: day }, matched: match[0], explicit: true };
    }
  }

  match = text.match(/in\s+(\d{1,3})\s*(min|mins|minutes|hour|hours)/);
  if (match) return { relativeMinutes: Number(match[1]) * (/^hour/.test(match[2]) ? 60 : 1), matched: match[0], explicit: true };

  return null;
}

function cleanTitle(raw, fragments) {
  let title = raw;
  for (const fragment of fragments) {
    if (!fragment) continue;
    title = title.replace(new RegExp(escapeRegExp(fragment), 'ig'), ' ');
  }
  for (const word of INTENT_WORDS) {
    title = title.replace(new RegExp(escapeRegExp(word), 'ig'), ' ');
  }
  title = title
    .replace(/^\s*(to|for|that|at|on)\s+/i, '')
    .replace(/\s+(at|on|to|for)\s*$/i, '')
    .replace(/[.,;!?]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return title || raw.trim();
}

/**
 * Parse a spoken reminder. Returns null when no time was understood.
 * `at` is always in the future (today rolls to tomorrow when needed).
 */
export function parseVoiceReminder(text, now = new Date()) {
  const raw = String(text || '').trim();
  if (!raw) return null;

  const normalized = raw.toLowerCase().replace(/\s+/g, ' ');
  const today = { y: now.getFullYear(), m0: now.getMonth(), d: now.getDate() };
  const datePart = findDate(normalized, today);
  const clock = findClock(normalized);
  if (!clock && !(datePart && datePart.relativeMinutes)) return null;

  const periodInfo = periodOf(normalized);

  let target;
  if (datePart && datePart.relativeMinutes) {
    target = new Date(now.getTime() + datePart.relativeMinutes * 60000);
  } else {
    const civil = datePart ? datePart.civil : today;
    let hour = clock.hour;
    const meridian = clock.meridian || (periodInfo ? periodInfo.period : '');

    if (meridian && hour >= 1 && hour <= 12) {
      if (meridian === 'pm' && hour < 12) hour += 12;
      if (meridian === 'am' && hour === 12) hour = 0;
    } else if (hour >= 1 && hour <= 12) {
      // No am/pm: prefer a sensible evening hour, then roll forward.
      if (hour < 8) hour += 12;
    }

    target = new Date(civil.y, civil.m0, civil.d, hour % 24, clock.minute, 0, 0);

    if (!datePart && target.getTime() <= now.getTime()) {
      // Same time already passed today: try the other half of the day,
      // then tomorrow.
      const alternate = new Date(target.getTime() + 12 * 3600000);
      const sameDay = alternate.getDate() === target.getDate();
      target = sameDay && alternate.getTime() > now.getTime()
        ? alternate
        : new Date(target.getTime() + 24 * 3600000);
    }

    if (datePart && target.getTime() <= now.getTime() && !datePart.explicit) {
      target = new Date(target.getTime() + 24 * 3600000);
    }
  }

  const civil = { y: target.getFullYear(), m0: target.getMonth(), d: target.getDate() };
  const iso = toISO(civil);

  return {
    title: cleanTitle(raw, [clock && clock.matched, datePart && datePart.matched, periodInfo && periodInfo.word]),
    at: target,
    date: iso,
    time: `${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`,
    spoken: raw,
    past: target.getTime() <= now.getTime()
  };
}

/** "today 6:00 PM" style label for the confirmation line. */
export function describeVoiceReminder(parsed, now = new Date()) {
  if (!parsed || !parsed.at) return '';
  const target = parsed.at;
  const days = Math.round(
    (new Date(target.getFullYear(), target.getMonth(), target.getDate()) -
      new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000
  );
  const dayLabel = days === 0 ? 'today' : days === 1 ? 'tomorrow' : parsed.date;
  const hours = target.getHours();
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  return `${dayLabel} ${hour12}:${String(target.getMinutes()).padStart(2, '0')} ${suffix}`;
}
