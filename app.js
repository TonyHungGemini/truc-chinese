import {
  SENTENCE_COUNT,
  TOTAL_DAYS,
  SENTENCES,
  GROUPS,
  LEVELS,
  TIPS,
  QUOTES,
  SCENES,
  SITUATIONS,
  PASSAGES,
  PASSAGE_COUNT,
  PASSAGE_TOPICS,
  getPassage,
  CHINESE_SOURCES,
  getCard,
  getDayCards,
  dayGroups,
  dayTopic,
  daysInGroup,
  levelInfo,
  sceneById,
  situationById,
  speakTextFor,
  hasHanzi,
} from './js/content.js';
import { esc, matchesQuery, shuffle, similarity, dueLabel } from './js/text.js';
import {
  todayStr,
  addDays,
  dateLabelVi,
  defaultState,
  loadState,
  saveState,
  exportBackup,
  importBackup,
  markTodayDone,
  markDayDone,
  markPassageDone,
  passageDoneCount,
  setCurrentDay,
  suggestDay,
  addMinutes,
  computeStats,
  computeTopicStats,
  getCardState,
  rateCard,
  setCardSaved,
  dueCards,
  dueItems,
  findItem,
  addItem,
  againCardList,
  dayStatus,
  removeItem,
  reviewItem,
  addSituation,
  removeSituation,
  saveSituationToNotebook,
  pushChat,
  chatHistoryForAI,
} from './js/store.js';
import { AI_MODELS, DEFAULT_MODEL, chatReply, generateSituation, explainCard, testKey } from './js/ai.js';
import {
  TTS_MODELS,
  TTS_VOICE_REV,
  DEFAULT_TTS_VOICE,
  TTS_VOICES,
  VOICE_GROUPS,
  voicesByGender,
  voiceLabel,
  normalizeVoice,
  partnerVoiceFor,
  ttsCacheKey,
  geminiTts,
  geminiDialogueTts,
} from './js/tts.js';
import {
  PIPER_PREFIX,
  PIPER_CACHE,
  DEFAULT_LOCAL_VOICE,
  piperCacheKey,
} from './js/piper-voices.js';
import { piperSupported, piperSynth, piperStored } from './js/piper.js';
import {
  speechSupported,
  getChineseVoices,
  stopSpeaking,
  speak,
  googleTtsUrl,
  recognitionSupported,
  recognizeOnce,
  recognizeErrorMessage,
} from './js/speech.js';
import { makeListenQuestions, pickShadowCards, pickReviewIndices } from './js/quiz.js';
import { icon } from './js/icons.js';

const EXPLAIN_KEY = 'truc_explain_v1';
const TTS_CACHE_NAME = 'truc-tts-v1';
const TTS_MEM_MAX = 24;
const SAMPLE_SENTENCE = SENTENCES[0];

let S = loadState();
let currentScreen = 'home';
let installEvt = null;
let audioEl = null;
let audioFinish = null;
let ttsSeq = 0;
let ttsGeminiBroken = false;
let ttsDialogueBroken = false;
let ttsGeminiNoticeAt = 0;
let ttsGeminiQuotaAt = 0;
let ttsQuotaNoticeAt = 0;
let localVoiceFailAt = 0;
let localVoiceNoticeAt = 0;
let localBoxUnsub = null;
let ttsQuotaProbing = false;
let ttsQuotaRefresh = null;
const ttsMem = new Map();

let explainCache = {};
let explainSeq = 0;

const chat = { busy: false, error: '', lastMessage: '', lastHistory: [], controller: null };
const sit = { busy: false, error: '' };

const ui = {
  roadFilter: 'all',
  readingTopic: 'all',
  nbFilter: 'saved',
  nbQuery: '',
  guruTab: 'chat',
  situationScene: SITUATIONS[0].id,
};

const ob = { step: 0, name: '', level: 2, goalMin: 10, key: '', keyState: '', keyMsg: '', testing: false };

const CHAT_STARTERS = [
  'Chào buổi sáng nói sao?',
  'Tôi muốn hỏi về lương tháng này',
  'Nhờ đội trưởng giao việc bằng tiếng Trung',
  'Cách xin nghỉ khi bị ốm',
];

const STEP_EYEBROW = {
  learn: 'LÀM QUEN',
  listen: 'NGHE & CHỌN NGHĨA',
  read: 'ĐỌC ĐOẠN',
  shadow: 'NHẠI THEO',
  revisit: 'GẶP LẠI',
  harvest: 'SỔ TAY',
  done: 'HOÀN TẤT',
};

const STEP_LABEL = {
  learn: 'Làm quen thẻ câu',
  listen: 'Nghe & chọn nghĩa',
  read: 'Đọc cả đoạn',
  shadow: 'Nhại theo',
  revisit: 'Gặp lại câu cũ',
  harvest: 'Chọn câu vào Sổ tay',
  done: 'Hoàn tất',
};

/* ================================ Helpers ================================ */

function persist() {
  saveState(S);
}

function hasAI() {
  return !!String(S.settings.aiKey || '').trim();
}

function hashPick(str, len) {
  let h = 0;
  for (const ch of String(str)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % len;
}

function tipForDate(today) {
  return TIPS[hashPick(today, TIPS.length)];
}

function quoteForDate(today) {
  return QUOTES[hashPick(today + 'q', QUOTES.length)];
}

function greeting() {
  const h = new Date().getHours();
  if (h < 11) return 'Chào buổi sáng';
  if (h < 14) return 'Chào buổi trưa';
  if (h < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

/* ================================= Toast ================================= */

function toast(msg) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  root.appendChild(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, 2700);
}

function autoGrow(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

/* ============================ Sheets & overlay =========================== */

function closeSheet() {
  explainSeq++;
  ttsQuotaRefresh = null;
  if (localBoxUnsub) {
    try {
      localBoxUnsub();
    } catch {
      /* ignore */
    }
    localBoxUnsub = null;
  }
  const root = document.getElementById('overlay-root');
  if (root && currentScreen !== 'onboarding') root.innerHTML = '';
  document.body.style.overflow = '';
}

function openSheet(inner) {
  closeSheet();
  const root = document.getElementById('overlay-root');
  root.innerHTML = `<div class="overlay" id="overlay"><div class="sheet" role="dialog" aria-modal="true"><div class="sheet-grip"></div>${inner}</div></div>`;
  const ov = root.querySelector('.overlay');
  ov.addEventListener('click', (e) => {
    if (e.target === ov) closeSheet();
  });
  document.body.style.overflow = 'hidden';
}

/* ================================== TTS ================================== */

function ttsReq(ckey) {
  return new Request(`${location.origin}/__tts/${encodeURIComponent(ckey)}`);
}

function ttsMemPut(ckey, url) {
  ttsMem.set(ckey, url);
  while (ttsMem.size > TTS_MEM_MAX) {
    const oldest = ttsMem.keys().next().value;
    ttsMem.delete(oldest);
  }
}

async function cachedTtsUrl(ckey) {
  if (ttsMem.has(ckey)) {
    const u = ttsMem.get(ckey);
    ttsMem.delete(ckey);
    ttsMem.set(ckey, u);
    return u;
  }
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(TTS_CACHE_NAME);
    const res = await cache.match(ttsReq(ckey));
    if (!res) return null;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    ttsMemPut(ckey, url);
    return url;
  } catch {
    return null;
  }
}

async function saveTtsBlob(ckey, blob) {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(TTS_CACHE_NAME);
    await cache.put(ttsReq(ckey), new Response(blob, { headers: { 'Content-Type': blob.type || 'audio/wav' } }));
  } catch {
    /* bộ nhớ cache đầy hoặc không khả dụng: vẫn phát bình thường */
  }
}

function stopAudio() {
  if (audioEl) {
    try {
      audioEl.pause();
      audioEl.removeAttribute('src');
      audioEl.load();
    } catch {
      /* ignore */
    }
    audioEl = null;
  }
  if (audioFinish) {
    const f = audioFinish;
    audioFinish = null;
    f(false);
  }
}

function stopVoice() {
  ttsSeq++;
  stopSpeaking();
  stopAudio();
}

const GEMINI_QUOTA_COOLDOWN_MS = 10 * 60 * 1000;
const LOCAL_VOICE_COOLDOWN_MS = 2 * 60 * 1000;

function geminiQuotaCooling() {
  return Date.now() - ttsGeminiQuotaAt < GEMINI_QUOTA_COOLDOWN_MS;
}

function localVoiceCooling() {
  return Date.now() - localVoiceFailAt < LOCAL_VOICE_COOLDOWN_MS;
}

const LOCAL_VOICE_ID = DEFAULT_LOCAL_VOICE;
const LOCAL_VOICE_TAG = PIPER_PREFIX + LOCAL_VOICE_ID;
const LOCAL_VOICE_MB = 63;
const LOCAL_VOICE_SAMPLE = '你好！很高兴认识你。';

function localVoiceCacheKey(content) {
  return ttsCacheKey(content, LOCAL_VOICE_TAG, 'piper');
}

/** Giọng Piper đã tải đủ vào máy chưa. */
async function localVoiceAvailable() {
  if (!piperSupported() || localVoiceCooling()) return false;
  try {
    return await piperStored(LOCAL_VOICE_ID);
  } catch {
    return false;
  }
}

async function removeLocalVoice() {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(PIPER_CACHE);
    await cache.delete(piperCacheKey(location.origin, LOCAL_VOICE_ID, 'model'));
    await cache.delete(piperCacheKey(location.origin, LOCAL_VOICE_ID, 'config'));
  } catch {
    /* ignore */
  }
}

async function notifyQuotaFallback() {
  if (Date.now() - ttsQuotaNoticeAt < 60000) return;
  ttsQuotaNoticeAt = Date.now();
  const hasLocal = await localVoiceAvailable();
  if (hasLocal) toast('Giọng Gemini hết lượt hôm nay — chuyển sang giọng offline miễn phí nhé.');
  else toast('Giọng Gemini hết lượt hôm nay — tải giọng offline miễn phí trong Cài đặt để nghe tiếp nhé.');
}

function localFailNotice(e) {
  if (e?.message === 'Đã dừng.') return;
  localVoiceFailAt = Date.now();
  if (Date.now() - localVoiceNoticeAt > 60000) {
    localVoiceNoticeAt = Date.now();
    toast('Giọng offline đang trục trặc — tạm dùng giọng dự phòng nhé.');
  }
}

function localPlaybackRate(rateMul = 1) {
  const rate = Math.min(1.2, Math.max(0.6, Number(S.settings.rate) || 0.9));
  return Math.min(1.5, Math.max(0.55, (rate * rateMul) / 0.9));
}

/* -------- Lượt đọc miễn phí của giọng Gemini (tính theo mô hình, dùng chung mọi giọng) -------- */

const TTS_QUOTA_KEY = 'truc_tts_quota_v1';

function loadTtsQuota() {
  const today = todayStr();
  try {
    const raw = JSON.parse(localStorage.getItem(TTS_QUOTA_KEY) || 'null');
    if (raw && raw.day === today && raw.models && typeof raw.models === 'object') {
      return { day: today, models: raw.models };
    }
  } catch {
    /* ignore */
  }
  return { day: today, models: {} };
}

function saveTtsQuota(q) {
  try {
    localStorage.setItem(TTS_QUOTA_KEY, JSON.stringify(q));
  } catch {
    /* ignore */
  }
}

function recordTtsAttempt(att) {
  if (!att || !att.model) return;
  const q = loadTtsQuota();
  const cur = q.models[att.model] || { ok: 0, quotaAt: 0, badAt: 0 };
  if (att.ok) {
    cur.ok = (Number(cur.ok) || 0) + 1;
    cur.quotaAt = 0;
    cur.badAt = 0;
  } else if (att.code === 'quota') {
    cur.quotaAt = Date.now();
  } else if (att.code === 'invalid' || att.code === 'model') {
    cur.badAt = Date.now();
  } else {
    return;
  }
  q.models[att.model] = cur;
  saveTtsQuota(q);
  if (!ttsQuotaProbing) {
    try {
      ttsQuotaRefresh?.();
    } catch {
      /* ignore */
    }
  }
}

function ttsQuotaSummary() {
  const q = loadTtsQuota();
  const models = ttsModelList().map((model) => {
    const m = q.models[model] || {};
    return {
      model,
      ok: Number(m.ok) || 0,
      quotaAt: Number(m.quotaAt) || 0,
      badAt: Number(m.badAt) || 0,
    };
  });
  return { day: q.day, models, available: models.some((m) => !m.quotaAt) };
}

function ttsQuotaHtml(quota) {
  const hm = (ts) => {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const rows = quota.models
    .map((m) => {
      const st = m.quotaAt ? `hết lượt hôm nay (từ ${hm(m.quotaAt)})` : 'còn lượt';
      const used = m.ok ? ` · đã đọc ${m.ok} lượt` : '';
      return `<div class="tq-row ${m.quotaAt ? 'bad' : 'ok'}"><span class="tq-dot"></span><b>${esc(m.model)}</b><span>${esc(st + used)}</span></div>`;
    })
    .join('');
  const note = quota.available
    ? 'Lượt miễn phí của Gemini tính theo mô hình và dùng chung cho cả 30 giọng — đổi giọng không thêm lượt, nhưng Trúc tự thử mô hình còn lượt trước. Hết cả hai, Trúc chuyển sang giọng offline.'
    : 'Cả hai mô hình Gemini đã hết lượt miễn phí hôm nay nên 30 giọng đều tạm nghỉ (lượt có lại vào ngày mới) — Trúc tự chuyển sang giọng offline.';
  return `<div class="tts-quota">${rows}<p class="hint" style="margin:8px 0 0">${note}</p>
    <div class="set-row"><button class="btn sm soft" type="button" id="set-tqcheck">${icon('refresh', 15)} Kiểm tra lượt còn lại</button></div>
    <p class="hint" style="margin:6px 0 0">Kiểm tra gửi một câu chào ngắn tới từng mô hình (tốn 1 lượt ở mô hình còn lượt — câu đó được lưu lại để dùng nên không phí).</p></div>`;
}

/** Thử thật một câu chào ngắn trên từng mô hình TTS để biết còn lượt hay không. */
async function probeTtsQuota(key) {
  const voice = normalizeVoice(S.settings.ttsVoice || DEFAULT_TTS_VOICE);
  const text = '你好';
  const results = [];
  let anyOk = false;
  ttsQuotaProbing = true;
  try {
    for (const model of ttsModelList()) {
      try {
        const blob = await geminiTts({ key, models: [model], voice, text, timeoutMs: 15000, onAttempt: recordTtsAttempt });
        anyOk = true;
        results.push({ model, ok: true });
        try {
          await saveTtsBlob(ttsCacheKey(text, voice, model), blob);
        } catch {
          /* ignore */
        }
      } catch (e) {
        results.push({ model, ok: false, code: e?.code || 'error' });
      }
    }
  } finally {
    ttsQuotaProbing = false;
  }
  if (anyOk) {
    ttsGeminiQuotaAt = 0;
    ttsGeminiBroken = false;
    ttsDialogueBroken = false;
  }
  return { results, anyOk };
}

/** Đọc bằng giọng Piper offline (miễn phí, trong máy). Trả null nếu giọng chưa sẵn sàng. */
async function speakTextLocal(content, { rateMul = 1, seq, state }) {
  if (!(await localVoiceAvailable())) return null;
  if (seq !== ttsSeq) return false;
  state('loading');
  try {
    const ckey = localVoiceCacheKey(content);
    let url = await cachedTtsUrl(ckey);
    if (!url) {
      const res = await piperSynth(LOCAL_VOICE_ID, content);
      if (seq !== ttsSeq) {
        state('done');
        return false;
      }
      const blob = new Blob([res.wav], { type: 'audio/wav' });
      await saveTtsBlob(ckey, blob);
      url = URL.createObjectURL(blob);
      ttsMemPut(ckey, url);
    }
    if (seq !== ttsSeq) {
      state('done');
      return false;
    }
    state('playing');
    const ok = await playAudioUrl(url, seq, localPlaybackRate(rateMul));
    state('done');
    return ok;
  } catch (e) {
    if (seq !== ttsSeq) {
      state('done');
      return false;
    }
    localFailNotice(e);
    return null;
  }
}

function playAudioUrl(url, seq, playbackRate = 1, onTime) {
  return new Promise((resolve) => {
    stopAudio();
    if (seq !== ttsSeq) {
      resolve(false);
      return;
    }
    const a = new Audio(url);
    const pbRate = Math.min(1.6, Math.max(0.5, Number(playbackRate) || 1));
    try {
      a.playbackRate = pbRate;
    } catch {
      /* ignore */
    }
    audioEl = a;
    let done = false;
    let guard = setTimeout(() => fin(true), 45000);
    const fin = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(guard);
      if (audioFinish === fin) audioFinish = null;
      if (audioEl === a) audioEl = null;
      try {
        a.pause();
      } catch {
        /* ignore */
      }
      resolve(ok);
    };
    audioFinish = fin;
    a.onloadedmetadata = () => {
      if (!Number.isFinite(a.duration) || a.duration <= 0) return;
      clearTimeout(guard);
      guard = setTimeout(() => fin(true), (a.duration * 1000) / pbRate + 15000);
    };
    if (typeof onTime === 'function') {
      a.ontimeupdate = () => {
        try {
          onTime(a.currentTime || 0, a.duration || 0);
        } catch {
          /* ignore */
        }
      };
    }
    a.onended = () => fin(true);
    a.onerror = () => fin(false);
    a.play().catch(() => fin(false));
  });
}

async function machineSpeak(content, speed, seq, state) {
  state('playing');
  const voiceURI = S.settings.voiceURI || '';
  if (getChineseVoices().length) {
    const ok = await speak(content, { rate: Math.min(1.3, Math.max(0.5, speed)), pitch: 1.0, voiceURI });
    if (ok) {
      state('done');
      return true;
    }
    if (seq !== ttsSeq) {
      return false;
    }
  }
  const url = googleTtsUrl(content, Math.min(1, Math.max(0.4, speed)));
  const ok = await playAudioUrl(url, seq);
  state('done');
  return ok;
}

function ttsModelList() {
  return [...new Set([S.settings.ttsModel || TTS_MODELS[0], ...TTS_MODELS])].filter(Boolean);
}

async function speakText(text, { rateMul = 1, onState, voice: voiceOverride = '', forceMachine = false, preferLocal = false } = {}) {
  const content = String(text || '').trim();
  if (!content) return false;
  const seq = ++ttsSeq;
  stopSpeaking();
  stopAudio();
  const key = String(S.settings.aiKey || '').trim();
  const rate = Math.min(1.2, Math.max(0.6, Number(S.settings.rate) || 0.9));
  const speed = Math.min(1.2, Math.max(0.5, rate * rateMul));
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const state = (st) => {
    if (seq === ttsSeq) onState?.(st);
  };

  if (preferLocal && !forceMachine) {
    const localOk = await speakTextLocal(content, { rateMul, seq, state });
    if (localOk !== null) return localOk;
    if (seq !== ttsSeq) {
      state('done');
      return false;
    }
  }

  if (key && !forceMachine && !ttsGeminiBroken && !offline && !geminiQuotaCooling()) {
    state('loading');
    const voice = normalizeVoice(voiceOverride || S.settings.ttsVoice || DEFAULT_TTS_VOICE);
    const models = ttsModelList();
    const pbRate = Math.min(1.5, Math.max(0.55, (rate * rateMul) / 0.9));
    try {
      let ckey = null;
      let url = null;
      for (const m of models) {
        const k = ttsCacheKey(content, voice, m);
        const u = await cachedTtsUrl(k);
        if (u) {
          ckey = k;
          url = u;
          break;
        }
      }
      if (!url) {
        const blob = await geminiTts({ key, models, voice, text: content, timeoutMs: 30000, onAttempt: recordTtsAttempt });
        if (seq !== ttsSeq) {
          state('done');
          return false;
        }
        ckey = ttsCacheKey(content, voice, blob.ttsModel || models[0]);
        await saveTtsBlob(ckey, blob);
        url = URL.createObjectURL(blob);
        ttsMemPut(ckey, url);
      }
      if (seq !== ttsSeq) {
        state('done');
        return false;
      }
      state('playing');
      const ok = await playAudioUrl(url, seq, pbRate);
      state('done');
      return ok;
    } catch (e) {
      if (seq !== ttsSeq || e?.code === 'aborted') {
        state('done');
        return false;
      }
      if (e?.code === 'invalid' || e?.code === 'model') {
        ttsGeminiBroken = true;
        if (Date.now() - ttsGeminiNoticeAt > 60000) {
          ttsGeminiNoticeAt = Date.now();
          toast('Giọng Gemini chưa đọc được tiếng Trung — Trúc dùng giọng dự phòng nhé.');
        }
      } else if (e?.code === 'quota') {
        ttsGeminiQuotaAt = Date.now();
        await notifyQuotaFallback();
      }
    }
  }

  if (seq !== ttsSeq) {
    state('done');
    return false;
  }

  if (!forceMachine) {
    const localOk = await speakTextLocal(content, { rateMul, seq, state });
    if (localOk !== null) return localOk;
    if (seq !== ttsSeq) {
      state('done');
      return false;
    }
  }
  return machineSpeak(content, speed, seq, state);
}

async function speakWithBtn(text, btn, { rateMul = 1, voice = '', preferLocal = false } = {}) {
  if (!text) return;
  if (btn && btn.classList.contains('playing')) {
    stopVoice();
    btn.classList.remove('playing');
    return;
  }
  stopVoice();
  if (btn) btn.classList.add('playing');
  try {
    await speakText(text, {
      rateMul,
      voice,
      preferLocal,
      onState: (st) => {
        if (st === 'done' && btn) btn.classList.remove('playing');
      },
    });
  } finally {
    if (btn) btn.classList.remove('playing');
  }
}

