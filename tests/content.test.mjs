import test from 'node:test';
import assert from 'node:assert/strict';
import { RAW_SENTENCES } from '../js/sentences.data.js';
import {
  DAY_SIZE,
  SENTENCE_COUNT,
  TOTAL_DAYS,
  SENTENCES,
  hasHanzi,
  speakTextFor,
  getCard,
  getDayCards,
  dayRange,
  dayGroups,
  dayTopic,
  GROUPS,
  groupLabel,
  daysInGroup,
  LEVELS,
  levelInfo,
  TIPS,
  QUOTES,
  SCENES,
  SITUATIONS,
  sceneById,
  situationById,
  PASSAGES,
  PASSAGE_COUNT,
  PASSAGE_TOPICS,
  getPassage,
  CHINESE_SOURCES,
} from '../js/content.js';

test('bộ dữ liệu gồm 300 câu, chia 50 ngày × 6 câu', () => {
  assert.equal(RAW_SENTENCES.length, 300);
  assert.equal(SENTENCE_COUNT, 300);
  assert.equal(DAY_SIZE, 6);
  assert.equal(TOTAL_DAYS, 50);
  assert.equal(SENTENCES.length, 300);
  assert.equal(SENTENCES[0].day, 1);
  assert.equal(SENTENCES[299].day, 50);
  for (let d = 1; d <= TOTAL_DAYS; d++) {
    const cards = getDayCards(d);
    assert.equal(cards.length, 6);
    for (const c of cards) assert.equal(c.day, d);
  }
});

test('mỗi câu có đủ vi, p, k (chữ Hán), py (pinyin), g, idx, day và idx liên tục', () => {
  SENTENCES.forEach((c, i) => {
    assert.equal(c.idx, i);
    for (const key of ['vi', 'p', 'k', 'py', 'g']) {
      assert.equal(typeof c[key], 'string', `câu ${i} thiếu ${key}`);
      assert.ok(c[key].trim().length > 0, `câu ${i} ${key} rỗng`);
    }
    assert.ok(hasHanzi(c.k), `câu ${i} không có chữ Hán: ${c.k}`);
    assert.equal(RAW_SENTENCES[i].h, c.k);
    assert.equal(RAW_SENTENCES[i].py, c.py);
  });
});

test('hasHanzi và speakTextFor: đọc chữ Hán, câu không có chữ Hán thì đọc phiên âm bồi', () => {
  assert.equal(hasHanzi('你好！'), true);
  assert.equal(hasHanzi('nỉ hảo'), false);
  assert.equal(hasHanzi(''), false);
  assert.equal(speakTextFor(SENTENCES[0]), SENTENCES[0].k);
  assert.equal(speakTextFor({ k: '(0)', p: 'không' }), 'không');
  assert.equal(speakTextFor({ k: '', p: 'linh' }), 'linh');
});

test('getCard, getDayCards, dayRange, dayGroups, dayTopic', () => {
  assert.equal(getCard(0), SENTENCES[0]);
  assert.equal(getCard(-1), null);
  assert.equal(getCard(299), SENTENCES[299]);
  assert.equal(getCard(300), null);
  assert.equal(getDayCards(1)[0].idx, 0);
  assert.equal(getDayCards(25)[5].idx, 149);
  assert.equal(getDayCards(50)[0].idx, 294);
  assert.equal(getDayCards(50)[5].idx, 299);
  assert.equal(getDayCards(0)[0].idx, 0);
  assert.equal(getDayCards(999).length, 6);
  assert.deepEqual(dayRange(1), { start: 0, end: 5 });
  assert.deepEqual(dayRange(25), { start: 144, end: 149 });
  assert.deepEqual(dayRange(50), { start: 294, end: 299 });
  const groups = dayGroups(1);
  assert.ok(groups.length >= 1);
  assert.equal(dayTopic(1), groups.join(' · '));
});

