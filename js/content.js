import { RAW_SENTENCES } from './sentences.data.js';
import { RAW_PASSAGES } from './passages.data.js';

export const DAY_SIZE = 6;
export const SENTENCE_COUNT = RAW_SENTENCES.length;
export const TOTAL_DAYS = Math.ceil(SENTENCE_COUNT / DAY_SIZE);

export const SENTENCES = RAW_SENTENCES.map((s, idx) => ({
  vi: s.vi,
  p: s.p,
  k: s.h,
  py: s.py,
  g: s.g,
  idx,
  day: Math.floor(idx / DAY_SIZE) + 1,
}));

const HANZI_RE = /[\u4e00-\u9fff]/;

export function hasHanzi(text) {
  return HANZI_RE.test(String(text || ''));
}

/** Chữ dùng để đọc thành tiếng: ưu tiên chữ Hán, câu đặc biệt thì đọc phiên âm. */
export function speakTextFor(card) {
  const k = String(card?.k || '').trim();
  if (hasHanzi(k)) return k;
  return String(card?.p || '').trim();
}

export function getCard(idx) {
  return SENTENCES[idx] || null;
}

export function getDayCards(day) {
  const d = Math.min(Math.max(1, Number(day) || 1), TOTAL_DAYS);
  const start = (d - 1) * DAY_SIZE;
  return SENTENCES.slice(start, start + DAY_SIZE);
}

export function dayRange(day) {
  const cards = getDayCards(day);
  if (!cards.length) return { start: 0, end: 0 };
  return { start: cards[0].idx, end: cards[cards.length - 1].idx };
}

export function dayGroups(day) {
  const seen = [];
  for (const c of getDayCards(day)) {
    if (!seen.includes(c.g)) seen.push(c.g);
  }
  return seen;
}

export function dayTopic(day) {
  return dayGroups(day).join(' · ');
}

export const GROUPS = (() => {
  const map = new Map();
  for (const s of SENTENCES) {
    if (!map.has(s.g)) map.set(s.g, { id: s.g, label: s.g, count: 0, firstIdx: s.idx });
    map.get(s.g).count++;
  }
  return [...map.values()];
})();

export function groupLabel(g) {
  return String(g || '').trim();
}

export function daysInGroup(g) {
  const days = new Set();
  for (const s of SENTENCES) if (s.g === g) days.add(s.day);
  return [...days];
}

export const LEVELS = [
  { id: 1, tag: 'M', label: 'Mới bắt đầu', desc: 'Chưa quen chữ Hán — học theo phiên âm bồi, câu thật ngắn.' },
  { id: 2, tag: 'V', label: 'Biết vài câu', desc: 'Chào hỏi, cảm ơn được rồi — còn hơi rụt rè khi nói.' },
  { id: 3, tag: 'C', label: 'Đi làm hằng ngày', desc: 'Đủ vốn nói việc trong vườn, với đội nhóm mỗi ngày.' },
  { id: 4, tag: 'T', label: 'Khá thoải mái', desc: 'Muốn nói tự nhiên, tròn câu và lịch sự hơn.' },
];

export function levelInfo(id) {
  return LEVELS.find((l) => l.id === Number(id)) || LEVELS[1];
}

export const TIPS = [
  'Cứ nghe cả câu rồi nhại lại — chữ Hán chỉ để nhìn quen dần, đừng học thuộc từng chữ.',
  'Mỗi câu chỉ cần thuộc 3–4 tiếng đầu là đã mở được câu chuyện; phần sau tự khắc ra theo.',
  'Nói to hơn một chút khi nhại. Miệng nhớ nhanh hơn mắt.',
  'Gặp lại là thuộc: để Sổ tay nhắc bạn sau 1 ngày, rồi 3 ngày, 7 ngày…',
  'Đừng ngại sai. Người Trung Quốc rất vui khi thấy mình cố nói tiếng của họ.',
  'Bắt đầu bằng câu chào, kết bằng câu cảm ơn — hai câu này mở khóa mọi cuộc nói chuyện.',
  'Nghe câu ngắn trước, câu dài sau. Mỗi ngày chỉ 6 câu là đủ.',
  'Phiên âm bồi là bản nháp của bạn — cứ đọc theo cách tai mình nghe được, dễ nhớ hơn chữ chuẩn.',
  'Học câu gắn với người và việc thật: câu trả lời cho đội, câu hỏi về công việc, câu xin nghỉ.',
  'Hôm nào lười, mở Sổ tay ôn 3 câu là giữ được nhịp — đừng bỏ cả ngày.',
  'Nói chậm mà rõ còn hơn nhanh mà dính — người nghe cũng cần thời gian.',
  'Một câu dùng được mười lần tốt hơn mười câu chưa dùng lần nào.',
];

export const QUOTES = [
  'Mỗi ngày một câu, một năm thành quen miệng.',
  'Không cần giỏi, chỉ cần đều.',
  'Nói sai là bước đầu của nói đúng.',
  'Học như trồng cây: tưới đều mỗi ngày, không tưới một lần cả tháng.',
];

