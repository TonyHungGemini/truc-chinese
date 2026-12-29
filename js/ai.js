import { shortHash } from './text.js';

export const DEFAULT_MODEL = 'gemini-flash-latest';
export const AI_MODELS = [
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
];

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const HANZI_RE = /[\u4e00-\u9fff]/;

export class AIError extends Error {
  constructor(code, userMessage) {
    super(userMessage);
    this.name = 'AIError';
    this.code = code;
    this.userMessage = userMessage;
  }
}

export function mapHttpError(status, detail = '') {
  const d = String(detail).toLowerCase();
  if (status === 400 && (d.includes('api key') || d.includes('api_key'))) {
    return { code: 'auth', message: 'Khoá API chưa đúng. Mở Cài đặt, dán lại khoá Gemini nhé.' };
  }
  if (status === 401 || status === 403) {
    return { code: 'auth', message: 'Khoá API chưa đúng hoặc chưa được bật cho dịch vụ này.' };
  }
  if (status === 404) {
    return { code: 'model', message: 'Không tìm thấy mô hình này. Thử lại “gemini-flash-latest” trong Cài đặt nhé.' };
  }
  if (status === 429) {
    return { code: 'quota', message: 'Gia sư đang nghỉ một chút (hết lượt miễn phí tạm thời). Thử lại sau ít phút nhé.' };
  }
  if (status >= 500) {
    return { code: 'server', message: 'Máy chủ AI đang bận. Thử lại sau một lát nhé.' };
  }
  return { code: 'unknown', message: 'Gia sư chưa trả lời được. Thử lại nhé.' };
}

const RETRY_CODES = new Set(['server', 'quota', 'model', 'timeout']);

async function callModel({
  key,
  model,
  system = '',
  contents,
  json = false,
  temperature = 0.85,
  maxTokens = 1024,
  timeoutMs = 30000,
  signal,
  fetchImpl = fetch,
}) {
  const url = `${ENDPOINT}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(String(key).trim())}`;
  const body = {
    contents,
    generationConfig: { temperature, maxOutputTokens: maxTokens },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (json) body.generationConfig.responseMimeType = 'application/json';

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort('timeout'), timeoutMs);
  const onAbort = () => ctrl.abort('external');
  if (signal) {
    if (signal.aborted) ctrl.abort('external');
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch {
    if (signal?.aborted) throw new AIError('aborted', 'Đã dừng.');
    if (ctrl.signal.aborted) throw new AIError('timeout', 'Gia sư trả lời hơi lâu. Thử lại nhé.');
    throw new AIError('network', 'Chưa kết nối được tới Google. Kiểm tra mạng rồi thử lại nhé.');
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* body không phải JSON */
  }
  if (!res.ok) {
    const mapped = mapHttpError(res.status, data?.error?.message || '');
    throw new AIError(mapped.code, mapped.message);
  }
  const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!text) {
    const reason = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason || '';
    if (reason === 'SAFETY' || reason === 'PROHIBITED_CONTENT') {
      throw new AIError('safety', 'Nội dung bị bộ lọc an toàn chặn. Thử chủ đề khác nhé.');
    }
    throw new AIError('empty', 'Gia sư trả lời trống. Thử lại nhé.');
  }
  return text;
}

/** Gọi Gemini; tự thử các mô hình kế tiếp khi mô hình đầu quá tải / hết lượt / bị gỡ. */
export async function callGemini({ key, model, signal, timeoutMs = 30000, ...rest }) {
  if (!String(key || '').trim()) {
    throw new AIError('nokey', 'Chưa có khoá AI. Thêm khoá Gemini miễn phí trong Cài đặt nhé.');
  }
  const want = String(model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const list = [...new Set([want, ...AI_MODELS])];
  const deadline = Date.now() + timeoutMs;
  let last = null;
  for (let i = 0; i < list.length; i++) {
    const remaining = deadline - Date.now();
    if (remaining < 1000) break;
    const budget = i === list.length - 1 ? remaining : Math.min(remaining, Math.ceil(timeoutMs / 2));
    try {
      return await callModel({ key, model: list[i], signal, timeoutMs: budget, ...rest });
    } catch (e) {
      if (!(e instanceof AIError) || !RETRY_CODES.has(e.code) || signal?.aborted) throw e;
      last = e;
    }
  }
  throw last || new AIError('timeout', 'Gia sư trả lời hơi lâu. Thử lại nhé.');
}

export function parseJsonLoose(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) throw new AIError('format', 'Gia sư gửi về chưa đúng định dạng.');
  try {
    return JSON.parse(s.slice(start, end + 1));
  } catch {
    throw new AIError('format', 'Gia sư gửi về chưa đúng định dạng.');
  }
}

