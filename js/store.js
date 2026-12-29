import { SENTENCE_COUNT, TOTAL_DAYS, DAY_SIZE, PASSAGES, getCard, getDayCards, GROUPS } from './content.js';
import { shortHash, dateToStr, parseDate } from './text.js';
import { DEFAULT_TTS_VOICE, DEFAULT_TTS_MODEL, TTS_VOICE_REV } from './tts.js';
import { DEFAULT_MODEL } from './ai.js';

export const STORAGE_KEY = 'truc_state_v1';
export const INTERVALS = [1, 3, 7, 14, 30, 60];
const MAX_DONE_DATES = 400;
const MAX_CHATS = 80;
const MAX_SITUATIONS = 20;
const MAX_ITEMS = 400;
const PASSAGE_IDS = new Set(PASSAGES.map((p) => p.id));

export function todayStr(d = new Date()) {
  return dateToStr(d);
}

export function addDays(dateStr, n) {
  const dt = parseDate(dateStr);
  dt.setDate(dt.getDate() + n);
  return todayStr(dt);
}

export function daysBetween(a, b) {
  const da = parseDate(a);
  const db = parseDate(b);
  const ta = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
  const tb = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
  return Math.round((tb - ta) / 86400000);
}

export function dateLabelVi(dateStr) {
  const dt = parseDate(dateStr);
  const days = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  return `${days[dt.getDay()]}, ${dt.getDate()}/${dt.getMonth() + 1}`;
}

export function defaultState() {
  return {
    app: 'truc',
    version: 2,
    profile: {
      name: '',
      level: 2,
      goalMin: 10,
      onboarded: false,
      createdAt: '',
    },
    settings: {
      aiKey: '',
      aiModel: DEFAULT_MODEL,
      voiceURI: '',
      rate: 0.9,
      ttsVoice: DEFAULT_TTS_VOICE,
      ttsVoiceRev: TTS_VOICE_REV,
      ttsModel: DEFAULT_TTS_MODEL,
      passageOffline: true,
    },
    progress: {
      doneDates: [],
      totalMinutes: 0,
      sessions: 0,
      currentDay: 1,
      dayDone: {},
      passageDone: {},
    },
    cards: {},
    items: [],
    situations: [],
    chats: [],
    chatScene: 'free',
    session: null,
    updatedAt: '',
  };
}

function getStorage(storage) {
  if (storage) return storage;
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* ignore */
  }
  return null;
}

function clamp(n, lo, hi) {
  return Math.min(Math.max(n, lo), hi);
}

export function newCardRecord() {
  return { status: 'new', met: 0, ok: 0, intervalIdx: 0, due: '', lastSeen: '', saved: false };
}

function cleanCard(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const status = raw.status === 'known' || raw.status === 'again' ? raw.status : 'new';
  return {
    status,
    met: Math.max(0, Number(raw.met) || 0),
    ok: Math.max(0, Number(raw.ok) || 0),
    intervalIdx: clamp(Number(raw.intervalIdx) || 0, 0, INTERVALS.length - 1),
    due: typeof raw.due === 'string' ? raw.due : '',
    lastSeen: typeof raw.lastSeen === 'string' ? raw.lastSeen : '',
    saved: !!raw.saved,
  };
}

function cleanCards(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    const idx = Number(k);
    if (!Number.isInteger(idx) || idx < 0 || idx >= SENTENCE_COUNT) continue;
    const c = cleanCard(v);
    if (c) out[idx] = c;
  }
  return out;
}

function cleanItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const vi = String(raw.vi || '').trim();
  const p = String(raw.p || '').trim();
  const k = String(raw.k || '').trim();
  if (!vi || (!p && !k)) return null;
  return {
    id: String(raw.id || `ai_${shortHash(k + '|' + p + '|' + vi)}`),
    k,
    p,
    py: String(raw.py || '').trim(),
    vi,
    note: String(raw.note || '').trim(),
    source: raw.source === 'situation' ? 'situation' : raw.source === 'passage' ? 'passage' : 'ai',
    scene: String(raw.scene || '').trim(),
    title: String(raw.title || '').trim(),
    addedAt: typeof raw.addedAt === 'string' ? raw.addedAt : todayStr(),
    met: Math.max(0, Number(raw.met) || 0),
    intervalIdx: clamp(Number(raw.intervalIdx) || 0, 0, INTERVALS.length - 1),
    due: typeof raw.due === 'string' ? raw.due : '',
    saved: raw.saved !== false,
  };
}

export function mergeState(base, saved) {
  const out = { ...base };
  if (!saved || typeof saved !== 'object') return out;
  out.profile = { ...base.profile, ...(saved.profile && typeof saved.profile === 'object' ? saved.profile : {}) };
  out.profile.level = clamp(Number(out.profile.level) || 2, 1, 4);
  out.profile.goalMin = [5, 10, 15].includes(Number(out.profile.goalMin)) ? Number(out.profile.goalMin) : 10;
  out.profile.name = String(out.profile.name || '').trim().slice(0, 24);
  out.settings = { ...base.settings, ...(saved.settings && typeof saved.settings === 'object' ? saved.settings : {}) };
  out.settings.rate = clamp(Number(out.settings.rate) || 0.9, 0.6, 1.2);
  out.progress = { ...base.progress, ...(saved.progress && typeof saved.progress === 'object' ? saved.progress : {}) };
  out.progress.doneDates = Array.isArray(out.progress.doneDates)
    ? [...new Set(out.progress.doneDates.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort()
    : [];
  if (out.progress.doneDates.length > MAX_DONE_DATES) {
    out.progress.doneDates = out.progress.doneDates.slice(-MAX_DONE_DATES);
  }
  out.progress.totalMinutes = Math.max(0, Number(out.progress.totalMinutes) || 0);
  out.progress.sessions = Math.max(0, Number(out.progress.sessions) || 0);
  out.progress.currentDay = clamp(Number(out.progress.currentDay) || 1, 1, TOTAL_DAYS);
  out.progress.dayDone =
    out.progress.dayDone && typeof out.progress.dayDone === 'object' ? { ...out.progress.dayDone } : {};
  const pd = out.progress.passageDone && typeof out.progress.passageDone === 'object' ? out.progress.passageDone : {};
  out.progress.passageDone = {};
  for (const [id, date] of Object.entries(pd)) {
    if (PASSAGE_IDS.has(id) && typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      out.progress.passageDone[id] = date;
    }
  }
  out.cards = cleanCards(saved.cards);
  out.items = (Array.isArray(saved.items) ? saved.items : []).map(cleanItem).filter(Boolean).slice(0, MAX_ITEMS);
  out.situations = (Array.isArray(saved.situations) ? saved.situations : [])
    .filter((s) => s && typeof s === 'object' && Array.isArray(s.lines) && s.lines.length)
    .slice(0, MAX_SITUATIONS);
  out.chats = Array.isArray(saved.chats) ? saved.chats.filter((c) => c && typeof c === 'object').slice(-MAX_CHATS) : [];
  out.chatScene = typeof saved.chatScene === 'string' ? saved.chatScene : 'free';
  out.session = saved.session && typeof saved.session === 'object' ? saved.session : null;
  out.updatedAt = typeof saved.updatedAt === 'string' ? saved.updatedAt : '';
  return out;
}

export function loadState(storage) {
  const st = getStorage(storage);
  if (!st) return defaultState();
  let state = defaultState();
  try {
    const raw = st.getItem(STORAGE_KEY);
    if (raw) state = mergeState(defaultState(), JSON.parse(raw));
  } catch {
    state = defaultState();
  }
  return state;
}

export function saveState(state, storage) {
  const st = getStorage(storage);
  state.updatedAt = new Date().toISOString();
  if (!st) return;
  try {
    st.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* hết dung lượng: bỏ qua, app vẫn chạy trong phiên */
  }
}

export function exportBackup(state) {
  const copy = { ...state, settings: { ...state.settings, aiKey: '' } };
  delete copy.session;
  return JSON.stringify(copy, null, 2);
}

export function importBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Tệp sao lưu không đọc được.');
  }
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    !data.profile ||
    typeof data.profile !== 'object' ||
    Array.isArray(data.profile) ||
    !data.cards ||
    typeof data.cards !== 'object' ||
    Array.isArray(data.cards)
  ) {
    throw new Error('Tệp này không phải bản sao lưu của Trúc.');
  }
  const next = mergeState(defaultState(), data);
  next.session = null;
  return next;
}

