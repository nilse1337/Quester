// Sanity checks for the planner against the real data file.
// Usage: node scripts/test-planner.mjs
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createPlanner } from "../assets/planner.js";
import { openQuests } from "../assets/closed.js";
import { GATHER } from "../assets/gather.js";
import { priceOf } from "../assets/prices.js";

const data = JSON.parse(await readFile(new URL("../data/quester.json", import.meta.url), "utf8"));
const P = createPlanner(data);
const normal = data.quests.filter((q) => !q.flags.some((f) => ["event", "daily", "weekly"].includes(f)));

// 1. Every selected quest is either planned or reported as skipped.
const all = normal.map((q) => q.id);
let t = performance.now();
const r = P.plan(all);
const ri = P.plan(all, { levelMode: "ignore" });
console.log(`ignore-level mode: ${ri.mapCount} stops, ${ri.totalMoves} map changes`);
const ms = performance.now() - t;
const planned = new Set(r.steps.flatMap((s) => s.actions.filter((a) => a.t === "turnin").map((a) => a.q)));
for (const id of all) assert.ok(planned.has(id) || r.skipped.some((s) => s.id === id), `quest ${id} lost`);
console.log(`all ${all.length} quests: ${r.mapCount} stops, ${r.totalMoves} map changes, ${r.skipped.length} skipped, ${ms.toFixed(0)} ms`);

// 2. Order is valid: accept before hunt before turn-in, prerequisites first.
const seen = new Map();
r.steps.forEach((s, i) =>
  s.actions.forEach((a) => {
    if (a.t === "level") return;
    if (a.t === "accept") seen.set(a.q, "accepted");
    if (a.t === "hunt") for (const h of a.list) assert.equal(seen.get(h.q), "accepted", `hunt before accept ${h.q}`);
    if (a.t === "turnin") {
      assert.equal(seen.get(a.q), "accepted", `turn in before accept ${a.q}`);
      const q = P.qById.get(a.q);
      for (const p of q.pre) if (all.includes(p)) assert.equal(seen.get(p), "done", `prereq ${p} of ${a.q}`);
      seen.set(a.q, "done");
    }
  })
);

// 3. No monster hunted twice for quests that could have been accepted together:
//    count how often the same mob is hunted on separate visits.
const huntVisits = new Map();
for (const s of r.steps)
  for (const a of s.actions)
    if (a.t === "hunt")
      for (const h of a.list) for (const m of h.mobs) huntVisits.set(m, (huntVisits.get(m) || 0) + 1);
const repeat = [...huntVisits.values()].filter((n) => n > 1).length;
console.log(`monsters hunted on more than one visit: ${repeat} of ${huntVisits.size}`);

// 4. Small selection: Maple Island starter quests should stay on Maple Island.
const maple = normal.filter((q) => q.region === "MapleIsland").map((q) => q.id);
const rm = P.plan(maple);
console.log(`Maple Island ${maple.length} quests: ${rm.mapCount} stops, ${rm.totalMoves} map changes, skipped ${rm.skipped.length}`);
assert.ok(rm.steps.every((s) => data.maps[s.map].r === "MapleIsland"), "left Maple Island");

// 5. Items you collect by breaking objects: known maps, a place in Supplies and a stop in the route.
for (const [id, g] of Object.entries(GATHER)) {
  assert.ok(data.items[id], `gather item ${id} is not a quest item`);
  for (const m of [...Object.keys(g.maps || {}), ...(g.at || [])]) assert.ok(data.maps[m], `gather map ${m} of ${id} unknown`);
  for (const m of g.mobs || []) assert.ok(data.maps && data.mobs[m], `gather monster ${m} of ${id} unknown`);
  if (g.maps || g.mobs) assert.ok(P.needMaps({ k: "item", id }), `gather item ${id} has no map`);
}
const herb = P.requirements(["10320"]).items.find((i) => i.name === "Witchgrass Leaf");
assert.equal(herb.kind, "hunt");
assert.equal(herb.maps.length, 3);
const herbStop = P.plan(["10320"], { level: 50 }).steps.find((s) => s.actions.some((a) => a.t === "hunt" && a.list.some((h) => h.need.id === "4031012")));
assert.ok(GATHER[4031012].maps[herbStop.map], "Witchgrass Leaf is collected on a swamp map");

// 6. Only these quest items have no known source yet; a new name here needs a line in gather.js.
const unknown = new Set(normal.flatMap((q) => q.need.filter((n) => ["other", "unknown"].includes(P.needKind(n)) && !P.gatherOf(n)).map((n) => n.nm)));
console.log(`no known source: ${[...unknown].join(", ") || "none"}`);

// 7. Prices: tradeable items only, link to the right world.
const fake = { w: { zenith: { coconut: [120, 5, 9, 77, "s"], witchgrassleaf: [1, 1, 1, 1, "l"] } } };
assert.equal(priceOf(fake, "zenith", "4000061", "Coconut").url, "https://cozy.markets/items/77?world=zenith");
assert.equal(priceOf(fake, "zenith", "4031012", "Witchgrass Leaf"), null);
assert.equal(priceOf(fake, "windia", "4000061", "Coconut"), null);
assert.equal(priceOf({ w: { windia: { apple: [90000, 0, 11, 5, "l"] } } }, "windia", "2010001", "Apple"), null);
assert.equal(priceOf(null, "windia", "4000061", "Coconut"), null);

// 8. Quests of a region that is not open yet are left out, with everything that comes after them.
const open = openQuests(data, ["Ossyria"]), openIds = new Set(open.map((q) => q.id));
assert.ok(open.every((q) => q.region !== "Ossyria" && q.pre.every((p) => openIds.has(p) || !P.qById.has(p))));
assert.ok(!openIds.has("12127"), "comes after a quest in Ossyria");
assert.equal(openQuests(data, []).length, data.quests.length);
console.log(`open now: ${open.length} of ${data.quests.length} quests`);

const req = P.requirements(all);
console.log(`requirements: ${req.items.length} items, ${req.kills.length} monsters`);
console.log("ok");
