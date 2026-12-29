export function speechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

function allVoices() {
  if (!speechSupported()) return [];
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch {
    return [];
  }
}

export function getChineseVoices() {
  return allVoices().filter((v) => /^zh([-_]|$)/i.test(v.lang || ''));
}

export function getLanguageVoices(langPrefix = 'zh') {
  const p = String(langPrefix).toLowerCase();
  return allVoices().filter((v) => String(v.lang || '').toLowerCase().startsWith(p));
}

export function pickChineseVoice(preferredURI) {
  const voices = getChineseVoices();
  if (!voices.length) return null;
  if (preferredURI) {
    const hit = voices.find((v) => v.voiceURI === preferredURI);
    if (hit) return hit;
  }
  const mainland = voices.filter((v) => /^zh[-_]?(cn|hans|sg)/i.test(v.lang || ''));
  const pool = mainland.length ? mainland : voices;
  return pool.find((v) => /google/i.test(v.name)) || pool.find((v) => /^zh[-_]?cn/i.test(v.lang)) || pool[0];
}

export function pickLanguageVoice(langPrefix, preferredURI) {
  const voices = getLanguageVoices(langPrefix);
  if (!voices.length) return null;
  if (preferredURI) {
    const hit = voices.find((v) => v.voiceURI === preferredURI);
    if (hit) return hit;
  }
  return voices[0];
}

export function stopSpeaking() {
  if (!speechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
}

/** Đọc bằng giọng Trung trong máy; trả về false nếu máy không có giọng zh. */
export function speak(text, { rate = 0.9, pitch = 1.02, voiceURI = '' } = {}) {
  return new Promise((resolve) => {
    const content = String(text || '').trim();
    if (!speechSupported() || !content) {
      resolve(false);
      return;
    }
    const v = pickChineseVoice(voiceURI);
    if (!v) {
      resolve(false);
      return;
    }
    const synth = window.speechSynthesis;
    stopSpeaking();
    setTimeout(() => {
      try {
        const u = new SpeechSynthesisUtterance(content);
        u.voice = v;
        u.lang = v.lang || 'zh-CN';
        u.rate = Math.min(1.4, Math.max(0.5, Number(rate) || 0.9));
        u.pitch = Math.min(1.6, Math.max(0.4, Number(pitch) || 1.02));
        let done = false;
        const finish = (ok) => {
          if (done) return;
          done = true;
          resolve(ok);
        };
        u.onend = () => finish(true);
        u.onerror = () => finish(false);
        synth.speak(u);
        const estimate = (content.length * 180) / u.rate + 4500;
        setTimeout(() => finish(false), estimate);
      } catch {
        resolve(false);
      }
    }, 40);
  });
}

/** Giọng dự phòng qua Google Dịch. */
export function googleTtsUrl(text, speed = 0.8) {
  const s = Math.min(1, Math.max(0.4, Number(speed) || 0.8));
  return (
    'https://translate.google.com/translate_tts?ie=UTF-8' +
    '&q=' +
    encodeURIComponent(String(text || '').trim()) +
    '&tl=zh-CN&client=tw-ob&ttsspeed=' +
    s.toFixed(2)
  );
}

export function recognitionSupported() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function recognizeOnce({ timeoutMs = 9000 } = {}) {
  return new Promise((resolve) => {
    const Ctor = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
    if (!Ctor) {
      resolve({ ok: false, error: 'unsupported', transcript: '' });
      return;
    }
    let rec;
    try {
      rec = new Ctor();
    } catch {
      resolve({ ok: false, error: 'unsupported', transcript: '' });
      return;
    }
    rec.lang = 'zh-CN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.continuous = false;
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(tm);
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
      resolve(r);
    };
    const tm = setTimeout(() => finish({ ok: false, error: 'timeout', transcript: '' }), timeoutMs);
    rec.onresult = (ev) => {
      const t = ev?.results?.[0]?.[0]?.transcript || '';
      finish({ ok: true, transcript: String(t).trim() });
    };
    rec.onerror = (ev) => finish({ ok: false, error: ev?.error || 'error', transcript: '' });
    rec.onend = () => finish({ ok: false, error: 'nospeech', transcript: '' });
    try {
      rec.start();
    } catch {
      finish({ ok: false, error: 'start', transcript: '' });
    }
  });
}

export function recognizeErrorMessage(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Micro chưa được cấp quyền. Bật quyền micro cho trang này nhé.';
    case 'no-speech':
    case 'nospeech':
      return 'Chưa nghe thấy giọng — thử nói to hơn chút nhé.';
    case 'timeout':
      return 'Hết thời gian nghe — thử lại nhé.';
    case 'unsupported':
      return 'Trình duyệt này chưa hỗ trợ nghe giọng nói.';
    case 'language-not-supported':
    case 'bad-grammar':
      return 'Trình duyệt chưa nghe được tiếng Trung — cứ nói to theo rồi tự đánh dấu nhé.';
    case 'network':
      return 'Nhận diện giọng nói cần mạng — thử lại khi có mạng nhé.';
    default:
      return 'Chưa nghe được. Cứ nói to theo rồi tự đánh dấu nhé.';
  }
}
