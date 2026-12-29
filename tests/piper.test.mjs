import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PIPER_PREFIX,
  DEFAULT_LOCAL_VOICE,
  PIPER_CACHE,
  PIPER_VOICES,
  PIPER_HOSTS,
  isLocalVoice,
  localVoiceId,
  localVoice,
  localVoiceLabel,
  localVoicesByGender,
  piperPath,
  piperSources,
  piperCacheKey,
  speechEngine,
  fallbackAfterGemini,
  wavFromSamples,
} from '../js/piper-voices.js';
import { piperSupported, piperStored } from '../js/piper.js';

test('giọng Piper tiếng Trung mặc định là nữ Huayan medium', () => {
  assert.equal(DEFAULT_LOCAL_VOICE, 'zh_CN-huayan-medium');
  assert.equal(PIPER_PREFIX, 'piper:');
  assert.equal(PIPER_CACHE, 'truc-piper-v1');
  assert.equal(PIPER_VOICES.length, 1);
  const v = PIPER_VOICES[0];
  assert.equal(v.id, DEFAULT_LOCAL_VOICE);
  assert.equal(v.gender, 'nu');
  assert.ok(v.name && v.vi);
  assert.equal(localVoice(DEFAULT_LOCAL_VOICE).id, DEFAULT_LOCAL_VOICE);
  assert.equal(localVoice(PIPER_PREFIX + DEFAULT_LOCAL_VOICE).id, DEFAULT_LOCAL_VOICE);
  assert.equal(localVoice('khong-co'), null);
  assert.ok(localVoiceLabel(DEFAULT_LOCAL_VOICE).includes('Huayan'));
  assert.equal(localVoicesByGender('nu').length, 1);
  assert.equal(localVoicesByGender('nam').length, 0);
  assert.equal(isLocalVoice(PIPER_PREFIX + 'abc'), true);
  assert.equal(isLocalVoice('Sulafat'), false);
  assert.equal(localVoiceId(PIPER_PREFIX + 'zh_CN-huayan-medium'), 'zh_CN-huayan-medium');
  assert.equal(localVoiceId('Sulafat'), '');
});

test('piperPath dựng đúng đường dẫn mô hình trên Hugging Face', () => {
  assert.equal(
    piperPath('zh_CN-huayan-medium'),
    'zh/zh_CN/huayan/medium/zh_CN-huayan-medium.onnx'
  );
  assert.equal(piperPath('en_US-ryan-medium'), 'en/en_US/ryan/medium/en_US-ryan-medium.onnx');
  assert.equal(piperPath('vi_VN-vais1000-medium'), 'vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium.onnx');
  assert.equal(piperPath('khong-hop-le'), '');
  assert.equal(piperPath(''), '');
});

