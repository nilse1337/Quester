#!/usr/bin/env node
// Downloads map pictures (minimaps) and monster sprites from MeowDB into img/, so the
// site can serve them itself. MeowDB's bot protection blocks some browsers from loading
// them directly. Files that already exist are skipped, so re-runs are quick.
//
// Usage: node scripts/fetch-images.mjs [--data data/quester.json] [--out img]

import { readFile, writeFile, mkdir, access } from "node:fs/promises";

const args = process.argv.slice(2);
const DATA = args.includes("--data") ? args[args.indexOf("--data") + 1] : "data/quester.json";
const OUT = args.includes("--out") ? args[args.indexOf("--out") + 1] : "img";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const data = JSON.parse(await readFile(DATA, "utf8"));

const jobs = [
  ...Object.keys(data.maps).map((id) => [`https://meowdb.com/msclassic/maps/minimaps/${id}.png`, `${OUT}/maps/${id}.png`]),
  ...Object.keys(data.mobs).map((id) => [`https://meowdb.com/msclassic/monsters/sprites/mob_${id}.png`, `${OUT}/mobs/${id}.png`]),
];
await mkdir(`${OUT}/maps`, { recursive: true });
await mkdir(`${OUT}/mobs`, { recursive: true });

const exists = (p) => access(p).then(() => true, () => false);
let got = 0, skipped = 0, missing = 0, failed = 0;
async function one([url, file]) {
  if (await exists(file)) return skipped++;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "image/*" } });
      if (res.status === 404) return missing++;
      if (!res.ok || !String(res.headers.get("content-type")).startsWith("image/")) throw new Error(String(res.status));
      await writeFile(file, Buffer.from(await res.arrayBuffer()));
      return got++;
    } catch {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
  failed++;
}
const queue = [...jobs];
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await one(queue.shift()); }));
console.log(`images: ${got} downloaded, ${skipped} already there, ${missing} not on MeowDB, ${failed} failed`);