function handleSayClick(btn) {
  let text = btn.dataset.say || '';
  if (btn.dataset.sayIdx != null && btn.dataset.sayIdx !== '') {
    const c = getCard(Number(btn.dataset.sayIdx));
    if (c) text = speakTextFor(c);
  }
  if (btn.dataset.sayItem) {
    const it = S.items.find((x) => x.id === btn.dataset.sayItem);
    if (it) text = hasHanzi(it.k) ? it.k : it.p;
  }
  if (!text) return;
  const rateMul = Number(btn.dataset.rate) > 0 ? Number(btn.dataset.rate) : 1;
  const preferLocal = btn.dataset.passage === '1' && S.settings.passageOffline !== false;
  speakWithBtn(text, btn, { rateMul, voice: btn.dataset.voice || '', preferLocal });
}

/* ============================== Router & header ============================== */

function updateHeader() {
  const stats = computeStats(S, todayStr());
  const chip = document.getElementById('chip-streak');
  if (chip) {
    chip.classList.toggle('quiet', stats.streak === 0);
    chip.innerHTML = `${icon('flame', 15)}<span>${stats.streak}</span>`;
    chip.title = stats.streak > 0 ? `Chuỗi ${stats.streak} ngày` : 'Chưa có chuỗi ngày';
  }
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.go === currentScreen));
  document.body.classList.toggle('in-session', currentScreen === 'session');
  document.body.classList.toggle('onboarding', currentScreen === 'onboarding');
}

function activeSession(today = todayStr()) {
  const s = S.session;
  if (!s || s.finished || s.date !== today) return null;
  if (!Array.isArray(s.steps) || !s.steps.length) return null;
  if (s.stepIdx >= s.steps.length || !s.steps[s.stepIdx]) return null;
  return s;
}

function rerenderBehind() {
  if (currentScreen === 'home') renderHome();
  else if (currentScreen === 'journey') renderJourney();
  else if (currentScreen === 'notebook') renderNotebook();
  else if (currentScreen === 'roadmap') renderRoadmap();
  else if (currentScreen === 'reading') renderReading();
  else if (currentScreen === 'chat') renderGiaSu();
}

function show(screen) {
  if (currentScreen !== 'session') stopVoice();
  currentScreen = screen;
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${screen}`));
  updateHeader();
  window.scrollTo(0, 0);
  if (screen === 'home') renderHome();
  else if (screen === 'session') renderSession();
  else if (screen === 'roadmap') renderRoadmap();
  else if (screen === 'reading') renderReading();
  else if (screen === 'notebook') renderNotebook();
  else if (screen === 'chat') renderGiaSu();
  else if (screen === 'journey') renderJourney();
}

/* ================================ Home ================================ */

function heroHtml({ eyebrow, title, sub, cta = '', ghost = '', chips = [] }) {
  return `<div class="hero">
    <div class="hero-deco">${icon('bamboo', 176, 1.1)}</div>
    <p class="eyebrow">${eyebrow}</p>
    <h2 class="hero-title">${title}</h2>
    <p class="hero-sub">${sub}</p>
    <div class="hero-actions">${cta}${ghost}</div>
    ${chips.length ? `<div class="hero-meta">${chips.map((c) => `<span class="hero-chip">${c}</span>`).join('')}</div>` : ''}
  </div>`;
}

function firstUndoneDay() {
  for (let d = 1; d <= TOTAL_DAYS; d++) {
    if (!S.progress.dayDone[d]) return d;
  }
  return null;
}

function recentEntries(limit = 3) {
  const out = [];
  for (const it of S.items) {
    if (it.saved === false) continue;
    out.push({ kind: 'item', item: it });
    if (out.length >= limit) return out;
  }
  for (const c of SENTENCES) {
    if (out.length >= limit) break;
    if (getCardState(S, c.idx).saved) out.push({ kind: 'card', card: c });
  }
  return out;
}

function miniRowHtml(e) {
  if (e.kind === 'item') {
    const it = e.item;
    return `<div class="mini-row">
      <div class="t"><div class="vi">${esc(it.vi)}</div><div class="p">${esc(it.p)}</div>${it.k ? `<div class="k">${esc(it.k)}</div>` : ''}${it.py ? `<div class="mini-py">${esc(it.py)}</div>` : ''}</div>
      <button class="icon-btn" type="button" data-say-item="${esc(it.id)}" aria-label="Nghe câu này">${icon('volume', 19)}</button>
    </div>`;
  }
  const c = e.card;
  return `<div class="mini-row">
    <div class="t"><div class="vi">${esc(c.vi)}</div><div class="p">${esc(c.p)}</div>${c.k ? `<div class="k">${esc(c.k)}</div>` : ''}${c.py ? `<div class="mini-py">${esc(c.py)}</div>` : ''}</div>
    <button class="icon-btn" type="button" data-say-idx="${c.idx}" aria-label="Nghe câu này">${icon('volume', 19)}</button>
  </div>`;
}

function renderHome() {
  const root = document.getElementById('screen-home');
  const today = todayStr();
  const stats = computeStats(S, today);
  const name = S.profile.name || 'bạn';
  const active = activeSession(today);
  const nextUndone = firstUndoneDay();
  const ai = hasAI();

  let hero;
  if (active) {
    const step = active.steps[active.stepIdx];
    const title = active.kind === 'day' ? `Ngày ${active.day} đang chờ bạn.` : `${esc(active.title || 'Buổi ôn')} đang chờ bạn.`;
    hero = heroHtml({
      eyebrow: 'BUỔI HỌC ĐANG DỞ',
      title,
      sub: `Bạn đang ở bước “${esc(STEP_LABEL[step] || 'học')}”. Làm tiếp cho trọn vẹn nhé — mỗi bước chỉ vài phút.`,
      cta: `<button class="btn hero-cta lg" type="button" data-act="resume">${icon('play', 18)} Học tiếp</button>`,
      ghost: `<button class="btn hero-ghost" type="button" data-act="start-day">Bắt đầu ngày ${stats.todayDay}</button>`,
      chips: [`${active.elapsedMs ? Math.max(1, Math.round(active.elapsedMs / 60000)) : 0} phút đã học`, `${stats.streak} ngày liên tiếp`],
    });
  } else if (stats.doneToday) {
    const title = S.profile.name ? `Hôm nay xong rồi, ${esc(S.profile.name)}!` : 'Hôm nay xong rồi!';
    let sub;
    if (!nextUndone) sub = `Bạn đã học trọn ${TOTAL_DAYS} ngày — ${SENTENCE_COUNT} câu tiếng Trung rồi. Giờ cứ ôn Sổ tay và trò chuyện với Tiểu Trúc mỗi ngày nhé.`;
    else if (stats.streak > 1) sub = `Chuỗi ${stats.streak} ngày đang giữ nhịp đẹp lắm. Mai gặp lại nhé — hoặc học thêm ngày ${nextUndone} nếu còn hứng.`;
    else sub = `Mai gặp lại nhé — hoặc học thêm ngày ${nextUndone} nếu còn hứng.`;
    hero = heroHtml({
      eyebrow: 'HÔM NAY ĐÃ HỌC',
      title,
      sub,
      cta: nextUndone ? `<button class="btn hero-cta lg" type="button" data-act="next-day">Học thêm ngày ${nextUndone} ${icon('arrowRight', 18)}</button>` : '',
      ghost: `<button class="btn hero-ghost" type="button" data-act="free-chat">${icon('chat', 17)} Trò chuyện với Tiểu Trúc</button>`,
      chips: [`Chuỗi ${stats.streak} ngày`, `${stats.known}/${stats.total} câu đã thuộc`, `${stats.minutes} phút`],
    });
  } else {
    const day = stats.todayDay;
    hero = heroHtml({
      eyebrow: 'HÔM NAY',
      title: 'Sáu câu tiếng Trung cho hôm nay.',
      sub: `Ngày ${day}/${TOTAL_DAYS} — ${esc(dayTopic(day))}. Nghe, lật thẻ, nhại theo rồi gặp lại — khoảng ${S.profile.goalMin} phút thôi.`,
      cta: `<button class="btn hero-cta lg" type="button" data-act="start-day">${icon('play', 18)} Bắt đầu buổi học</button>`,
      chips: ['6 câu', `${S.profile.goalMin} phút`, `${stats.streak} ngày liên tiếp`],
    });
  }

  const recent = recentEntries(3);
  const recentHtml = recent.length
    ? `<div class="section-head"><h3>Sổ tay gần đây</h3><button class="link-btn" type="button" data-go="notebook">Xem tất cả</button></div>
       <div class="recent-list">${recent.map(miniRowHtml).join('')}</div>`
    : '';

  root.innerHTML = `
    <p class="home-date">${esc(dateLabelVi(today))}</p>
    <h1 class="home-greet">${greeting()}, ${esc(name)}!</h1>
    ${hero}
    <div class="stat-strip">
      <div class="stat"><b>${stats.streak}</b><span>${icon('flame', 13)} Chuỗi ngày</span></div>
      <div class="stat"><b>${stats.known}/${stats.total}</b><span>${icon('book', 13)} Câu đã thuộc</span></div>
      <div class="stat"><b>${stats.minutes}</b><span>${icon('clock', 13)} Phút đã học</span></div>
    </div>
    ${!active && stats.dueCount > 0 ? `<div class="cue">
      <div class="cue-ic">${icon('clock', 19)}</div>
      <div class="cue-txt"><b>${stats.dueCount} câu đến hạn gặp lại</b><span>Ôn đúng lúc — nhớ lâu hơn hẳn.</span></div>
      <button class="btn sm" type="button" data-act="due">Ôn ngay</button>
    </div>` : ''}
    <div class="card ai-teaser">
      <div class="teaser-badge">${icon(ai ? 'sparkle' : 'chat', 21)}</div>
      <div class="t">
        <b>${ai ? 'Tình huống AI' : 'Gia sư Tiểu Trúc'}</b>
        <span>${ai ? 'Một đoạn hội thoại ngắn cho đúng việc bạn cần nói hôm nay.' : 'Trò chuyện, giải thích câu khó và tạo tình huống riêng — chỉ cần khoá Gemini miễn phí.'}</span>
      </div>
      <button class="btn ghost sm" type="button" data-act="ai">Mở</button>
    </div>
    <div class="card ai-teaser">
      <div class="teaser-badge">${icon('bookOpen', 21)}</div>
      <div class="t">
        <b>Đọc nhại đoạn dài</b>
        <span>${PASSAGE_COUNT} đoạn hội thoại kinh doanh &amp; đời sống — nghe cả đoạn rồi nhại từng câu.</span>
      </div>
      <button class="btn ghost sm" type="button" data-act="reading">Mở</button>
    </div>
    ${recentHtml}
    <div class="card home-tip">
      <span class="tip-ic">${icon('lightbulb', 19)}</span>
      <p><b>Trúc mách nhỏ</b>${esc(tipForDate(today))}</p>
    </div>
  `;

  root.querySelector('[data-act="start-day"]')?.addEventListener('click', () => startDaySession(stats.todayDay));
  root.querySelector('[data-act="resume"]')?.addEventListener('click', () => show('session'));
  root.querySelector('[data-act="next-day"]')?.addEventListener('click', () => {
    if (nextUndone) startDaySession(nextUndone, { force: true });
  });
  root.querySelector('[data-act="free-chat"]')?.addEventListener('click', () => {
    ui.guruTab = 'chat';
    show('chat');
  });
  root.querySelector('[data-act="due"]')?.addEventListener('click', startDueReview);
  root.querySelector('[data-act="ai"]')?.addEventListener('click', () => {
    ui.guruTab = ai ? 'situations' : 'chat';
    show('chat');
  });
  root.querySelector('[data-act="reading"]')?.addEventListener('click', () => show('reading'));
}

/* ============================== Session flow ============================== */

function touchElapsed(sess) {
  if (!sess || sess.finished) return;
  const now = Date.now();
  const dt = now - (sess.tick || now);
  if (dt > 0 && dt < 10 * 60 * 1000) sess.elapsedMs = (sess.elapsedMs || 0) + dt;
  sess.tick = now;
}

function sessionBase(kind, today) {
  return {
    id: `s_${Date.now().toString(36)}`,
    kind,
    date: today,
    startedAt: Date.now(),
    tick: Date.now(),
    elapsedMs: 0,
    stepIdx: 0,
    steps: [],
    finished: false,
    minutes: 0,
  };
}

function buildRevisitList(today, { exclude = [], limit = 3 } = {}) {
  const out = [];
  for (const { card } of dueCards(S, today, 40)) {
    if (exclude.includes(card.idx)) continue;
    out.push({ id: `c${card.idx}`, type: 'card', idx: card.idx });
    if (out.length >= limit) return out;
  }
  for (const it of dueItems(S, today)) {
    out.push({ id: `i${it.id}`, type: 'item', itemId: it.id });
    if (out.length >= limit) return out;
  }
  return out;
}

function startDaySession(day, { force = false } = {}) {
  const today = todayStr();
  const d = Math.min(Math.max(1, Number(day) || 1), TOTAL_DAYS);
  if (!force) {
    const active = activeSession(today);
    if (active && active.kind === 'day' && active.day === d) {
      show('session');
      return;
    }
  }
  const cards = getDayCards(d);
  const indices = cards.map((c) => c.idx);
  const revisit = buildRevisitList(today, { exclude: indices, limit: 3 });
  const alreadyDone = !!S.progress.dayDone[d];
  S.session = {
    ...sessionBase('day', today),
    day: d,
    indices,
    steps: ['learn', 'listen', 'shadow', ...(revisit.length ? ['revisit'] : []), 'harvest', 'done'],
    queue: [...indices],
    order: [...indices],
    learn: { idx: 0, revealed: false, ratings: {}, requeued: {} },
    listen: makeListenQuestions({ indices, count: Math.min(3, indices.length) }),
    listenIdx: 0,
    listenPicks: {},
    shadow: pickShadowCards(cards, 2).map((c) => c.idx),
    shadowIdx: 0,
    revisit,
    revisitIdx: 0,
    revisitShown: {},
    revisitResult: {},
    harvestSel: null,
  };
  if (!alreadyDone) setCurrentDay(S, d);
  persist();
  show('session');
}

function startReviewSession(indices, title) {
  const today = todayStr();
  const list = [...new Set(indices)].filter((i) => getCard(i));
  if (!list.length) {
    toast('Chưa có câu nào để ôn.');
    return;
  }
  S.session = {
    ...sessionBase('review', today),
    title: title || 'Ôn nhanh',
    indices: list,
    steps: ['learn', 'done'],
    queue: [...list],
    order: [...list],
    learn: { idx: 0, revealed: false, ratings: {}, requeued: {} },
  };
  persist();
  show('session');
}

function startDueReview() {
  const today = todayStr();
  const revisit = buildRevisitList(today, { limit: 12 });
  if (!revisit.length) {
    toast('Hôm nay chưa có câu nào đến hạn gặp lại.');
    return;
  }
  S.session = {
    ...sessionBase('due', today),
    title: 'Gặp lại hôm nay',
    steps: ['revisit', 'done'],
    revisit,
    revisitIdx: 0,
    revisitShown: {},
    revisitResult: {},
  };
  persist();
  show('session');
}

function nextStep(sess) {
  touchElapsed(sess);
  sess.stepIdx++;
  while (sess.steps[sess.stepIdx] === 'revisit' && !(sess.revisit && sess.revisit.length)) sess.stepIdx++;
  persist();
  renderSession();
  window.scrollTo(0, 0);
}

function finishSession(sess) {
  if (sess.finished) return;
  touchElapsed(sess);
  const today = todayStr();
  const mins = Math.max(1, Math.min(90, Math.round((sess.elapsedMs || 0) / 60000)));
  sess.minutes = mins;
  sess.finished = true;
  addMinutes(S, mins);
  if (sess.kind === 'day') {
    const wasDone = !!S.progress.dayDone?.[sess.day];
    markDayDone(S, sess.day, today);
    if (!wasDone && sess.day === S.progress.currentDay && sess.day < TOTAL_DAYS) setCurrentDay(S, sess.day + 1);
  } else if (sess.kind === 'passage') {
    markPassageDone(S, sess.passageId, today);
  } else {
    markTodayDone(S, today);
  }
  persist();
  updateHeader();
}

function renderSession() {
  const root = document.getElementById('screen-session');
  const sess = S.session;
  if (!sess || !Array.isArray(sess.steps) || !sess.steps.length) {
    show('home');
    return;
  }
  if (sess.stepIdx >= sess.steps.length) sess.stepIdx = sess.steps.length - 1;
  const step = sess.steps[sess.stepIdx];
  const dots = sess.steps
    .map((s, i) => `<span class="sess-dot ${i < sess.stepIdx ? 'done' : i === sess.stepIdx ? 'now' : ''}"></span>`)
    .join('');
  root.innerHTML = `<div class="sess">
    <div class="sess-head">
      <button class="icon-btn" type="button" id="sess-close" aria-label="Tạm dừng, về trang chính">${icon('chevronLeft', 22)}</button>
      <div class="sess-dots" aria-hidden="true">${dots}</div>
      <span class="sess-count">${sess.stepIdx + 1}/${sess.steps.length}</span>
    </div>
    <div class="sess-body" id="sess-body"></div>
  </div>`;
  root.querySelector('#sess-close').addEventListener('click', () => {
    if (!sess.finished) {
      touchElapsed(sess);
      persist();
    }
    stopVoice();
    show('home');
  });
  const body = root.querySelector('#sess-body');
  if (step === 'learn') renderLearnStep(body, sess);
  else if (step === 'listen') renderListenStep(body, sess);
  else if (step === 'read') renderReadStep(body, sess);
  else if (step === 'shadow') {
    if (sess.kind === 'passage') renderPassageShadowStep(body, sess);
    else renderShadowStep(body, sess);
  }
  else if (step === 'revisit') renderRevisitStep(body, sess);
  else if (step === 'harvest') renderHarvestStep(body, sess);
  else renderDoneStep(body, sess);
}

/* ---- Learn (flashcards) ---- */

function renderLearnStep(body, sess) {
  const queue = sess.queue || [];
  if (sess.learn.idx >= queue.length) {
    nextStep(sess);
    return;
  }
  const curIdx = queue[sess.learn.idx];
  const card = getCard(curIdx);
  if (!card) {
    nextStep(sess);
    return;
  }
  const revealed = !!sess.learn.revealed;
  const pos = Math.min(sess.learn.idx + 1, queue.length);
  const dots = (sess.order || [])
    .map((idx) => {
      let cls = '';
      if (idx === curIdx) cls = 'now';
      else if (sess.learn.ratings[idx] === true) cls = 'done';
      else if (sess.learn.ratings[idx] === false) cls = 'again';
      return `<span class="pd ${cls}"></span>`;
    })
    .join('');
  const isDay = sess.kind === 'day';
  const eyebrow = isDay ? `BƯỚC ${sess.stepIdx + 1} · LÀM QUEN` : `ÔN NHANH · ${sess.title || 'TỰ CHỌN'}`;
  const title = isDay ? 'Lật thẻ & nghe câu' : 'Lật thẻ kiểm tra';
  const sub = isDay
    ? 'Đọc nghĩa tiếng Việt, đoán cách nói, rồi nhấn thẻ để lật xem phiên âm bồi, chữ Hán, pinyin và nghe phát âm.'
    : 'Nhớ lại nghĩa rồi lật thẻ kiểm tra. Câu nào chưa thuộc sẽ được xếp ôn lại ở cuối — cứ thoải mái nhé.';

  body.innerHTML = `
    <div class="step-head">
      <p class="eyebrow">${esc(eyebrow)}</p>
      <h2 class="step-title">${esc(title)}</h2>
      <p class="step-sub">${esc(sub)}</p>
    </div>
    <div class="prog-dots" aria-hidden="true">${dots}</div>
    <div class="fc ${revealed ? 'flipped' : ''}" id="fc" tabindex="0" role="button" aria-label="Nhấn để lật thẻ">
      <div class="fc-inner">
        <div class="fc-face fc-front">
          <div class="fc-top"><span class="pill">${esc(card.g)}</span><span class="fc-pos">${pos}/${queue.length}</span></div>
          <p class="fc-vi">${esc(card.vi)}</p>
          <div class="fc-tap">${icon('eye', 14)} Nhấn để lật thẻ</div>
        </div>
        <div class="fc-face fc-back">
          <div class="fc-top"><span class="pill saffron">${esc(card.g)}</span><span class="fc-pos">${pos}/${queue.length}</span></div>
          <p class="fc-p">${esc(card.p)}</p>
          <p class="fc-k">${esc(card.k)}</p>
          ${card.py ? `<p class="fc-py">${esc(card.py)}</p>` : ''}
          <div class="fc-say-row">
            <button class="say-btn" type="button" id="btn-fc-say" data-say-idx="${card.idx}" aria-label="Nghe câu này">${icon('volume', 24)}</button>
          </div>
          <p class="fc-vi-sm">${esc(card.vi)}</p>
          <div class="fc-tap">${icon('refresh', 13)} Nhấn thẻ để quay lại</div>
        </div>
      </div>
    </div>
    ${revealed ? `<div class="fc-explain"><button class="linklike" type="button" id="btn-explain">${icon('sparkle', 15)} Hỏi Tiểu Trúc về câu này</button></div>
    <div class="fc-actions">
      <div class="row">
        <button class="btn rose-ghost" type="button" id="btn-again">${icon('refresh', 17)} Chưa thuộc</button>
        <button class="btn ok" type="button" id="btn-know">${icon('check', 18)} Thuộc rồi</button>
      </div>
    </div>` : ''}
  `;

  const flip = () => {
    if (!sess.learn.revealed) {
      sess.learn.revealed = true;
      touchElapsed(sess);
      persist();
      renderSession();
      const sayBtn = document.querySelector('#screen-session #btn-fc-say');
      if (sayBtn) speakWithBtn(speakTextFor(card), sayBtn);
    } else {
      sess.learn.revealed = false;
      stopVoice();
      persist();
      renderSession();
    }
  };
  const fc = body.querySelector('#fc');
  if (fc) {
    fc.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      flip();
    });
    fc.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        flip();
      }
    });
  }
  if (revealed) {
    body.querySelector('#btn-know')?.addEventListener('click', () => rateLearn(curIdx, true));
    body.querySelector('#btn-again')?.addEventListener('click', () => rateLearn(curIdx, false));
    body.querySelector('#btn-explain')?.addEventListener('click', () => openExplainSheet(card));
  }
}

function rateLearn(idx, known) {
  const sess = S.session;
  if (!sess || !sess.learn || sess.queue[sess.learn.idx] !== idx) return;
  touchElapsed(sess);
  rateCard(S, idx, known, todayStr());
  sess.learn.ratings[idx] = known;
  if (!known && !sess.learn.requeued[idx]) {
    sess.learn.requeued[idx] = true;
    sess.queue.push(idx);
  }
  sess.learn.idx++;
  sess.learn.revealed = false;
  stopVoice();
  if (sess.learn.idx >= sess.queue.length) {
    nextStep(sess);
    return;
  }
  persist();
  renderSession();
  window.scrollTo(0, 0);
}

/* ---- Listen & choose ---- */

function renderListenStep(body, sess) {
  const list = sess.listen || [];
  if (!list.length || sess.listenIdx >= list.length) {
    nextStep(sess);
    return;
  }
  const q = list[sess.listenIdx];
  const card = getCard(q.idx);
  if (!card) {
    sess.listenIdx++;
    persist();
    renderSession();
    return;
  }
  const picked = sess.listenPicks[q.idx];
  const answered = picked != null;
  const correct = answered && picked === q.answer;

  body.innerHTML = `
    <div class="step-head">
      <p class="eyebrow">BƯỚC ${sess.stepIdx + 1} · NGHE &amp; CHỌN NGHĨA</p>
      <h2 class="step-title">Nghe rồi chọn đúng nghĩa</h2>
      <p class="step-sub">Bấm nút nghe, nghe lại vài lần thoải mái, rồi chọn câu tiếng Việt đúng.</p>
    </div>
    <div class="quiz-head">
      <span class="pill">${icon('headphones', 13)} Nghe &amp; chọn</span>
      <span class="count">Câu ${sess.listenIdx + 1}/${list.length}</span>
    </div>
    <div class="card listen-card">
      <button class="listen-play" type="button" id="btn-listen-play" data-say-idx="${card.idx}" aria-label="Nghe câu tiếng Trung">${icon('volume', 34)}</button>
      <p class="listen-sub">Nhấn để nghe — nghe lại thoải mái nhé</p>
      <button class="btn ghost sm" type="button" data-say-idx="${card.idx}" data-rate="0.65">${icon('volume', 15)} Nghe chậm</button>
    </div>
    <div class="q-opts">
      ${q.options
        .map((o, oi) => {
          let cls = '';
          let mark = String.fromCharCode(65 + oi);
          if (answered) {
            if (oi === q.answer) {
              cls = 'correct';
              mark = icon('check', 15);
            } else if (oi === picked) {
              cls = 'wrong';
              mark = icon('x', 15);
            } else {
              cls = 'dim';
            }
          }
          return `<button class="q-opt ${cls}" type="button" data-opt="${oi}" ${answered ? 'disabled' : ''}><span class="mark">${mark}</span><span>${esc(o.text)}</span></button>`;
        })
        .join('')}
    </div>
    ${
      answered
        ? `<div class="feedback ${correct ? 'ok' : 'bad'}">${correct ? icon('check', 16) + ' Chính xác!' : icon('x', 16) + ' Chưa đúng — nghĩa đúng ở bên dưới nhé.'}</div>
          <div class="answer-reveal">
            <span class="ar-vi">${esc(card.vi)}</span>
            <p class="ar-p">${esc(card.p)}</p>
            <p class="ar-k">${esc(card.k)}</p>
            ${card.py ? `<p class="ar-py">${esc(card.py)}</p>` : ''}
            <div class="fc-say-row"><button class="say-btn" type="button" data-say-idx="${card.idx}" aria-label="Nghe lại câu này">${icon('volume', 22)}</button></div>
          </div>
          <div class="sess-foot">
            <button class="btn lg" type="button" id="btn-next">${sess.listenIdx < list.length - 1 ? 'Câu tiếp theo' : 'Tiếp tục'} ${icon('arrowRight', 18)}</button>
          </div>`
        : ''
    }
  `;

  body.querySelectorAll('[data-opt]').forEach((b) =>
    b.addEventListener('click', () => {
      if (sess.listenPicks[q.idx] != null) return;
      sess.listenPicks[q.idx] = Number(b.dataset.opt);
      touchElapsed(sess);
      persist();
      renderSession();
    })
  );
  body.querySelector('#btn-next')?.addEventListener('click', () => {
    touchElapsed(sess);
    if (sess.listenIdx >= list.length - 1) {
      nextStep(sess);
      return;
    }
    sess.listenIdx++;
    persist();
    renderSession();
    window.scrollTo(0, 0);
  });
}

/* ---- Shadow (nhại theo) ---- */

function renderShadowStep(body, sess) {
  const list = sess.shadow || [];
  if (!list.length || sess.shadowIdx >= list.length) {
    nextStep(sess);
    return;
  }
  const card = getCard(list[sess.shadowIdx]);
  if (!card) {
    sess.shadowIdx++;
    persist();
    renderSession();
    return;
  }
  const canMic = recognitionSupported();

  body.innerHTML = `
    <div class="step-head">
      <p class="eyebrow">BƯỚC ${sess.stepIdx + 1} · NHẠI THEO</p>
      <h2 class="step-title">Nghe rồi nhại theo</h2>
      <p class="step-sub">Nghe câu, rồi nói to theo 2–3 lần — chưa cần nhìn chữ. Xong thì tự đánh dấu nhé.</p>
    </div>
    <div class="quiz-head">
      <span class="pill">${icon('mic', 13)} Nhại theo</span>
      <span class="count">Câu ${sess.shadowIdx + 1}/${list.length}</span>
    </div>
    <div class="card shadow-card">
      <p class="shadow-vi">${esc(card.vi)}</p>
      <p class="shadow-p">${esc(card.p)}</p>
      <p class="shadow-k">${esc(card.k)}</p>
      ${card.py ? `<p class="shadow-py">${esc(card.py)}</p>` : ''}
      <div class="shadow-keys">
        <button class="say-btn" type="button" data-say-idx="${card.idx}" aria-label="Nghe câu này">${icon('volume', 26)}</button>
        <button class="say-btn" type="button" data-say-idx="${card.idx}" data-rate="0.65" aria-label="Nghe chậm">${icon('headphones', 24)}</button>
        ${canMic ? `<button class="mic-btn" type="button" id="btn-mic" aria-label="Nói theo và chấm thử">${icon('mic', 26)}</button>` : ''}
      </div>
      <div id="mic-out"></div>
      ${!canMic ? `<p class="shadow-tip">Cứ nói to theo 2–3 lần rồi bấm “Đã nhại xong” bên dưới.</p>` : ''}
    </div>
    <div class="shadow-actions">
      <button class="btn ghost" type="button" id="btn-replay">${icon('refresh', 16)} Nghe lại</button>
      <button class="btn" type="button" id="btn-shadow-done">Đã nhại xong ${icon('arrowRight', 17)}</button>
    </div>
  `;

  body.querySelector('#btn-replay')?.addEventListener('click', (e) => {
    speakWithBtn(speakTextFor(card), e.currentTarget);
  });
  body.querySelector('#btn-shadow-done')?.addEventListener('click', () => {
    touchElapsed(sess);
    stopVoice();
    if (sess.shadowIdx >= list.length - 1) {
      nextStep(sess);
      return;
    }
    sess.shadowIdx++;
    persist();
    renderSession();
    window.scrollTo(0, 0);
  });

  const mic = body.querySelector('#btn-mic');
  if (mic) {
    mic.addEventListener('click', async () => {
      if (mic.classList.contains('rec')) return;
      stopVoice();
      mic.classList.add('rec');
      const out = body.querySelector('#mic-out');
      if (out) out.innerHTML = `<div class="mic-result">Đang nghe… nói to câu tiếng Trung nhé.</div>`;
      const res = await recognizeOnce({ timeoutMs: 9000 });
      mic.classList.remove('rec');
      if (!out || !out.isConnected) return;
      if (!res.ok) {
        out.innerHTML = '';
        toast(recognizeErrorMessage(res.error));
        return;
      }
      const transcript = res.transcript || '';
      const saidTrung = hasHanzi(transcript);
      const score = saidTrung ? similarity(transcript, card.k) : similarity(transcript, card.p);
      const good = score >= 0.6;
      const okish = score >= 0.35;
      out.innerHTML = `<div class="mic-result ${good ? 'good' : ''}">
        <b>Nghe được:</b> ${esc(transcript || '…')}<br>
        ${
          good
            ? 'Nghe ổn lắm! Nói thêm lần nữa cho quen miệng rồi bấm “Đã nhại xong” nhé.'
            : okish
              ? 'Gần giống rồi — nghe lại rồi nói chậm hơn chút nhé.'
              : 'Chưa khớp lắm — nghe lại rồi thử lần nữa nhé. Không sao cả, cứ nói to theo là quen.'
        }
      </div>`;
    });
  }
}

/* ---- Reading (đọc nhại đoạn dài) ---- */

const READ_LEVEL_LABEL = { 1: 'Dễ', 2: 'Vừa', 3: 'Khó' };

function speakLineText(line) {
  return hasHanzi(line.k) ? line.k : line.p;
}

function passageSpeakerVoice(voiceA) {
  const a = normalizeVoice(voiceA || DEFAULT_TTS_VOICE);
  return { A: a, B: partnerVoiceFor(a) };
}

function passageVoice(line, primary = S.settings.ttsVoice || DEFAULT_TTS_VOICE) {
  const voices = passageSpeakerVoice(primary);
  return Number(line?.who) === 1 ? voices.B : voices.A;
}

function lineSpeaker(line) {
  return Number(line?.who) === 1 ? 'B' : 'A';
}

/** Ước lượng dòng đang đọc theo tỷ lệ độ dài chữ khi phát cả đoạn trong một file âm thanh. */
function passageLineAt(p, t, duration) {
  if (!(duration > 0) || !(t >= 0)) return 0;
  const weights = p.lines.map((l) => Math.max(1, speakLineText(l).length) + 4);
  const total = weights.reduce((a, b) => a + b, 0);
  let left = Math.min(0.9999, Math.max(0, t / duration)) * total;
  for (let i = 0; i < weights.length; i++) {
    left -= weights[i];
    if (left < 0) return i;
  }
  return weights.length - 1;
}

function startPassageSession(id, { force = false } = {}) {
  const p = getPassage(id);
  if (!p) return;
  const today = todayStr();
  if (!force) {
    const active = activeSession(today);
    if (active && active.kind === 'passage' && active.passageId === id) {
      show('session');
      return;
    }
  }
  S.session = {
    ...sessionBase('passage', today),
    passageId: id,
    title: p.title,
    steps: ['read', 'shadow', 'done'],
    readBlind: false,
    shadowIdx: 0,
  };
  persist();
  show('session');
}

function renderReading() {
  const root = document.getElementById('screen-reading');
  const done = S.progress.passageDone || {};
  const filter = ui.readingTopic;
  const topics = ['all', ...PASSAGE_TOPICS];
  const list = PASSAGES.filter((p) => filter === 'all' || p.topic === filter);
  const doneCount = passageDoneCount(S);
  const pct = PASSAGE_COUNT ? Math.round((doneCount / PASSAGE_COUNT) * 100) : 0;

  const chips = topics
    .map((t) => {
      const label = t === 'all' ? 'Tất cả' : t;
      const count = t === 'all' ? PASSAGE_COUNT : PASSAGES.filter((p) => p.topic === t).length;
      return `<button class="chip ${filter === t ? 'on' : ''}" type="button" data-read-topic="${esc(t)}">${esc(label)}<span class="n">${count}</span></button>`;
    })
    .join('');

  const groups = PASSAGE_TOPICS.filter((t) => list.some((p) => p.topic === t));
  const cardsHtml = groups
    .map((t) => {
      const items = list.filter((p) => p.topic === t);
      return `<div class="rp-topic-head"><h3>${esc(t)}</h3><span class="fine">${items.length} đoạn</span></div>
        <div class="rp-list">${items
          .map((p) => {
            const isDone = !!done[p.id];
            return `<button class="rp-card ${isDone ? 'done' : ''}" type="button" data-passage="${esc(p.id)}">
              <div class="rp-top">
                <span class="pill plain">${esc(p.topic)}</span>
                <span class="rp-badge">${isDone ? `${icon('check', 13)} Đã đọc` : `${icon('clock', 12)} ${READ_LEVEL_LABEL[p.level] || 'Vừa'}`}</span>
              </div>
              <div class="rp-title">${esc(p.title)}</div>
              <div class="rp-kh">${esc(p.titleHanzi || '')}</div>
              <div class="rp-intro">${esc(p.intro)}</div>
              <div class="rp-foot">
                <span class="rp-meta">${icon('chat', 13)} ${p.lines.length} dòng · ${esc(p.cast.join(' & '))}</span>
                <span class="rp-go">${icon('play', 13)} Đọc</span>
              </div>
            </button>`;
          })
          .join('')}</div>`;
    })
    .join('');

  const sourcesHtml = CHINESE_SOURCES.map(
    (s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener"><b>${esc(s.name)}</b><span>${esc(s.by)}</span></a></li>`,
  ).join('');

  root.innerHTML = `
    <div class="page-head">
      <h2 class="page-title">Đọc nhại</h2>
      <p class="page-sub">${PASSAGE_COUNT} đoạn hội thoại ghép từ ${SENTENCE_COUNT} câu — nghe cả đoạn, rồi nhại theo từng câu như trẻ con bắt chước người lớn.</p>
    </div>
    <div class="card road-overview">
      <div class="top"><b>${doneCount}/${PASSAGE_COUNT} đoạn đã đọc</b><span>${PASSAGE_TOPICS.length} chủ đề</span></div>
      <div class="bar ok"><i style="width:${pct}%"></i></div>
      <div class="meta"><span>Nghe cả đoạn</span><span>Nghỉ giữa các dòng</span><span>Lưu câu hay</span></div>
    </div>
    <div class="chip-row road-filter">${chips}</div>
    ${cardsHtml}
    <div class="card read-source">
      <p class="eyebrow">NGUỒN THAM KHẢO</p>
      <p class="read-source-note">Chủ đề kinh doanh &amp; cuộc sống được biên soạn theo khung các tài liệu dạy tiếng Trung uy tín:</p>
      <ul class="read-source-list">${sourcesHtml}</ul>
    </div>
  `;

  root.querySelectorAll('[data-read-topic]').forEach((b) => {
    b.addEventListener('click', () => {
      ui.readingTopic = b.dataset.readTopic || 'all';
      renderReading();
    });
  });
  root.querySelectorAll('[data-passage]').forEach((b) => {
    b.addEventListener('click', () => startPassageSession(b.dataset.passage));
  });
}

