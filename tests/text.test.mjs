import test from 'node:test';
import assert from 'node:assert/strict';
import {
  esc,
  hasHanzi,
  norm,
  matchesQuery,
  shuffle,
  shortHash,
  wordsOf,
  wordOverlap,
  charOverlap,
  similarity,
  pad2,
  dueLabel,
  parseDate,
  dateToStr,
  daysBetween,
} from '../js/text.js';
import { SENTENCES } from '../js/content.js';
import { makeListenQuestions, pickShadowCards, pickReviewIndices } from '../js/quiz.js';

test('esc thoát ký tự HTML', () => {
  assert.equal(esc('<b class="x">&\'</b>'), '&lt;b class=&quot;x&quot;&gt;&amp;&#39;&lt;/b&gt;');
  assert.equal(esc(''), '');
  assert.equal(esc(null), '');
});

test('norm bỏ dấu tiếng Việt nhưng giữ nguyên chữ Hán', () => {
  assert.equal(norm('Đội trưởng ơi, khỏe không?'), 'doi truong oi, khoe khong?');
  assert.equal(norm('  Xin   CHÀO  '), 'xin chao');
  assert.equal(norm('你好！'), '你好！');
  assert.equal(hasHanzi('你好！'), true);
  assert.equal(hasHanzi('nỉ hảo'), false);
  assert.equal(hasHanzi('nǐ hǎo'), false);
});

test('matchesQuery tìm không dấu trên vi, p, k, g, title', () => {
  const card = { vi: 'Xin chào', p: 'nỉ hảo', k: '你好', g: 'Chào hỏi' };
  assert.equal(matchesQuery(card, ''), true);
  assert.equal(matchesQuery(card, 'xin chao'), true);
  assert.equal(matchesQuery(card, 'ni hao'), true);
  assert.equal(matchesQuery(card, '你好'), true);
  assert.equal(matchesQuery(card, 'chao hoi'), true);
  assert.equal(matchesQuery(card, 'khong khop'), false);
  assert.equal(matchesQuery({ vi: 'A', titleVi: 'Hỏi lương' }, 'hoi luong'), true);
});

test('shuffle là hoán vị xác định với rand cho trước, không đổi mảng gốc', () => {
  const src = [1, 2, 3, 4, 5];
  const out = shuffle(src, () => 0.5);
  assert.deepEqual(src, [1, 2, 3, 4, 5]);
  assert.deepEqual([...out].sort(), [1, 2, 3, 4, 5]);
  assert.deepEqual(shuffle(src, () => 0.5), out);
});

test('shortHash ổn định và khác nhau cho đầu vào khác nhau', () => {
  assert.equal(shortHash('abc'), shortHash('abc'));
  assert.notEqual(shortHash('abc'), shortHash('abd'));
  assert.match(shortHash('abc'), /^[0-9a-z]+$/);
  assert.equal(typeof shortHash(''), 'string');
});

test('wordsOf, wordOverlap, charOverlap, similarity', () => {
  assert.deepEqual(wordsOf('Xin chào, Đội trưởng!'), ['xin', 'chao', 'doi', 'truong']);
  assert.equal(wordOverlap('xin chao', 'Xin chào'), 1);
  assert.equal(wordOverlap('xin', 'xin chao'), 0.5);
  assert.equal(wordOverlap('', 'xin chao'), 0);
  assert.equal(charOverlap('你好', '你好'), 1);
  assert.ok(charOverlap('你好', '你好') > charOverlap('我', '你好'));
  assert.ok(charOverlap('你好吗', '你好') > 0.6);
  assert.equal(similarity('nỉ hảo', 'Nỉ hảo'), 1);
  assert.equal(similarity('你好！', '你好'), 1);
  assert.ok(similarity('你好', '你今天好吗') < 1);
});