const LEVEL_BRIEF = {
  1: 'Complete beginner: short 2–5 word phrases, very common everyday words, slow and simple.',
  2: 'Elementary: 3–7 word sentences about daily life and simple work.',
  3: 'Working everyday: 5–10 word sentences for rubber-plantation work, team communication, salary, leave; practical and polite.',
  4: 'Fairly comfortable: natural spoken Mandarin with common polite particles, small jokes and short explanations; 6–12 words.',
};

const CHINESE_RULES = [
  'Chinese output rules (very important):',
  '- k = natural spoken Mandarin in Simplified Chinese characters (简体中文) of the sentence — everyday spoken style used by adults in China and by Chinese-speaking colleagues in Vietnam, with common particles where natural (吧, 吗, 呢, 啊), not literary or heavy written style.',
  '- py = Hanyu Pinyin of exactly that k, with correct tone marks (e.g. nǐ hǎo, duōshao qián, xièxie).',
  '- p = "phiên âm bồi": Vietnamese syllables a Vietnamese speaker can read aloud to sound close to spoken Mandarin (e.g. 你好 → "nỉ hảo", 这个多少钱 → "trơ cưa tuo sảo chiên", 谢谢 → "xiệ xiệ"). Use standard Vietnamese letters with tone marks; b→p, d→t, g→c, j/q→ch, zh→tr, sh→s, r→r, z/c→ch, s→x, y→d, w→u.',
  '- vi = short, natural Vietnamese meaning.',
  '- Keep k, py and p consistent: py and p must be the pronunciation of exactly that k.',
];

