// Match lines of OCR text (read from the game window) to quest names.
// Pure functions, so they can be tested in Node: scripts/test-ocr-match.mjs

export const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/['’`´]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const bigrams = (s) => {
  const out = new Map();
  const t = s.replace(/ /g, "");
  for (let i = 0; i < t.length - 1; i++) {
    const b = t.slice(i, i + 2);
    out.set(b, (out.get(b) || 0) + 1);
  }
  return out;
};
export function dice(a, b) {
  const A = bigrams(a), B = bigrams(b);
  let inter = 0, na = 0, nb = 0;
  for (const v of A.values()) na += v;
  for (const v of B.values()) nb += v;
  for (const [k, v] of A) inter += Math.min(v, B.get(k) || 0);
  return na + nb ? (2 * inter) / (na + nb) : 0;
}

// Build an index once for the quest list.
export function createMatcher(quests) {
  const names = [];
  const seen = new Set();
  for (const q of quests) {
    // The quest log in the game shows a chain under the name of the chain, not of the step.
    // Names like "[Event] Winter Box" are kept with and without the part in brackets.
    for (const name of [q.name, q.chain]) {
      for (const n of new Set([norm(name), norm((name || "").replace(/^\[[^\]]*\]\s*/, ""))])) {
        if (n.length < 4) continue;
        if (!seen.has(n)) names.push({ n, ids: [] });
        seen.add(n);
        const ids = names.find((x) => x.n === n).ids;
        if (!ids.includes(q.id)) ids.push(q.id);
      }
    }
  }
  // longest first so "the sage's burden 2" wins over "the sage's burden"
  names.sort((a, b) => b.n.length - a.n.length);

  function matchLine(raw) {
    if (/\(\d+\)?\s*$/.test(raw)) return null; // area header, "Henesys (1)"
    const truncated = /[.…]\s*$/.test(raw);
    const plain = norm(raw).replace(/\b(lv|lvl|level)\s*\d+\b/g, " ").replace(/\s+/g, " ").trim();
    // Status words can stand next to a name, but also be part of it ("Building a New House"),
    // so they are only dropped when the line as it is gives nothing.
    const bare = plain
      .replace(/\b(in progress|completed|complete|available|new)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return find(plain, truncated) || (bare !== plain ? find(bare, truncated) : null);
  }

  function find(line, truncated) {
    if (line.length < 4) return null;
    // 1. name cut off with "...": every quest that starts like this (OCR mistakes allowed)
    if (truncated && line.length >= 8 && !seen.has(line)) {
      let hits = names.filter((x) => x.n.startsWith(line));
      if (!hits.length && line.length >= 12) hits = names.filter((x) => x.n.length > line.length && dice(line, x.n.slice(0, line.length)) >= 0.85);
      if (hits.length) return { n: hits.length === 1 ? hits[0].n : line, ids: [...new Set(hits.flatMap((x) => x.ids))], score: 0.95 };
    }
    // 2. the whole quest name appears in the line
    for (const x of names) if (x.n.length >= 6 && (` ${line} `).includes(` ${x.n} `)) return { ...x, score: 1 };
    // 3. fuzzy (OCR mistakes)
    let best = null;
    for (const x of names) {
      if (Math.abs(x.n.length - line.length) > Math.max(6, x.n.length * 0.4)) continue;
      const s = dice(line, x.n);
      if (!best || s > best.score) best = { ...x, score: s };
    }
    return best && best.score >= 0.78 ? best : null;
  }

  // Returns [{line, name, ids, score}] in the order the lines appear.
  function matchText(text) {
    const out = [];
    for (const raw of String(text || "").split(/\r?\n/)) {
      const m = matchLine(raw);
      if (m) out.push({ line: raw.trim(), name: m.n, ids: m.ids, score: m.score });
    }
    return out;
  }
  return { matchLine, matchText };
}
