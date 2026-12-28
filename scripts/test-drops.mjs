#!/usr/bin/env node
// Checks for putting the drops of damagecheck.it together (build-data.mjs) and for the data file itself.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mergeDrops } from "./build-data.mjs";
import { createPlanner } from "../assets/planner.js";

const need = (...ids) => ids.map((id) => ({ k: "item", id, c: 1 }));
const tiny = {
  quests: [{ need: need("1", "2", "3", "4") }],
  items: { 1: "Leaf", 2: "Old Ring", 3: "Old Ring", 4: "Drake’s Blood" },
  mobs: { 10: {}, 11: {}, 12: {} },
};
const got = mergeDrops(
  tiny,
  { 1: { 10: 0.4 } },
  { 10: [[0, "1", "Leaf", "O", 216, 0], [0, "99", "Junk", "O", 5, 0]], 11: [[0, "2", "Old Ring", "O", 50, 0]] },
  { 10: { Leaf: [0, 0] }, 11: { "Old Ring": [0, 50], Leaf: [0, 9] }, 12: { "Old Ring": [1, 5], "Drake's Blood": [1, 8] } }
);
assert.deepEqual(got, {
  1: { 10: 0.4 }, // votes are not a chance; only "likely" for monster 11
  2: { 11: 0.02 }, // the ring this monster is known for; monster 12's ring could be either one
  4: { 12: 0.125 },
});

const text = await readFile("data/quester.json", "utf8");
const data = JSON.parse(text);
assert.ok(!/meowdb/i.test(text), "no links to MeowDB in the data");
for (const [item, mobs] of Object.entries(data.drops))
  for (const [mob, p] of Object.entries(mobs)) assert.ok(p >= 0 && p <= 1, `${item} from ${mob}: ${p}`);
const P = createPlanner(data);
for (const id of Object.keys(data.drops)) {
  const maps = P.needMaps({ k: "item", id });
  if (maps) for (const e of maps.values()) assert.ok(e.rate > 0, `item ${id} has a map without a rate`);
}
console.log("ok");