test('piperSources trả model + config theo từng host, ưu tiên diffusionstudio rồi rhasspy', () => {
  assert.ok(PIPER_HOSTS.length >= 2);
  assert.ok(PIPER_HOSTS[0].includes('huggingface.co'));
  const src = piperSources(DEFAULT_LOCAL_VOICE);
  assert.equal(src.length, PIPER_HOSTS.length);
  assert.equal(
    src[0].model,
    `${PIPER_HOSTS[0]}/zh/zh_CN/huayan/medium/zh_CN-huayan-medium.onnx`
  );
  assert.equal(src[0].config, `${src[0].model}.json`);
  for (const s of src) {
    assert.match(s.model, /^https:\/\//);
    assert.equal(s.config, s.model + '.json');
  }
  assert.deepEqual(piperSources('khong-hop-le'), []);
});

test('piperCacheKey lưu mô hình theo origin và đuôi tệp đúng', () => {
  const origin = 'http://127.0.0.1:4176';
  assert.equal(
    piperCacheKey(origin, DEFAULT_LOCAL_VOICE, 'model'),
    `${origin}/__piper/zh_CN-huayan-medium.onnx`
  );
  assert.equal(
    piperCacheKey(origin, DEFAULT_LOCAL_VOICE, 'config'),
    `${origin}/__piper/zh_CN-huayan-medium.onnx.json`
  );
});

test('speechEngine chọn giọng ưu tiên: Piper chọn tay → Gemini → Piper đã tải → máy', () => {
  const local = PIPER_PREFIX + DEFAULT_LOCAL_VOICE;
  assert.equal(
    speechEngine({ voice: local, hasAI: true, online: true, localSupported: true, localStored: true }),
    'local'
  );
  assert.equal(
    speechEngine({ voice: local, hasAI: true, online: false, localSupported: true, localStored: true }),
    'local'
  );
  assert.equal(
    speechEngine({ voice: local, hasAI: false, online: false, localSupported: false, localStored: true }),
    'machine'
  );
  assert.equal(
    speechEngine({ voice: local, hasAI: false, online: true, localSupported: true, localStored: false }),
    'local'
  );
  assert.equal(
    speechEngine({ voice: 'Sulafat', hasAI: true, online: true, geminiDown: false, localSupported: true, localStored: true }),
    'gemini'
  );
  assert.equal(
    speechEngine({ voice: 'Sulafat', hasAI: false, online: true, geminiDown: false, localSupported: true, localStored: true }),
    'local'
  );
  assert.equal(
    speechEngine({ voice: 'Sulafat', hasAI: true, online: true, geminiDown: true, localSupported: true, localStored: false }),
    'machine'
  );
  assert.equal(
    speechEngine({ voice: 'Sulafat', hasAI: false, online: true, localSupported: false, localStored: false }),
    'machine'
  );
});

test('fallbackAfterGemini rơi về Piper nếu đã có hoặc có mạng, không thì giọng máy', () => {
  assert.equal(fallbackAfterGemini({ online: true, localSupported: true, localStored: false }), 'local');
  assert.equal(fallbackAfterGemini({ online: false, localSupported: true, localStored: true }), 'local');
  assert.equal(fallbackAfterGemini({ online: false, localSupported: true, localStored: false }), 'machine');
  assert.equal(fallbackAfterGemini({ online: true, localSupported: false, localStored: true }), 'machine');
});

test('wavFromSamples gói mẫu Float32 thành WAV 16-bit mono chuẩn', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const wav = wavFromSamples(samples, 22050);
  assert.equal(wav.length, 44 + samples.length * 2);
  const view = new DataView(wav.buffer);
  const ascii = (o, n) => String.fromCharCode(...wav.slice(o, o + n));
  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(view.getUint32(4, true), 36 + samples.length * 2);
  assert.equal(ascii(8, 4), 'WAVE');
  assert.equal(ascii(12, 4), 'fmt ');
  assert.equal(view.getUint32(16, true), 16);
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 22050);
  assert.equal(view.getUint32(28, true), 22050 * 2);
  assert.equal(view.getUint16(32, true), 2);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(ascii(36, 4), 'data');
  assert.equal(view.getUint32(40, true), samples.length * 2);
  assert.equal(view.getInt16(44, true), 0);
  assert.equal(view.getInt16(46, true), Math.round(0.5 * 32767));
  assert.equal(view.getInt16(48, true), Math.round(-0.5 * 32768));
  assert.equal(view.getInt16(50, true), 32767);
  assert.equal(view.getInt16(52, true), -32768);

  const def = new DataView(wavFromSamples(Float32Array.from([0])).buffer);
  assert.equal(def.getUint32(24, true), 22050);
  const nan = new DataView(wavFromSamples(Float32Array.from([NaN, 2, -2]), 16000).buffer);
  assert.equal(nan.getUint32(24, true), 16000);
  assert.equal(nan.getInt16(44, true), 0);
  assert.equal(nan.getInt16(46, true), 32767);
  assert.equal(nan.getInt16(48, true), -32768);
});

test('piperSupported và piperStored trả false an toàn ngoài trình duyệt', async () => {
  assert.equal(piperSupported(), false);
  assert.equal(await piperStored(DEFAULT_LOCAL_VOICE), false);
  assert.equal(await piperStored(''), false);
});