async function playPassageLines(p, body, { rateMul = 1 } = {}) {
  let expect = ttsSeq;
  for (let i = 0; i < p.lines.length; i++) {
    if (!body.isConnected) return;
    const row = body.querySelector(`.ps-line[data-line="${i}"]`);
    body.querySelectorAll('.ps-line.playing').forEach((el) => el.classList.remove('playing'));
    if (row) {
      row.classList.add('playing');
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    const ok = await speakText(speakLineText(p.lines[i]), {
      rateMul,
      voice: passageVoice(p.lines[i]),
    });
    expect++;
    if (!ok || ttsSeq !== expect || !body.isConnected) return;
  }
}

async function playPassageMachine(p, body, { rateMul = 1 } = {}) {
  const rate = Math.min(1.2, Math.max(0.6, Number(S.settings.rate) || 0.9));
  const speed = Math.min(1.2, Math.max(0.5, rate * rateMul));
  const seq = ttsSeq;
  for (let i = 0; i < p.lines.length; i++) {
    if (ttsSeq !== seq || !body.isConnected) return;
    const row = body.querySelector(`.ps-line[data-line="${i}"]`);
    body.querySelectorAll('.ps-line.playing').forEach((el) => el.classList.remove('playing'));
    if (row) {
      row.classList.add('playing');
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    const ok = await machineSpeak(speakLineText(p.lines[i]), speed, seq, () => {});
    if (!ok || ttsSeq !== seq || !body.isConnected) return;
  }
}

async function playPassageLocal(p, body, { rateMul = 1, seq, onFirstPlay } = {}) {
  const pbRate = localPlaybackRate(rateMul);
  let playedAny = false;
  let started = false;
  for (let i = 0; i < p.lines.length; i++) {
    if (ttsSeq !== seq || !body.isConnected) return playedAny;
    const row = body.querySelector(`.ps-line[data-line="${i}"]`);
    body.querySelectorAll('.ps-line.playing').forEach((el) => el.classList.remove('playing'));
    if (row) {
      row.classList.add('playing');
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    let blob;
    try {
      const res = await piperSynth(LOCAL_VOICE_ID, speakLineText(p.lines[i]));
      blob = new Blob([res.wav], { type: 'audio/wav' });
    } catch (e) {
      if (ttsSeq !== seq) return playedAny;
      localFailNotice(e);
      return playedAny;
    }
    if (ttsSeq !== seq || !body.isConnected) return playedAny;
    const url = URL.createObjectURL(blob);
    try {
      if (!started) {
        started = true;
        onFirstPlay?.();
      }
      const ok = await playAudioUrl(url, seq, pbRate);
      if (ok) playedAny = true;
      if (!ok || ttsSeq !== seq || !body.isConnected) return playedAny;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
  }
  return playedAny;
}

async function playPassage(sess, btn, { rateMul = 1 } = {}) {
  const p = getPassage(sess.passageId);
  const body = document.getElementById('sess-body');
  if (!p || !body) return;
  const clearPlaying = () => {
    if (btn) btn.classList.remove('playing');
    body.querySelectorAll('.ps-line.playing').forEach((el) => el.classList.remove('playing'));
  };
  if (btn && btn.classList.contains('playing')) {
    stopVoice();
    clearPlaying();
    return;
  }
  stopVoice();
  const label = btn ? btn.innerHTML : '';
  const setBusy = (busy) => {
    if (!btn) return;
    btn.classList.add('playing');
    if (busy) {
      btn.innerHTML = `${icon('refresh', 17)} Đang tạo giọng…`;
      btn.querySelector('svg')?.classList.add('spin');
    } else if (label) {
      btn.innerHTML = label;
    }
  };
  setBusy(true);
  const seq = ttsSeq;
  const key = String(S.settings.aiKey || '').trim();
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  let useMachine = Boolean(!key || offline || ttsGeminiBroken || geminiQuotaCooling());

  if (S.settings.passageOffline !== false) {
    const localOk = await localVoiceAvailable();
    if (seq === ttsSeq && body.isConnected && localOk) {
      const played = await playPassageLocal(p, body, { rateMul, seq, onFirstPlay: () => setBusy(false) });
      clearPlaying();
      if (played) return;
      if (seq !== ttsSeq || !body.isConnected) return;
      setBusy(false);
    }
  }

  if (!useMachine && !ttsDialogueBroken) {
    const voices = passageSpeakerVoice(S.settings.ttsVoice || DEFAULT_TTS_VOICE);
    const turns = p.lines.map((l) => ({ speaker: lineSpeaker(l), text: speakLineText(l) }));
    const script = turns.map((t) => `${t.speaker}: ${t.text}`).join('\n');
    const voiceTag = `${voices.A}+${voices.B}`;
    const models = ttsModelList();
    try {
      let ckey = null;
      let url = null;
      for (const m of models) {
        const k = ttsCacheKey(script, voiceTag, m);
        const u = await cachedTtsUrl(k);
        if (u) {
          ckey = k;
          url = u;
          break;
        }
      }
      if (!url) {
        const blob = await geminiDialogueTts({
          key,
          models,
          speakers: [
            { speaker: 'A', voice: voices.A },
            { speaker: 'B', voice: voices.B },
          ],
          turns,
          timeoutMs: 60000,
          onAttempt: recordTtsAttempt,
        });
        if (seq !== ttsSeq || !body.isConnected) {
          clearPlaying();
          return;
        }
        ckey = ttsCacheKey(script, voiceTag, blob.ttsModel || models[0]);
        await saveTtsBlob(ckey, blob);
        url = URL.createObjectURL(blob);
        ttsMemPut(ckey, url);
      }
      if (seq !== ttsSeq || !body.isConnected) {
        clearPlaying();
        return;
      }
      setBusy(false);
      const rate = Math.min(1.2, Math.max(0.6, Number(S.settings.rate) || 0.9));
      const pbRate = Math.min(1.5, Math.max(0.55, (rate * rateMul) / 0.9));
      let lastLine = -1;
      const markLine = (i) => {
        if (i === lastLine) return;
        lastLine = i;
        body.querySelectorAll('.ps-line.playing').forEach((el) => el.classList.remove('playing'));
        const row = body.querySelector(`.ps-line[data-line="${i}"]`);
        if (row) {
          row.classList.add('playing');
          row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      };
      await playAudioUrl(url, seq, pbRate, (t, d) => {
        if (d > 0) markLine(passageLineAt(p, t, d));
      });
      clearPlaying();
      return;
    } catch (e) {
      if (ttsSeq !== seq || e?.code === 'aborted') {
        clearPlaying();
        return;
      }
      if (e?.code === 'invalid' || e?.code === 'model') ttsDialogueBroken = true;
      else if (e?.code === 'quota') {
        ttsGeminiQuotaAt = Date.now();
        useMachine = true;
        await notifyQuotaFallback();
      } else if (e?.code === 'network') useMachine = true;
    }
  }

  if (seq !== ttsSeq || !body.isConnected) {
    clearPlaying();
    return;
  }
  setBusy(false);
  if (useMachine) {
    const localOk = await localVoiceAvailable();
    if (localOk && seq === ttsSeq && body.isConnected) {
      const played = await playPassageLocal(p, body, { rateMul, seq });
      clearPlaying();
      if (played || seq !== ttsSeq || !body.isConnected) return;
    }
    await playPassageMachine(p, body, { rateMul });
  } else {
    await playPassageLines(p, body, { rateMul });
  }
  clearPlaying();
}

function renderReadStep(body, sess) {
  const p = getPassage(sess.passageId);
  if (!p) {
    nextStep(sess);
    return;
  }
  const blind = !!sess.readBlind;
  const linesHtml = blind
    ? `<button class="blind-cover" type="button" id="blind-cover">${icon('eyeOff', 26)}<span>Đang nghe không nhìn chữ</span><small>Chạm để hiện chữ</small></button>`
    : `<div class="ps-lines">${p.lines
        .map(
          (l, i) => `<button class="ps-line w${l.who ? 1 : 0}" type="button" data-line="${i}" data-passage="1" data-say="${esc(speakLineText(l))}" data-voice="${esc(passageVoice(l))}" aria-label="Nghe dòng ${i + 1}">
            <span class="ps-who">${esc(p.cast[l.who] || `Người ${l.who + 1}`)}</span>
            <span class="ps-vi">${esc(l.vi)}</span>
            <span class="ps-p">${esc(l.p)}</span>
            <span class="ps-k">${esc(l.k)}</span>
            ${l.py ? `<span class="ps-py">${esc(l.py)}</span>` : ''}
          </button>`,
        )
        .join('')}</div>`;

  body.innerHTML = `
    <div class="step-head">
      <p class="eyebrow">ĐỌC ĐOẠN · ${esc(p.titleHanzi || p.title)}</p>
      <h2 class="step-title">${esc(p.title)}</h2>
      <p class="step-sub">${esc(p.intro)} Nghe cả đoạn trước, rồi chạm từng dòng để nghe lại — hoặc bật “Ẩn chữ” để luyện tai.</p>
    </div>
    <div class="read-controls">
      <button class="btn" type="button" id="btn-read-all">${icon('play', 17)} Nghe cả đoạn</button>
      <button class="btn ghost" type="button" id="btn-read-slow">${icon('headphones', 17)} Nghe chậm</button>
      <button class="btn ghost" type="button" id="btn-read-blind">${icon(blind ? 'eye' : 'eyeOff', 17)} ${blind ? 'Hiện chữ' : 'Ẩn chữ'}</button>
    </div>
    <p class="hint" id="read-voice-note"></p>
    ${linesHtml}
    <div class="sess-foot">
      <button class="btn lg" type="button" id="btn-read-next">Nghe xong rồi — nhại theo ${icon('arrowRight', 18)}</button>
    </div>
  `;

  if (S.settings.passageOffline !== false) {
    localVoiceAvailable().then((ok) => {
      const note = body.querySelector('#read-voice-note');
      if (ok && note && body.isConnected) {
        note.textContent = 'Đang dùng giọng offline miễn phí cho đoạn này — không tốn lượt Gemini.';
      }
    });
  }

  body.querySelector('#btn-read-all')?.addEventListener('click', (e) => playPassage(sess, e.currentTarget));
  body.querySelector('#btn-read-slow')?.addEventListener('click', (e) => playPassage(sess, e.currentTarget, { rateMul: 0.78 }));
  body.querySelector('#btn-read-blind')?.addEventListener('click', () => {
    stopVoice();
    sess.readBlind = !sess.readBlind;
    touchElapsed(sess);
    persist();
    renderSession();
  });
  body.querySelector('#blind-cover')?.addEventListener('click', () => {
    sess.readBlind = false;
    persist();
    renderSession();
  });
  body.querySelector('#btn-read-next')?.addEventListener('click', () => {
    stopVoice();
    nextStep(sess);
  });
}

function renderPassageShadowStep(body, sess) {
  const p = getPassage(sess.passageId);
  if (!p) {
    nextStep(sess);
    return;
  }
  const total = p.lines.length;
  if (sess.shadowIdx >= total) {
    nextStep(sess);
    return;
  }
  const line = p.lines[sess.shadowIdx];
  const canMic = recognitionSupported();
  const savedItem = findItem(S, { k: line.k, vi: line.vi });
  const dots = p.lines
    .map((_, i) => `<span class="pd ${i < sess.shadowIdx ? 'done' : i === sess.shadowIdx ? 'now' : ''}"></span>`)
    .join('');

  body.innerHTML = `
    <div class="step-head">
      <p class="eyebrow">NHẠI THEO · ${esc(p.title)}</p>
      <h2 class="step-title">Nghe rồi nhại theo từng câu</h2>
      <p class="step-sub">Nghe câu mẫu, rồi nói to theo — như trẻ con bắt chước người lớn. Bấm micro để máy nghe thử, hoặc tự đánh dấu “Đã nhại xong”.</p>
    </div>
    <div class="quiz-head">
      <span class="pill">${icon('mic', 13)} Nhại theo</span>
      <span class="count">Dòng ${sess.shadowIdx + 1}/${total}</span>
    </div>
    <div class="prog-dots" aria-hidden="true">${dots}</div>
    <div class="card shadow-card">
      <span class="ps-who">${esc(p.cast[line.who] || `Người ${line.who + 1}`)}</span>
      <p class="shadow-vi">${esc(line.vi)}</p>
      <p class="shadow-p">${esc(line.p)}</p>
      <p class="shadow-k">${esc(line.k)}</p>
      ${line.py ? `<p class="shadow-py">${esc(line.py)}</p>` : ''}
      <div class="shadow-keys">
        <button class="say-btn" type="button" data-passage="1" data-say="${esc(speakLineText(line))}" data-voice="${esc(passageVoice(line))}" aria-label="Nghe câu này">${icon('volume', 26)}</button>
        <button class="say-btn" type="button" data-passage="1" data-say="${esc(speakLineText(line))}" data-voice="${esc(passageVoice(line))}" data-rate="0.72" aria-label="Nghe chậm">${icon('headphones', 24)}</button>
        ${canMic ? `<button class="mic-btn" type="button" id="btn-mic" aria-label="Nói theo và chấm thử">${icon('mic', 26)}</button>` : ''}
      </div>
      <div id="mic-out"></div>
      ${!canMic ? `<p class="shadow-tip">Cứ nói to theo 2–3 lần rồi bấm “Đã nhại xong” bên dưới.</p>` : ''}
    </div>
    <div class="shadow-actions">
      <button class="btn ghost" type="button" id="btn-save-line">${icon(savedItem ? 'bookmarkFill' : 'bookmark', 16)} ${savedItem ? 'Đã lưu vào Sổ tay' : 'Lưu câu hay'}</button>
      <button class="btn" type="button" id="btn-ps-next">${sess.shadowIdx >= total - 1 ? 'Xong đoạn' : 'Đã nhại xong'} ${icon('arrowRight', 17)}</button>
    </div>
  `;

  body.querySelector('#btn-save-line')?.addEventListener('click', () => {
    const existing = findItem(S, { k: line.k, vi: line.vi });
    if (existing) {
      removeItem(S, existing.id);
      persist();
      toast('Đã bỏ khỏi Sổ tay.');
    } else {
      addItem(S, { k: line.k, p: line.p, py: line.py, vi: line.vi, note: `Đoạn: ${p.title}`, source: 'passage', scene: p.topic, title: p.title }, todayStr());
      persist();
      toast('Đã lưu vào Sổ tay.');
    }
    renderSession();
  });

  body.querySelector('#btn-ps-next')?.addEventListener('click', () => {
    touchElapsed(sess);
    stopVoice();
    if (sess.shadowIdx >= total - 1) {
      nextStep(sess);
      return;
    }
    sess.shadowIdx++;
    persist();
    renderSession();
    window.scrollTo(0, 0);
  });

  const mic = body.querySelector('#btn-mic');
  if (mic) {
    mic.addEventListener('click', async () => {
      if (mic.classList.contains('rec')) return;
      stopVoice();
      mic.classList.add('rec');
      const out = body.querySelector('#mic-out');
      if (out) out.innerHTML = `<div class="mic-result">Đang nghe… nói to câu tiếng Trung nhé.</div>`;
      const res = await recognizeOnce({ timeoutMs: 9000 });
      mic.classList.remove('rec');
      if (!out || !out.isConnected) return;
      if (!res.ok) {
        out.innerHTML = '';
        toast(recognizeErrorMessage(res.error));
        return;
      }
      const transcript = res.transcript || '';
      const score = hasHanzi(transcript) ? similarity(transcript, line.k) : similarity(transcript, line.p);
      const pct = Math.round(score * 100);
      const good = score >= 0.6;
      const okish = score >= 0.35;
      out.innerHTML = `<div class="mic-result ${good ? 'good' : ''}">
        <b>Nghe được:</b> ${esc(transcript || '…')}<br>
        ${
          good
            ? `Nghe tự nhiên lắm! Bạn bắt được ${pct}% câu mẫu.`
            : okish
              ? `Khá lắm (${pct}%). Nghe lại rồi nói chậm hơn một chút nhé.`
              : 'Không sao — nghe lại câu mẫu rồi thử lại nhé.'
        }
      </div>`;
    });
  }
}

/* ---- Revisit (gặp lại câu cũ) ---- */

function revisitEntry(item) {
  if (!item) return null;
  if (item.type === 'card') {
    const card = getCard(item.idx);
    if (!card) return null;
    return { vi: card.vi, p: card.p, k: card.k, py: card.py || '', g: card.g, hasK: hasHanzi(card.k) };
  }
  const it = S.items.find((x) => x.id === item.itemId);
  if (!it) return null;
  return { vi: it.vi, p: it.p, k: it.k, py: it.py || '', g: it.note || it.title || 'Sổ tay', hasK: hasHanzi(it.k) };
}

function renderRevisitStep(body, sess) {
  const list = sess.revisit || [];
  while (sess.revisitIdx < list.length && !revisitEntry(list[sess.revisitIdx])) sess.revisitIdx++;
  if (!list.length || sess.revisitIdx >= list.length) {
    nextStep(sess);
    return;
  }
  const item = list[sess.revisitIdx];
  const entry = revisitEntry(item);
  const shown = !!sess.revisitShown[item.id];
  const speakTxt = entry.hasK ? entry.k : entry.p;

  body.innerHTML = `
    <div class="step-head">
      <p class="eyebrow">${sess.kind === 'due' ? 'GẶP LẠI HÔM NAY' : `BƯỚC ${sess.stepIdx + 1} · GẶP LẠI`}</p>
      <h2 class="step-title">Còn nhớ câu này không?</h2>
      <p class="step-sub">Đây là câu bạn đã gặp trước đây. Thử nhớ cách nói — rồi xem đáp án để kiểm tra.</p>
    </div>
    <div class="quiz-head">
      <span class="pill saffron">${icon('refresh', 13)} Gặp lại</span>
      <span class="count">Câu ${sess.revisitIdx + 1}/${list.length}</span>
    </div>
    <div class="card rev-card">
      <span class="pill plain">${esc(entry.g)}</span>
      <p class="rev-vi">${esc(entry.vi)}</p>
      ${
        shown
          ? `<div class="rev-reveal">
              <p class="rev-p">${esc(entry.p)}</p>
              ${entry.hasK ? `<p class="rev-k">${esc(entry.k)}</p>` : ''}
              ${entry.py ? `<p class="rev-py">${esc(entry.py)}</p>` : ''}
              <div class="fc-say-row"><button class="say-btn" type="button" data-say="${esc(speakTxt)}" aria-label="Nghe câu này">${icon('volume', 22)}</button></div>
            </div>`
          : `<button class="btn soft" type="button" id="btn-reveal">${icon('eye', 17)} Xem đáp án</button>`
      }
    </div>
    ${
      shown
        ? `<div class="rev-actions">
            <button class="btn rose-ghost" type="button" id="btn-rev-no">${icon('refresh', 16)} Chưa nhớ</button>
            <button class="btn ok" type="button" id="btn-rev-yes">${icon('check', 17)} Nhớ rồi</button>
          </div>
          <p class="rev-note">“Chưa nhớ” không sao cả — Trúc sẽ cho câu này gặp bạn sớm hơn.</p>`
        : ''
    }
  `;

  body.querySelector('#btn-reveal')?.addEventListener('click', () => {
    sess.revisitShown[item.id] = true;
    touchElapsed(sess);
    persist();
    renderSession();
    const sb = document.querySelector('#screen-session .rev-card .say-btn');
    if (sb) speakWithBtn(speakTxt, sb);
  });
  body.querySelector('#btn-rev-yes')?.addEventListener('click', () => rateRevisit(true));
  body.querySelector('#btn-rev-no')?.addEventListener('click', () => rateRevisit(false));
}

function rateRevisit(remembered) {
  const sess = S.session;
  if (!sess || !sess.revisit) return;
  const item = sess.revisit[sess.revisitIdx];
  if (!item) return;
  touchElapsed(sess);
  if (item.type === 'card') rateCard(S, item.idx, remembered, todayStr());
  else reviewItem(S, item.itemId, remembered, todayStr());
  sess.revisitResult[item.id] = remembered;
  sess.revisitIdx++;
  stopVoice();
  if (sess.revisitIdx >= sess.revisit.length) {
    nextStep(sess);
    return;
  }
  persist();
  renderSession();
  window.scrollTo(0, 0);
}

/* ---- Harvest (chọn câu vào Sổ tay) ---- */

function updateHarvestUI(body, sess) {
  const cards = (sess.indices || []).map(getCard).filter(Boolean);
  const sel = sess.harvestSel || {};
  const n = cards.filter((c) => sel[c.idx]).length;
  const countEl = body.querySelector('#hv-count');
  if (countEl) countEl.textContent = `Đã chọn ${n}/${cards.length} câu`;
  const allBtn = body.querySelector('#hv-all');
  if (allBtn) allBtn.textContent = n === cards.length ? 'Bỏ chọn hết' : 'Chọn tất cả';
  body.querySelectorAll('.hv-item').forEach((row) => {
    const idx = Number(row.dataset.idx);
    const on = !!sel[idx];
    row.classList.toggle('saved', on);
    const b = row.querySelector('.hv-book');
    if (b) {
      b.innerHTML = icon(on ? 'bookmarkFill' : 'bookmark', 20);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.setAttribute('aria-label', on ? 'Bỏ chọn câu này' : 'Chọn câu này vào Sổ tay');
    }
  });
}

function renderHarvestStep(body, sess) {
  const cards = (sess.indices || []).map(getCard).filter(Boolean);
  if (!cards.length) {
    nextStep(sess);
    return;
  }
  if (!sess.harvestSel || typeof sess.harvestSel !== 'object') {
    const sel = {};
    for (const c of cards) {
      const rated = sess.learn?.ratings?.[c.idx];
      const rec = getCardState(S, c.idx);
      sel[c.idx] = rated === false || rec.saved === true;
    }
    sess.harvestSel = sel;
    persist();
  }
  const sel = sess.harvestSel;
  const n = cards.filter((c) => sel[c.idx]).length;

  body.innerHTML = `
    <div class="step-head">
      <p class="eyebrow">BƯỚC ${sess.stepIdx + 1} · SỔ TAY</p>
      <h2 class="step-title">Câu nào bạn muốn giữ lại?</h2>
      <p class="step-sub">Câu được chọn sẽ vào Sổ tay để Trúc nhắc bạn gặp lại sau 1, 3, 7 ngày… Bỏ chọn câu nào cũng được.</p>
    </div>
    <div class="harvest-top">
      <span class="harvest-count" id="hv-count">Đã chọn ${n}/${cards.length} câu</span>
      <button class="link-btn" type="button" id="hv-all">${n === cards.length ? 'Bỏ chọn hết' : 'Chọn tất cả'}</button>
    </div>
    <div class="harvest-list">
      ${cards
        .map(
          (c) => `<div class="hv-item ${sel[c.idx] ? 'saved' : ''}" data-idx="${c.idx}">
            <div class="hv-main" data-hv="${c.idx}">
              <div class="hv-vi">${esc(c.vi)}</div>
              <div class="hv-p">${esc(c.p)}</div>
              <div class="hv-k">${esc(c.k)}</div>
              ${c.py ? `<div class="hv-py">${esc(c.py)}</div>` : ''}
            </div>
            <button class="icon-btn" type="button" data-say-idx="${c.idx}" aria-label="Nghe câu này">${icon('volume', 18)}</button>
            <button class="hv-book" type="button" data-hv="${c.idx}" aria-label="${sel[c.idx] ? 'Bỏ chọn câu này' : 'Chọn câu này vào Sổ tay'}" aria-pressed="${sel[c.idx] ? 'true' : 'false'}">${icon(sel[c.idx] ? 'bookmarkFill' : 'bookmark', 20)}</button>
          </div>`
        )
        .join('')}
    </div>
    <div class="sess-foot">
      <button class="btn lg" type="button" id="hv-done">${icon('check', 18)} Xong — hoàn tất hôm nay</button>
    </div>
  `;

  const list = body.querySelector('.harvest-list');
  if (list) {
    list.addEventListener('click', (e) => {
      if (e.target.closest('[data-say-idx]')) return;
      const t = e.target.closest('[data-hv]');
      if (!t) return;
      const idx = Number(t.dataset.hv);
      sess.harvestSel[idx] = !sess.harvestSel[idx];
      touchElapsed(sess);
      persist();
      updateHarvestUI(body, sess);
    });
  }
  body.querySelector('#hv-all')?.addEventListener('click', () => {
    const allOn = cards.every((c) => sel[c.idx]);
    for (const c of cards) sess.harvestSel[c.idx] = !allOn;
    persist();
    updateHarvestUI(body, sess);
  });
  body.querySelector('#hv-done')?.addEventListener('click', () => {
    for (const c of cards) setCardSaved(S, c.idx, !!sess.harvestSel[c.idx]);
    nextStep(sess);
  });
}

/* ---- Done ---- */

function renderDoneStep(body, sess) {
  finishSession(sess);
  const stats = computeStats(S, todayStr());
  const isDay = sess.kind === 'day';
  const today = todayStr();
  const statLabel = sess.kind === 'passage' ? 'dòng đã nhại' : 'câu thuộc';
  let known = 0;
  let total = 0;
  if (sess.learn && sess.learn.ratings) {
    known = Object.values(sess.learn.ratings).filter((v) => v === true).length;
    total = (sess.order || []).length;
  } else if (sess.revisit) {
    known = Object.values(sess.revisitResult || {}).filter((v) => v === true).length;
    total = sess.revisit.length;
  } else if (sess.kind === 'passage') {
    const pg = getPassage(sess.passageId);
    known = pg ? pg.lines.length : 0;
    total = known;
  }

  let title;
  let sub;
  if (isDay) {
    title = sess.day >= TOTAL_DAYS ? `Trọn lộ trình ${TOTAL_DAYS} ngày!` : `Xong ngày ${sess.day}!`;
    if (sess.day >= TOTAL_DAYS) {
      sub = `Bạn đã đi hết ${TOTAL_DAYS} ngày — ${SENTENCE_COUNT} câu tiếng Trung rồi. Giờ cứ ôn Sổ tay và trò chuyện với Tiểu Trúc mỗi ngày nhé.`;
    } else {
      const streakNote = stats.streak > 1 ? `Chuỗi ${stats.streak} ngày đang giữ nhịp đẹp lắm. ` : '';
      sub = `Bạn vừa học ${esc(dayTopic(sess.day))}. ${streakNote}Mai gặp lại nhé — hoặc học tiếp ngày ${sess.day + 1} nếu còn hứng.`;
    }
  } else if (sess.kind === 'due') {
    title = 'Gặp lại xong!';
    sub = `Bạn nhớ lại được ${known}/${total} câu đến hạn. Hẹn gặp lại ở lần tới nhé.`;
  } else if (sess.kind === 'passage') {
    const pg = getPassage(sess.passageId);
    title = pg ? `Xong đoạn “${esc(pg.title)}”!` : 'Xong đoạn đọc!';
    sub = `Bạn vừa đọc và nhại ${total} dòng hội thoại. Dòng nào còn líu lưỡi, mở lại đoạn đọc thêm lần nữa nhé — mỗi lần một dễ hơn.`;
  } else {
    title = `${sess.title || 'Ôn nhanh'} — xong!`;
    sub = `Bạn nhớ được ${known}/${total} câu. Câu nào chưa thuộc cứ để Sổ tay nhắc lại nhé.`;
  }

  const nextDay = isDay && sess.day < TOTAL_DAYS ? sess.day + 1 : null;
  const actions = [];
  if (nextDay) actions.push(`<button class="btn lg" type="button" data-act="next">Học tiếp ngày ${nextDay} ${icon('arrowRight', 18)}</button>`);
  if (sess.kind === 'passage') actions.push(`<button class="btn lg" type="button" data-act="reading">${icon('bookOpen', 17)} Đọc đoạn khác</button>`);
  actions.push(`<button class="btn ghost" type="button" data-act="home">Về Hôm nay</button>`);
  if (!isDay && sess.kind !== 'passage') actions.push(`<button class="btn ghost" type="button" data-act="chat">${icon('chat', 17)} Trò chuyện với Tiểu Trúc</button>`);

  body.innerHTML = `<div class="done-wrap">
    ${lotusSvg(stats.streak, { big: true })}
    <h2 class="done-title">${title}</h2>
    <p class="done-sub">${sub}</p>
    <div class="done-stats">
      <div class="done-stat"><b>${known}</b><span>${statLabel}</span></div>
      <div class="done-stat"><b>${sess.minutes}</b><span>phút</span></div>
      <div class="done-stat"><b>${stats.streak}</b><span>chuỗi ngày</span></div>
    </div>
    <div class="done-actions">${actions.join('')}</div>
  </div>`;

  body.querySelector('[data-act="next"]')?.addEventListener('click', () => startDaySession(nextDay, { force: true }));
  body.querySelector('[data-act="reading"]')?.addEventListener('click', () => show('reading'));
  body.querySelector('[data-act="home"]')?.addEventListener('click', () => show('home'));
  body.querySelector('[data-act="chat"]')?.addEventListener('click', () => {
    ui.guruTab = 'chat';
    show('chat');
  });
}

/* ================================ Lotus SVG ================================ */

function lotusSvg(streak, { big = false } = {}) {
  const s = Math.max(0, Math.floor(Number(streak) || 0));
  const bloom = s === 0 ? 0 : s < 3 ? 1 : s < 7 ? 2 : s < 14 ? 3 : 4;
  const petal = (angle, len, cls = 'petal') => {
    const w = len * 0.44;
    const d = `M0 0 C ${(-w).toFixed(1)} ${(-len * 0.3).toFixed(1)}, ${(-w * 0.95).toFixed(1)} ${(-len * 0.78).toFixed(1)}, 0 ${-len} C ${(w * 0.95).toFixed(1)} ${(-len * 0.78).toFixed(1)}, ${w.toFixed(1)} ${(-len * 0.3).toFixed(1)}, 0 0 Z`;
    return `<g transform="translate(100 97) rotate(${angle})"><path class="${cls}" d="${d}"/></g>`;
  };
  let flower;
  if (bloom === 0) {
    flower = `<g transform="translate(100 100)"><path class="bud" d="M0 -36 C 11 -25, 11 -9, 0 0 C -11 -9, -11 -25, 0 -36 Z"/><path class="bud" d="M0 -27 C 5 -20, 5 -10, 0 -3 C -5 -10, -5 -20, 0 -27 Z" style="fill:var(--accent-soft);opacity:.8"/></g>`;
  } else {
    const layers = [];
    if (bloom >= 3) layers.push([-72, 28], [72, 28]);
    layers.push([-50, 36], [50, 36]);
    if (bloom >= 2) layers.push([-26, 42], [26, 42]);
    if (bloom >= 4) layers.push([-13, 44], [13, 44]);
    layers.push([0, 46]);
    flower = layers.map(([a, l]) => petal(a, l)).join('');
  }
  const leaves =
    bloom >= 4
      ? `<ellipse class="leaf" cx="58" cy="147" rx="27" ry="7"/><ellipse class="leaf" cx="144" cy="145" rx="23" ry="6"/><ellipse class="leaf" cx="84" cy="151" rx="16" ry="4.5" style="opacity:.7"/>`
      : `<ellipse class="leaf" cx="62" cy="147" rx="26" ry="7"/><ellipse class="leaf" cx="140" cy="146" rx="21" ry="6"/>`;
  const stem = `<path class="stem" d="${bloom === 0 ? 'M100 150 C 96 132, 104 120, 100 100' : 'M100 150 C 96 132, 104 118, 100 98'}"/>`;
  const water = `<path class="water" d="M28 153 q10 -5 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0"/>`;
  const sparkles =
    bloom >= 4
      ? `<circle cx="38" cy="46" r="3" fill="var(--gold)"/><circle cx="54" cy="28" r="2" fill="var(--gold)"/><circle cx="160" cy="80" r="2.4" fill="var(--gold)"/>`
      : '';
  const ring =
    s > 0
      ? `<g><circle class="ring" cx="164" cy="30" r="19"/><text class="ring-txt" x="164" y="35" text-anchor="middle">${s > 99 ? '99' : s}</text></g>`
      : '';
  const aria = s === 0 ? 'Mầm sen đang chờ — chuỗi 0 ngày' : `Hoa sen ${bloom} cánh — chuỗi ${s} ngày`;
  return `<svg class="plant" viewBox="0 0 200 170" role="img" aria-label="${esc(aria)}">${water}${leaves}${stem}${flower}${sparkles}${ring}</svg>`;
}

/* ================================= Roadmap ================================= */

function dayCardHtml(d) {
  const st = dayStatus(S, d);
  const isCur = !st.done && d === suggestDay(S);
  let mark;
  if (st.done) mark = `<span class="rd-mark ok">${icon('check', 14)}</span>`;
  else if (isCur) mark = `<span class="rd-mark now">${icon('play', 12)}</span>`;
  else if (st.known > 0) mark = `<span class="rd-mark part">${icon('pen', 12)}</span>`;
  else mark = `<span class="rd-mark">${icon('book', 12)}</span>`;
  const pct = st.total ? Math.round((st.known / st.total) * 100) : 0;
  return `<button class="road-day ${st.done ? 'done' : ''} ${isCur ? 'current' : ''}" type="button" data-day="${d}">
    <div class="rd-top"><span class="rd-num">Ngày ${d}</span>${mark}</div>
    <div class="rd-topic">${esc(dayTopic(d))}</div>
    <div class="rd-foot"><div class="bar ok"><i style="width:${pct}%"></i></div><span>${st.known}/${st.total}</span></div>
  </button>`;
}

function renderRoadmap() {
  const root = document.getElementById('screen-roadmap');
  const today = todayStr();
  const stats = computeStats(S, today);
  const filter = ui.roadFilter;
  const days = [];
  for (let d = 1; d <= TOTAL_DAYS; d++) {
    if (filter === 'all' || dayGroups(d).includes(filter)) days.push(d);
  }
  const filters = [
    { id: 'all', label: 'Tất cả', count: TOTAL_DAYS },
    ...GROUPS.map((g) => ({ id: g.id, label: g.label, count: daysInGroup(g.id).length })),
  ];

  root.innerHTML = `
    <div class="page-head">
      <h2 class="page-title">Lộ trình</h2>
      <p class="page-sub">${TOTAL_DAYS} ngày · ${SENTENCE_COUNT} câu thực dụng. Học ngày nào cũng được — không bị khoá.</p>
    </div>
    <div class="card road-overview">
      <div class="top"><b>${stats.known}/${stats.total} câu đã thuộc</b><span>${stats.dayDoneCount}/${TOTAL_DAYS} ngày xong</span></div>
      <div class="bar ok"><i style="width:${stats.total ? Math.round((stats.known / stats.total) * 100) : 0}%"></i></div>
      <div class="meta"><span>${stats.again} câu cần ôn lại</span><span>${stats.dueCount} câu đến hạn hôm nay</span></div>
      <div class="practice-row">
        ${stats.dueCount ? `<button class="btn soft sm" type="button" data-pr="due">${icon('refresh', 15)} Ôn đến hạn (${stats.dueCount})</button>` : ''}
        ${stats.again ? `<button class="btn soft sm" type="button" data-pr="again">${icon('pen', 15)} Ôn câu chưa thuộc (${stats.again})</button>` : ''}
        <button class="btn soft sm" type="button" data-pr="mixed">${icon('shuffle', 15)} Trộn nhanh 12 câu</button>
      </div>
    </div>
    <div class="chip-row road-filter">${filters
      .map(
        (f) =>
          `<button class="chip ${filter === f.id ? 'on' : ''}" type="button" data-filter="${esc(f.id)}">${esc(f.label)} <span class="n">${f.count}</span></button>`
      )
      .join('')}</div>
    ${days.length ? `<div class="road-grid">${days.map(dayCardHtml).join('')}</div>` : `<div class="road-empty">Chưa có ngày nào thuộc chủ đề này.</div>`}
  `;

  root.querySelectorAll('[data-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      ui.roadFilter = b.dataset.filter;
      renderRoadmap();
    })
  );
  root.querySelectorAll('[data-day]').forEach((b) =>
    b.addEventListener('click', () => openDaySheet(Number(b.dataset.day)))
  );
  root.querySelector('[data-pr="due"]')?.addEventListener('click', startDueReview);
  root.querySelector('[data-pr="again"]')?.addEventListener('click', () => {
    const idxs = pickReviewIndices(S, { mode: 'again', count: 12, today });
    if (!idxs.length) {
      toast('Không còn câu nào chưa thuộc — giỏi lắm!');
      return;
    }
    startReviewSession(idxs, 'Ôn câu chưa thuộc');
  });
  root.querySelector('[data-pr="mixed"]')?.addEventListener('click', () => {
    let idxs = pickReviewIndices(S, { mode: 'mixed', count: 12, today });
    if (!idxs.length) idxs = shuffle(SENTENCES.map((c) => c.idx)).slice(0, 12);
    startReviewSession(idxs, 'Trộn nhanh');
  });
}

function openDaySheet(d) {
  const today = todayStr();
  const cards = getDayCards(d);
  const st = dayStatus(S, d);
  const items = cards
    .map((c) => {
      const rec = getCardState(S, c.idx);
      const dotCls = rec.status === 'known' ? 'known' : rec.status === 'again' ? 'again' : '';
      const dueText = rec.status === 'new' ? 'Chưa gặp' : dueLabel(rec.due, today);
      return `<div class="day-item">
        <div class="di-main">
          <div class="di-vi">${esc(c.vi)}</div>
          <div class="di-p">${esc(c.p)}</div>
          <div class="di-k">${esc(c.k)}</div>
          ${c.py ? `<div class="di-py">${esc(c.py)}</div>` : ''}
          <div class="di-meta"><span class="pill plain">${esc(c.g)}</span><span class="day-dot ${dotCls}"></span><span class="fine">${esc(dueText)}</span></div>
        </div>
        <div class="di-side">
          <button class="icon-btn" type="button" data-say-idx="${c.idx}" aria-label="Nghe câu này">${icon('volume', 19)}</button>
          <button class="icon-btn ${rec.saved ? 'on' : ''}" type="button" data-save-idx="${c.idx}" aria-label="${rec.saved ? 'Bỏ khỏi Sổ tay' : 'Cất vào Sổ tay'}">${icon(rec.saved ? 'bookmarkFill' : 'bookmark', 19)}</button>
        </div>
      </div>`;
    })
    .join('');
  const sub = st.done
    ? 'Bạn đã học xong ngày này rồi.'
    : st.known
      ? `${st.known}/${st.total} câu đã thuộc.`
      : 'Ngày mới — cứ học thoải mái nhé.';

  openSheet(`
    <div class="sheet-head">
      <div class="sh-txt">
        <h2>Ngày ${d} · ${cards.length} câu</h2>
        <p>${esc(dayTopic(d))} — ${esc(sub)}</p>
      </div>
      <button class="icon-btn" type="button" data-close-sheet aria-label="Đóng">${icon('x', 22)}</button>
    </div>
    <div class="sheet-body">
      <div class="sheet-day-list">${items}</div>
      <div class="sheet-actions">
        <button class="btn lg block" type="button" id="btn-study-day">${icon('play', 18)} ${st.done ? 'Học lại' : 'Học'} ngày ${d}</button>
      </div>
      <p class="fine" style="text-align:center;margin:10px 0 0">Buổi học gồm: lật thẻ → nghe &amp; chọn nghĩa → nhại theo → chọn câu vào Sổ tay.</p>
    </div>
  `);
  document.querySelector('#overlay-root #btn-study-day')?.addEventListener('click', () => {
    closeSheet();
    startDaySession(d, { force: true });
  });
}

/* ================================ Notebook ================================ */

function notebookEntries() {
  const today = todayStr();
  const items = S.items.filter((it) => it.saved !== false);
  let out = [];
  if (ui.nbFilter === 'saved') {
    for (const it of items) out.push({ kind: 'item', item: it });
    for (const c of SENTENCES) if (getCardState(S, c.idx).saved) out.push({ kind: 'card', card: c });
  } else if (ui.nbFilter === 'due') {
    for (const { card } of dueCards(S, today, 999)) out.push({ kind: 'card', card });
    for (const it of dueItems(S, today)) out.push({ kind: 'item', item: it });
  } else if (ui.nbFilter === 'again') {
    for (const { card } of againCardList(S)) out.push({ kind: 'card', card });
  } else {
    for (const it of items) out.push({ kind: 'item', item: it });
    for (const c of SENTENCES) out.push({ kind: 'card', card: c });
  }
  const q = ui.nbQuery.trim();
  if (q) out = out.filter((e) => (e.kind === 'item' ? matchesQuery(e.item, q) : matchesQuery(e.card, q)));
  return out;
}

function notebookCardHtml(e) {
  const today = todayStr();
  if (e.kind === 'item') {
    const it = e.item;
    const source = it.source === 'situation' ? 'Từ tình huống AI' : it.source === 'passage' ? 'Từ đoạn đọc' : 'Từ Tiểu Trúc';
    return `<div class="nb-card">
      <div class="nb-main">
        <div class="nb-vi">${esc(it.vi)}</div>
        <div class="nb-p">${esc(it.p)}</div>
        ${it.k ? `<div class="nb-k">${esc(it.k)}</div>` : ''}
        ${it.py ? `<div class="nb-py">${esc(it.py)}</div>` : ''}
        ${it.note ? `<div class="nb-note">${esc(it.note)}</div>` : ''}
        <div class="nb-meta">
          <span class="pill saffron">${icon('sparkle', 12)} ${esc(source)}</span>
          <span class="fine">${esc(it.due ? dueLabel(it.due, today) : 'Mới thêm')}</span>
        </div>
      </div>
      <div class="nb-side">
        <button class="icon-btn" type="button" data-say-item="${esc(it.id)}" aria-label="Nghe câu này">${icon('volume', 19)}</button>
        <button class="icon-btn" type="button" data-del-item="${esc(it.id)}" aria-label="Xoá khỏi Sổ tay">${icon('trash', 18)}</button>
      </div>
    </div>`;
  }
  const c = e.card;
  const rec = getCardState(S, c.idx);
  const statusPill =
    rec.status === 'known'
      ? '<span class="pill ok">Đã thuộc</span>'
      : rec.status === 'again'
        ? '<span class="pill rose">Chưa thuộc</span>'
        : '<span class="pill plain">Chưa gặp</span>';
  return `<div class="nb-card">
    <div class="nb-main">
      <div class="nb-vi">${esc(c.vi)}</div>
      <div class="nb-p">${esc(c.p)}</div>
      ${c.k ? `<div class="nb-k">${esc(c.k)}</div>` : ''}
      ${c.py ? `<div class="nb-py">${esc(c.py)}</div>` : ''}
      <div class="nb-meta">
        <span class="pill plain">${esc(c.g)}</span>
        ${statusPill}
        <span class="fine">${rec.status === 'new' ? 'Chưa gặp' : esc(dueLabel(rec.due, today))}</span>
      </div>
    </div>
    <div class="nb-side">
      <button class="icon-btn" type="button" data-say-idx="${c.idx}" aria-label="Nghe câu này">${icon('volume', 19)}</button>
      <button class="icon-btn ${rec.saved ? 'on' : ''}" type="button" data-save-idx="${c.idx}" aria-label="${rec.saved ? 'Bỏ khỏi Sổ tay' : 'Cất vào Sổ tay'}">${icon(rec.saved ? 'bookmarkFill' : 'bookmark', 19)}</button>
    </div>
  </div>`;
}

function notebookEmptyHtml() {
  const q = ui.nbQuery.trim();
  if (q) {
    return `<div class="nb-empty">
      <span class="ic">${icon('search', 30)}</span>
      <b>Không tìm thấy câu nào</b>
      <p>Không có câu nào khớp “${esc(q)}”. Thử từ khoá khác — hoặc tìm không dấu cũng được nhé.</p>
    </div>`;
  }
  if (ui.nbFilter === 'saved') {
    return `<div class="nb-empty">
      <span class="ic">${icon('bookmark', 30)}</span>
      <b>Sổ tay đang trống</b>
      <p>Trong buổi học hằng ngày, chọn câu bạn muốn giữ lại — hoặc lưu cả tình huống Tiểu Trúc viết. Trúc sẽ nhắc bạn gặp lại sau 1, 3, 7 ngày…</p>
      <button class="btn ghost sm" type="button" data-go="roadmap">Mở lộ trình</button>
    </div>`;
  }
  if (ui.nbFilter === 'due') {
    return `<div class="nb-empty">
      <span class="ic">${icon('check', 30)}</span>
      <b>Hôm nay chưa có câu nào đến hạn</b>
      <p>Cứ học tiếp ngày mới — Trúc sẽ nhắc khi câu cần gặp lại.</p>
    </div>`;
  }
  if (ui.nbFilter === 'again') {
    return `<div class="nb-empty">
      <span class="ic">${icon('star', 30)}</span>
      <b>Không còn câu nào chưa thuộc</b>
      <p>Tuyệt vời! Học ngày mới hoặc trò chuyện với Tiểu Trúc nhé.</p>
    </div>`;
  }
  return `<div class="nb-empty">
    <span class="ic">${icon('search', 30)}</span>
    <b>Không có câu nào</b>
    <p>Thử chọn bộ lọc khác nhé.</p>
  </div>`;
}

function renderNotebookList() {
  const listEl = document.querySelector('#screen-notebook #nb-list');
  if (!listEl) return;
  const entries = notebookEntries();
  const countEl = document.querySelector('#screen-notebook #nb-count');
  if (countEl) countEl.textContent = entries.length ? `${entries.length} câu` : '';
  listEl.innerHTML = entries.length ? entries.map(notebookCardHtml).join('') : notebookEmptyHtml();
}

function renderNotebook() {
  const root = document.getElementById('screen-notebook');
  const stats = computeStats(S, todayStr());
  const itemsCount = S.items.filter((it) => it.saved !== false).length;
  const dueCardCount = dueCards(S, todayStr(), 999).length;
  const dueItemCount = dueItems(S, todayStr()).length;
  const savedCardCount = SENTENCES.filter((c) => getCardState(S, c.idx).saved).length;
  const chips = [
    { id: 'saved', label: 'Đã lưu', count: savedCardCount + itemsCount },
    { id: 'due', label: 'Đến hạn', count: dueCardCount + dueItemCount },
    { id: 'again', label: 'Chưa thuộc', count: stats.again },
    { id: 'all', label: 'Tất cả', count: SENTENCE_COUNT + itemsCount },
  ];

  root.innerHTML = `
    <div class="page-head">
      <h2 class="page-title">Sổ tay</h2>
      <p class="page-sub">Câu bạn giữ lại, câu sắp đến hạn và cả câu Tiểu Trúc gợi ý thêm — tất cả trong một chỗ.</p>
    </div>
    <div class="nb-search">
      ${icon('search', 18)}
      <input class="input" id="nb-q" type="search" placeholder="Tìm theo nghĩa, phiên âm, chữ Hán…" value="${esc(ui.nbQuery)}" autocomplete="off" enterkeyhint="search" aria-label="Tìm trong Sổ tay">
    </div>
    <div class="chip-row">${chips
      .map((c) => `<button class="chip ${ui.nbFilter === c.id ? 'on' : ''}" type="button" data-nb="${c.id}">${esc(c.label)} <span class="n">${c.count}</span></button>`)
      .join('')}</div>
    ${stats.dueCount > 0 ? `<div class="cue">
      <div class="cue-ic">${icon('clock', 19)}</div>
      <div class="cue-txt"><b>${stats.dueCount} câu đến hạn hôm nay</b><span>Ôn đúng lúc — nhớ lâu hơn hẳn.</span></div>
      <button class="btn sm" type="button" id="nb-due-go">Ôn ngay</button>
    </div>` : ''}
    <div class="nb-top"><span class="nb-count" id="nb-count"></span></div>
    <div class="nb-list" id="nb-list"></div>
  `;

  root.querySelectorAll('[data-nb]').forEach((b) =>
    b.addEventListener('click', () => {
      ui.nbFilter = b.dataset.nb;
      renderNotebook();
    })
  );
  const q = root.querySelector('#nb-q');
  q?.addEventListener('input', () => {
    ui.nbQuery = q.value;
    renderNotebookList();
  });
  root.querySelector('#nb-due-go')?.addEventListener('click', startDueReview);
  renderNotebookList();
}

/* ============================ Gia sư (AI) ============================ */

function nudgeHtml(title, text) {
  return `<div class="ai-nudge">
    <b>${icon('lock', 16)} ${esc(title)}</b>
    <span>${esc(text)}</span>
    <button class="btn sm" type="button" data-open-ai>${icon('key', 15)} Thêm khoá Gemini</button>
  </div>`;
}

function renderGiaSu() {
  const root = document.getElementById('screen-chat');
  const ai = hasAI();
  root.innerHTML = `
    <div class="page-head">
      <h2 class="page-title">Gia sư Tiểu Trúc</h2>
      <p class="page-sub">${
        ai
          ? 'Hỏi nghĩa, tập nói hay nhờ Tiểu Trúc viết hẳn một tình huống cho việc bạn cần hôm nay.'
          : 'Trò chuyện và tạo tình huống riêng với Tiểu Trúc — cần một khoá Gemini miễn phí (dán trong Cài đặt).'
      }</p>
    </div>
    <div class="guru-tabs">
      <button class="chip ${ui.guruTab === 'chat' ? 'on' : ''}" type="button" data-guru="chat">${icon('chat', 15)} Trò chuyện</button>
      <button class="chip ${ui.guruTab === 'situations' ? 'on' : ''}" type="button" data-guru="situations">${icon('sparkle', 15)} Tình huống AI</button>
    </div>
    <div id="guru-body"></div>
  `;
  root.querySelectorAll('[data-guru]').forEach((b) =>
    b.addEventListener('click', () => {
      stopVoice();
      ui.guruTab = b.dataset.guru;
      renderGiaSu();
    })
  );
  const body = root.querySelector('#guru-body');
  if (ui.guruTab === 'situations') renderSituationsTab(body);
  else renderChatTab(body);
}

/* ---- Chat with Tiểu Trúc ---- */

function syncComposer() {
  const input = document.querySelector('#screen-chat #chat-input');
  const send = document.querySelector('#screen-chat #chat-send');
  if (!send || !input) return;
  send.disabled = chat.busy || !hasAI() || !input.value.trim();
}

function scrollChat() {
  if (currentScreen !== 'chat' || ui.guruTab !== 'chat') return;
  setTimeout(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
  }, 70);
}

function renderChatMessages() {
  const box = document.querySelector('#screen-chat #messages');
  if (!box) return;
  const ai = hasAI();
  const parts = [];
  if (!S.chats.length) {
    const name = S.profile.name || 'bạn';
    parts.push(`<div class="chat-empty">
      <span class="ce-ic">${icon('chat', 26)}</span>
      <b>Chào ${esc(name)} — mình là Tiểu Trúc.</b>
      <p>Thử chào mình một câu bằng tiếng Trung, phiên âm bồi hay tiếng Việt đều được. Mình trả lời kèm 4 dòng: chữ Hán, pinyin, phiên âm bồi và nghĩa.</p>
      ${ai ? `<div class="starter-row">${CHAT_STARTERS.map((t) => `<button class="starter-chip" type="button" data-starter="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
    </div>`);
  } else {
    for (const m of S.chats) {
      if (m.role === 'user') parts.push(`<div class="msg user">${esc(m.text)}</div>`);
      else parts.push(`<div class="msg ai">${esc(m.text)}</div>`);
    }
  }
  if (chat.busy) {
    parts.push(`<div class="typing" aria-label="Tiểu Trúc đang viết"><i></i><i></i><i></i><span>Tiểu Trúc đang soạn…</span></div>`);
  }
  if (chat.error) {
    parts.push(`<div class="msg-err"><span>${esc(chat.error)}</span><button class="btn sm ghost" type="button" id="chat-retry">${icon('refresh', 14)} Thử lại</button></div>`);
  }
  box.innerHTML = parts.join('');
  box.querySelector('#chat-retry')?.addEventListener('click', retryChat);
  box.querySelectorAll('[data-starter]').forEach((b) =>
    b.addEventListener('click', () => {
      sendChat(b.dataset.starter);
    })
  );
  const input = document.querySelector('#screen-chat #chat-input');
  if (input) input.disabled = !ai;
  syncComposer();
}

async function requestChatReply() {
  chat.error = '';
  chat.busy = true;
  renderChatMessages();
  syncComposer();
  scrollChat();
  const ctrl = new AbortController();
  chat.controller = ctrl;
  try {
    const reply = await chatReply({
      key: S.settings.aiKey,
      model: S.settings.aiModel,
      level: S.profile.level,
      scene: sceneById(S.chatScene),
      history: chat.lastHistory || [],
      message: chat.lastMessage,
      signal: ctrl.signal,
    });
    pushChat(S, { role: 'ai', text: reply });
    chat.busy = false;
    chat.controller = null;
    persist();
    renderChatMessages();
    scrollChat();
  } catch (e) {
    chat.busy = false;
    chat.controller = null;
    if (e?.code !== 'aborted') chat.error = e?.userMessage || 'Gia sư chưa trả lời được. Thử lại nhé.';
    renderChatMessages();
    scrollChat();
  }
}

async function sendChat(raw) {
  const text = String(raw || '').trim();
  if (!text || chat.busy) return;
  if (!hasAI()) {
    openSettings('ai');
    return;
  }
  const input = document.querySelector('#screen-chat #chat-input');
  if (input) {
    input.value = '';
    autoGrow(input);
  }
  chat.lastHistory = chatHistoryForAI(S.chats, 12);
  chat.lastMessage = text;
  chat.error = '';
  pushChat(S, { role: 'user', text });
  persist();
  await requestChatReply();
}

function retryChat() {
  if (chat.busy || !chat.lastMessage) return;
  requestChatReply();
}

function renderChatTab(body) {
  const ai = hasAI();
  const scene = sceneById(S.chatScene);
  const scenesHtml = SCENES.map(
    (sc) => `<button class="chip ${sc.id === scene.id ? 'on' : ''}" type="button" data-scene="${sc.id}">${esc(sc.label)}</button>`
  ).join('');
  body.innerHTML = `
    ${ai ? '' : nudgeHtml('Trò chuyện với Tiểu Trúc cần khoá Gemini', 'Dán khoá miễn phí một lần là dùng được mãi. Không có khoá, bạn vẫn học đủ 300 câu với giọng dự phòng.')}
    <div class="chip-row" id="chat-scenes">${scenesHtml}</div>
    <p class="chat-scene-hint">${esc(scene.hint)}</p>
    <div class="messages" id="messages"></div>
    <div class="composer" id="composer">
      ${recognitionSupported() ? `<button class="icon-btn" type="button" id="chat-mic" aria-label="Nói bằng giọng nói">${icon('mic', 20)}</button>` : ''}
      <textarea id="chat-input" rows="1" placeholder="${ai ? 'Nhắn cho Tiểu Trúc…' : 'Thêm khoá Gemini để trò chuyện…'}" ${ai ? '' : 'disabled'} enterkeyhint="send" aria-label="Tin nhắn cho Tiểu Trúc"></textarea>
      <button class="icon-btn send-btn" type="button" id="chat-send" aria-label="Gửi" ${ai ? '' : 'disabled'}>${icon('send', 19)}</button>
    </div>
  `;

  body.querySelectorAll('[data-scene]').forEach((b) =>
    b.addEventListener('click', () => {
      S.chatScene = b.dataset.scene;
      persist();
      renderChatTab(body);
      scrollChat();
    })
  );
  const input = body.querySelector('#chat-input');
  const send = body.querySelector('#chat-send');
  input?.addEventListener('input', () => {
    autoGrow(input);
    syncComposer();
  });
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendChat(input.value);
    }
  });
  send?.addEventListener('click', () => sendChat(input.value));

  const mic = body.querySelector('#chat-mic');
  if (mic) {
    mic.addEventListener('click', async () => {
      if (!hasAI() || mic.classList.contains('rec')) return;
      stopVoice();
      mic.classList.add('rec');
      const res = await recognizeOnce({ timeoutMs: 9000 });
      mic.classList.remove('rec');
      if (!mic.isConnected || !input) return;
      if (res.ok && res.transcript) {
        input.value = (input.value.trim() ? input.value.trim() + ' ' : '') + res.transcript;
        autoGrow(input);
        syncComposer();
        input.focus();
      } else if (!res.ok) {
        toast(recognizeErrorMessage(res.error));
      }
    });
  }
  renderChatMessages();
}

/* ---- AI situations ---- */

function sceneLabel(sid) {
  return SITUATIONS.find((x) => x.id === sid)?.label || 'Tình huống';
}

function sitListHtml() {
  if (!S.situations.length) {
    return `<div class="card nb-empty" style="padding:26px 16px">
      <span class="ic">${icon('sparkle', 28)}</span>
      <b>Chưa có tình huống nào</b>
      <p>Chọn chủ đề ở trên rồi bấm “Tạo tình huống mới” — Tiểu Trúc sẽ viết một đoạn hội thoại ngắn, kèm phiên âm bồi và 3 câu chính để dùng ngay.</p>
    </div>`;
  }
  return `<div class="sit-list">${S.situations
    .map(
      (s) => `<button class="sit-item" type="button" data-id="${esc(s.id)}">
        <div class="si-main"><b>${esc(s.title)}</b><span>${esc(s.titleVi || sceneLabel(s.scene))} · ${s.lines.length} dòng</span></div>
        <div class="si-side">${icon('chevronRight', 20)}</div>
      </button>`
    )
    .join('')}</div>`;
}

function renderSituationsTab(body) {
  const ai = hasAI();
  const scene = situationById(ui.situationScene);
  body.innerHTML = `
    ${ai ? '' : nudgeHtml('Tạo tình huống riêng cần khoá Gemini', 'Tiểu Trúc sẽ viết đoạn hội thoại ngắn cho đúng việc bạn cần nói — kèm phiên âm bồi, nghĩa và 3 câu chính.')}
    <div class="chip-row" id="sit-pick">${SITUATIONS.map(
      (s) => `<button class="chip ${s.id === scene.id ? 'on' : ''}" type="button" data-sit="${s.id}">${esc(s.label)}</button>`
    ).join('')}</div>
    <div class="card sit-gen-card">
      <p class="eyebrow">TÌNH HUỐNG AI</p>
      <h3 style="margin:6px 0 4px;font-size:1.15rem">${esc(scene.label)}</h3>
      <p class="chat-scene-hint" style="margin:0 0 12px">${esc(scene.hint)}</p>
      <button class="btn block" type="button" id="sit-gen" ${ai && !sit.busy ? '' : 'disabled'}>${sit.busy ? 'Tiểu Trúc đang viết…' : `${icon('sparkle', 17)} Tạo tình huống mới`}</button>
      ${sit.busy ? `<div class="sit-busy"><span class="dots-load"><i></i><i></i><i></i></span> Tiểu Trúc đang soạn hội thoại — khoảng 10–20 giây…</div>` : ''}
      ${sit.error ? `<div class="msg-err" style="margin-top:10px"><span>${esc(sit.error)}</span><button class="btn sm ghost" type="button" id="sit-retry">${icon('refresh', 14)} Thử lại</button></div>` : ''}
    </div>
    <div class="section-head" style="margin-top:18px"><h3>Tình huống đã tạo</h3><span class="fine">${S.situations.length}/20</span></div>
    <div id="sit-list">${sitListHtml()}</div>
  `;
  body.querySelectorAll('[data-sit]').forEach((b) =>
    b.addEventListener('click', () => {
      ui.situationScene = b.dataset.sit;
      sit.error = '';
      renderSituationsTab(body);
    })
  );
  body.querySelector('#sit-gen')?.addEventListener('click', generateSituationNow);
  body.querySelector('#sit-retry')?.addEventListener('click', generateSituationNow);
  body.querySelectorAll('.sit-item').forEach((el) =>
    el.addEventListener('click', () => openSituationSheet(el.dataset.id))
  );
}

async function generateSituationNow() {
  if (sit.busy) return;
  if (!hasAI()) {
    openSettings('ai');
    return;
  }
  const scene = situationById(ui.situationScene);
  sit.busy = true;
  sit.error = '';
  renderGiaSu();
  try {
    const draft = await generateSituation({
      key: S.settings.aiKey,
      model: S.settings.aiModel,
      level: S.profile.level,
      scene,
      avoidTitles: S.situations.map((s) => s.title).slice(0, 8),
    });
    const saved = addSituation(S, draft);
    sit.busy = false;
    persist();
    renderGiaSu();
    if (saved) openSituationSheet(saved.id, { fresh: true });
  } catch (e) {
    sit.busy = false;
    sit.error = e?.userMessage || 'Chưa tạo được tình huống. Thử lại nhé.';
    renderGiaSu();
  }
}

function openSituationSheet(id, { fresh = false } = {}) {
  const s = S.situations.find((x) => x.id === id);
  if (!s) return;
  const linesHtml = (s.lines || [])
    .map(
      (l) => `<div class="sit-line">
        <div class="sl-main">
          <span class="sl-spk">${esc(l.speaker || 'Mình')}</span>
          <div class="sl-k">${esc(l.k)}</div>
          ${l.py ? `<div class="sl-py">${esc(l.py)}</div>` : ''}
          <div class="sl-p">${esc(l.p)}</div>
          <div class="sl-vi">${esc(l.vi)}</div>
        </div>
        <button class="icon-btn" type="button" data-say="${esc(hasHanzi(l.k) ? l.k : l.p)}" aria-label="Nghe câu này">${icon('volume', 19)}</button>
      </div>`
    )
    .join('');
  const phrasesHtml = (s.phrases || []).length
    ? `<h3 class="sit-sec-title">Câu chính nên nhớ</h3>${s.phrases
        .map(
          (ph) => `<div class="sit-phrase">
            <div class="sp-main">
              <div class="sp-k">${esc(ph.k)}</div>
              ${ph.py ? `<div class="sp-py">${esc(ph.py)}</div>` : ''}
              <div class="sp-p">${esc(ph.p)}</div>
              <div class="sp-vi">${esc(ph.vi)}</div>
              ${ph.note ? `<div class="sp-note">${esc(ph.note)}</div>` : ''}
            </div>
            <button class="icon-btn" type="button" data-say="${esc(hasHanzi(ph.k) ? ph.k : ph.p)}" aria-label="Nghe câu này">${icon('volume', 19)}</button>
          </div>`
        )
        .join('')}`
    : '';

  openSheet(`
    <div class="sheet-head">
      <div class="sh-txt">
        <h2>${esc(s.title)}</h2>
        <p>${esc(s.titleVi || sceneLabel(s.scene))} · ${fresh ? 'Vừa tạo xong cho bạn' : esc(s.createdAt || '')}</p>
      </div>
      <button class="icon-btn" type="button" data-close-sheet aria-label="Đóng">${icon('x', 22)}</button>
    </div>
    <div class="sheet-body">
      <div class="sit-lines">${linesHtml}</div>
      ${phrasesHtml}
      <div class="sheet-actions">
        <button class="btn lg block" type="button" id="sit-save-nb">${icon('bookmark', 18)} Lưu cả tình huống vào Sổ tay</button>
        <button class="btn ghost danger" type="button" id="sit-del">${icon('trash', 17)} Xoá tình huống</button>
      </div>
    </div>
  `);

  document.querySelector('#overlay-root #sit-save-nb')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const added = saveSituationToNotebook(S, s, todayStr());
    persist();
    btn.disabled = true;
    btn.innerHTML = `${icon('check', 18)} ${added > 0 ? `Đã lưu ${added} câu vào Sổ tay` : 'Các câu này đã có trong Sổ tay'}`;
    toast(added > 0 ? `Đã thêm ${added} câu vào Sổ tay.` : 'Các câu này đã có trong Sổ tay rồi.');
  });
  document.querySelector('#overlay-root #sit-del')?.addEventListener('click', () => {
    removeSituation(S, s.id);
    persist();
    closeSheet();
    toast('Đã xoá tình huống.');
    if (currentScreen === 'chat') renderGiaSu();
  });
}

