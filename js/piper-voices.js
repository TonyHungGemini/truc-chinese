/**
 * Giọng đọc miễn phí Piper (mã nguồn mở, chạy ngay trong máy).
 * Danh sách giọng, đường dẫn tải mô hình từ Hugging Face và vài hàm thuần
 * dùng chung cho worker + app + kiểm thử.
 */

export const PIPER_PREFIX = 'piper:';
export const DEFAULT_LOCAL_VOICE = 'zh_CN-huayan-medium';
export const PIPER_CACHE = 'truc-piper-v1';

/** Giọng Piper tiếng Trung (phổ thông), ~63 MB và chỉ tải khi người dùng bấm tải. */
export const PIPER_VOICES = [
  { id: 'zh_CN-huayan-medium', name: 'Huayan', gender: 'nu', vi: 'nữ, giọng phổ thông chuẩn, rõ chữ', license: 'Xem MODEL_CARD (nguồn HuaYan_TTS)' },
];

export const PIPER_HOSTS = [
  'https://huggingface.co/diffusionstudio/piper-voices/resolve/main',
  'https://huggingface.co/rhasspy/piper-voices/resolve/main',
];

export function isLocalVoice(voice) {
  return String(voice || '').startsWith(PIPER_PREFIX);
}

export function localVoiceId(voice) {
  const s = String(voice || '');
  return isLocalVoice(s) ? s.slice(PIPER_PREFIX.length) : '';
}

export function localVoice(voiceId) {
  const id = localVoiceId(voiceId) || String(voiceId || '');
  return PIPER_VOICES.find((v) => v.id === id) || null;
}

export function localVoiceLabel(voiceId) {
  const v = localVoice(voiceId);
  return v ? `${v.name} — ${v.vi}` : String(voiceId || DEFAULT_LOCAL_VOICE);
}

export function localVoicesByGender(gender) {
  return PIPER_VOICES.filter((v) => v.gender === gender);
}

/** en_US-ryan-medium → en/en_US/ryan/medium/en_US-ryan-medium.onnx */
export function piperPath(voiceId) {
  const m = /^([a-z]{2})_([A-Z]{2})-([a-z0-9_]+)-(x_low|low|medium|high)$/.exec(String(voiceId || ''));
  if (!m) return '';
  const [, lang, region, name, quality] = m;
  return `${lang}/${lang}_${region}/${name}/${quality}/${lang}_${region}-${name}-${quality}.onnx`;
}

/** Các nguồn tải mô hình (và tệp cấu hình đi kèm), ưu tiên nguồn đầu tiên. */
export function piperSources(voiceId) {
  const path = piperPath(voiceId);
  if (!path) return [];
  return PIPER_HOSTS.map((host) => ({
    model: `${host}/${path}`,
    config: `${host}/${path}.json`,
  }));
}

/** Khoá lưu trong Cache Storage cho mô hình đã tải (luôn cùng origin). */
export function piperCacheKey(origin, voiceId, kind) {
  return `${origin}/__piper/${encodeURIComponent(voiceId)}.${kind === 'config' ? 'onnx.json' : 'onnx'}`;
}

/**
 * Chọn nguồn đọc cho một đoạn:
 * - giọng miễn phí được chọn → đọc trong máy (khi trình duyệt hỗ trợ)
 * - giọng Gemini → Gemini khi có khoá, có mạng và chưa hết lượt hôm nay
 * - còn lại → giọng miễn phí đã tải sẵn (nếu có), không thì giọng trong máy
 */
export function speechEngine({ voice, hasAI, online, geminiDown, localSupported, localStored }) {
  if (isLocalVoice(voice)) {
    if (!localSupported) return 'machine';
    if (!online && !localStored) return 'machine';
    return 'local';
  }
  if (hasAI && online && !geminiDown) return 'gemini';
  if (localSupported && localStored) return 'local';
  return 'machine';
}

/** Khi Gemini lỗi giữa chừng (hết lượt, đổi giọng, mất mạng). */
export function fallbackAfterGemini({ online, localSupported, localStored }) {
  if (localSupported && (localStored || online)) return 'local';
  return 'machine';
}

/** Đổi mảng mẫu Float32 (−1..1) thành tệp WAV 16-bit mono. */
export function wavFromSamples(samples, rate = 22050) {
  const n = samples.length;
  const dataLen = n * 2;
  const out = new Uint8Array(44 + dataLen);
  const view = new DataView(out.buffer);
  const tag = (off, s) => {
    for (let i = 0; i < s.length; i++) out[off + i] = s.charCodeAt(i);
  };
  tag(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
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
  view.setUint32(40, dataLen, true);
  let p = 44;
  for (let i = 0; i < n; i++) {
    let v = Number(samples[i]);
    if (!Number.isFinite(v)) v = 0;
    v = Math.max(-1, Math.min(1, v));
    view.setInt16(p, Math.round(v < 0 ? v * 32768 : v * 32767), true);
    p += 2;
  }
  return out;
}
