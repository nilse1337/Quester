#!/usr/bin/env node
// Writes data/maps.json: what the map window needs, taken over from damagecheck.it so both sites show the same maps.
// The source is a checkout of nilse1337/Damagecheck-test. Run it again after the maps changed there:
//   node scripts/build-maps.mjs ../Damagecheck-test
//
// {marks: {"<start of map id>": icon name},
//  maps: {"<map id>": {ar: width / height, npcs: [[id, name, x, y, width]], links: [[map id, x, y]],
//                      mobs: [[mob id, spawns, [[x, y], ...]]], pic: 0 when damagecheck.it has no picture}}}   x, y and width in % of the picture
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node scripts/build-maps.mjs <checkout of Damagecheck-test>");
const read = (f) => readFileSync(`${dir}/src/${f}.js`, "utf8");
const [names, spawns, list] = ["mapspawns", "spawns", "droplist"].map(read);
// The value of a top-level "const NAME = ...;" up to the first line that ends with ";".
function value(src, name) {
  const m = src.match(new RegExp(`^const ${name} ?= ?([^]*?);[ \\t]*$`, "m"));
  if (!m) throw new Error(`${name} not found`);
  return JSON.parse(JSON.stringify(runInNewContext(`(${m[1]})`)));
}

const MOB_MAPS = value(names, "MOB_MAPS"), MAP_NPCS = value(spawns, "MAP_NPCS"), MAP_LINKS = value(spawns, "MAP_LINKS");
const dots = {};
for (const blk of value(spawns, "MOB_SPAWNS_RAW").split("#")) {
  const [head, ...mobs] = blk.split("|");
  const [id, wh] = head.split("=");
  const [w, h] = wh.split(",").map(Number);
  dots[id] = { ar: Number((w / h).toFixed(4)), mobs: Object.fromEntries(mobs.map((m) => m.split(":")).map(([mob, p]) => [mob, p.split(";").map((q) => q.split(",").map(Number))])) };
}

const maps = {};
for (const id of Object.keys({ ...value(spawns, "NPC_MAPS"), ...value(names, "MAP_NAMES") }).sort()) {
  const mobs = Object.entries(MOB_MAPS)
    .map(([mob, on]) => [mob, on.find((q) => q[0] === id)?.[1] || 0, dots[id]?.mobs[mob] || []])
    .filter((q) => q[1])
    .sort((a, b) => b[1] - a[1]);
  maps[id] = { ar: dots[id]?.ar, npcs: MAP_NPCS[id] || [], links: MAP_LINKS[id] || [], mobs, ...(existsSync(`${dir}/maps/${id}.webp`) ? {} : { pic: 0 }) };
}
writeFileSync(new URL("../data/maps.json", import.meta.url), JSON.stringify({ marks: value(list, "MAP_MARKS"), maps }));
console.log(`wrote data/maps.json: ${Object.keys(maps).length} maps`);