/* =============================== Explain sheet =============================== */

function loadExplainCache() {
  try {
    const raw = localStorage.getItem(EXPLAIN_KEY);
    explainCache = raw ? JSON.parse(raw) || {} : {};
  } catch {
    explainCache = {};
  }
}

function saveExplainCache() {
  try {
    const keys = Object.keys(explainCache);
    if (keys.length > 80) {
      for (const k of keys.slice(0, keys.length - 80)) delete explainCache[k];
    }
    localStorage.setItem(EXPLAIN_KEY, JSON.stringify(explainCache));
  } catch {
    /* ignore */
  }
}

function explainCacheKey(card) {
  return `${card.idx}|${String(card.k || '').slice(0, 24)}`;
}

function openExplainSheet(card) {
  if (!card) return;
  if (!hasAI()) {
    toast('Thêm khoá Gemini miễn phí để hỏi Tiểu Trúc về từng câu nhé.');
    openSettings('ai');
    return;
  }
  openSheet(`
    <div class="sheet-head">
      <div class="sh-txt"><h2>Hỏi Tiểu Trúc về câu này</h2><p>Trúc giải thích ngắn gọn, dễ nhớ.</p></div>
      <button class="icon-btn" type="button" data-close-sheet aria-label="Đóng">${icon('x', 22)}</button>
    </div>
    <div class="sheet-body" id="explain-body"></div>
  `);
  const seq = ++explainSeq;
  const body = document.querySelector('#overlay-root #explain-body');
  if (!body) return;
  const top = `<div class="gloss-top"><p class="gloss-k">${esc(card.k)}</p>${card.py ? `<p class="gloss-py">${esc(card.py)}</p>` : ''}<p class="gloss-p">${esc(card.p)}</p><p class="gloss-vi">${esc(card.vi)}</p></div>`;
  const render = (data, loading, err) => {
    if (seq !== explainSeq) return;
    if (loading) {
      body.innerHTML = top + `<div class="gloss-loading"><span class="dots-load"><i></i><i></i><i></i></span><span>Tiểu Trúc đang xem câu này…</span></div>`;
      return;
    }
    if (err) {
      body.innerHTML = top + `<div class="msg-err"><span>${esc(err)}</span><button class="btn sm ghost" type="button" id="explain-retry">${icon('refresh', 14)} Thử lại</button></div>`;
      body.querySelector('#explain-retry')?.addEventListener('click', () => openExplainSheet(card));
      return;
    }
    const sim = (data.similar || []).length
      ? `<div class="gloss-sec"><h4>Câu tương tự</h4><div class="gloss-sim">${data.similar
          .map(
            (x) => `<div class="gs">
              <div class="gs-main"><div class="gs-k">${esc(x.k)}</div>${x.py ? `<div class="gs-py">${esc(x.py)}</div>` : ''}<div class="gs-p">${esc(x.p)}</div><div class="gs-vi">${esc(x.vi)}</div></div>
              <button class="icon-btn" type="button" data-say="${esc(hasHanzi(x.k) ? x.k : x.p)}" aria-label="Nghe câu này">${icon('volume', 18)}</button>
            </div>`
          )
          .join('')}</div></div>`
      : '';
    body.innerHTML =
      top +
      (data.literal ? `<div class="gloss-sec"><h4>Nghĩa từng phần</h4><p>${esc(data.literal)}</p></div>` : '') +
      (data.note ? `<div class="gloss-sec"><h4>Dùng khi nào</h4><p>${esc(data.note)}</p></div>` : '') +
      sim +
      (data.tip ? `<div class="gloss-sec"><h4>Mẹo nhớ</h4><p>${esc(data.tip)}</p></div>` : '');
  };
  const cacheKey = explainCacheKey(card);
  const cached = explainCache[cacheKey];
  if (cached) {
    render(cached, false, null);
    return;
  }
  render(null, true, null);
  explainCard({ key: S.settings.aiKey, model: S.settings.aiModel, card })
    .then((data) => {
      explainCache[cacheKey] = data;
      saveExplainCache();
      render(data, false, null);
    })
    .catch((e) => {
      if (e?.code === 'aborted') return;
      render(null, false, e?.userMessage || 'Tiểu Trúc chưa giải thích được câu này. Thử lại nhé.');
    });
}

