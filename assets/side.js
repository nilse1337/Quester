// The windows of damagecheck.it at the side of the screen, over Quester (its own ../dcwin.js does that): items, monsters,
// maps, and for an NPC the map it stands on.
// data/items.json (dc) says what damagecheck.it has; for the rest Quester opens its own window.
const TAB = { item: "drops", mob: "monsters", map: "maps" };

export function initSide(ctx) {
  const { data } = ctx;
  const { dc = { items: {}, mobs: [], maps: [] } } = ctx.dcItems;
  const mobs = new Set(dc.mobs), maps = new Set(dc.maps);
  const theirs = { item: (id) => dc.items[id], mob: (id) => mobs.has(id) && id, map: (id) => maps.has(id) && id };
  // Quester has a window of its own for every item and map, not for monsters.
  const hasWindow = (kind, id) => kind !== "mob" || mobs.has(String(id));

  // The same look as Quester has now.
  if (window.dcWin) window.dcWin.look = () => {
    const c = document.body.classList;
    return { theme: c.contains("light") ? "light" : "dark", st: [...c].find((x) => /^st\d+$/.test(x))?.slice(2) || "1" };
  };
  function openSide(kind, id, hl = []) {
    const to = theirs[kind](String(id));
    if (!to || !window.dcWin) return false;
    const npc = kind === "map" && data.npcs[hl[0]]?.id;
    window.dcWin(`#${TAB[kind]}/${kind}-${to}${npc ? `?npc=${npc}` : ""}`);
    return true;
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-mob], [data-npc]");
    if (!b) return;
    if (b.dataset.mob) return openSide("mob", b.dataset.mob);
    ctx.openViewer(ctx.npcMap(b.dataset.npc), { hl: [b.dataset.npc] });
  });

  Object.assign(ctx, { hasWindow, openSide });
}
