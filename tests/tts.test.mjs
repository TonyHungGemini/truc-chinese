import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TTS_MODELS,
  DEFAULT_TTS_MODEL,
  TTS_VOICE_REV,
  DEFAULT_TTS_VOICE,
  TTS_VOICES,
  VOICE_GROUPS,
  voicesByGender,
  voiceLabel,
  normalizeVoice,
  partnerVoiceFor,
  ttsCacheKey,
  b64ToBytes,
  wavFromPcm,
  geminiTts,
  geminiDialogueTts,
} from '../js/tts.js';
import { AIError } from '../js/ai.js';

const b64 = (bytes) => Buffer.from(bytes).toString('base64');

function jsonRes(status, data) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}
function okAudio(data, mimeType) {
  return jsonRes(200, { candidates: [{ content: { parts: [{ inlineData: { mimeType, data } }] } }] });
}
function captureFetch(responder) {
  const calls = [];
  const fn = async (url, init) => {
    const call = { url, body: init?.body ? JSON.parse(init.body) : null, init };
    calls.push(call);
    return typeof responder === 'function' ? responder(call, calls.length) : await responder;
  };
  fn.calls = calls;
  return fn;
}
async function expectCode(promise, code) {
  try {
    await promise;
  } catch (e) {
    assert.ok(e instanceof AIError, 'phải là AIError');
    assert.equal(e.code, code);
    return e;
  }
  assert.fail('phải ném lỗi code ' + code);
}

test('danh sách giọng đọc và mô hình TTS đúng hình dạng', () => {
  assert.equal(TTS_MODELS.length, 2);
  assert.equal(DEFAULT_TTS_MODEL, TTS_MODELS[0]);
  assert.equal(DEFAULT_TTS_VOICE, 'Sulafat');
  assert.equal(TTS_VOICE_REV, 2);
  assert.equal(TTS_VOICES.length, 30);
  assert.equal(new Set(TTS_VOICES.map((v) => v.id)).size, 30);
  assert.equal(voicesByGender('nam').length, 16);
  assert.equal(voicesByGender('nu').length, 14);
  assert.deepEqual(voicesByGender('nam').map((v) => v.id), [
    'Orus',
    'Charon',
    'Fenrir',
    'Puck',
    'Iapetus',
    'Enceladus',
    'Algieba',
    'Alnilam',
    'Umbriel',
    'Algenib',
    'Rasalgethi',
    'Schedar',
    'Achird',
    'Zubenelgenubi',
    'Sadachbia',
    'Sadaltager',
  ]);
  assert.deepEqual(voicesByGender('nu').map((v) => v.id).sort(), [
    'Achernar',
    'Aoede',
    'Autonoe',
    'Callirrhoe',
    'Despina',
    'Erinome',
    'Gacrux',
    'Kore',
    'Laomedeia',
    'Leda',
    'Pulcherrima',
    'Sulafat',
    'Vindemiatrix',
    'Zephyr',
  ]);
  assert.equal(voicesByGender('nu').at(-1).id, DEFAULT_TTS_VOICE);
  assert.deepEqual(VOICE_GROUPS.map((g) => g.id), ['nam', 'nu']);
  for (const v of TTS_VOICES) assert.ok(v.gender === 'nam' || v.gender === 'nu');
});

test('voiceLabel hiển thị tên và mô tả giọng', () => {
  assert.equal(voiceLabel('Kore'), 'Kore — vững, rõ ràng');
  assert.equal(voiceLabel('Orus'), 'Orus — trầm, chắc');
  assert.equal(voiceLabel('Sulafat'), 'Sulafat — ấm áp, gần gũi');
  assert.equal(voiceLabel('CustomX'), 'CustomX');
  assert.equal(voiceLabel(''), DEFAULT_TTS_VOICE);
  assert.equal(voiceLabel(undefined), DEFAULT_TTS_VOICE);
});

test('normalizeVoice và partnerVoiceFor chọn giọng hợp lệ, khác phe nam/nữ', () => {
  assert.equal(normalizeVoice('Kore'), 'Kore');
  assert.equal(normalizeVoice('KhongCo'), DEFAULT_TTS_VOICE);
  assert.equal(normalizeVoice(''), DEFAULT_TTS_VOICE);

  assert.equal(partnerVoiceFor(DEFAULT_TTS_VOICE), 'Orus');
  assert.equal(partnerVoiceFor('Orus'), 'Sulafat');
  assert.equal(partnerVoiceFor('KhongCo'), 'Orus');
  const byId = new Map(TTS_VOICES.map((v) => [v.id, v]));
  for (const v of TTS_VOICES) {
    const partner = byId.get(partnerVoiceFor(v.id));
    assert.ok(partner, `giọng đối của ${v.id} phải có trong danh sách`);
    assert.notEqual(partner.gender, v.gender);
    assert.notEqual(partner.id, v.id);
  }
});

