// Checks for taking the character over from damagecheck.it. Usage: node scripts/test-damagecheck.mjs
import assert from "node:assert/strict";
import { characters, takeOver } from "../assets/dc-character.js";
import { JOBS } from "../assets/inventory.js";

const pic = "data:image/png;base64,AAAA";
const S = {
  charImported: 5, charName: "Foo", cozyWorld: "zenith", level: 41, fame: 3, charPic: pic, baseAcc: 80, expPct: 12, expOf: 41,
  char: { cls: "warrior", job: "crusader", str: 200, dex: 40, int: 4, luk: 4, atkMin: 100, atkMax: 220, magic: 2, critRate: 5, critDmg: 120 },
  gear: { hat: { name: "Blue Hat", st: { str: 2, dex: 0 } }, weapon: { name: "Sword", plus: 3, st: { watk: 60 } }, cape: null },
};
const snap = (id, name, lv, t, more) => ({ id, name, lv, t, job: "cleric", st: { int: 100, acc: 30 }, gear: {}, ...more });
const H = { snaps: [snap("1", "Foo", 30, 1), snap("2", "Bar", 20, 2), snap("3", "Bar", 25, 3, { pic: "p" }), snap("4", "", 9, 4)], pics: { p: pic } };

const [foo, bar, ...rest] = characters({ S, H, t: 9 });
assert.equal(rest.length, 0);
assert.deepEqual([foo.key, foo.world, foo.level, foo.job, foo.questJob, foo.exp, foo.stats.acc, foo.pic], ["foo", "Zenith", 41, "Crusader", "Fighter", 12, 80, pic]);
assert.deepEqual(foo.gear, [{ slot: "Weapon", name: "Sword", plus: 3, stats: "W.ATK 60" }, { slot: "Hat", name: "Blue Hat", plus: 0, stats: "STR 2" }]);
assert.deepEqual([bar.name, bar.level, bar.job, bar.pic, bar.stats.str], ["Bar", 25, "Cleric", pic, null]);
// A newer level on ClassicRank counts, and the old EXP no longer does.
const newer = characters({ S: { ...S, crLv: { "zenith/foo": { L: [[1, 41], [2, 43]] } } } })[0];
assert.deepEqual([newer.level, newer.exp], [43, null]);
// Nothing saved, the example character, odd values and pictures from elsewhere.
assert.deepEqual(characters(null), []);
assert.deepEqual(characters({ S: { ...S, charImported: undefined } }), []);
const odd = characters({ S: { charImported: 1, charName: "X", level: "abc", charPic: "https://example.com/x.png", char: { job: "constructor" } } })[0];
assert.deepEqual([odd.level, odd.pic, odd.job, odd.questJob], [null, null, null, null]);
for (const job of ["beginner", "warrior", "fighter", "page", "spearman", "crusader", "whiteknight", "dragonknight", "magician", "fpwizard", "ilwizard", "cleric", "fpmage", "ilmage", "priest", "bowman", "hunter", "crossbowman", "ranger", "sniper", "thief", "assassin", "bandit", "hermit", "chiefbandit"])
  assert.ok(JOBS[characters({ S: { charImported: 1, char: { job } } })[0].questJob], job);

const seen = { key: "foo", lv: 41, job: "Crusader" };
assert.deepEqual(takeOver(foo, undefined, { level: 1, job: "" }), { level: 41, job: "Fighter" });
assert.deepEqual(takeOver(foo, seen, { level: 38, job: "Page" }), {}); // set by hand since: stays
assert.deepEqual(takeOver(foo, { ...seen, lv: 40 }, { level: 40, job: "Fighter" }), { level: 41 });
assert.deepEqual(takeOver(foo, undefined, { level: 50, job: "Fighter" }), {}); // never down by itself
assert.deepEqual(takeOver(bar, seen, { level: 50, job: "Fighter" }, true), { level: 25, job: "Cleric" });
console.log("ok");
