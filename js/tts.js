import { AIError, mapHttpError } from './ai.js';
import { shortHash } from './text.js';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const INTERACTIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

export const TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
export const DEFAULT_TTS_MODEL = TTS_MODELS[0];
export const TTS_VOICE_REV = 2;
export const DEFAULT_TTS_VOICE = 'Sulafat';

export const TTS_VOICES = [
  { id: 'Orus', gender: 'nam', vi: 'trầm, chắc' },
  { id: 'Charon', gender: 'nam', vi: 'điềm tĩnh, kể chuyện' },
  { id: 'Fenrir', gender: 'nam', vi: 'hào hứng, sống động' },
  { id: 'Puck', gender: 'nam', vi: 'tươi, nhanh nhảu' },
  { id: 'Iapetus', gender: 'nam', vi: 'trong, rõ chữ' },
  { id: 'Enceladus', gender: 'nam', vi: 'trầm, thì thầm' },
  { id: 'Algieba', gender: 'nam', vi: 'êm, mượt' },
  { id: 'Alnilam', gender: 'nam', vi: 'vững, dứt khoát' },
  { id: 'Umbriel', gender: 'nam', vi: 'thong thả, dễ chịu' },
  { id: 'Algenib', gender: 'nam', vi: 'trầm khàn, dày' },
  { id: 'Rasalgethi', gender: 'nam', vi: 'truyền đạt, rành mạch' },
  { id: 'Schedar', gender: 'nam', vi: 'đều đặn, điềm đạm' },
  { id: 'Achird', gender: 'nam', vi: 'thân thiện, gần gũi' },
  { id: 'Zubenelgenubi', gender: 'nam', vi: 'tự nhiên, đời thường' },
  { id: 'Sadachbia', gender: 'nam', vi: 'linh hoạt, sôi nổi' },
  { id: 'Sadaltager', gender: 'nam', vi: 'uyên bác, chắc chắn' },
  { id: 'Kore', gender: 'nu', vi: 'vững, rõ ràng' },
  { id: 'Leda', gender: 'nu', vi: 'trẻ trung, tươi' },
  { id: 'Zephyr', gender: 'nu', vi: 'sáng, trong' },
  { id: 'Aoede', gender: 'nu', vi: 'nhẹ nhàng, tự nhiên' },
  { id: 'Callirrhoe', gender: 'nu', vi: 'dễ chịu, thoải mái' },
  { id: 'Autonoe', gender: 'nu', vi: 'sáng, tươi tắn' },
  { id: 'Despina', gender: 'nu', vi: 'mềm mại, êm tai' },
  { id: 'Erinome', gender: 'nu', vi: 'trong trẻo, rõ ràng' },
  { id: 'Laomedeia', gender: 'nu', vi: 'vui tươi, lanh lợi' },
  { id: 'Achernar', gender: 'nu', vi: 'dịu nhẹ, êm' },
  { id: 'Gacrux', gender: 'nu', vi: 'chững chạc, chín chắn' },
  { id: 'Pulcherrima', gender: 'nu', vi: 'dứt khoát, tiên phong' },
  { id: 'Vindemiatrix', gender: 'nu', vi: 'nhẹ nhàng, dịu dàng' },
  { id: 'Sulafat', gender: 'nu', vi: 'ấm áp, gần gũi' },
];

export const VOICE_GROUPS = [
  { id: 'nam', label: 'Giọng nam' },
  { id: 'nu', label: 'Giọng nữ' },
];

export function voicesByGender(gender) {
  return TTS_VOICES.filter((v) => v.gender === gender);
}

export function voiceLabel(id) {
  const v = TTS_VOICES.find((x) => x.id === id);
  return v ? `${v.id} — ${v.vi}` : String(id || DEFAULT_TTS_VOICE);
}

export function normalizeVoice(id) {
  return TTS_VOICES.some((v) => v.id === id) ? id : DEFAULT_TTS_VOICE;
}

/** Chọn giọng còn lại cho nhân vật thứ hai trong hội thoại: khác giọng chính và khác phe nam/nữ. */
export function partnerVoiceFor(voiceId) {
  const v = TTS_VOICES.find((x) => x.id === voiceId) || TTS_VOICES.find((x) => x.id === DEFAULT_TTS_VOICE);
  return v.gender === 'nu' ? 'Orus' : 'Sulafat';
}