test('pad2, parseDate, dateToStr, daysBetween', () => {
  assert.equal(pad2(5), '05');
  assert.equal(pad2(12), '12');
  assert.equal(dateToStr(parseDate('2026-12-29')), '2026-12-29');
  assert.equal(daysBetween('2026-12-29', '2026-12-31'), 2);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2026-12-29', '2026-12-29'), 0);
});

test('dueLabel xuất nhãn tương đối đúng tiếng Việt', () => {
  const today = '2026-12-29';
  assert.equal(dueLabel('', today), 'Chưa gặp');
  assert.equal(dueLabel('2026-12-28', today), 'Đến hạn từ hôm qua');
  assert.equal(dueLabel('2026-12-25', today), 'Quá hạn 4 ngày');
  assert.equal(dueLabel('2026-12-29', today), 'Đến hạn hôm nay');
  assert.equal(dueLabel('2026-12-30', today), 'Mai gặp lại');
  assert.equal(dueLabel('2027-01-05', today), '7 ngày nữa gặp lại');
});

test('makeListenQuestions: 3 lựa chọn, có đáp án đúng, không trùng nghĩa', () => {
  const indices = [0, 1, 2, 3, 4, 5];
  const qs = makeListenQuestions({ indices, count: 3 });
  assert.equal(qs.length, 3);
  const seen = new Set();
  for (const q of qs) {
    assert.ok(indices.includes(q.idx));
    assert.ok(!seen.has(q.idx));
    seen.add(q.idx);
    assert.equal(q.options.length, 3);
    assert.ok(q.answer >= 0 && q.answer < 3);
    assert.equal(q.options[q.answer].idx, q.idx);
    const texts = q.options.map((o) => o.text.trim().toLowerCase());
    assert.equal(new Set(texts).size, 3);
  }
  const one = makeListenQuestions({ indices: [0], count: 3 });
  assert.equal(one.length, 1);
  assert.equal(makeListenQuestions({ indices: [], count: 3 }).length, 0);
});

test('makeListenQuestions chịu được bộ câu nhỏ và idx trùng', () => {
  const mini = SENTENCES.slice(0, 4);
  const qs = makeListenQuestions({ indices: [0, 0, 1], all: mini, count: 5 });
  assert.equal(qs.length, 2);
  for (const q of qs) {
    assert.ok(q.options.length >= 1);
    assert.equal(q.options[q.answer].idx, q.idx);
  }
});

test('pickShadowCards chọn câu ngắn nhất đầu tiên và không trùng', () => {
  const cards = SENTENCES.slice(0, 6);
  const picked = pickShadowCards(cards, 2, () => 0.3);
  assert.equal(picked.length, 2);
  const shortest = [...cards].sort((a, b) => a.vi.length - b.vi.length)[0];
  assert.equal(picked[0].idx, shortest.idx);
  assert.notEqual(picked[1].idx, picked[0].idx);
  assert.deepEqual(pickShadowCards([], 2), []);
  assert.equal(pickShadowCards([cards[0]], 2).length, 1);
});

test('pickReviewIndices theo chế độ again, due, mixed', () => {
  const state = {
    cards: {
      0: { status: 'known', due: '2026-12-29' },
      1: { status: 'again', due: '2026-12-29' },
      2: { status: 'known', due: '2026-12-30' },
      3: { status: 'again', due: '2026-12-28' },
    },
  };
  assert.deepEqual(pickReviewIndices(state, { mode: 'again', count: 10 }).sort(), [1, 3]);
  assert.deepEqual(pickReviewIndices(state, { mode: 'due', count: 10, today: '2026-12-29' }).sort(), [0, 1, 3]);
  assert.equal(pickReviewIndices(state, { mode: 'mixed', count: 5 }).length, 5);
  const mixed = pickReviewIndices(state, { mode: 'mixed', count: 500 });
  assert.equal(mixed.length, 300 - 2);
  assert.ok(!mixed.includes(0));
  assert.ok(mixed.includes(1));
  assert.deepEqual(pickReviewIndices({ cards: {} }, { mode: 'again' }), []);
});