/* ------------------------------ Streak & stats ------------------------------ */

export function computeStreaks(doneDates, today) {
  const set = new Set(doneDates || []);
  let current = 0;
  let cursor = set.has(today) ? today : addDays(today, -1);
  while (set.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  const sorted = [...set].sort();
  let best = 0;
  let run = 0;
  let prev = '';
  for (const d of sorted) {
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = d;
  }
  return { current, best };
}

export function markTodayDone(state, today) {
  const list = state.progress.doneDates;
  if (list.includes(today)) return false;
  list.push(today);
  list.sort();
  if (list.length > MAX_DONE_DATES) list.splice(0, list.length - MAX_DONE_DATES);
  return true;
}

export function markDayDone(state, day, today) {
  const d = clamp(Number(day) || 1, 1, TOTAL_DAYS);
  if (!state.progress.dayDone[d]) state.progress.dayDone[d] = today;
  markTodayDone(state, today);
  return d;
}

export function setCurrentDay(state, day) {
  state.progress.currentDay = clamp(Number(day) || 1, 1, TOTAL_DAYS);
  return state.progress.currentDay;
}

export function markPassageDone(state, id, today) {
  if (!PASSAGE_IDS.has(id)) return false;
  if (!state.progress.passageDone || typeof state.progress.passageDone !== 'object') state.progress.passageDone = {};
  if (!state.progress.passageDone[id]) state.progress.passageDone[id] = today;
  return true;
}

export function passageDoneCount(state) {
  const pd = state.progress?.passageDone || {};
  return PASSAGES.filter((p) => pd[p.id]).length;
}

export function suggestDay(state) {
  const cur = clamp(Number(state.progress.currentDay) || 1, 1, TOTAL_DAYS);
  if (!state.progress.dayDone[cur]) return cur;
  for (let d = 1; d <= TOTAL_DAYS; d++) {
    if (!state.progress.dayDone[d]) return d;
  }
  return cur;
}

export function addMinutes(state, minutes) {
  const m = Math.max(0, Math.round(minutes));
  state.progress.totalMinutes = (state.progress.totalMinutes || 0) + m;
  state.progress.sessions = (state.progress.sessions || 0) + 1;
  return m;
}

export function knownCount(state) {
  return Object.values(state.cards || {}).filter((c) => c && c.status === 'known').length;
}

export function againCount(state) {
  return Object.values(state.cards || {}).filter((c) => c && c.status === 'again').length;
}

export function computeStats(state, today) {
  const { current, best } = computeStreaks(state.progress.doneDates, today);
  return {
    streak: current,
    best,
    days: new Set(state.progress.doneDates).size,
    minutes: state.progress.totalMinutes || 0,
    known: knownCount(state),
    again: againCount(state),
    total: SENTENCE_COUNT,
    totalDays: TOTAL_DAYS,
    dayDoneCount: Object.keys(state.progress.dayDone || {}).length,
    dueCount: dueCards(state, today, 999).length + dueItems(state, today).length,
    doneToday: state.progress.doneDates.includes(today),
    todayDay: suggestDay(state),
  };
}

export function computeTopicStats(state) {
  const map = new Map(GROUPS.map((g) => [g.id, { ...g, known: 0, seen: 0, days: new Set() }]));
  for (const [key, rec] of Object.entries(state.cards || {})) {
    const idx = Number(key);
    const card = getCard(idx);
    if (!card) continue;
    const g = map.get(card.g);
    if (!g) continue;
    g.days.add(card.day);
    if (rec.status === 'known') g.known++;
    if (rec.status === 'known' || rec.status === 'again') g.seen++;
  }
  return [...map.values()].map((g) => ({
    id: g.id,
    label: g.label,
    count: g.count,
    known: g.known,
    seen: g.seen,
    pct: g.count ? Math.round((g.known / g.count) * 100) : 0,
    days: g.days.size,
  }));
}

/* ------------------------------ Card state & SRS ------------------------------ */

export function getCardState(state, idx) {
  const rec = state.cards?.[idx];
  return rec ? { ...newCardRecord(), ...rec } : newCardRecord();
}

export function rateCard(state, idx, known, today = todayStr()) {
  const rec = { ...newCardRecord(), ...(state.cards?.[idx] || {}) };
  rec.met = (rec.met || 0) + 1;
  rec.lastSeen = today;
  if (known) {
    rec.ok = (rec.ok || 0) + 1;
    rec.status = 'known';
    rec.intervalIdx = Math.min((rec.intervalIdx || 0) + 1, INTERVALS.length - 1);
  } else {
    rec.status = 'again';
    rec.intervalIdx = 0;
  }
  rec.due = addDays(today, INTERVALS[rec.intervalIdx]);
  state.cards[idx] = rec;
  return rec;
}

export function setCardSaved(state, idx, saved) {
  const rec = { ...newCardRecord(), ...(state.cards?.[idx] || {}) };
  rec.saved = !!saved;
  state.cards[idx] = rec;
  return rec;
}

export function toggleCardSaved(state, idx) {
  const rec = getCardState(state, idx);
  return setCardSaved(state, idx, !rec.saved);
}

export function dueCards(state, today = todayStr(), limit = 50) {
  const out = [];
  for (const [key, rec] of Object.entries(state.cards || {})) {
    const idx = Number(key);
    const card = getCard(idx);
    if (!card || !rec || rec.status === 'new' || !rec.due) continue;
    if (rec.due <= today) out.push({ card, rec });
  }
  out.sort((a, b) => a.rec.due.localeCompare(b.rec.due) || a.card.idx - b.card.idx);
  return out.slice(0, limit);
}

export function againCardList(state) {
  const out = [];
  for (const [key, rec] of Object.entries(state.cards || {})) {
    const idx = Number(key);
    const card = getCard(idx);
    if (!card || !rec) continue;
    if (rec.status === 'again') out.push({ card, rec });
  }
  return out.sort((a, b) => a.card.idx - b.card.idx);
}

export function unseenCards(state) {
  return getDayCards(suggestDay(state)).filter((c) => !state.cards?.[c.idx] || state.cards[c.idx].status === 'new');
}

export function dayStatus(state, day) {
  const cards = getDayCards(day);
  let known = 0;
  let again = 0;
  let fresh = 0;
  for (const c of cards) {
    const rec = state.cards?.[c.idx];
    if (!rec || rec.status === 'new') fresh++;
    else if (rec.status === 'known') known++;
    else again++;
  }
  return {
    day,
    total: cards.length,
    known,
    again,
    new: fresh,
    done: !!state.progress.dayDone?.[day],
    allKnown: cards.length > 0 && known === cards.length,
  };
}

/* ------------------------------ Extra items (AI) ------------------------------ */

export function findItem(state, { k = '', p = '', vi = '' } = {}) {
  const nk = String(k).trim().toLowerCase();
  const nv = String(vi).trim().toLowerCase();
  return (
    state.items.find((it) => (nk && it.k.trim().toLowerCase() === nk) || (nv && it.vi.trim().toLowerCase() === nv)) ||
    null
  );
}

export function addItem(state, raw, today = todayStr()) {
  const clean = cleanItem({
    ...raw,
    addedAt: raw?.addedAt || today,
    intervalIdx: 0,
    due: raw?.due || addDays(today, 1),
  });
  if (!clean) return { item: null, isNew: false };
  const existing = findItem(state, clean);
  if (existing) {
    if (!existing.note && clean.note) existing.note = clean.note;
    if (!existing.k && clean.k) existing.k = clean.k;
    if (!existing.p && clean.p) existing.p = clean.p;
    if (!existing.py && clean.py) existing.py = clean.py;
    return { item: existing, isNew: false };
  }
  state.items.unshift(clean);
  if (state.items.length > MAX_ITEMS) state.items.length = MAX_ITEMS;
  return { item: clean, isNew: true };
}

export function removeItem(state, id) {
  const i = state.items.findIndex((it) => it.id === id);
  if (i >= 0) state.items.splice(i, 1);
}

export function dueItems(state, today = todayStr()) {
  return state.items
    .filter((it) => it.saved !== false && it.due && it.due <= today)
    .sort((a, b) => String(a.due).localeCompare(String(b.due)) || String(a.addedAt).localeCompare(String(b.addedAt)));
}

export function reviewItem(state, id, remembered, today = todayStr()) {
  const it = state.items.find((x) => x.id === id);
  if (!it) return null;
  it.met = (it.met || 0) + 1;
  if (remembered) it.intervalIdx = Math.min((it.intervalIdx || 0) + 1, INTERVALS.length - 1);
  else it.intervalIdx = 0;
  it.due = addDays(today, INTERVALS[it.intervalIdx]);
  return it;
}

/* ------------------------------ AI situations ------------------------------ */

export function addSituation(state, sit) {
  if (!sit || !Array.isArray(sit.lines) || !sit.lines.length) return null;
  const clean = {
    id: String(sit.id || `sit_${shortHash((sit.title || '') + '|' + JSON.stringify(sit.lines))}`),
    title: String(sit.title || '').trim(),
    titleVi: String(sit.titleVi || '').trim(),
    scene: String(sit.scene || '').trim(),
    createdAt: sit.createdAt || todayStr(),
    lines: sit.lines,
    phrases: Array.isArray(sit.phrases) ? sit.phrases : [],
  };
  state.situations = [clean, ...state.situations.filter((s) => s.id !== clean.id)].slice(0, MAX_SITUATIONS);
  return clean;
}

export function removeSituation(state, id) {
  state.situations = state.situations.filter((s) => s.id !== id);
}

export function saveSituationToNotebook(state, sit, today = todayStr()) {
  if (!sit) return 0;
  let added = 0;
  const rows = [
    ...(sit.lines || []).map((l) => ({ ...l, note: l.note || `Tình huống: ${sit.titleVi || sit.title || ''}` })),
    ...(sit.phrases || []).map((ph) => ({ ...ph, note: ph.note || `Câu chính: ${sit.titleVi || sit.title || ''}` })),
  ];
  for (const r of rows) {
    const { isNew } = addItem(
      state,
      { k: r.k, p: r.p, py: r.py, vi: r.vi, note: r.note, source: 'situation', scene: sit.scene, title: sit.titleVi || sit.title, addedAt: today },
      today
    );
    if (isNew) added++;
  }
  return added;
}

/* ------------------------------ Chat ------------------------------ */

export function pushChat(state, msg) {
  state.chats.push({ at: new Date().toISOString(), ...msg });
  if (state.chats.length > MAX_CHATS) {
    state.chats.splice(0, state.chats.length - MAX_CHATS);
  }
}

export function chatHistoryForAI(chats, limit = 12) {
  return chats
    .filter((m) => (m.role === 'user' || m.role === 'ai') && !m.kind && String(m.text || '').trim())
    .slice(-limit)
    .map((m) => ({ role: m.role === 'ai' ? 'model' : 'user', text: m.text }));
}
