#!/usr/bin/env node
// Refreshes the drops in data/quester.json from damagecheck.it.
//
// Quests, NPCs, maps and monsters in data/quester.json are fixed: nothing here downloads them again.
// After a game patch they are changed by hand. Drops are worked out from:
//   data/drop-rates.json       fixed drop chances, {itemId: {mobId: chance}}, 0 = drops it, chance not known
//   damagecheck.it/drops.json     {m: {mobId: [[_, itemId, name, type, votes up, votes down], ...]}}: confirmed drops.
//                              The votes say how sure a drop is, NOT how often it drops.
//   damagecheck.it/mctdrops.json  {m: {mobId: {itemName: [1 confirmed / 0 likely, kills per drop or 0]}}}
//
// Usage: node scripts/build-data.mjs [--data data/quester.json]

import { writeFile, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const SITE = "https://damagecheck.it";
const nameKey = (s) => s.trim().toLowerCase().replace(/’/g, "'");

// Returns {itemId: {mobId: chance}} for the items quests need or hand out; chance 0 = not known.
export function mergeDrops(data, rates, listed, tracker) {
  const need = new Set(data.quests.flatMap((q) => [...q.need.filter((n) => n.k === "item").map((n) => n.id), ...(q.get || []).map(([id]) => id)]));
  const out = {};
  const set = (item, mob, p) => {
    if (!need.has(item) || !data.mobs[mob]) return;
    const d = (out[item] ||= {});
    d[mob] = p || d[mob] || 0;
  };
  for (const [item, mobs] of Object.entries(rates)) for (const [mob, p] of Object.entries(mobs)) set(item, mob, p);
  for (const [mob, rows] of Object.entries(listed)) for (const r of rows) set(String(r[1]), mob, 0);

  // The tracker only has names. A name that several quest items share says nothing about one of them,
  // unless this monster is already known to drop exactly one of those.
  const byName = {};
  for (const id of need) (byName[nameKey(data.items[id] || "")] ||= []).push(id);
  for (const [mob, items] of Object.entries(tracker))
    for (const [name, [sure, kills]] of Object.entries(items)) {
      const ids = byName[nameKey(name)] || [];
      const known = ids.filter((id) => out[id]?.[mob] != null);
      const id = known.length === 1 ? known[0] : ids.length === 1 ? ids[0] : null;
      // "Likely" alone is not enough to add a drop, as on damagecheck.it itself.
      if (id && (sure || known.length)) set(id, mob, kills ? Number((1 / kills).toFixed(5)) : 0);
    }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a - b));
}

async function getDrops(file) {
  const res = await fetch(`${SITE}/${file}`);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  const { m } = await res.json();
  if (!m || Object.keys(m).length < 40) throw new Error(`${file} looks wrong`);
  return m;
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.includes("--data") ? args[args.indexOf("--data") + 1] : "data/quester.json";
  const data = JSON.parse(await readFile(file, "utf8"));
  const rates = JSON.parse(await readFile(new URL("../data/drop-rates.json", import.meta.url), "utf8"));
  const drops = mergeDrops(data, rates, await getDrops("drops.json"), await getDrops("mctdrops.json"));
  // Keep the old timestamp when nothing changed, so the daily job only commits real changes.
  if (JSON.stringify(drops) === JSON.stringify(data.drops)) return console.log("no drop changes");
  await writeFile(file, JSON.stringify({ ...data, updated: new Date().toISOString(), drops }));
  console.log(`wrote ${file}: drops for ${Object.keys(drops).length} quest items and rewards`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href)
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