/* ================================== Journey ================================== */

function gardenCaption(streak) {
  if (streak <= 0) return { title: 'Mầm sen đang chờ bạn.', sub: 'Học hôm nay một buổi ngắn để mầm sen bắt đầu vươn lên nhé.' };
  if (streak < 3) return { title: 'Mầm sen vừa nhú.', sub: 'Vài ngày đầu cứ đều tay là mầm sẽ lớn nhanh.' };
  if (streak < 7) return { title: 'Sen đã ra lá.', sub: 'Một tuần đều đặn nữa là hoa sen bắt đầu hé.' };
  if (streak < 14) return { title: 'Sen nở nụ đầu tiên.', sub: 'Bạn đang giữ nhịp rất đẹp — đừng để chuỗi đứt nhé.' };
  if (streak < 30) return { title: 'Sen nở rực rỡ.', sub: 'Nửa tháng đều đặn — tiếng Trung bắt đầu thành phản xạ.' };
  return { title: 'Vườn sen nở hoa.', sub: 'Cả tháng không nghỉ — giỏi lắm!' };
}

function renderJourney() {
  const root = document.getElementById('screen-journey');
  const today = todayStr();
  const stats = computeStats(S, today);
  const cap = gardenCaption(stats.streak);
  const topics = computeTopicStats(S);
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(today, -i);
    days.push({
      d,
      done: S.progress.doneDates.includes(d),
      isToday: d === today,
      label: d === today ? 'Nay' : String(Number(d.slice(8, 10))),
    });
  }
  const quote = quoteForDate(today);

  root.innerHTML = `
    <div class="page-head">
      <h2 class="page-title">Hành trình</h2>
      <p class="page-sub">Nhìn lại chặng đường — chậm mà đều là nhanh nhất.</p>
    </div>
    <div class="card garden-card">
      ${lotusSvg(stats.streak, { big: true })}
      <p class="garden-cap">${esc(cap.title)}</p>
      <p class="garden-sub">${esc(cap.sub)}</p>
    </div>
    <div class="stat-grid">
      <div class="stat-card">
        <span class="sc-top">${icon('flame', 15)} Chuỗi hiện tại</span>
        <b>${stats.streak} ngày</b>
        <small>${stats.doneToday ? 'Hôm nay đã giữ nhịp' : 'Học hôm nay để giữ nhịp'}</small>
      </div>
      <div class="stat-card">
        <span class="sc-top">${icon('star', 15)} Kỷ lục</span>
        <b>${stats.best} ngày</b>
        <small>Chuỗi dài nhất của bạn</small>
      </div>
      <div class="stat-card">
        <span class="sc-top">${icon('book', 15)} Câu đã thuộc</span>
        <b>${stats.known}/${stats.total}</b>
        <small>${stats.again} câu cần ôn lại</small>
      </div>
      <div class="stat-card">
        <span class="sc-top">${icon('clock', 15)} Thời gian học</span>
        <b>${stats.minutes} phút</b>
        <small>${stats.days} ngày đã học · ${S.progress.sessions || 0} buổi</small>
      </div>
    </div>
    <div class="card days-card">
      <h3>14 ngày qua</h3>
      <div class="days-row">
        ${days
          .map(
            (x) => `<div class="day-cell">
              <span class="day-bub ${x.done ? 'done' : ''} ${x.isToday ? 'today' : ''}">${x.done ? icon('check', 13) : '<span class="dot"></span>'}</span>
              <span>${esc(x.label)}</span>
            </div>`
          )
          .join('')}
      </div>
    </div>
    <div class="card topic-card">
      <h3>Theo chủ đề</h3>
      ${topics
        .map(
          (t) => `<div class="tp-row">
            <span class="tp-label">${esc(t.label)}</span>
            <div class="bar ${t.pct >= 100 ? 'ok' : t.pct > 0 ? 'saffron' : ''}"><i style="width:${t.pct}%"></i></div>
            <span class="tp-n">${t.known}/${t.count}</span>
          </div>`
        )
        .join('')}
    </div>
    <div class="card quote-card"><span>Lời nhắn hôm nay</span>“${esc(quote)}”</div>
  `;
}