test('GROUPS phủ toàn bộ 300 câu: 25 nhóm × 12 câu, mỗi nhóm đúng 2 ngày', () => {
  const total = GROUPS.reduce((n, g) => n + g.count, 0);
  assert.equal(total, 300);
  assert.equal(GROUPS.length, 25);
  for (const g of GROUPS) {
    assert.equal(g.count, 12);
    assert.equal(groupLabel(g.id), g.id);
    assert.ok(Number.isInteger(g.firstIdx) && g.firstIdx >= 0 && g.firstIdx < 300);
    const days = daysInGroup(g.id);
    assert.equal(days.length, 2);
    for (const d of days) assert.ok(d >= 1 && d <= TOTAL_DAYS);
  }
});

test('LEVELS, TIPS, QUOTES, SCENES, SITUATIONS đủ hình dạng', () => {
  assert.equal(LEVELS.length, 4);
  assert.deepEqual(LEVELS.map((l) => l.id), [1, 2, 3, 4]);
  for (const l of LEVELS) {
    assert.ok(l.tag && l.label && l.desc);
  }
  assert.equal(levelInfo(3), LEVELS[2]);
  assert.equal(levelInfo(99), LEVELS[1]);
  assert.ok(TIPS.length >= 8);
  assert.ok(QUOTES.length >= 3);
  assert.ok(SCENES.length >= 4);
  assert.equal(SCENES[0].id, 'free');
  assert.equal(sceneById('work').id, 'work');
  assert.equal(sceneById('khong-co'), SCENES[0]);
  assert.ok(!SCENES.some((s) => s.id === 'khong-co'));
  assert.equal(SITUATIONS.length, 6);
  for (const s of SITUATIONS) assert.ok(s.id && s.label && s.hint && s.prompt);
  assert.equal(situationById('luong').id, 'luong');
  assert.equal(situationById('khong-co'), SITUATIONS[0]);
});

test('12 đoạn đọc nhại có id riêng, 2 chủ đề, mọi dòng đều có chữ Hán và pinyin', () => {
  assert.equal(PASSAGE_COUNT, 12);
  assert.equal(PASSAGES.length, 12);
  assert.deepEqual(PASSAGE_TOPICS, ['Công việc', 'Đời sống']);
  assert.equal(PASSAGES.filter((p) => p.topic === 'Công việc').length, 6);
  assert.equal(PASSAGES.filter((p) => p.topic === 'Đời sống').length, 6);
  const ids = new Set();
  for (const p of PASSAGES) {
    assert.ok(p.id && !ids.has(p.id), `id trùng hoặc rỗng: ${p.id}`);
    ids.add(p.id);
    assert.ok(p.title && p.titleHanzi && p.intro, `đoạn ${p.id} thiếu thông tin`);
    assert.ok(hasHanzi(p.titleHanzi), `đoạn ${p.id} titleHanzi không có chữ Hán`);
    assert.ok(PASSAGE_TOPICS.includes(p.topic));
    assert.ok(p.level >= 1 && p.level <= 3);
    assert.equal(p.cast.length, 2);
    assert.ok(p.lines.length >= 8, `đoạn ${p.id} quá ngắn`);
    for (const l of p.lines) {
      assert.ok(l.who === 0 || l.who === 1);
      assert.ok(l.vi.trim() && l.p.trim() && l.k.trim() && l.py.trim(), `đoạn ${p.id} có dòng rỗng`);
      assert.ok(hasHanzi(l.k), `đoạn ${p.id} dòng thiếu chữ Hán: ${l.vi}`);
      if (l.idx != null) {
        const card = getCard(l.idx);
        assert.ok(card, `đoạn ${p.id} trỏ tới idx không tồn tại: ${l.idx}`);
        assert.equal(l.vi, card.vi);
        assert.equal(l.p, card.p);
        assert.equal(l.k, card.k);
        assert.equal(l.py, card.py);
      }
    }
  }
  assert.equal(getPassage('hoi-luong').topic, 'Công việc');
  assert.equal(getPassage('di-cho-sang').topic, 'Đời sống');
  assert.equal(getPassage('khong-co'), null);
  assert.ok(CHINESE_SOURCES.length >= 4);
  for (const s of CHINESE_SOURCES) {
    assert.ok(s.name && s.by);
    assert.match(s.url, /^https:\/\//);
  }
});
