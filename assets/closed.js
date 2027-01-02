// Regions that are in the data but not open in the game yet. Take a region out of this list when it
// opens, and its quests are back.
export const CLOSED = ["Ossyria"];

// The quests you can do now: without those that start or end in a closed region, and without every
// quest that comes after one of those.
export function openQuests({ quests, npcs, maps }, closed = CLOSED) {
  const shut = (npc) => {
    const at = (npcs[npc]?.maps || []).filter((m) => maps[m]);
    return at.length > 0 && at.every((m) => closed.includes(maps[m].r));
  };
  const out = new Set(quests.filter((q) => shut(q.npc) || shut(q.end)).map((q) => q.id));
  for (let n = -1; n !== out.size; ) {
    n = out.size;
    for (const q of quests) if (q.pre.some((p) => out.has(p))) out.add(q.id);
  }
  return quests.filter((q) => !out.has(q.id));
}
