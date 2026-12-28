#!/usr/bin/env node
// Checks for the map window: data/maps.json fits Quester's own data, and the numbers per hour.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mapRate } from "../assets/maprates.js";

const read = async (f) => JSON.parse(await readFile(new URL(`../data/${f}`, import.meta.url), "utf8"));
const data = await read("quester.json"), { maps } = await read("maps.json");

for (const [id, m] of Object.entries(maps)) {
  assert(data.maps[id], `map ${id} is not in quester.json`);
  for (const [to] of m.links) assert(data.maps[to], `${id}: unknown connected map ${to}`);
  for (const [mob] of m.mobs) assert(data.mobs[mob], `${id}: unknown monster ${mob}`);
}
// Every quest NPC stands on the map Quester sends you to, except on maps damagecheck.it doesn't have.
for (const [name, n] of Object.entries(data.npcs))
  for (const id of n.maps || []) if (maps[id]) assert(maps[id].npcs.some(([npc]) => npc === n.id), `${name} is not on ${id}`);

const rates = {
  All: { 20: { 5: [1000, 9] }, 40: { 5: [4000, 3] } },
  Thief: { 20: { 5: [1500, 6, 300] } },
  Bowman: { 20: { 5: [800, 2, 1100] } },
};
const exp = mapRate(rates, "exp", "000000005", 21, "Thief");
assert.equal(exp.own, "Thief");
assert.equal(exp.far, false);
assert.deepEqual(exp.rows.at(-1), ["Map average", 1000, 9, false]);
const mesos = mapRate(rates, "mesos", "000000005", 40, "Warrior");
assert.equal(mesos.lv, 20); // nothing at level 40
assert.deepEqual(mesos.rows.at(-1), ["Map average", 500, 8, true]);
assert.equal(mapRate(rates, "exp", "000000006", 21, "Thief"), null);
assert.equal(mapRate(null, "exp", "000000005", 21, "Thief"), null);
console.log("maps ok");