export const SCENES = [
  {
    id: 'free',
    label: 'Tán gẫu',
    hint: 'Nói chuyện tự do bằng tiếng Trung hay tiếng Việt — Tiểu Trúc sẽ gợi ý thêm.',
    prompt:
      'Free chat. Anything the learner wants: daily life, family, work, feelings. Keep it light and practical.',
  },
  {
    id: 'work',
    label: 'Giao việc trong vườn',
    hint: 'Tiểu Trúc đóng vai bạn cùng đội: nhận việc, hỏi lại cho rõ, dặn dò nhau.',
    prompt:
      'Role-play a friendly Chinese-speaking rubber-plantation team member / team leader: giving and receiving simple daily tasks (cutting grass, fertilizing, tapping latex, checking trees). Stay practical and polite, like colleagues at work.',
  },
  {
    id: 'salary',
    label: 'Lương & hợp đồng',
    hint: 'Hỏi lương, ngày công, hợp đồng, ngày nghỉ, ứng tiền.',
    prompt:
      'Role-play a polite conversation with a Chinese-speaking supervisor/accountant about salary, working days, payday, contract, leave and small advances. Use natural polite particles.',
  },
  {
    id: 'market',
    label: 'Đi chợ',
    hint: 'Hỏi giá, mặc cả, mua rau thịt, trả tiền.',
    prompt:
      'Role-play a friendly exchange at a Chinese market: asking prices, quantities, buying vegetables/meat/fruit, paying and getting change. Use short everyday market Chinese.',
  },
  {
    id: 'explain',
    label: 'Hỏi nghĩa',
    hint: 'Gõ tiếng Việt, phiên âm bồi hoặc chữ Hán — Tiểu Trúc giải thích và đưa câu tương tự.',
    prompt:
      'The learner wants explanations: of a Chinese phrase they heard, a Vietnamese sentence they want to say in Chinese, or a phonetic (bồi) line they are unsure about. Explain briefly and give 1–2 similar natural phrases.',
  },
];

export const SITUATIONS = [
  {
    id: 'chao-hoi',
    label: 'Chào hỏi & làm quen',
    hint: 'Chào buổi sáng, hỏi thăm, giới thiệu tên mình.',
    prompt: 'First meeting and morning greetings with a Chinese colleague or neighbour: hello, how are you, names, nice to meet you.',
  },
  {
    id: 'giao-viec',
    label: 'Nhận việc trong vườn',
    hint: 'Đội trưởng giao cắt cỏ, bón phân, thu mủ — bạn hỏi lại cho rõ.',
    prompt: 'Short dialogue in a rubber plantation: a Chinese-speaking team leader assigns simple daily tasks and the worker asks short clarifying questions.',
  },
  {
    id: 'luong',
    label: 'Hỏi lương & ngày công',
    hint: 'Hỏi tháng lương, ngày công, ứng tiền.',
    prompt: 'Short dialogue with a supervisor about this month salary, working days, payday and asking for a small advance.',
  },
  {
    id: 'nghi-om',
    label: 'Xin nghỉ vì ốm',
    hint: 'Báo ốm, xin nghỉ một buổi, hẹn quay lại.',
    prompt: 'Short dialogue: worker calls in sick, asks for a morning/day off, says thanks and when they will be back.',
  },
  {
    id: 'cho',
    label: 'Đi chợ mua đồ',
    hint: 'Hỏi giá, mua rau thịt, trả tiền.',
    prompt: 'Short dialogue at a local market: asking prices, buying vegetables/meat/fruit, paying and getting change.',
  },
  {
    id: 'chi-duong',
    label: 'Chỉ đường & đi lại',
    hint: 'Hỏi đường, đi bến xe, nhà ở đâu.',
    prompt: 'Short dialogue asking for directions: where is the market/bus stop/road to the plantation, how far, turn left/right.',
  },
];

export function sceneById(id) {
  return SCENES.find((s) => s.id === id) || SCENES[0];
}

export function situationById(id) {
  return SITUATIONS.find((s) => s.id === id) || SITUATIONS[0];
}

/* ------------------------------ Passages (đọc nhại) ------------------------------ */

export const PASSAGES = RAW_PASSAGES.map((ps) => ({
  id: ps.id,
  title: ps.title,
  titleHanzi: ps.titleHanzi,
  topic: ps.topic,
  level: ps.level,
  intro: ps.intro,
  cast: Array.isArray(ps.cast) ? [...ps.cast] : [],
  lines: (ps.lines || []).map((l) => {
    const card = l.idx != null ? getCard(l.idx) : null;
    return {
      who: Number(l.who) || 0,
      idx: l.idx != null ? l.idx : null,
      vi: card ? card.vi : l.vi || '',
      p: card ? card.p : l.p || '',
      k: card ? card.k : l.k || '',
      py: card ? card.py : l.py || '',
    };
  }),
}));

export const PASSAGE_COUNT = PASSAGES.length;
export const PASSAGE_TOPICS = [...new Set(PASSAGES.map((p) => p.topic))];

export function getPassage(id) {
  return PASSAGES.find((p) => p.id === id) || null;
}

export const CHINESE_SOURCES = [
  { name: 'Chinese Grammar Wiki', by: 'AllSet Learning', url: 'https://resources.allsetlearning.com/chinese/grammar/' },
  { name: 'HSK Standard Course', by: 'Beijing Language and Culture University Press (BLCUP)', url: 'https://www.blcup.com/' },
  { name: 'ChineseClass101', by: 'Innovative Language', url: 'https://www.chineseclass101.com/' },
  { name: 'Live Lingua — Chinese courses', by: 'Live Lingua', url: 'https://www.livelingua.com/courses/chinese' },
];