/* ================================== Settings ================================== */

function setupLocalVoiceBox(root) {
  const box = root.querySelector('#set-localtts');
  if (!box) return;
  const status = { phase: 'idle', pct: 0, got: 0, error: '', stored: false };
  let armed = false;
  let armTimer = null;
  let previewBusy = false;
  let previewPlaying = false;

  const onProgress = (pr) => {
    if (pr.phase === 'download') {
      const total = Number(pr.total) || 0;
      const loaded = Number(pr.loaded) || 0;
      status.phase = 'downloading';
      status.pct = total ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
      status.got = Math.min(LOCAL_VOICE_MB, Math.round(loaded / 1048576));
      render();
    } else if (pr.phase === 'load' || pr.phase === 'synth') {
      if (status.phase === 'downloading') {
        status.phase = 'loading';
        status.pct = 100;
        render();
      }
    }
  };

  const startDownload = async () => {
    if (status.phase === 'downloading' || status.phase === 'loading') return;
    status.phase = 'downloading';
    status.pct = 0;
    status.got = 0;
    status.error = '';
    render();
    try {
      const res = await piperSynth(LOCAL_VOICE_ID, LOCAL_VOICE_SAMPLE, { onProgress });
      const blob = new Blob([res.wav], { type: 'audio/wav' });
      await saveTtsBlob(localVoiceCacheKey(LOCAL_VOICE_SAMPLE), blob);
      status.stored = true;
      status.phase = 'idle';
      render();
      toast(`Đã tải xong giọng tiếng Trung offline (~${LOCAL_VOICE_MB} MB) — dùng được cả khi không có mạng nhé.`);
    } catch (e) {
      status.phase = 'error';
      status.error = e?.message || 'kiểm tra mạng rồi thử lại';
      render();
    }
  };

  const togglePreview = async () => {
    if (previewPlaying) {
      stopVoice();
      return;
    }
    if (previewBusy) return;
    previewBusy = true;
    render();
    try {
      stopVoice();
      const seq = ttsSeq;
      const res = await piperSynth(LOCAL_VOICE_ID, LOCAL_VOICE_SAMPLE);
      if (seq !== ttsSeq) return;
      const url = URL.createObjectURL(new Blob([res.wav], { type: 'audio/wav' }));
      previewPlaying = true;
      previewBusy = false;
      render();
      try {
        await playAudioUrl(url, seq, localPlaybackRate(1));
      } finally {
        previewPlaying = false;
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } catch (e) {
      if (e?.message !== 'Đã dừng.') toast(e?.message || 'Chưa nghe thử được giọng offline.');
    } finally {
      previewBusy = false;
      previewPlaying = false;
      render();
    }
  };

  function render() {
    if (!box.isConnected) return;
    if (!piperSupported()) {
      box.innerHTML = `<p class="hint" style="margin:0">Trình duyệt này không chạy được giọng offline.</p>`;
      return;
    }
    if (status.phase === 'downloading' || status.phase === 'loading') {
      const loading = status.phase === 'loading';
      const pct = loading ? 100 : status.pct;
      const text = loading
        ? 'Đang nạp giọng offline vào trình duyệt…'
        : `Đang tải giọng offline… ${pct}% (${status.got}/${LOCAL_VOICE_MB} MB)`;
      box.innerHTML = `<div class="bar ok"><i style="width:${pct}%"></i></div>
        <p class="hint" style="margin:6px 0 0">${esc(text)} — cứ để yên tab này nhé, tải xong Trúc báo ngay.</p>`;
      return;
    }
    if (status.phase === 'error') {
      box.innerHTML = `<p class="hint" style="margin:0 0 8px">Chưa tải được giọng offline: ${esc(status.error || 'kiểm tra mạng rồi thử lại')}</p>
        <div class="set-row"><button class="btn sm soft" type="button" data-local-retry>${icon('refresh', 15)} Thử lại</button></div>`;
      box.querySelector('[data-local-retry]')?.addEventListener('click', startDownload);
      return;
    }
    if (!status.stored) {
      box.innerHTML = `<div class="set-row"><button class="btn sm soft" type="button" data-local-get>${icon('download', 15)} Tải giọng offline (~${LOCAL_VOICE_MB} MB)</button></div>
        <p class="hint" style="margin:6px 0 0">Giọng nữ tiếng Trung phổ thông (Huayan), đọc tự nhiên, <b>miễn phí và không giới hạn lượt</b> — dùng cho Đọc nhại để tiết kiệm lượt Gemini, và tự chuyển sang khi giọng Gemini hết lượt hoặc chưa có khoá. Tải một lần, sau đó đọc được cả khi không có mạng; không cần khoá Gemini.</p>`;
      box.querySelector('[data-local-get]')?.addEventListener('click', startDownload);
      return;
    }
    const pLabel = previewPlaying
      ? `${icon('volume', 15)} Dừng đọc`
      : previewBusy
        ? `${icon('refresh', 15)} Đang tạo giọng…`
        : `${icon('volume', 15)} Nghe thử`;
    const passageOn = S.settings.passageOffline !== false;
    const passageRow = hasAI()
      ? `<div class="chip-row" style="margin-bottom:8px"><button class="chip ${passageOn ? 'on' : ''}" type="button" data-passage-offline>${passageOn ? 'Đang bật' : 'Đang tắt'}: Đọc nhại dùng giọng offline</button></div>
        <p class="hint" style="margin:0 0 8px">${
          passageOn
            ? 'Đọc nhại (Nghe cả đoạn, Nghe chậm, từng dòng, Nhại theo) dùng giọng offline — miễn phí, không tốn lượt Gemini.'
            : 'Đọc nhại đang dùng giọng Gemini (tốn lượt); giọng offline chỉ dùng khi Gemini hết lượt hoặc chưa có khoá.'
        }</p>`
      : '';
    box.innerHTML = `${passageRow}<div class="set-row">
        <button class="btn sm soft" type="button" data-local-preview ${previewBusy ? 'disabled' : ''}>${pLabel}</button>
        <button class="btn sm ghost" type="button" data-local-remove>${icon('trash', 15)} Xoá giọng offline</button>
      </div>
      <p class="hint" style="margin:6px 0 0">${
        hasAI()
          ? 'Đã sẵn sàng — đọc được cả khi không có mạng. Câu lẻ dùng giọng Gemini khi còn lượt, hết lượt tự chuyển sang giọng offline.'
          : 'Đã sẵn sàng — đọc được cả khi không có mạng và không cần khoá Gemini.'
      } Một giọng nữ duy nhất; đoạn đọc nhại offline dùng chung giọng này.</p>`;
    box.querySelector('[data-passage-offline]')?.addEventListener('click', () => {
      S.settings.passageOffline = !(S.settings.passageOffline !== false);
      persist();
      render();
    });
    const pbtn = box.querySelector('[data-local-preview]');
    if (previewBusy) pbtn?.querySelector('svg')?.classList.add('spin');
    pbtn?.addEventListener('click', () => togglePreview());
    box.querySelector('[data-local-remove]')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      if (!armed) {
        armed = true;
        btn.innerHTML = `${icon('trash', 15)} Chắc chắn xoá? Bấm lần nữa`;
        clearTimeout(armTimer);
        armTimer = setTimeout(() => {
          armed = false;
          if (btn.isConnected) btn.innerHTML = `${icon('trash', 15)} Xoá giọng offline`;
        }, 4000);
        return;
      }
      clearTimeout(armTimer);
      armed = false;
      status.stored = false;
      stopVoice();
      await removeLocalVoice();
      render();
      toast('Đã xoá giọng offline khỏi máy.');
    });
  }

  render();
  localBoxUnsub = () => {
    clearTimeout(armTimer);
  };
  piperStored(LOCAL_VOICE_ID)
    .then((stored) => {
      if (stored && !status.stored) {
        status.stored = true;
        render();
      }
    })
    .catch(() => {});
}