test('ttsCacheKey bỏ khoảng trắng, không phân biệt hoa thường, tách theo giọng và mô hình', () => {
  const a = ttsCacheKey('  Xin   Chào ', 'Kore');
  const b = ttsCacheKey('xin chào', 'Kore');
  assert.equal(a, b);
  assert.ok(a.startsWith(`${DEFAULT_TTS_MODEL}|Kore|`));
  assert.notEqual(a, ttsCacheKey('xin chào', 'Leda'));
  assert.notEqual(a, ttsCacheKey('xin chào', 'Kore', 'gemini-other-tts'));
  assert.equal(ttsCacheKey('abc'), ttsCacheKey('abc', DEFAULT_TTS_VOICE, DEFAULT_TTS_MODEL));
  assert.match(a.split('|')[2], /^[0-9a-z]+$/);
});

test('b64ToBytes giải mã base64 kể cả có xuống dòng', () => {
  const raw = [0, 1, 127, 128, 254, 255];
  const encoded = b64(raw);
  const withBreaks = encoded.slice(0, 4) + '\n' + encoded.slice(4);
  assert.deepEqual([...b64ToBytes(encoded)], raw);
  assert.deepEqual([...b64ToBytes(withBreaks)], raw);
  assert.deepEqual([...b64ToBytes('')], []);
});

test('wavFromPcm gắn header RIFF/WAVE 44 byte chuẩn PCM 16-bit mono', () => {
  const pcm = new Uint8Array([1, 2, 3, 4, 5]);
  const out = wavFromPcm(pcm, 24000);
  assert.equal(out.length, 49);
  const view = new DataView(out.buffer);
  const ascii = (o, n) => String.fromCharCode(...out.slice(o, o + n));
  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(view.getUint32(4, true), 36 + 5);
  assert.equal(ascii(8, 4), 'WAVE');
  assert.equal(ascii(12, 4), 'fmt ');
  assert.equal(view.getUint32(16, true), 16);
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 24000);
  assert.equal(view.getUint32(28, true), 48000);
  assert.equal(view.getUint16(32, true), 2);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(ascii(36, 4), 'data');
  assert.equal(view.getUint32(40, true), 5);
  assert.deepEqual([...out.slice(44)], [1, 2, 3, 4, 5]);

  const custom = wavFromPcm(pcm, 16000);
  const v2 = new DataView(custom.buffer);
  assert.equal(v2.getUint32(24, true), 16000);
  assert.equal(v2.getUint32(28, true), 32000);

  const def = new DataView(wavFromPcm(pcm).buffer);
  assert.equal(def.getUint32(24, true), 24000);
});

test('geminiTts từ chối đầu vào rỗng hoặc thiếu khoá', async () => {
  const e1 = await expectCode(geminiTts({ key: 'k', text: '   ' }), 'empty');
  assert.equal(e1.message, 'Chưa có nội dung để đọc.');
  const e2 = await expectCode(geminiTts({ key: '', text: '你好' }), 'nokey');
  assert.equal(e2.message, 'Chưa có khoá AI. Thêm khoá Gemini trong Cài đặt nhé.');
});

test('geminiTts gửi đúng yêu cầu AUDIO và trả blob wav khi API trả wav sẵn', async () => {
  const bytes = [10, 20, 30, 40];
  const f = captureFetch(okAudio(b64(bytes), 'audio/wav'));
  const blob = await geminiTts({ key: ' k1 ', text: '  你好  ', fetchImpl: f });
  assert.equal(blob.type, 'audio/wav');
  assert.equal(blob.size, 4);
  assert.equal(blob.ttsModel, DEFAULT_TTS_MODEL);
  assert.equal(blob.ttsVoice, DEFAULT_TTS_VOICE);
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], bytes);
  assert.equal(f.calls.length, 1);
  assert.equal(
    f.calls[0].url,
    `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_TTS_MODEL}:generateContent?key=k1`
  );
  const body = f.calls[0].body;
  assert.equal(body.contents[0].parts[0].text, '你好');
  assert.deepEqual(body.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, DEFAULT_TTS_VOICE);
});

