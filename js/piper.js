/**
 * Cầu nối giữa app và worker giọng miễn phí Piper.
 * Gọi piperSynth(voiceId, text) → nhận WAV; kiểm tra giọng đã tải sẵn chưa.
 */
import { PIPER_CACHE, piperCacheKey, localVoiceId } from './piper-voices.js';

let worker = null;
let nextId = 1;
const pending = new Map();

export function piperSupported() {
  return (
    typeof Worker !== 'undefined' &&
    typeof WebAssembly !== 'undefined' &&
    typeof fetch !== 'undefined' &&
    typeof caches !== 'undefined'
  );
}

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./piper.worker.js', import.meta.url), { type: 'module' });
  worker.addEventListener('message', (e) => {
    const msg = e.data || {};
    const job = pending.get(msg.id);
    if (!job) return;
    if (msg.type === 'progress') {
      job.onProgress?.(msg.progress || {});
      return;
    }
    pending.delete(msg.id);
    if (msg.type === 'done') {
      job.resolve({ wav: msg.wav, ms: msg.ms, samples: msg.samples, rate: msg.rate });
    } else {
      job.reject(new Error(msg.message || 'Giọng miễn phí gặp lỗi.'));
    }
  });
  worker.addEventListener('error', (e) => {
    const err = new Error(e?.message || 'Giọng miễn phí gặp lỗi.');
    for (const [, job] of pending) job.reject(err);
    pending.clear();
    try {
      worker.terminate();
    } catch {
      /* ignore */
    }
    worker = null;
  });
  return worker;
}

/** Tạo giọng đọc miễn phí trong máy. onProgress({phase, loaded, total}). */
export function piperSynth(voiceId, text, { onProgress } = {}) {
  if (!piperSupported()) {
    return Promise.reject(new Error('Trình duyệt này chưa chạy được giọng miễn phí.'));
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    try {
      ensureWorker().postMessage({ id, type: 'synth', voiceId, text });
    } catch (e) {
      pending.delete(id);
      reject(e);
    }
  });
}

/** Giọng đã tải và lưu sẵn trong máy chưa. */
export async function piperStored(voiceId) {
  const id = localVoiceId(voiceId) || String(voiceId || '');
  if (!id || typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(PIPER_CACHE);
    const origin = typeof location !== 'undefined' ? location.origin : '';
    const [model, config] = await Promise.all([
      cache.match(piperCacheKey(origin, id, 'model')),
      cache.match(piperCacheKey(origin, id, 'config')),
    ]);
    return !!(model && config);
  } catch {
    return false;
  }
}
