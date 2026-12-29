import { shuffle } from './text.js';
import { SENTENCES } from './content.js';

/**
 * Tạo câu hỏi "Nghe & chọn nghĩa": nghe câu tiếng Trung, chọn đúng nghĩa tiếng Việt
 * trong 3 lựa chọn (ưu tiên câu cùng chủ đề làm phương án nhiễu).
 */
export function makeListenQuestions({ indices, all = SENTENCES, count = 3, rand = Math.random }) {
  const byIdx = new Map(all.map((c) => [c.idx, c]));
  const valid = [...new Set(indices)].map((i) => byIdx.get(i)).filter(Boolean);
  const picks = shuffle(valid, rand).slice(0, Math.min(count, valid.length));
  return picks.map((card) => {
    const pool = all.filter(
      (c) => c.idx !== card.idx && c.vi.trim().toLowerCase() !== card.vi.trim().toLowerCase()
    );
    const distractors = [];
    const groups = [
      shuffle(
        pool.filter((c) => c.g === card.g),
        rand
      ),
      shuffle(
        pool.filter((c) => c.g !== card.g),
        rand
      ),
    ];
    for (const list of groups) {
      for (const c of list) {
        if (distractors.length >= 2) break;
        if (distractors.some((d) => d.vi.trim().toLowerCase() === c.vi.trim().toLowerCase())) continue;
        distractors.push(c);
      }
    }
    const options = shuffle([card, ...distractors], rand).map((c) => ({ idx: c.idx, text: c.vi }));
    return {
      idx: card.idx,
      options,
      answer: options.findIndex((o) => o.idx === card.idx),
    };
  });
}

/** Chọn 2 câu để nhại theo: 1 câu ngắn nhất (dễ vào nhịp) + 1 câu khác ngẫu nhiên. */
export function pickShadowCards(cards, count = 2, rand = Math.random) {
  if (!cards.length) return [];
  const sorted = [...cards].sort((a, b) => a.vi.length - b.vi.length);
  const first = sorted[0];
  const rest = shuffle(sorted.slice(1), rand);
  return [first, ...rest].slice(0, Math.min(count, cards.length));
}

/** Chọn nhanh danh sách câu để ôn tự do (ưu tiên câu chưa thuộc, rồi trộn). */
export function pickReviewIndices(state, { mode = 'again', count = 12, rand = Math.random, today = '' } = {}) {
  const entries = Object.entries(state.cards || {});
  let pool;
  if (mode === 'again') {
    pool = entries.filter(([, r]) => r && r.status === 'again').map(([k]) => Number(k));
  } else if (mode === 'due') {
    pool = entries
      .filter(([, r]) => r && r.status !== 'new' && r.due && today && r.due <= today)
      .map(([k]) => Number(k));
  } else {
    pool = SENTENCES.filter((c) => !state.cards?.[c.idx] || state.cards[c.idx].status !== 'known').map((c) => c.idx);
  }
  return shuffle(pool, rand).slice(0, count);
}
