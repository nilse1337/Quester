#!/usr/bin/env node
// Writes data/items.json: the stats in the item window of every item a quest hands out, worked out by damagecheck.it's
// own code (itemHtml in its src/droplist.js) so both sites show the same. Run it again after items or quests changed:
//   node scripts/build-items.mjs ../Damagecheck-test
//
// dc: what damagecheck.it has a window for: {items: {"<our item id>": its id there}, mobs: [id], maps: [id]}
// {icons: {label: svg path}, items: {"<item id>": {kind, col, big: [[label, value, small text, colour class]], rows: [[label, value, full width]]}}}
import { readFileSync, writeFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node scripts/build-items.mjs <checkout of Damagecheck-test>");
const read = (f) => readFileSync(`${dir}/${f}`, "utf8");
const cut = (f, a, b) => {
  const t = read(`src/${f}`), i = t.indexOf(a), j = t.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error(`${f}: ${a} not found`);
  return t.slice(i, j) + "\n";
};
const data = JSON.parse(readFileSync(new URL("../data/quester.json", import.meta.url), "utf8"));
const ids = [...new Set(data.quests.flatMap((q) => q.get.map(([id]) => id)))].sort();
const needed = Object.keys(data.items);

// The same list of equips as damagecheck.it's build.py makes.
const reqs = JSON.parse(read("src/reqs.json"));
const equips = JSON.parse(read("src/items.json")).map((i) => [...i, reqs[i[0]] || ""])
  .concat(read("src/extra_items.txt").trim().split(";").map((r) => r.split("|")).map((f) => [f[0], ...f.slice(1, 6).map(Number), f[6], f[7]]));
const el = { addEventListener() {} };
const code = [
  read("src/raw.js"), read("src/logic.js"), read("src/mapspawns.js"), read("src/spawns.js"), read("src/icons.js"),
  cut("gear.js", "const ITEMS_RAW", "const defaultWeapon").replace("/*__ITEMS__*/[]", JSON.stringify(equips)).replace("/*__SCROLLS__*/[]", read("src/scrolls.json")),
  cut("sets.js", "const SC_T", "\n"), cut("sets.js", "const SC_S", "\n"), cut("stars.js", "const STAR_LIST", "];") + "];",
  read("src/itemstats.js"), cut("droplist.js", "const USE_FX", "/* the name of an item"),
  cut("droplist.js", "const itemKind", "\n"), cut("droplist.js", "const SC_RATE", "\n"), cut("droplist.js", "const itemJobs", "\n"), cut("droplist.js", "const icVal", "\n"),
  cut("page2.html", "const MSI", "const msLab"), cut("droplist.js", "function itemHtml", "/* ---- the map window"),
  // the window without its page: only the stat block is kept
  `let stats; const winHead = () => "", itemPic = winHead, priceBlock = winHead, priceOf = winHead, dropMobs = () => [], statBlock = (big, rows) => { stats = { big, rows }; return ""; };
   S.level = 999; DROPS.d = { m: dropMerge(drops, tracker) }; DROPS.st = "ok";
   const known = dropItems(), byName = new Map([...known.values()].map((x) => [x.name, x])), listed = new Set(known.keys());
   // scrolls that site keeps out of its list still have their stats there
   for (const sc of SCROLLS_ALL) {
     const name = (SC_T[sc.target] || sc.target) + " " + (SC_S[sc.stat] || sc.stat) + " Scroll: " + sc.grade, id = ids.find((q) => q[1] === name)?.[0];
     if (id && !byName.has(name) && !known.has(+id)) known.set(+id, { id: +id, name, cat: 2, by: [], sc });
   }
   ids.map(([id, name]) => {
     const x = known.get(+id) || byName.get(name);
     if (!x) return [id, null];
     stats = {}; itemHtml(x.id);
     return [id, { kind: itemKind(x), col: DROP_COL[x.cat], ...stats }];
   }).concat([["dc", {
     items: Object.fromEntries(needed.map(([id, name]) => [id, (listed.has(+id) ? +id : byName.get(name)?.id)]).filter((q) => q[1])),
     mobs: RAW.map((r) => [r[0].slice(1), r[1]]), maps: Object.keys({ ...NPC_MAPS, ...MAP_NAMES }),
   }], ["icons", MSI]])`,
].join("\n");
const out = JSON.parse(JSON.stringify(runInNewContext(code, {
  window: { ...el, requestIdleCallback() {} }, setTimeout() {}, document: el, localStorage: { getItem: () => null },
  pnorm: String, MAPS_OPEN: false, esc: String,
  drops: JSON.parse(read("drops.json")).m, tracker: JSON.parse(read("mctdrops.json")).m, ids: ids.map((id) => [id, data.items[id]]), needed: Object.entries(data.items),
})));
const all = out.pop()[1], dc = out.pop()[1], icons = {}, items = {};
const soon = JSON.parse(read("src/soon.json"));
dc.mobs = [...dc.mobs, ...soon.mobs.map((r) => [String(r[0]), r[1]])].map(([id]) => id).filter((id) => data.mobs[id]);
dc.maps = [...new Set([...dc.maps, ...Object.keys(soon.maps), ...Object.keys(soon.npcMaps)])].filter((id) => data.maps[id]);
for (const [id, x] of out) {
  if (!x) {
    console.log(`not on damagecheck.it, so without stats: ${id} ${data.items[id]}`);
    continue;
  }
  for (const [label] of [...(x.big || []), ...(x.rows || [])]) icons[label] = all[label.replace("Needs ", "")];
  items[id] = x;
}
writeFileSync(new URL("../data/items.json", import.meta.url), JSON.stringify({ icons, items, dc }));
console.log(`wrote data/items.json: ${Object.keys(items).length} of ${ids.length} items`);
