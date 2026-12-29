// Checks for "Sync quests": which quests count as done, and reading level and job.
// Usage: node scripts/test-inventory.mjs
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { findStep, inventory, isRecurring, readCharacter, stepsOf } from "../assets/inventory.js";
import { norm } from "../assets/ocr-match.js";

const q = (id, lv, extra = {}) => ({ id, lv, jobs: [], pre: [], flags: [], ...extra });
const quests = [
  q("a", 10), q("b", 12, { pre: ["a"] }), q("c", 14, { pre: ["b"] }), q("d", 15, { pre: ["c"] }),
  q("high", 40), q("afterHigh", 20, { pre: ["high"] }),
  q("daily", 10, { flags: ["daily"] }), q("event", 10, { flags: ["event"] }),
  q("mage", 10, { jobs: ["Magician"] }), q("war", 10, { jobs: ["Warrior"] }), q("begin", 1, { jobs: ["Beginner"] }),
  q("x", 5, { pre: ["y"] }), q("y", 5, { pre: ["x"] }),
];
const s = Object.fromEntries(inventory(quests, { level: 30, job: "Fighter", log: ["b"] }));
assert.deepEqual(s, {
  a: "complete", b: "log", c: "chain", d: "chain", high: "level", afterHigh: "chain", daily: "recurring", event: "recurring",
  mage: "job", war: "complete", begin: "complete", x: "complete", y: "complete",
});
// Being on a quest proves the ones before it are finished, whatever their level.
assert.equal(inventory(quests, { level: 30, job: "Fighter", log: ["afterHigh"] }).get("high"), "complete");

const data = JSON.parse(await readFile(new URL("../data/quester.json", import.meta.url), "utf8"));
const st = inventory(data.quests, { level: 200, job: "Cleric", log: [] });
assert.equal(st.get("80000"), "hidden"); // the Water of Life, level 0 but only with a pet that turned into a doll
for (const x of data.quests) {
  const other = x.jobs.length && !x.jobs.includes("Beginner") && !x.jobs.includes("Magician");
  if (st.get(x.id) === "complete") assert.ok(!isRecurring(x) && !other, x.name);
}

assert.deepEqual(readCharacter("CHARACTER STATS\nNAME Foo\nJOB Fighter\nLEVEL 35\nSTR 90"), { job: "Fighter", level: 35 });
assert.deepEqual(readCharacter("Job : Wizard (Fire/Poison)\nLv. 42"), { job: "Wizard (Fire/Poison)", level: 42 });
assert.deepEqual(readCharacter("LV. 31 Crossbowman"), { job: "Crossbowman", level: 31 });
assert.deepEqual(readCharacter("Quest log\nLv. 20 Path of the Warrior\nLv. 25 Arcon's Blood?"), { job: null, level: null });

// From the other tabs. Completed: only what is on it and what comes before it is done, the rest is open.
const tabs = (o) => Object.fromEntries(inventory([...quests, q("80000", 0)], { level: 30, job: "Fighter", log: [], ...o }));
let r = tabs({ completed: ["b", "80000", "daily"] });
assert.deepEqual([r.a, r.b, r.c, r.war, r.high], ["complete", "complete", "open", "open", "level"]);
assert.deepEqual([r["80000"], r.daily], ["hidden", "recurring"]); // can be done again: never marked done
assert.equal(tabs({ completed: [] }).a, "open"); // a new character
// Available + In Progress: on neither of them is done, what comes after them is not.
r = tabs({ available: ["c"], log: ["war"] });
assert.deepEqual([r.a, r.b, r.c, r.d, r.war, r.begin], ["complete", "complete", "available", "chain", "log", "complete"]);
// The log wins from a misread Completed tab.
assert.equal(tabs({ log: ["b"], completed: ["c"] }).c, "chain");

const need = (c, nm) => ({ c, nm });
const olaf = [q("o1", 8, { name: "Olaf's First Training", need: [need(8, "Stump"), need(8, "Slime")] }), q("o2", 8, { name: "Olaf's Second Training", need: [need(8, "Pig"), need(8, "Orange Mushroom")] })];
const dolls = [50, 70].map((c) => q(`d${c}`, 36, { name: `Collecting ${c} Cursed Dolls`, need: [need(c, "Zombie Lupin")] }));
assert.equal(findStep(["Olaf's Training", "Pig 3 / 8", "Orange Mushroom 0 / 8"], "Olaf's Training", olaf, norm), "o2");
assert.equal(findStep(["Olaf's Second Training"], "Olaf's Training", olaf, norm), "o2");
assert.equal(findStep(["Other quest", "Pig 3 / 8"], "Olaf's Training", olaf, norm), null);
assert.equal(findStep(["Dolls", "Zombie Lupin 10 / 70"], "Dolls", dolls, norm), "d70");
assert.equal(findStep(["Dolls", "Zombie Lupin"], "Dolls", dolls, norm), null);

const steps = stepsOf([q("p", 1, { chain: "Two" }), q("q", 1), q("r", 1, { chain: "Two" }), q("s", 1, { chain: "One" })]);
assert.deepEqual([...steps], [["p", { n: 1, of: 2 }], ["r", { n: 2, of: 2 }]]);
console.log("inventory ok");
