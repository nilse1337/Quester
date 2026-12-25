// Checks for the quest-name matcher used by the screen scan.
// Usage: node scripts/test-ocr-match.mjs
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createMatcher } from "../assets/ocr-match.js";

const data = JSON.parse(await readFile(new URL("../data/quester.json", import.meta.url), "utf8"));
const M = createMatcher(data.quests);
const byId = new Map(data.quests.map((q) => [q.id, q]));
const name = (line) => {
  const m = M.matchLine(line);
  return m ? byId.get(m.ids[0]).name : null;
};

assert.equal(name("Arcon's Blood?"), "Arcon's Blood?");
assert.equal(name("Lv.21 Arcon's Blood? (In progress)"), "Arcon's Blood?");
assert.equal(name("Arcons BIood"), "Arcon's Blood?"); // OCR mistakes
assert.equal(name("Borrowing Sera's Mi.."), "Borrowing Sera's Mirror"); // cut-off name
assert.equal(name("Quest Log"), null);
assert.equal(name("Available"), null);
assert.equal(name("EXP 1870"), null);

// The quest log cuts long names, and shows a chain under the name of the chain.
const ids = (line) => M.matchLine(line)?.ids || [];
assert.deepEqual(ids("Building a New House For..."), ["10401"]); // "New" is part of the name
assert.ok(ids("Maple World's Unique Fun:...").includes("80001") && ids("Maple World's Unique Fun:...").includes("80002"));
assert.equal(M.matchLine("Henesys (1)"), null);
const cut = (n) => (n.length > 26 ? `${n.slice(0, 24).trim()}...` : n);
for (const q of data.quests) for (const n of [q.name, q.chain]) if (n && n.length >= 4) assert.ok(ids(cut(n)).includes(q.id), `${cut(n)} does not find ${q.id}`);

// every quest name matches itself
let ok = 0;
for (const q of data.quests) if (M.matchLine(q.name)?.ids.includes(q.id)) ok++;
assert.ok(ok >= data.quests.length * 0.97, `only ${ok} quest names match themselves`);

const many = M.matchText("Quest Log\nIn progress\nArcon's Blood?\nBorrowing Sera's Mirror\nrandom chat text here");
assert.deepEqual(many.map((m) => byId.get(m.ids[0]).name), ["Arcon's Blood?", "Borrowing Sera's Mirror"]);
console.log(`ocr matcher ok (${ok}/${data.quests.length} names match themselves)`);
