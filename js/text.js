export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const HANZI_RE = /[\u4e00-\u9fff]/;

export function hasHanzi(s) {
  return HANZI_RE.test(String(s || ''));
}

/**
 * Chuẩn hóa để tìm kiếm tiếng Việt không dấu (đ → d, bỏ dấu thanh).
 * Chỉ bỏ dấu Latin (U+0300–U+036F) nên chữ Hán vẫn nguyên vẹn.
 */
export function norm(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesQuery(item, query) {
  const q = norm(query);
  if (!q) return true;
  const hay = norm(`${item.vi || ''} ${item.p || ''} ${item.k || ''} ${item.g || ''} ${item.title || ''} ${item.titleVi || ''}`);
  return hay.includes(q);
}

export function shuffle(arr, rand = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function shortHash(s) {
  let h = 5381;
  const str = String(s ?? '');
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Tách từ cho câu Latin/phiên âm bồi. */
export function wordsOf(s) {
  return (
    String(s ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .match(/[a-z0-9]+/g) || []
  );
}

/** Tỉ lệ từ của câu mẫu được nói lại (0..1), không kể thứ tự. */
export function wordOverlap(said, target) {
  const a = wordsOf(target);
  const b = wordsOf(said);
  if (!a.length) return 0;
  const pool = new Map();
  for (const w of b) pool.set(w, (pool.get(w) || 0) + 1);
  let hit = 0;
  for (const w of a) {
    const n = pool.get(w) || 0;
    if (n > 0) {
      hit++;
      pool.set(w, n - 1);
    }
  }
  return hit / a.length;
}

function hanziChars(s) {
  return String(s || '').replace(/[\s\u200b\p{P}\p{S}]/gu, '');
}

/** Với chữ Hán (không có khoảng trắng giữa từ): so khớp theo ký tự. */
export function charOverlap(said, target) {
  const a = [...hanziChars(target)];
  const b = [...hanziChars(said)];
  if (!a.length) return 0;
  const pool = new Map();
  for (const ch of b) pool.set(ch, (pool.get(ch) || 0) + 1);
  let hit = 0;
  for (const ch of a) {
    const n = pool.get(ch) || 0;
    if (n > 0) {
      hit++;
      pool.set(ch, n - 1);
    }
  }
  return hit / a.length;
}

export function similarity(said, target) {
  if (hasHanzi(target)) return charOverlap(said, target);
  return wordOverlap(said, target);
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

/** Nhãn ngày tương đối cho lịch ôn tập. */
export function dueLabel(due, today) {
  if (!due) return 'Chưa gặp';
  if (due < today) {
    const d = daysBetween(due, today);
    return d === 1 ? 'Đến hạn từ hôm qua' : `Quá hạn ${d} ngày`;
  }
  if (due === today) return 'Đến hạn hôm nay';
  const d = daysBetween(today, due);
  if (d === 1) return 'Mai gặp lại';
  return `${d} ngày nữa gặp lại`;
}

export function parseDate(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function dateToStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function daysBetween(a, b) {
  const da = parseDate(a);
  const db = parseDate(b);
  const ta = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
  const tb = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
  return Math.round((tb - ta) / 86400000);
}