function ttsVoiceOptionLabel(id, quota) {
  return `${voiceLabel(id)} · ${quota.available ? 'còn lượt' : 'hết lượt hôm nay'}`;
}

function openSettings(section = '') {
  stopVoice();
  const ai = hasAI();
  const quota = ttsQuotaSummary();
  const chineseVoices = getChineseVoices();
  const voice = normalizeVoice(S.settings.ttsVoice || DEFAULT_TTS_VOICE);
  const voicesHtml = VOICE_GROUPS.map((g) => {
    const opts = voicesByGender(g.id)
      .map((v) => `<option value="${v.id}" ${v.id === voice ? 'selected' : ''}>${esc(ai ? ttsVoiceOptionLabel(v.id, quota) : voiceLabel(v.id))}</option>`)
      .join('');
    return `<optgroup label="${esc(g.label)}">${opts}</optgroup>`;
  }).join('');
  const sysVoiceHtml = chineseVoices.length
    ? `<select class="input" id="set-voiceURI"><option value="">Tự chọn giọng tốt nhất</option>${chineseVoices
        .map((v) => `<option value="${esc(v.voiceURI)}" ${S.settings.voiceURI === v.voiceURI ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`)
        .join('')}</select>`
    : `<p class="hint" style="margin:0">Máy này chưa có giọng tiếng Trung trong hệ thống — khi không dùng giọng Gemini, Trúc sẽ phát giọng Google Dịch (cần mạng).</p>`;

  openSheet(`
    <div class="sheet-head">
      <div class="sh-txt"><h2>Cài đặt</h2><p>Mọi thứ được lưu ngay trên máy bạn.</p></div>
      <button class="icon-btn" type="button" data-close-sheet aria-label="Đóng">${icon('x', 22)}</button>
    </div>
    <div class="sheet-body">
      <div class="set-sec" id="set-ai">
        <p class="set-title">Gia sư AI &amp; giọng đọc</p>
        <div class="set-card">
          <div class="field">
            <label for="set-aikey">Khoá Gemini (miễn phí)</label>
            <div class="input-row">
              <input class="input" id="set-aikey" type="password" autocomplete="off" spellcheck="false" placeholder="AIza…" value="${esc(S.settings.aiKey)}">
              <button class="btn sm soft" type="button" id="set-key-toggle" aria-label="Hiện hoặc ẩn khoá">${icon('eye', 17)}</button>
            </div>
            <p class="hint">Lấy khoá tại <b>aistudio.google.com/apikey</b> (đăng nhập Google → Create API key). Khoá chỉ nằm trong máy bạn, không gửi đi đâu khác ngoài Google.</p>
            <div class="input-row" style="margin-top:8px">
              <button class="btn sm soft" type="button" id="set-test">${icon('key', 15)} Kiểm tra &amp; dùng</button>
            </div>
            <div class="key-state ${ai ? 'ok' : ''}" id="set-keystate">${ai ? `${icon('check', 15)} <span>Đã bật gia sư Tiểu Trúc &amp; giọng đọc Gemini.</span>` : '<span>Chưa có khoá — vẫn học đủ 300 câu với giọng dự phòng.</span>'}</div>
          </div>
          <div class="field">
            <label for="set-model">Mô hình AI</label>
            <input class="input" id="set-model" list="ai-models" value="${esc(S.settings.aiModel || DEFAULT_MODEL)}" autocomplete="off" spellcheck="false">
            <datalist id="ai-models">${AI_MODELS.map((m) => `<option value="${m}"></option>`).join('')}</datalist>
            <p class="hint">Để mặc định <b>gemini-flash-latest</b> là ổn nhất.</p>
          </div>
          <div class="field">
            <label for="set-ttsvoice">Giọng đọc tiếng Trung (Gemini · ${TTS_VOICES.length} giọng)</label>
            <select class="input" id="set-ttsvoice" ${ai ? '' : 'disabled'}>${voicesHtml}</select>
            <p class="hint">${
              ai
                ? 'Dùng cho nút nghe và các câu trong bài học. Đoạn hội thoại đọc nhại tự dùng thêm một giọng khác cho vai còn lại để nghe rõ hai người. Hết lượt trong ngày, Trúc tự chuyển sang giọng offline nếu bạn đã tải.'
                : 'Cần khoá Gemini để dùng giọng người thật. Chưa có khoá, Trúc dùng giọng offline (nếu đã tải), giọng tiếng Trung trong máy hoặc giọng Google Dịch.'
            }</p>
            <div id="set-ttsquota">${ai ? ttsQuotaHtml(quota) : ''}</div>
          </div>
        </div>
      </div>
      <div class="set-sec">
        <p class="set-title">Học tập</p>
        <div class="set-card">
          <div class="field"><label for="set-name">Tên gọi</label><input class="input" id="set-name" maxlength="24" placeholder="Tên bạn" value="${esc(S.profile.name || '')}" autocomplete="off"></div>
          <div class="field"><label for="set-level">Trình độ hiện tại</label><select class="input" id="set-level">${LEVELS.map(
            (l) => `<option value="${l.id}" ${l.id === S.profile.level ? 'selected' : ''}>${esc(l.label)}</option>`
          ).join('')}</select></div>
          <div class="field"><label for="set-goal">Mỗi ngày dành bao lâu?</label><select class="input" id="set-goal">${[5, 10, 15]
            .map((g) => `<option value="${g}" ${g === S.profile.goalMin ? 'selected' : ''}>${g} phút mỗi ngày</option>`)
            .join('')}</select></div>
        </div>
      </div>
      <div class="set-sec">
        <p class="set-title">Nghe &amp; phát âm</p>
        <div class="set-card">
          <div class="field">
            <label for="set-rate">Tốc độ đọc mặc định</label>
            <div class="voice-row">
              <input class="range" id="set-rate" type="range" min="0.6" max="1.2" step="0.05" value="${S.settings.rate}">
              <span class="fine" id="set-rate-val" style="min-width:46px;text-align:right">${Number(S.settings.rate).toFixed(2)}×</span>
            </div>
            <div class="set-row"><button class="btn sm soft" type="button" id="set-try">${icon('volume', 15)} Nghe thử</button></div>
            <p class="hint">Áp dụng cho mọi nút nghe. Nút “Nghe chậm” luôn chậm hơn khoảng 0,65 lần.</p>
          </div>
          <div class="field">
            <label for="set-voiceURI">Giọng tiếng Trung trong máy (dự phòng)</label>
            ${sysVoiceHtml}
            <p class="hint">Dùng khi chưa có khoá Gemini, giọng Gemini hết lượt và chưa tải giọng offline.</p>
          </div>
          <div class="field">
            <label>Giọng tiếng Trung offline (miễn phí, không giới hạn)</label>
            <div id="set-localtts"></div>
          </div>
        </div>
      </div>
      <div class="set-sec">
        <p class="set-title">Dữ liệu</p>
        <div class="set-card">
          <p class="hint" style="margin:0 0 10px">Tiến độ được lưu tự động trong trình duyệt này. Đổi máy thì xuất tệp sao lưu rồi nhập lại nhé.</p>
          <div class="set-row">
            <button class="btn sm soft" type="button" id="set-export">${icon('download', 15)} Xuất sao lưu</button>
            <button class="btn sm soft" type="button" id="set-import">${icon('upload', 15)} Nhập sao lưu</button>
            <input class="hide" id="set-import-file" type="file" accept="application/json,.json">
          </div>
          <div class="set-row">
            <button class="btn sm ghost hide" type="button" id="set-install">${icon('download', 15)} Cài Trúc vào màn hình chính</button>
          </div>
          <div class="set-row">
            <button class="btn sm danger" type="button" id="set-reset">${icon('trash', 15)} Xoá dữ liệu học trên máy này</button>
          </div>
        </div>
      </div>
      <div class="set-sec">
        <p class="set-title">Giới thiệu</p>
        <div class="set-card about-card">
          <div class="about-brand">
            <span class="brand-logo">${icon('bamboo', 24)}</span>
            <div><b>Trúc — Tiếng Trung mỗi ngày</b><em>Bản 1.0 · Tony Studio</em></div>
          </div>
          <p>Lộ trình ${TOTAL_DAYS} ngày với ${SENTENCE_COUNT} câu tiếng Trung thực dụng theo cách học <b>phiên âm bồi</b>: chào hỏi, làm quen, đi chợ, công việc trong vườn, đội nhóm, lương &amp; ngày công, xin nghỉ, gia đình, sức khoẻ, thuê phòng, ngân hàng, hợp đồng, du lịch… Mỗi câu có chữ Hán giản thể, pinyin có dấu, phiên âm bồi và nghĩa tiếng Việt — lật thẻ, nghe &amp; chọn nghĩa, nhại theo, gặp lại theo nhịp 1–3–7–14 ngày, 12 đoạn đọc nhại dài, Sổ tay cá nhân và gia sư Tiểu Trúc.</p>
          <p>Chủ đề mở rộng biên soạn theo khung các nguồn dạy tiếng Trung uy tín: HSK Standard Course (BLCUP), Chinese Grammar Wiki (AllSet Learning), ChineseClass101 và Live Lingua.</p>
          <p>Giọng offline (miễn phí): mô hình Piper <b>zh_CN-huayan-medium</b> (nguồn mở, xem MODEL_CARD), chạy trong trình duyệt bằng onnxruntime-web (MIT) và espeak-ng (phonemize) — cùng cách làm với app Mầm và Sala.</p>
          <p>Ý tưởng &amp; biên soạn: <b>Nguyễn Việt Hùng</b> · Góp ý: <b>studio.geminix2@gmail.com</b></p>
        </div>
      </div>
      <div class="sheet-actions"><button class="btn lg block" type="button" data-close-sheet>Xong</button></div>
    </div>
  `);

  const root = document.getElementById('overlay-root');
  const keyInput = root.querySelector('#set-aikey');
  const modelInput = root.querySelector('#set-model');
  const stateEl = root.querySelector('#set-keystate');
  const tbtn = root.querySelector('#set-test');
  const ttsSel = root.querySelector('#set-ttsvoice');

  const setKeyState = (cls, msg) => {
    if (!stateEl) return;
    stateEl.className = `key-state ${cls}`;
    stateEl.innerHTML = `${icon(cls === 'ok' ? 'check' : cls === 'bad' ? 'x' : 'key', 15)} <span>${esc(msg)}</span>`;
  };

  root.querySelector('#set-key-toggle')?.addEventListener('click', () => {
    if (!keyInput) return;
    keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
  });

  keyInput?.addEventListener('change', () => {
    const k = keyInput.value.trim();
    if (k === S.settings.aiKey) return;
    S.settings.aiKey = k;
    ttsGeminiQuotaAt = 0;
    ttsGeminiBroken = false;
    ttsDialogueBroken = false;
    persist();
    if (k) setKeyState('', 'Đã lưu khoá — bấm “Kiểm tra & dùng” để thử nhé.');
    else setKeyState('', 'Chưa có khoá — vẫn học đủ 300 câu với giọng dự phòng.');
    rerenderBehind();
  });

  modelInput?.addEventListener('change', () => {
    S.settings.aiModel = modelInput.value.trim() || DEFAULT_MODEL;
    persist();
  });

  tbtn?.addEventListener('click', async () => {
    const key = keyInput.value.trim();
    const model = modelInput.value.trim() || DEFAULT_MODEL;
    if (!key) {
      setKeyState('bad', 'Dán khoá Gemini vào trước đã nhé.');
      return;
    }
    tbtn.disabled = true;
    const old = tbtn.innerHTML;
    tbtn.innerHTML = `${icon('refresh', 15)} Đang kiểm tra…`;
    tbtn.querySelector('svg')?.classList.add('spin');
    try {
      await testKey({ key, model });
      S.settings.aiKey = key;
      S.settings.aiModel = model;
      ttsGeminiQuotaAt = 0;
      ttsGeminiBroken = false;
      ttsDialogueBroken = false;
      persist();
      setKeyState('ok', 'Khoá hoạt động tốt — Tiểu Trúc sẵn sàng trò chuyện!');
      if (ttsSel) ttsSel.disabled = false;
      refreshTtsQuota();
      updateHeader();
      rerenderBehind();
      toast('Đã bật gia sư Tiểu Trúc.');
    } catch (e) {
      setKeyState('bad', e?.userMessage || 'Khoá chưa dùng được. Kiểm tra lại nhé.');
    } finally {
      tbtn.disabled = false;
      tbtn.innerHTML = old;
    }
  });

  ttsSel?.addEventListener('change', () => {
    S.settings.ttsVoice = ttsSel.value;
    S.settings.ttsVoiceRev = TTS_VOICE_REV;
    persist();
  });

  const quotaBox = root.querySelector('#set-ttsquota');
  let tqBusy = false;
  const refreshTtsQuota = () => {
    const q = ttsQuotaSummary();
    if (ttsSel) {
      ttsSel.querySelectorAll('option').forEach((o) => {
        o.textContent = ttsVoiceOptionLabel(o.value, q);
      });
    }
    if (quotaBox && String(S.settings.aiKey || '').trim()) quotaBox.innerHTML = ttsQuotaHtml(q);
    bindTqCheck();
  };
  ttsQuotaRefresh = refreshTtsQuota;
  const bindTqCheck = () => {
    const btn = root.querySelector('#set-tqcheck');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      const key = String(S.settings.aiKey || '').trim();
      if (!key || tqBusy) return;
      tqBusy = true;
      const old = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `${icon('refresh', 15)} Đang kiểm tra…`;
      btn.querySelector('svg')?.classList.add('spin');
      try {
        const res = await probeTtsQuota(key);
        if (!root.isConnected) return;
        refreshTtsQuota();
        if (res.anyOk) {
          const okList = res.results.filter((r) => r.ok).map((r) => r.model);
          const badList = res.results.filter((r) => !r.ok && r.code === 'quota').map((r) => r.model);
          toast(`Còn lượt: ${okList.join(', ')}${badList.length ? ` — hết lượt: ${badList.join(', ')}` : ''}`);
        } else if (res.results.some((r) => r.code === 'quota')) {
          toast('Cả hai mô hình Gemini đều hết lượt hôm nay — Trúc dùng giọng offline nhé.');
        } else {
          toast('Chưa kiểm tra được lượt — kiểm tra mạng rồi thử lại nhé.');
        }
      } finally {
        tqBusy = false;
        if (btn.isConnected) {
          btn.disabled = false;
          btn.innerHTML = old;
        }
      }
    });
  };
  bindTqCheck();

  const nameInput = root.querySelector('#set-name');
  nameInput?.addEventListener('input', () => {
    S.profile.name = nameInput.value.trim().slice(0, 24);
    persist();
  });
  nameInput?.addEventListener('change', () => {
    rerenderBehind();
  });

  root.querySelector('#set-level')?.addEventListener('change', (e) => {
    S.profile.level = Number(e.target.value) || 2;
    persist();
  });
  root.querySelector('#set-goal')?.addEventListener('change', (e) => {
    S.profile.goalMin = Number(e.target.value) || 10;
    persist();
  });

  const rateInput = root.querySelector('#set-rate');
  const rateVal = root.querySelector('#set-rate-val');
  rateInput?.addEventListener('input', () => {
    S.settings.rate = Math.min(1.2, Math.max(0.6, Number(rateInput.value) || 0.9));
    if (rateVal) rateVal.textContent = `${S.settings.rate.toFixed(2)}×`;
    persist();
  });

  root.querySelector('#set-try')?.addEventListener('click', (e) => {
    speakWithBtn(SAMPLE_SENTENCE.k, e.currentTarget);
  });

  root.querySelector('#set-voiceURI')?.addEventListener('change', (e) => {
    S.settings.voiceURI = e.target.value;
    persist();
  });

  setupLocalVoiceBox(root);

  root.querySelector('#set-export')?.addEventListener('click', () => {
    const data = exportBackup(S);
    const blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = `truc-sao-luu-${todayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Đã tải tệp sao lưu về máy.');
  });

  const fileInput = root.querySelector('#set-import-file');
  root.querySelector('#set-import')?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const next = importBackup(text);
      next.settings.aiKey = S.settings.aiKey;
      S = next;
      persist();
      closeSheet();
      toast('Đã nhập bản sao lưu.');
      updateHeader();
      if (!S.profile.onboarded) startOnboarding();
      else show('home');
    } catch (e) {
      toast(e?.message || 'Tệp sao lưu không đọc được.');
    } finally {
      fileInput.value = '';
    }
  });

  const installBtn = root.querySelector('#set-install');
  if (installBtn && installEvt) {
    installBtn.classList.remove('hide');
    installBtn.addEventListener('click', async () => {
      if (!installEvt) return;
      const evt = installEvt;
      evt.prompt();
      try {
        await evt.userChoice;
      } catch {
        /* ignore */
      }
      installEvt = null;
      installBtn.classList.add('hide');
    });
  }

  const resetBtn = root.querySelector('#set-reset');
  let armed = false;
  let armTimer = null;
  resetBtn?.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      resetBtn.innerHTML = `${icon('trash', 15)} Chắc chắn xoá? Bấm lần nữa nhé`;
      armTimer = setTimeout(() => {
        armed = false;
        resetBtn.innerHTML = `${icon('trash', 15)} Xoá dữ liệu học trên máy này`;
      }, 4000);
      return;
    }
    clearTimeout(armTimer);
    const keep = { ...S.settings };
    const fresh = defaultState();
    fresh.settings.aiKey = keep.aiKey;
    fresh.settings.aiModel = keep.aiModel;
    fresh.settings.ttsVoice = keep.ttsVoice;
    fresh.settings.voiceURI = keep.voiceURI;
    fresh.settings.rate = keep.rate;
    S = fresh;
    explainCache = {};
    try {
      localStorage.removeItem(EXPLAIN_KEY);
    } catch {
      /* ignore */
    }
    persist();
    closeSheet();
    stopVoice();
    startOnboarding();
    toast('Đã xoá dữ liệu học trên máy này.');
  });
}

/* ================================= Onboarding ================================= */

function startOnboarding() {
  ob.step = 0;
  ob.name = S.profile.name || '';
  ob.level = S.profile.level || 2;
  ob.goalMin = S.profile.goalMin || 10;
  ob.key = S.settings.aiKey || '';
  ob.keyState = S.settings.aiKey ? 'ok' : '';
  ob.keyMsg = '';
  ob.testing = false;
  renderOnboarding();
}

async function obTestKey() {
  const key = ob.key.trim();
  if (!key) {
    ob.keyState = 'bad';
    ob.keyMsg = 'Dán khoá Gemini vào trước đã nhé.';
    renderOnboarding();
    return false;
  }
  ob.testing = true;
  ob.keyMsg = '';
  renderOnboarding();
  try {
    await testKey({ key, model: S.settings.aiModel || DEFAULT_MODEL });
    ob.testing = false;
    ob.keyState = 'ok';
    ob.keyMsg = 'Khoá hoạt động tốt — Tiểu Trúc sẵn sàng!';
    renderOnboarding();
    return true;
  } catch (e) {
    ob.testing = false;
    ob.keyState = 'bad';
    ob.keyMsg = e?.userMessage || 'Khoá chưa dùng được. Kiểm tra lại nhé.';
    renderOnboarding();
    return false;
  }
}

function advanceFromAI() {
  const key = ob.key.trim();
  if (!key) {
    ob.step = 5;
    renderOnboarding();
    return;
  }
  if (ob.keyState !== 'ok') {
    obTestKey().then((ok) => {
      if (ok) {
        ob.step = 5;
        renderOnboarding();
      }
    });
    return;
  }
  ob.step = 5;
  renderOnboarding();
}

function finishOnboarding() {
  S.profile.name = ob.name.trim().slice(0, 24);
  S.profile.level = ob.level;
  S.profile.goalMin = ob.goalMin;
  S.profile.onboarded = true;
  if (!S.profile.createdAt) S.profile.createdAt = todayStr();
  if (ob.keyState === 'ok' && ob.key.trim()) S.settings.aiKey = ob.key.trim();
  persist();
  const root = document.getElementById('overlay-root');
  if (root) root.innerHTML = '';
  currentScreen = 'home';
  show('home');
  toast('Chào mừng đến với Trúc — học vui nhé!');
}

function renderOnboarding() {
  currentScreen = 'onboarding';
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  updateHeader();
  const root = document.getElementById('overlay-root');
  const stepLabel = ob.step === 0 ? 'Chào mừng' : ob.step <= 4 ? `Bước ${ob.step}/4` : 'Sẵn sàng';
  const dots = [1, 2, 3, 4].map((i) => `<i class="${ob.step >= i ? 'on' : ''}"></i>`).join('');
  root.innerHTML = `<div class="ob">
    <div class="ob-top"><span class="ob-step">${stepLabel}</span><div class="ob-dots" aria-hidden="true">${dots}</div></div>
    <div class="ob-body" id="ob-body"></div>
  </div>`;
  const body = root.querySelector('#ob-body');
  if (!body) return;

  if (ob.step === 0) {
    body.innerHTML = `
      <div class="ob-logo">${icon('bamboo', 48, 1.6)}</div>
      <h1 class="ob-word">Trúc</h1>
      <p class="ob-kh">竹 · Tiếng Trung mỗi ngày</p>
      <p class="ob-sub" style="text-align:center">Mỗi ngày sáu câu tiếng Trung thực dụng — nghe, lật thẻ, nhại theo rồi gặp lại. Nhẹ nhàng như uống trà sáng.</p>
      <div class="ob-points">
        <div class="ob-point">${icon('book', 18)}<span><b>300 câu, 50 ngày.</b> Đủ chuyện chào hỏi, làm quen, đi chợ, công việc trong vườn, đội nhóm, lương &amp; ngày công, thuê phòng… học ngày nào cũng được.</span></div>
        <div class="ob-point">${icon('volume', 18)}<span><b>Nghe &amp; nhại theo.</b> Phiên âm bồi dễ đọc, pinyin có dấu và chữ Hán giản thể để nhìn quen dần, giọng đọc có cả bản chậm.</span></div>
        <div class="ob-point">${icon('bamboo', 18)}<span><b>Nhớ lâu bằng Sổ tay.</b> Câu bạn giữ lại sẽ được nhắc gặp lại sau 1, 3, 7, 14 ngày.</span></div>
      </div>
      <div class="ob-foot"><button class="btn lg block" type="button" id="ob-next">Bắt đầu ${icon('arrowRight', 18)}</button></div>
    `;
    body.querySelector('#ob-next').addEventListener('click', () => {
      ob.step = 1;
      renderOnboarding();
    });
    return;
  }

  if (ob.step === 1) {
    body.innerHTML = `
      <h1 class="ob-title">Gọi bạn là gì nhé?</h1>
      <p class="ob-sub">Trúc sẽ chào bạn mỗi ngày. Không điền cũng không sao.</p>
      <div class="field">
        <label for="ob-name">Tên hoặc biệt danh</label>
        <input class="input" id="ob-name" maxlength="24" placeholder="Ví dụ: Tony, anh Tư, chú Sáu…" value="${esc(ob.name)}" autocomplete="off">
      </div>
      <p class="ob-note">${icon('lock', 16)}<span>Mọi thứ bạn học đều nằm trên máy này — không cần tài khoản, không ai thấy hết.</span></p>
      <div class="ob-foot"><button class="btn lg block" type="button" id="ob-next">Tiếp tục ${icon('arrowRight', 18)}</button></div>
    `;
    const inp = body.querySelector('#ob-name');
    inp.addEventListener('input', () => {
      ob.name = inp.value;
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        ob.step = 2;
        renderOnboarding();
      }
    });
    body.querySelector('#ob-next').addEventListener('click', () => {
      ob.step = 2;
      renderOnboarding();
    });
    return;
  }

  if (ob.step === 2) {
    body.innerHTML = `
      <h1 class="ob-title">Bạn đang nói tiếng Trung ở mức nào?</h1>
      <p class="ob-sub">Gia sư Tiểu Trúc sẽ chọn câu dễ hay sâu tuỳ theo mức này — lúc nào cũng đổi lại được trong Cài đặt.</p>
      <div class="ob-options" id="ob-levels">
        ${LEVELS.map(
          (l) => `<button class="opt-card ${ob.level === l.id ? 'on' : ''}" type="button" data-level="${l.id}">
            <span class="tag">${l.tag}</span>
            <span class="ot"><b>${esc(l.label)}</b><span>${esc(l.desc)}</span></span>
          </button>`
        ).join('')}
      </div>
      <div class="ob-foot"><button class="btn lg block" type="button" id="ob-next">Tiếp tục ${icon('arrowRight', 18)}</button></div>
    `;
    body.querySelectorAll('[data-level]').forEach((b) =>
      b.addEventListener('click', () => {
        ob.level = Number(b.dataset.level);
        body.querySelectorAll('[data-level]').forEach((x) => x.classList.toggle('on', Number(x.dataset.level) === ob.level));
      })
    );
    body.querySelector('#ob-next').addEventListener('click', () => {
      ob.step = 3;
      renderOnboarding();
    });
    return;
  }

  if (ob.step === 3) {
    const goals = [
      { n: 5, desc: 'Một hơi thở' },
      { n: 10, desc: 'Vừa đủ ấm' },
      { n: 15, desc: 'Thong thả' },
    ];
    body.innerHTML = `
      <h1 class="ob-title">Mỗi ngày bạn muốn dành bao lâu?</h1>
      <p class="ob-sub">Một buổi học là 6 câu — khoảng thời gian này để Trúc gợi ý nhịp vừa sức và nhắc nhẹ mỗi ngày.</p>
      <div class="opt-row" id="ob-goals">
        ${goals
          .map(
            (g) => `<button class="opt-card goal ${ob.goalMin === g.n ? 'on' : ''}" type="button" data-goal="${g.n}">
              <b>${g.n}</b>
              <span>phút mỗi ngày</span>
              <span style="color:var(--ink-3)">${esc(g.desc)}</span>
            </button>`
          )
          .join('')}
      </div>
      <div class="ob-foot"><button class="btn lg block" type="button" id="ob-next">Tiếp tục ${icon('arrowRight', 18)}</button></div>
    `;
    body.querySelectorAll('[data-goal]').forEach((b) =>
      b.addEventListener('click', () => {
        ob.goalMin = Number(b.dataset.goal);
        body.querySelectorAll('[data-goal]').forEach((x) => x.classList.toggle('on', Number(x.dataset.goal) === ob.goalMin));
      })
    );
    body.querySelector('#ob-next').addEventListener('click', () => {
      ob.step = 4;
      renderOnboarding();
    });
    return;
  }

  if (ob.step === 4) {
    body.innerHTML = `
      <h1 class="ob-title">Thêm gia sư AI (không bắt buộc)</h1>
      <p class="ob-sub">Có khoá Gemini miễn phí, Tiểu Trúc sẽ trò chuyện, giải thích từng câu, viết tình huống riêng và đọc giọng người thật. Không có khoá, bạn vẫn học đủ 300 câu bình thường.</p>
      <div class="set-card">
        <div class="field">
          <label for="ob-key">Khoá Gemini</label>
          <input class="input" id="ob-key" type="password" placeholder="AIza…" autocomplete="off" spellcheck="false" value="${esc(ob.key)}">
          <p class="hint">Lấy miễn phí tại <b>aistudio.google.com/apikey</b>. Khoá chỉ lưu trên máy bạn.</p>
        </div>
        <div class="key-state ${ob.keyState === 'ok' ? 'ok' : ob.keyState === 'bad' ? 'bad' : ''}">
          ${ob.keyMsg ? `${icon(ob.keyState === 'ok' ? 'check' : 'x', 15)} <span>${esc(ob.keyMsg)}</span>` : ''}
        </div>
        <div class="set-row">
          <button class="btn sm soft" type="button" id="ob-test" ${ob.testing ? 'disabled' : ''}>${icon('key', 15)} ${ob.testing ? 'Đang kiểm tra…' : 'Kiểm tra &amp; bật'}</button>
        </div>
      </div>
      <div class="ob-foot">
        <button class="btn lg block" type="button" id="ob-next" ${ob.testing ? 'disabled' : ''}>${ob.keyState === 'ok' ? 'Tiếp tục' : 'Để sau, vào học luôn'} ${icon('arrowRight', 18)}</button>
      </div>
    `;
    const inp = body.querySelector('#ob-key');
    inp.addEventListener('input', () => {
      ob.key = inp.value;
      if (ob.keyState) {
        ob.keyState = '';
        ob.keyMsg = '';
        const st = body.querySelector('.key-state');
        if (st) {
          st.className = 'key-state';
          st.innerHTML = '';
        }
      }
    });
    body.querySelector('#ob-test').addEventListener('click', () => {
      obTestKey();
    });
    body.querySelector('#ob-next').addEventListener('click', () => {
      advanceFromAI();
    });
    return;
  }

  const name = ob.name.trim() || 'bạn';
  const resumeDay = S.progress.currentDay > 1 ? S.progress.currentDay : 0;
  body.innerHTML = `
    <div class="ob-logo" style="width:76px;height:76px;border-radius:24px">${icon('bamboo', 40, 1.6)}</div>
    <h1 class="ob-title" style="text-align:center">Sẵn sàng rồi, ${esc(name)}!</h1>
    <p class="ob-sub" style="text-align:center">${
      resumeDay
        ? `Trúc đã giữ tiến độ của bạn — mỗi ngày 6 câu, tiếp tục từ ngày ${resumeDay} nhé.`
        : `Trúc đã chuẩn bị lộ trình ${TOTAL_DAYS} ngày. Mỗi ngày chỉ 6 câu — bắt đầu hôm nay nhé.`
    }</p>
    <div class="ob-points">
      <div class="ob-point">${icon('book', 18)}<span><b>Nhịp ${ob.goalMin} phút/ngày</b> · ${esc(levelInfo(ob.level).label)}</span></div>
      <div class="ob-point">${icon('key', 18)}<span>${
        ob.keyState === 'ok' ? '<b>Gia sư Tiểu Trúc đã bật.</b> Trò chuyện được ngay trong mục Gia sư.' : '<b>Chưa bật gia sư AI.</b> Lúc nào muốn, thêm khoá Gemini trong Cài đặt — miễn phí.'
      }</span></div>
      <div class="ob-point">${icon('check', 18)}<span><b>Tiến độ được lưu tự động</b> trên máy này, không cần tài khoản.</span></div>
    </div>
    <div class="ob-foot"><button class="btn lg block" type="button" id="ob-start">${icon('play', 18)} ${resumeDay ? `Vào học tiếp ngày ${resumeDay}` : 'Vào học ngày đầu tiên'}</button></div>
  `;
  body.querySelector('#ob-start').addEventListener('click', finishOnboarding);
}

/* ================================== Global ================================== */

function bindGlobal() {
  document.getElementById('brand-btn')?.addEventListener('click', () => {
    if (currentScreen !== 'onboarding') show('home');
  });
  document.getElementById('btn-settings')?.addEventListener('click', () => {
    if (currentScreen !== 'onboarding') openSettings();
  });
  document.getElementById('bottom-nav')?.addEventListener('click', (e) => {
    const b = e.target.closest('.nav-btn');
    if (!b || currentScreen === 'onboarding') return;
    if (currentScreen === 'session' && S.session && !S.session.finished) {
      touchElapsed(S.session);
      persist();
    }
    show(b.dataset.go);
  });

  document.addEventListener('click', (e) => {
    const closeBtn = e.target.closest('[data-close-sheet]');
    if (closeBtn) {
      e.preventDefault();
      closeSheet();
      return;
    }
    const openAi = e.target.closest('[data-open-ai]');
    if (openAi) {
      e.preventDefault();
      openSettings('ai');
      return;
    }
    const go = e.target.closest('[data-go]');
    if (go) {
      e.preventDefault();
      show(go.dataset.go);
      return;
    }
    const say = e.target.closest('[data-say],[data-say-idx],[data-say-item]');
    if (say) {
      e.preventDefault();
      e.stopPropagation();
      handleSayClick(say);
      return;
    }
    const saveBtn = e.target.closest('[data-save-idx]');
    if (saveBtn) {
      e.preventDefault();
      e.stopPropagation();
      const idx = Number(saveBtn.dataset.saveIdx);
      const next = !getCardState(S, idx).saved;
      setCardSaved(S, idx, next);
      persist();
      document.querySelectorAll(`[data-save-idx="${idx}"]`).forEach((b) => {
        b.classList.toggle('on', next);
        b.innerHTML = icon(next ? 'bookmarkFill' : 'bookmark', 19);
        b.setAttribute('aria-label', next ? 'Bỏ khỏi Sổ tay' : 'Cất vào Sổ tay');
      });
      if (currentScreen === 'notebook') renderNotebook();
      else if (currentScreen === 'home') renderHome();
      toast(next ? 'Đã cất vào Sổ tay.' : 'Đã bỏ khỏi Sổ tay.');
      return;
    }
    const delItem = e.target.closest('[data-del-item]');
    if (delItem) {
      e.preventDefault();
      e.stopPropagation();
      removeItem(S, delItem.dataset.delItem);
      persist();
      if (currentScreen === 'notebook') renderNotebook();
      else if (currentScreen === 'home') renderHome();
      toast('Đã xoá khỏi Sổ tay.');
      return;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (document.querySelector('#overlay-root .overlay')) {
        e.preventDefault();
        closeSheet();
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    const s = S.session;
    if (!s || s.finished) return;
    if (document.visibilityState === 'hidden') {
      touchElapsed(s);
      persist();
      stopVoice();
    } else {
      s.tick = Date.now();
    }
  });

  window.addEventListener('beforeunload', () => {
    const s = S.session;
    if (s && !s.finished) {
      touchElapsed(s);
      persist();
    }
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvt = e;
    const btn = document.getElementById('set-install');
    if (btn) btn.classList.remove('hide');
  });

  window.addEventListener('appinstalled', () => {
    installEvt = null;
    toast('Trúc đã được cài vào máy.');
  });
}

/* ================================== Service worker ================================== */

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const host = location.hostname;
  const okProto = location.protocol === 'https:' || host === 'localhost' || host === '127.0.0.1';
  if (!okProto) return;
  const doReg = () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* chạy không có service worker vẫn ổn */
    });
  };
  if (document.readyState === 'complete') doReg();
  else window.addEventListener('load', doReg, { once: true });
}

/* ==================================== Init ==================================== */

function init() {
  loadExplainCache();
  const today = todayStr();
  if (S.session && (S.session.date !== today || S.session.finished)) {
    S.session = null;
    persist();
  }
  if (!S.settings.aiModel) S.settings.aiModel = DEFAULT_MODEL;
  const voiceRev = Number(S.settings.ttsVoiceRev) || 1;
  if (voiceRev < TTS_VOICE_REV) {
    S.settings.ttsVoice = DEFAULT_TTS_VOICE;
    S.settings.ttsVoiceRev = TTS_VOICE_REV;
    persist();
  } else if (!S.settings.ttsVoice) {
    S.settings.ttsVoice = DEFAULT_TTS_VOICE;
  }
  if (speechSupported()) {
    try {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        /* danh sách giọng máy cập nhật dần — khi mở Cài đặt sẽ đọc lại */
      };
    } catch {
      /* ignore */
    }
  }
  const quotaNow = ttsQuotaSummary();
  if (!quotaNow.available) {
    const latest = Math.max(...quotaNow.models.map((m) => m.quotaAt));
    if (Date.now() - latest < GEMINI_QUOTA_COOLDOWN_MS) ttsGeminiQuotaAt = latest;
  }
  bindGlobal();
  if (!S.profile.onboarded) startOnboarding();
  else show('home');
  registerSW();
}

init();