test('geminiTts gói PCM thô thành WAV với đúng tần số lấy từ mimeType', async () => {
  const bytes = [5, 6, 7, 8];
  const f1 = captureFetch(okAudio(b64(bytes), 'audio/L16;codec=pcm;rate=24000'));
  const b1 = await geminiTts({ key: 'k', text: '好', voice: 'Leda', fetchImpl: f1 });
  assert.equal(b1.type, 'audio/wav');
  assert.equal(b1.size, 48);
  const u1 = new Uint8Array(await b1.arrayBuffer());
  assert.equal(String.fromCharCode(...u1.slice(0, 4)), 'RIFF');
  assert.equal(new DataView(u1.buffer).getUint32(24, true), 24000);
  assert.deepEqual([...u1.slice(44)], bytes);
  assert.equal(f1.calls[0].body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Leda');

  const f2 = captureFetch(okAudio(b64(bytes), 'audio/L16;rate=16000'));
  const b2 = await geminiTts({ key: 'k', text: '好', fetchImpl: f2 });
  const u2 = new Uint8Array(await b2.arrayBuffer());
  assert.equal(new DataView(u2.buffer).getUint32(24, true), 16000);

  const f3 = captureFetch(okAudio(b64(bytes), 'audio/pcm'));
  const b3 = await geminiTts({ key: 'k', text: '好', fetchImpl: f3 });
  assert.equal(b3.size, 48);
  const u3 = new Uint8Array(await b3.arrayBuffer());
  assert.equal(new DataView(u3.buffer).getUint32(24, true), 24000);
});

test('geminiTts thử mô hình kế tiếp khi mô hình đầu không nhận giọng', async () => {
  const f = captureFetch((call, n) =>
    n === 1 ? jsonRes(400, { error: { message: 'bad' } }) : okAudio(b64([1, 2]), 'audio/wav')
  );
  const blob = await geminiTts({ key: 'k', models: ['m1', 'm2'], text: '好', fetchImpl: f });
  assert.equal(blob.size, 2);
  assert.equal(blob.ttsModel, 'm2');
  assert.equal(f.calls.length, 2);
  assert.ok(f.calls[0].url.includes('/m1:generateContent'));
  assert.ok(f.calls[1].url.includes('/m2:generateContent'));
});

test('geminiTts dịch mã lỗi 400/404/429/5xx sang thông điệp chuyển giọng dự phòng', async () => {
  const e400 = await expectCode(
    geminiTts({ key: 'k', models: ['m1'], text: '好', fetchImpl: captureFetch(() => jsonRes(400, {})) }),
    'invalid'
  );
  assert.equal(e400.message, 'Giọng đọc này chưa dùng được — Trúc chuyển sang giọng trong máy.');

  const e404 = await expectCode(
    geminiTts({ key: 'k', models: ['m1'], text: '好', fetchImpl: captureFetch(() => jsonRes(404, {})) }),
    'model'
  );
  assert.equal(e404.message, 'Giọng đọc này chưa dùng được — Trúc chuyển sang giọng trong máy.');

  const e429 = await expectCode(
    geminiTts({ key: 'k', models: ['m1'], text: '好', fetchImpl: captureFetch(() => jsonRes(429, {})) }),
    'quota'
  );
  assert.equal(e429.message, 'Giọng người thật hết lượt miễn phí trong ngày — Trúc chuyển sang giọng trong máy.');

  const e500 = await expectCode(
    geminiTts({ key: 'k', models: ['m1'], text: '好', fetchImpl: captureFetch(() => jsonRes(503, {})) }),
    'server'
  );
  assert.equal(e500.message, 'Máy chủ AI đang bận. Thử lại sau một lát nhé.');
});

test('geminiTts báo lỗi khi API trả về không có dữ liệu âm thanh', async () => {
  const f = captureFetch(jsonRes(200, { candidates: [{ content: { parts: [{ text: 'không có audio' }] } }] }));
  const e = await expectCode(geminiTts({ key: 'k', text: '好', fetchImpl: f }), 'empty');
  assert.equal(e.message, 'Giọng đọc chưa sinh ra được. Thử lại nhé.');
});

test('geminiTts không thử lại khi lỗi mạng hoặc bị huỷ', async () => {
  const f = captureFetch(() => {
    throw new TypeError('offline');
  });
  const e = await expectCode(geminiTts({ key: 'k', models: ['m1', 'm2'], text: '好', fetchImpl: f }), 'network');
  assert.ok(e.message.includes('Chưa kết nối được tới Google'));
  assert.equal(f.calls.length, 1);

  const slow = (url, init) =>
    new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('aborted')));
    });
  const ac = new AbortController();
  const p = geminiTts({ key: 'k', models: ['m1', 'm2'], text: '好', signal: ac.signal, fetchImpl: slow });
  ac.abort();
  const e2 = await expectCode(p, 'aborted');
  assert.equal(e2.message, 'Đã dừng.');
});

