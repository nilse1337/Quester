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
    const n = norm(q.name.replace(/^\[[^\]]*\]\s*/, ""));
    if (n.length < 4) continue;
    if (!seen.has(n)) names.push({ n, ids: [] });
    seen.add(n);
    names.find((x) => x.n === n).ids.push(q.id);
  }
  // longest first so "the sage's burden 2" wins over "the sage's burden"
  names.sort((a, b) => b.n.length - a.n.length);

  function matchLine(raw) {
    const truncated = /(\.\.+|…)\s*$/.test(raw.trim());
    // drop level tags and status words the quest log shows next to names
    const line = norm(raw)
      .replace(/\b(lv|lvl|level)\s*\d+\b/g, " ")
      .replace(/\b(in progress|completed|complete|available|new)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (line.length < 4) return null;
    // 1. the whole quest name appears in the line
    for (const x of names) if (x.n.length >= 6 && (` ${line} `).includes(` ${x.n} `)) return { ...x, score: 1 };
    // 2. name cut off with "..": prefix match, if only one quest fits
    if (truncated && line.length >= 8) {
      const hits = names.filter((x) => x.n.startsWith(line));
      if (hits.length === 1) return { ...hits[0], score: 0.95 };
    }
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