export function ttsCacheKey(text, voice, model) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
  return `${model || DEFAULT_TTS_MODEL}|${voice || DEFAULT_TTS_VOICE}|${shortHash(t)}`;
}

export function b64ToBytes(b64) {
  const bin = atob(String(b64).replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Gắn header WAV 44 byte cho dữ liệu PCM 16-bit mono. */
export function wavFromPcm(pcm, rate = 24000) {
  const len = pcm.length;
  const out = new Uint8Array(44 + len);
  const view = new DataView(out.buffer);
  const tag = (off, s) => {
    for (let i = 0; i < s.length; i++) out[off + i] = s.charCodeAt(i);
  };
  tag(0, 'RIFF');
  view.setUint32(4, 36 + len, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, len, true);
  out.set(pcm, 44);
  return out;
}

async function ttsPost({ url, headers, body, timeoutMs, signal, fetchImpl }) {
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
      headers,
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch {
    if (signal?.aborted) throw new AIError('aborted', 'Đã dừng.');
    if (ctrl.signal.aborted) throw new AIError('timeout', 'Giọng đọc về hơi lâu. Thử lại nhé.');
    throw new AIError('network', 'Chưa kết nối được tới Google để lấy giọng đọc.');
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
    if (res.status === 400) mapped.code = 'invalid';
    const message =
      mapped.code === 'quota'
        ? 'Giọng người thật hết lượt miễn phí trong ngày — Trúc chuyển sang giọng trong máy.'
        : mapped.code === 'model' || mapped.code === 'invalid'
          ? 'Giọng đọc này chưa dùng được — Trúc chuyển sang giọng trong máy.'
          : mapped.message;
    throw new AIError(mapped.code, message);
  }
  return data;
}

async function ttsOnce({ key, model, voice, text, timeoutMs, signal, fetchImpl }) {
  const url = `${ENDPOINT}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(String(key).trim())}`;
  const body = {
    contents: [{ parts: [{ text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  };
  const data = await ttsPost({
    url,
    headers: { 'Content-Type': 'application/json' },
    body,
    timeoutMs,
    signal,
    fetchImpl,
  });

  const inline = (data?.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData)?.inlineData;
  if (!inline?.data) throw new AIError('empty', 'Giọng đọc chưa sinh ra được. Thử lại nhé.');

  const mime = String(inline.mimeType || '');
  const bytes = b64ToBytes(inline.data);
  if (mime.includes('wav')) return new Blob([bytes], { type: 'audio/wav' });
  const rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000;
  return new Blob([wavFromPcm(bytes, rate)], { type: 'audio/wav' });
}

async function dialogueOnce({ key, model, speakers, turns, timeoutMs, signal, fetchImpl }) {
  const body = {
    model,
    input: [
      {
        type: 'user_input',
        content: turns.map((t) => ({
          type: 'text',
          text: t.text,
          annotations: [{ type: 'speech_metadata', speaker: t.speaker }],
        })),
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: {
        speakers: speakers.map((s) => ({ speaker: s.speaker, voice: s.voice })),
      },
    },
  };
  const data = await ttsPost({
    url: INTERACTIONS_ENDPOINT,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(key).trim() },
    body,
    timeoutMs,
    signal,
    fetchImpl,
  });

  const blocks = (Array.isArray(data?.steps) ? data.steps : [])
    .filter((s) => s && s.type === 'model_output')
    .flatMap((s) => (Array.isArray(s.content) ? s.content : []))
    .filter((c) => c && c.type === 'audio' && c.data);
  const audio = blocks.length ? blocks[blocks.length - 1] : data?.output_audio;
  if (!audio?.data) throw new AIError('empty', 'Giọng đọc chưa sinh ra được. Thử lại nhé.');

  const mime = String(audio.mime_type || audio.mimeType || 'audio/wav');
  const bytes = b64ToBytes(audio.data);
  if (mime.includes('wav')) return new Blob([bytes], { type: 'audio/wav' });
  const rate = Number(audio.sample_rate) || Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000;
  return new Blob([wavFromPcm(bytes, rate)], { type: 'audio/wav' });
}

/** Sinh giọng đọc một đoạn; thử lần lượt các mô hình khi mô hình trước hết lượt / không nhận giọng. */
export async function geminiTts({
  key,
  models = [DEFAULT_TTS_MODEL],
  voice = DEFAULT_TTS_VOICE,
  text,
  timeoutMs = 30000,
  signal,
  fetchImpl = fetch,
  onAttempt,
}) {
  const content = String(text || '').trim();
  if (!content) throw new AIError('empty', 'Chưa có nội dung để đọc.');
  if (!String(key || '').trim()) {
    throw new AIError('nokey', 'Chưa có khoá AI. Thêm khoá Gemini trong Cài đặt nhé.');
  }
  const list = (Array.isArray(models) ? models : [DEFAULT_TTS_MODEL]).map((m) => String(m).trim()).filter(Boolean);
  if (!list.length) list.push(DEFAULT_TTS_MODEL);

  let last = null;
  for (const model of list) {
    try {
      const blob = await ttsOnce({ key, model, voice, text: content, timeoutMs, signal, fetchImpl });
      blob.ttsModel = model;
      blob.ttsVoice = voice;
      try {
        onAttempt?.({ model, voice, ok: true });
      } catch {
        /* ignore */
      }
      return blob;
    } catch (e) {
      try {
        onAttempt?.({ model, voice, ok: false, code: e?.code || 'error' });
      } catch {
        /* ignore */
      }
      if (e?.code === 'aborted' || e?.code === 'nokey' || e?.code === 'network') throw e;
      last = e;
    }
  }
  throw last || new AIError('empty', 'Giọng đọc chưa sinh ra được. Thử lại nhé.');
}

/**
 * Sinh giọng cho cả đoạn hội thoại trong một lượt (Gemini 3.8 Interactions API):
 * tối đa 2 giọng người khác nhau, mỗi lượt một người nói — giữ giọng ổn định từ đầu đến cuối đoạn.
 */
export async function geminiDialogueTts({
  key,
  models = [DEFAULT_TTS_MODEL],
  speakers = [],
  turns = [],
  timeoutMs = 60000,
  signal,
  fetchImpl = fetch,
  onAttempt,
}) {
  const listTurns = (Array.isArray(turns) ? turns : [])
    .map((t) => ({ speaker: String(t?.speaker || '').trim(), text: String(t?.text || '').trim() }))
    .filter((t) => t.speaker && t.text);
  if (!listTurns.length) throw new AIError('empty', 'Chưa có nội dung để đọc.');
  if (!String(key || '').trim()) {
    throw new AIError('nokey', 'Chưa có khoá AI. Thêm khoá Gemini trong Cài đặt nhé.');
  }
  const spk = (Array.isArray(speakers) ? speakers : [])
    .filter((s) => s?.speaker && s?.voice)
    .slice(0, 2)
    .map((s) => ({ speaker: String(s.speaker).trim(), voice: String(s.voice).trim() }));
  const used = new Set(listTurns.map((t) => t.speaker));
  const names = new Set(spk.map((s) => s.speaker));
  if (spk.length < 2 || [...used].some((name) => !names.has(name))) {
    throw new AIError('invalid', 'Giọng đọc này chưa dùng được — Trúc chuyển sang giọng trong máy.');
  }

  const list = (Array.isArray(models) ? models : [DEFAULT_TTS_MODEL]).map((m) => String(m).trim()).filter(Boolean);
  if (!list.length) list.push(DEFAULT_TTS_MODEL);

  const singleVoice = used.size === 1 ? spk.find((s) => s.speaker === [...used][0])?.voice || DEFAULT_TTS_VOICE : '';
  const tag = singleVoice || spk.map((x) => x.voice).join('+');
  let last = null;
  for (const model of list) {
    try {
      let blob;
      if (singleVoice) {
        blob = await ttsOnce({
          key,
          model,
          voice: singleVoice,
          text: listTurns.map((t) => t.text).join(' '),
          timeoutMs,
          signal,
          fetchImpl,
        });
      } else {
        blob = await dialogueOnce({ key, model, speakers: spk, turns: listTurns, timeoutMs, signal, fetchImpl });
      }
      blob.ttsModel = model;
      blob.ttsVoice = singleVoice || tag;
      try {
        onAttempt?.({ model, voice: blob.ttsVoice, ok: true, dialogue: true });
      } catch {
        /* ignore */
      }
      return blob;
    } catch (e) {
      try {
        onAttempt?.({ model, voice: tag, ok: false, code: e?.code || 'error', dialogue: true });
      } catch {
        /* ignore */
      }
      if (e?.code === 'aborted' || e?.code === 'nokey' || e?.code === 'network') throw e;
      last = e;
    }
  }
  throw last || new AIError('empty', 'Giọng đọc chưa sinh ra được. Thử lại nhé.');
}