test('geminiTts dùng mô hình mặc định khi danh sách models rỗng', async () => {
  const f = captureFetch(okAudio(b64([9]), 'audio/wav'));
  await geminiTts({ key: 'k', models: [], text: '好', fetchImpl: f });
  assert.ok(f.calls[0].url.includes(`/${DEFAULT_TTS_MODEL}:generateContent`));
});

function okDialogue(data, mimeType) {
  const audio = { type: 'audio', data };
  if (mimeType !== undefined) audio.mime_type = mimeType;
  return jsonRes(200, {
    steps: [
      { type: 'model_call', content: [] },
      { type: 'model_output', content: [audio] },
    ],
  });
}

const DIALOGUE_SPEAKERS = [
  { speaker: 'A', voice: 'Sulafat' },
  { speaker: 'B', voice: 'Orus' },
];
const DIALOGUE_TURNS = [
  { speaker: 'A', text: '你好' },
  { speaker: 'B', text: '谢谢' },
];

test('geminiDialogueTts gửi đúng yêu cầu hội thoại 2 giọng và trả blob wav', async () => {
  const bytes = [1, 2, 3, 4, 5];
  const f = captureFetch(okDialogue(b64(bytes), 'audio/wav'));
  const blob = await geminiDialogueTts({
    key: ' k9 ',
    speakers: DIALOGUE_SPEAKERS,
    turns: DIALOGUE_TURNS,
    fetchImpl: f,
  });
  assert.equal(blob.type, 'audio/wav');
  assert.equal(blob.size, 5);
  assert.equal(blob.ttsModel, DEFAULT_TTS_MODEL);
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], bytes);
  assert.equal(f.calls.length, 1);
  const call = f.calls[0];
  assert.equal(call.url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
  assert.equal(call.init.headers['x-goog-api-key'], 'k9');
  assert.equal(call.init.headers['Content-Type'], 'application/json');
  assert.equal(call.body.model, DEFAULT_TTS_MODEL);
  assert.deepEqual(call.body.response_format, { type: 'audio' });
  assert.deepEqual(call.body.generation_config.speech_config.speakers, DIALOGUE_SPEAKERS);
  assert.equal(call.body.input[0].type, 'user_input');
  const content = call.body.input[0].content;
  assert.equal(content.length, 2);
  assert.equal(content[0].type, 'text');
  assert.equal(content[0].text, '你好');
  assert.deepEqual(content[0].annotations, [{ type: 'speech_metadata', speaker: 'A' }]);
  assert.equal(content[1].text, '谢谢');
  assert.deepEqual(content[1].annotations, [{ type: 'speech_metadata', speaker: 'B' }]);
});

test('geminiDialogueTts coi audio không ghi mime là wav và gói PCM thô khi cần', async () => {
  const f1 = captureFetch(okDialogue(b64([7, 8])));
  const b1 = await geminiDialogueTts({ key: 'k', speakers: DIALOGUE_SPEAKERS, turns: DIALOGUE_TURNS, fetchImpl: f1 });
  assert.equal(b1.size, 2);

  const f2 = captureFetch(okDialogue(b64([5, 6]), 'audio/l16;codec=pcm;rate=24000'));
  const b2 = await geminiDialogueTts({ key: 'k', speakers: DIALOGUE_SPEAKERS, turns: DIALOGUE_TURNS, fetchImpl: f2 });
  assert.equal(b2.type, 'audio/wav');
  assert.equal(b2.size, 46);
  const u2 = new Uint8Array(await b2.arrayBuffer());
  assert.equal(String.fromCharCode(...u2.slice(0, 4)), 'RIFF');
  assert.equal(new DataView(u2.buffer).getUint32(24, true), 24000);
  assert.deepEqual([...u2.slice(44)], [5, 6]);
});

test('geminiDialogueTts thử mô hình kế tiếp khi mô hình đầu lỗi và ghi lại mô hình đã dùng', async () => {
  const f = captureFetch((call, n) =>
    n === 1 ? jsonRes(400, { error: { message: 'bad' } }) : okDialogue(b64([1, 2]), 'audio/wav')
  );
  const blob = await geminiDialogueTts({
    key: 'k',
    models: ['m1', 'm2'],
    speakers: DIALOGUE_SPEAKERS,
    turns: DIALOGUE_TURNS,
    fetchImpl: f,
  });
  assert.equal(blob.size, 2);
  assert.equal(blob.ttsModel, 'm2');
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].body.model, 'm1');
  assert.equal(f.calls[1].body.model, 'm2');
});

