// Checks for "Sync quests": which quests count as done, and reading level and job.
// Usage: node scripts/test-inventory.mjs
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { inventory, isRecurring, readCharacter, stepsOf } from "../assets/inventory.js";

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

const steps = stepsOf([q("p", 1, { chain: "Two" }), q("q", 1), q("r", 1, { chain: "Two" }), q("s", 1, { chain: "One" })]);
assert.deepEqual([...steps], [["p", { n: 1, of: 2 }], ["r", { n: 2, of: 2 }]]);
console.log("inventory ok");
