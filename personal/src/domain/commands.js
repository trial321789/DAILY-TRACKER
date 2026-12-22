/**
 * Bilingual command parser for the in-app bot.
 * ═══════════════════════════════════════════════════════════════════
 * Short imperative phrases in English, Tamil script or Tanglish.
 * Returns an intent object; the app executes it. Anything that looks
 * like a reminder ("6 maniku ... nyabaga paduthu") falls through to
 * the reminder parser (src/domain/voice-input.js) in the app.
 *
 * Pure and tested.
 */

const TABS = [
  { tab: 'routine', words: ['to do', 'todo', 'routine', 'task list', 'பணி', 'வேலைப்பட்டியல்'] },
  { tab: 'health', words: ['health', 'ஆரோக்கியம்', 'ஹெல்த்'] },
  { tab: 'workout', words: ['workout', 'exercise', 'உடற்பயிற்சி'] },
  { tab: 'food', words: ['food', 'meal', 'உணவு'] },
  { tab: 'notes', words: ['notes', 'note page', 'குறிப்புகள்'] },
  { tab: 'rem', words: ['reminders', 'reminder page', 'நினைவூட்டல்'] },
  { tab: 'countdown', words: ['countdown', 'கவுண்டவுன்'] },
  { tab: 'transform', words: ['aims', 'goals', 'இலக்கு'] },
  { tab: 'work', words: ['work', 'office', 'வேலை'] },
  { tab: 'master', words: ['master', 'மாஸ்டர்'] },
  { tab: 'dashboard', words: ['dashboard', 'home', 'முகப்பு'] }
];

const OPEN_WORDS = ['open', 'go to', 'show', 'switch', 'திற', 'காட்டு', 'போ'];

const WATER_WORDS = ['water', 'drink water', 'தண்ணி', 'தண்ணீர்', 'குடி'];

const NOTE_WORDS = ['note', 'குறிப்பு', 'நோட்'];

const STATUSES = [
  { status: 'YES', words: ['done', 'yes', 'complete', 'completed', 'finished', 'முடிந்தது', 'ஆம்'] },
  { status: 'NO', words: ['no', 'not done', 'skip', 'skipped', 'இல்லை'] },
  { status: 'PARTIAL', words: ['partial', 'half', 'பாதி'] },
  { status: '', words: ['clear', 'reset', 'நீக்கு'] }
];

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[.,!?;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wordIn(text, word) {
  return new RegExp(`(^|\\s)${escapeRegExp(word)}(\\s|$)`, 'u').test(text);
}

export function parseCommand(text) {
  const raw = String(text || '').trim();
  const normalized = normalize(raw);
  if (!normalized) return { type: 'unknown', text: raw };

  // Notes first: "note buy milk" / "குறிப்பு ..." keeps the rest as text.
  for (const word of NOTE_WORDS) {
    if (normalized.startsWith(`${word} `)) {
      const index = raw.toLowerCase().indexOf(word);
      return { type: 'note', text: raw.slice(index + word.length).trim() };
    }
  }

  if (WATER_WORDS.some((word) => wordIn(normalized, word))) {
    return { type: 'water' };
  }

  // Task status: "mark wake up done" / "wake up yes" / "பணி முடிந்தது".
  for (const entry of STATUSES) {
    for (const word of entry.words) {
      if (!wordIn(normalized, word)) continue;

      let name = normalized;
      for (const statusWord of entry.words) name = name.split(statusWord).join(' ');
      name = name
        .replace(/\b(mark|set|tick|change|as)\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (name) return { type: 'task', name, status: entry.status };
    }
  }

  const tab = TABS.find((entry) => entry.words.some((word) => normalized.includes(word)));
  if (tab) {
    const explicit = OPEN_WORDS.some((word) => normalized.includes(word));
    if (explicit || normalized.split(' ').length <= 3) return { type: 'open', tab: tab.tab };
  }

  return { type: 'unknown', text: raw };
}