test('geminiDialogueTts chỉ có một người nói thì gọi giọng đơn của người đó', async () => {
  const f = captureFetch(okAudio(b64([3, 4]), 'audio/wav'));
  const blob = await geminiDialogueTts({
    key: 'k',
    speakers: DIALOGUE_SPEAKERS,
    turns: [{ speaker: 'B', text: '你好' }],
    fetchImpl: f,
  });
  assert.equal(blob.size, 2);
  assert.equal(blob.ttsVoice, 'Orus');
  assert.ok(f.calls[0].url.includes(`/${DEFAULT_TTS_MODEL}:generateContent`));
  assert.equal(f.calls[0].body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Orus');
  assert.equal(f.calls[0].body.contents[0].parts[0].text, '你好');
});

test('geminiDialogueTts từ chối đầu vào thiếu và dịch lỗi HTTP hết lượt', async () => {
  await expectCode(geminiDialogueTts({ key: 'k', speakers: DIALOGUE_SPEAKERS, turns: [] }), 'empty');
  await expectCode(geminiDialogueTts({ key: '', speakers: DIALOGUE_SPEAKERS, turns: DIALOGUE_TURNS }), 'nokey');
  await expectCode(
    geminiDialogueTts({ key: 'k', speakers: [DIALOGUE_SPEAKERS[0]], turns: DIALOGUE_TURNS }),
    'invalid'
  );
  await expectCode(
    geminiDialogueTts({ key: 'k', speakers: DIALOGUE_SPEAKERS, turns: [{ speaker: 'C', text: '好' }] }),
    'invalid'
  );

  const e429 = await expectCode(
    geminiDialogueTts({
      key: 'k',
      models: ['m1'],
      speakers: DIALOGUE_SPEAKERS,
      turns: DIALOGUE_TURNS,
      fetchImpl: captureFetch(() => jsonRes(429, {})),
    }),
    'quota'
  );
  assert.equal(e429.message, 'Giọng người thật hết lượt miễn phí trong ngày — Trúc chuyển sang giọng trong máy.');

  const eEmpty = await expectCode(
    geminiDialogueTts({
      key: 'k',
      models: ['m1'],
      speakers: DIALOGUE_SPEAKERS,
      turns: DIALOGUE_TURNS,
      fetchImpl: captureFetch(jsonRes(200, { steps: [{ type: 'model_output', content: [{ type: 'text', text: 'x' }] }] })),
    }),
    'empty'
  );
  assert.equal(eEmpty.message, 'Giọng đọc chưa sinh ra được. Thử lại nhé.');
});

test('geminiTts báo onAttempt cho từng mô hình đã thử (thành công và hết lượt)', async () => {
  const tries = [];
  const f = captureFetch((call, n) =>
    n === 1 ? jsonRes(429, { error: { message: 'quota' } }) : okAudio(b64([5]), 'audio/wav')
  );
  const blob = await geminiTts({
    key: 'k',
    models: ['m1', 'm2'],
    voice: 'Leda',
    text: '好',
    fetchImpl: f,
    onAttempt: (a) => tries.push(a),
  });
  assert.equal(blob.ttsModel, 'm2');
  assert.deepEqual(tries, [
    { model: 'm1', voice: 'Leda', ok: false, code: 'quota' },
    { model: 'm2', voice: 'Leda', ok: true },
  ]);
});

test('geminiTts bỏ qua lỗi ném ra từ onAttempt', async () => {
  const f = captureFetch(okAudio(b64([6]), 'audio/wav'));
  const blob = await geminiTts({
    key: 'k',
    models: ['m1'],
    text: '好',
    fetchImpl: f,
    onAttempt: () => {
      throw new Error('hỏng');
    },
  });
  assert.equal(blob.size, 1);
});

test('geminiDialogueTts báo onAttempt kèm nhãn hội thoại và giọng ghép', async () => {
  const tries = [];
  const f = captureFetch((call, n) =>
    n === 1 ? jsonRes(429, { error: { message: 'quota' } }) : okDialogue(b64([7]), 'audio/wav')
  );
  const blob = await geminiDialogueTts({
    key: 'k',
    models: ['m1', 'm2'],
    speakers: DIALOGUE_SPEAKERS,
    turns: DIALOGUE_TURNS,
    fetchImpl: f,
    onAttempt: (a) => tries.push(a),
  });
  assert.equal(blob.ttsModel, 'm2');
  assert.deepEqual(tries, [
    { model: 'm1', voice: 'Sulafat+Orus', ok: false, code: 'quota', dialogue: true },
    { model: 'm2', voice: 'Sulafat+Orus', ok: true, dialogue: true },
  ]);
});
