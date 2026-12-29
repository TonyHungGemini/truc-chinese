/**
 * Worker chạy giọng đọc miễn phí Piper ngay trong máy:
 * espeak-ng (phonemize) + ONNX Runtime Web + mô hình VITS.
 * Mô hình chỉ tải một lần từ Hugging Face rồi lưu vào Cache Storage.
 */
import * as ortModule from '../tts/piper/ort.wasm.min.js';
import { createPiperPhonemize } from '../tts/piper/phonemize.js';
import {
  PIPER_CACHE,
  piperCacheKey,
  piperSources,
  wavFromSamples,
} from './piper-voices.js';

const ort = ortModule.default || ortModule;
const VENDOR = new URL('../tts/piper/', import.meta.url).href;
const PHONEMIZE_WASM = new URL('piper_phonemize.wasm', VENDOR).href;
const PHONEMIZE_DATA = new URL('piper_phonemize.data', VENDOR).href;

ort.env.wasm.wasmPaths = VENDOR;
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;

/** @type {{ voiceId: string, session: any, cfg: any } | null} */
let current = null;
let queue = Promise.resolve();

function post(msg, transfer) {
  self.postMessage(msg, transfer || []);
}

async function readCachedOrFetch(cacheKey, urls, kind, onProgress) {
  const cache = await caches.open(PIPER_CACHE);
  const hit = await cache.match(cacheKey);
  if (hit) return await hit.arrayBuffer();

  let lastErr = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get('Content-Length')) || 0;
      const type = kind === 'config' ? 'application/json' : 'application/octet-stream';
      const reader = res.body.getReader();
      const chunks = [];
      let loaded = 0;
      let lastTick = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        const now = Date.now();
        if (onProgress && (now - lastTick > 200 || (total && loaded === total))) {
          lastTick = now;
          onProgress(loaded, total);
        }
      }
      const blob = new Blob(chunks, { type });
      try {
        await cache.put(cacheKey, new Response(blob, { headers: { 'Content-Type': type } }));
      } catch {
        /* hết dung lượng: vẫn dùng được trong phiên này */
      }
      return await blob.arrayBuffer();
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(`Không tải được giọng miễn phí (${lastErr?.message || 'lỗi mạng'}).`);
}

async function loadVoice(voiceId, onProgress) {
  if (current && current.voiceId === voiceId) return current;
  const sources = piperSources(voiceId);
  if (!sources.length) throw new Error('Giọng miễn phí này chưa hỗ trợ.');
  if (current) {
    try {
      await current.session.release();
    } catch {
      /* ignore */
    }
    current = null;
  }
  onProgress({ phase: 'config' });
  const origin = self.location.origin;
  const cfgBuf = await readCachedOrFetch(
    piperCacheKey(origin, voiceId, 'config'),
    sources.map((s) => s.config),
    'config',
    null
  );
  const cfg = JSON.parse(new TextDecoder().decode(cfgBuf));
  const modelBuf = await readCachedOrFetch(
    piperCacheKey(origin, voiceId, 'model'),
    sources.map((s) => s.model),
    'model',
    (loaded, total) => onProgress({ phase: 'download', loaded, total })
  );
  onProgress({ phase: 'load' });
  const session = await ort.InferenceSession.create(new Uint8Array(modelBuf), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  current = { voiceId, session, cfg };
  return current;
}

function phonemize(text, espeakVoice) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ok = (ids) => {
      if (settled) return;
      settled = true;
      resolve(ids);
    };
    const fail = (e) => {
      if (settled) return;
      settled = true;
      reject(e instanceof Error ? e : new Error(String(e)));
    };
    createPiperPhonemize({
      print: (data) => {
        try {
          const parsed = JSON.parse(data);
          if (parsed && Array.isArray(parsed.phoneme_ids) && parsed.phoneme_ids.length) ok(parsed.phoneme_ids);
        } catch {
          /* espeak còn in vài dòng khác, bỏ qua */
        }
      },
      printErr: () => {},
      locateFile: (url) => {
        if (url.endsWith('.wasm')) return PHONEMIZE_WASM;
        if (url.endsWith('.data')) return PHONEMIZE_DATA;
        return url;
      },
    })
      .then((mod) => {
        try {
          mod.callMain([
            '-l',
            espeakVoice || 'cmn',
            '--input',
            JSON.stringify([{ text }]),
            '--espeak_data',
            '/espeak-ng-data',
          ]);
        } catch (e) {
          if (!settled) fail(e);
        }
        if (!settled) fail(new Error('Không tách được âm tiếng Trung.'));
      })
      .catch(fail);
  });
}

async function synth(voiceId, text, onProgress) {
  const t0 = Date.now();
  const { session, cfg } = await loadVoice(voiceId, onProgress);
  onProgress({ phase: 'synth' });
  const ids = await phonemize(text, cfg?.espeak?.voice);
  const inf = cfg?.inference || {};
  const noiseScale = Number(inf.noise_scale ?? 0.667);
  const lengthScale = Number(inf.length_scale ?? 1);
  const noiseW = Number(inf.noise_w ?? 0.8);
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids, (x) => BigInt(x)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([noiseScale, lengthScale, noiseW]), [3]),
  };
  if (cfg?.speaker_id_map && Object.keys(cfg.speaker_id_map).length) {
    feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  }
  const out = await session.run(feeds);
  const pcm = out.output?.data;
  if (!pcm || !pcm.length) throw new Error('Giọng miễn phí chưa tạo được âm thanh.');
  const rate = Number(cfg?.audio?.sample_rate) || 22050;
  const wav = wavFromSamples(pcm, rate);
  return { wav, ms: Date.now() - t0, samples: pcm.length, rate };
}

self.addEventListener('message', (e) => {
  const msg = e.data || {};
  if (msg.type !== 'synth') return;
  const id = msg.id;
  const onProgress = (progress) => post({ id, type: 'progress', progress });
  queue = queue
    .then(async () => {
      try {
        const res = await synth(msg.voiceId, msg.text, onProgress);
        post(
          { id, type: 'done', wav: res.wav.buffer, ms: res.ms, samples: res.samples, rate: res.rate },
          [res.wav.buffer]
        );
      } catch (err) {
        post({ id, type: 'error', message: err?.message || 'Giọng miễn phí gặp lỗi.' });
      }
    })
    .catch(() => {});
});