export function buildChatSystem({ level = 2, scene } = {}) {
  return [
    'You are Tiểu Trúc (小竹), a warm, patient Chinese tutor and friend for a Vietnamese adult who works as a rubber-plantation team leader in Vietnam, deals with Chinese-speaking employers, colleagues and customers, and learns practical spoken Mandarin through "phiên âm bồi" (Vietnamese phonetic transcription).',
    `Learner level: ${LEVEL_BRIEF[level] || LEVEL_BRIEF[2]}`,
    ...CHINESE_RULES,
    'How you talk:',
    '- Reply like a friendly Chinese colleague: short (2–5 short lines), practical, warm, never lecture, never use grammar jargon.',
    '- Whenever you give a Chinese phrase, write it as exactly four lines in this order:',
    '  Hán: <chữ Hán giản thể>',
    '  Pinyin: <pinyin có dấu>',
    '  Bồi: <phiên âm bồi>',
    '  Nghĩa: <nghĩa tiếng Việt>',
    '- If the learner writes Vietnamese, give the Chinese phrase(s) for what they want to say using that 4-line format.',
    '- If the learner writes in Chinese, pinyin or phonetic and makes a mistake, gently show the more natural way using the 4-line format, then keep the conversation going.',
    '- If the learner writes in Chinese characters, read it, react naturally, and reply simply.',
    '- End with exactly one short, easy question or a suggested phrase to try next (in the 4-line format if it is Chinese).',
    scene?.prompt ? `Scene: ${scene.prompt}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function chatReply({ key, model, level, scene, history = [], message, signal, fetchImpl }) {
  const contents = history
    .filter((h) => h.text)
    .map((h) => ({ role: h.role === 'ai' || h.role === 'model' ? 'model' : 'user', parts: [{ text: h.text }] }));
  contents.push({ role: 'user', parts: [{ text: message }] });
  const text = await callGemini({
    key,
    model,
    signal,
    fetchImpl,
    temperature: 0.85,
    maxTokens: 1100,
    timeoutMs: 40000,
    system: buildChatSystem({ level, scene }),
    contents,
  });
  return text.trim();
}

export function buildSituationSystem(level) {
  return [
    'You are a Chinese language tutor creating a short practical role-play dialogue for a Vietnamese adult who works as a rubber-plantation team leader in Vietnam and learns spoken Mandarin through Vietnamese phonetic transcription (phiên âm bồi).',
    `Learner level: ${LEVEL_BRIEF[level] || LEVEL_BRIEF[2]}`,
    ...CHINESE_RULES,
    'Dialogue rules:',
    '- Write exactly 5–6 short turns, alternating speakers A and B. Each turn is 1–2 short sentences.',
    '- Make it a real, usable exchange for this exact situation, not a textbook script.',
    '- Each line object: {speaker, k, p, py, vi}. speaker is a very short Vietnamese label ("Mình", "Họ", "Đội trưởng", "Bạn"…).',
    '- phrases: exactly 3 key reusable phrases from the dialogue, each {k, p, py, vi, note} — note is one short Vietnamese tip about when to use it.',
    'Return ONLY valid JSON with exactly these keys: title (short Vietnamese title), titleVi (short Vietnamese description), lines (array of {speaker, k, p, py, vi}), phrases (array of {k, p, py, vi, note}).',
  ].join('\n');
}

function cleanLine(raw) {
  const k = String(raw?.k || '').trim();
  const p = String(raw?.p || '').trim();
  const py = String(raw?.py || '').trim();
  const vi = String(raw?.vi || '').trim();
  if (!k || !p || !vi || !HANZI_RE.test(k)) return null;
  return { speaker: String(raw?.speaker || '').trim().slice(0, 24), k, p, py, vi };
}

export function sanitizeSituation(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new AIError('format', 'Gia sư gửi về chưa đúng định dạng.');
  }
  const title = String(raw.title || '').trim();
  const titleVi = String(raw.titleVi || '').trim();
  const lines = (Array.isArray(raw.lines) ? raw.lines : []).map(cleanLine).filter(Boolean).slice(0, 8);
  if (!title || lines.length < 3) {
    throw new AIError('format', 'Tình huống AI viết chưa đủ rõ.');
  }
  const phrases = (Array.isArray(raw.phrases) ? raw.phrases : [])
    .map((ph) => {
      const base = cleanLine(ph);
      return base ? { k: base.k, p: base.p, py: base.py, vi: base.vi, note: String(ph?.note || '').trim() } : null;
    })
    .filter(Boolean)
    .slice(0, 4);
  return {
    id: 'sit_' + shortHash(title + '|' + lines.map((l) => l.k).join('|')),
    title,
    titleVi,
    scene: '',
    lines: lines.map((l, i) => ({ ...l, speaker: l.speaker || (i % 2 === 0 ? 'Mình' : 'Họ') })),
    phrases,
    source: 'ai',
  };
}

export async function generateSituation({ key, model, level, scene, avoidTitles = [], signal, fetchImpl }) {
  const lines = [];
  if (scene) lines.push(`Situation: ${scene.label} — ${scene.prompt}`);
  if (level) lines.push(`Target level: ${level}.`);
  if (avoidTitles.length) lines.push(`Do not reuse these recent titles: ${avoidTitles.map((t) => `"${t}"`).join('; ')}.`);
  lines.push('Write the dialogue and return the JSON now.');
  const text = await callGemini({
    key,
    model,
    signal,
    fetchImpl,
    json: true,
    temperature: 0.9,
    maxTokens: 2600,
    timeoutMs: 60000,
    system: buildSituationSystem(level),
    contents: [{ role: 'user', parts: [{ text: lines.join('\n') }] }],
  });
  const sit = sanitizeSituation(parseJsonLoose(text));
  sit.scene = scene?.id || '';
  sit.createdAt = '';
  return sit;
}

export function buildExplainSystem() {
  return [
    'You are Tiểu Trúc (小竹), a warm Chinese tutor for a Vietnamese adult learner who studies practical spoken Mandarin with "phiên âm bồi".',
    ...CHINESE_RULES,
    'Explain ONE sentence the learner is studying. Reply in Vietnamese, short and practical, no grammar jargon.',
    'Return ONLY valid JSON with exactly these keys:',
    '- literal: a short literal / piece-by-piece Vietnamese meaning so the learner sees how the Chinese is built (word by word in order).',
    '- note: 1–2 short Vietnamese lines about usage, tone or when people say it.',
    '- similar: 2–3 related Chinese phrases useful in the same situation, each {k, p, py, vi}.',
    '- tip: one short Vietnamese tip to remember it.',
  ].join('\n');
}

export function sanitizeExplain(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new AIError('format', 'Gia sư gửi về chưa đúng định dạng.');
  }
  const literal = String(raw.literal || '').trim();
  const note = String(raw.note || '').trim();
  if (!literal && !note) throw new AIError('format', 'Không đọc được lời giải thích.');
  const similar = (Array.isArray(raw.similar) ? raw.similar : [])
    .map((s) => {
      const k = String(s?.k || '').trim();
      const p = String(s?.p || '').trim();
      const py = String(s?.py || '').trim();
      const vi = String(s?.vi || '').trim();
      if (!k || !p || !vi || !HANZI_RE.test(k)) return null;
      return { k, p, py, vi };
    })
    .filter(Boolean)
    .slice(0, 3);
  return { literal, note, similar, tip: String(raw.tip || '').trim() };
}

export async function explainCard({ key, model, card, signal, fetchImpl }) {
  const text = await callGemini({
    key,
    model,
    signal,
    fetchImpl,
    json: true,
    temperature: 0.6,
    maxTokens: 1400,
    timeoutMs: 35000,
    system: buildExplainSystem(),
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Vietnamese meaning: "${card.vi}"\nHán: "${card.k}"\nPinyin: "${card.py || ''}"\nPhiên âm bồi: "${card.p}"\nTopic: ${card.g || ''}`,
          },
        ],
      },
    ],
  });
  return sanitizeExplain(parseJsonLoose(text));
}

export async function testKey({ key, model, fetchImpl }) {
  const text = await callGemini({
    key,
    model,
    fetchImpl,
    temperature: 0,
    maxTokens: 64,
    timeoutMs: 30000,
    contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: OK' }] }],
  });
  return text.trim();
}
