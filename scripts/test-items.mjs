#!/usr/bin/env node
// Checks for the item window: data/items.json fits Quester's own data and has what the window draws.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = async (f) => JSON.parse(await readFile(new URL(`../data/${f}`, import.meta.url), "utf8"));
const data = await read("quester.json"), { icons, items, dc } = await read("items.json");
const rewards = new Set(data.quests.flatMap((q) => q.get.map(([id]) => id)));

for (const [id, x] of Object.entries(items)) {
  assert(rewards.has(id), `${id} is not a reward`);
  assert(x.kind && x.col, `${id} has no kind`);
  assert(!JSON.stringify(x).includes("<"), `${id} has html in it`);
  assert.equal(!x.big, !x.rows, id);
  for (const [label] of [...(x.big || []), ...(x.rows || [])]) assert(icons[label], `no icon for ${label}`);
}
// what damagecheck.it has a window for
assert(dc.maps.length > 300 && dc.mobs.length > 100);
for (const id of Object.keys(dc.items)) assert(data.items[id], `item ${id} is not in quester.json`);
for (const id of dc.mobs) assert(data.mobs[id], `monster ${id} is not in quester.json`);
for (const id of dc.maps) assert(data.maps[id], `map ${id} is not in quester.json`);
assert.deepEqual(items["2040319"].big.map((q) => q[1]), ["+4 Crit dmg", "10%"]);
assert.deepEqual(items["2000000"].big[0].slice(0, 2), ["Effect", "+100 HP"]);
console.log("items ok");
