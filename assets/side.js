// The windows of damagecheck.it at the side of the screen, over Quester: its own page in a see-through frame, in the
// mode that only shows windows ("?win"). Items, monsters, maps, and for an NPC the map it stands on.
// data/items.json (dc) says what damagecheck.it has; for the rest Quester opens its own window.
const PAGE = "../?win", TAB = { item: "drops", mob: "monsters", map: "maps" };

export function initSide(ctx) {
  const { data, $ } = ctx;
  const { dc = { items: {}, mobs: [], maps: [] } } = ctx.dcItems;
  const mobs = new Set(dc.mobs), maps = new Set(dc.maps);
  const theirs = { item: (id) => dc.items[id], mob: (id) => mobs.has(id) && id, map: (id) => maps.has(id) && id };
  // Quester has a window of its own for every item and map, not for monsters.
  const hasWindow = (kind, id) => kind !== "mob" || mobs.has(String(id));

  const dlg = $("#sideDlg");
  let frame = null;
  function openSide(kind, id, hl = []) {
    const to = theirs[kind](String(id));
    if (!to) return false;
    const npc = kind === "map" && data.npcs[hl[0]]?.id;
    const hash = `#${TAB[kind]}/${kind}-${to}${npc ? `?npc=${npc}` : ""}`;
    if (frame) frame.contentWindow.location.hash = hash;
    else {
      frame = document.createElement("iframe");
      frame.title = "Damage Check";
      frame.src = PAGE + hash;
      dlg.append(frame);
    }
    if (!dlg.open) dlg.showModal();
    frame.focus();
    return true;
  }
  // The page in the frame says when its last window is closed.
  addEventListener("message", (e) => {
    if (e.origin === location.origin && e.source === frame?.contentWindow && e.data === "dcwin:closed") dlg.close();
  });

  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-mob], [data-npc]");
    if (!b) return;
    if (b.dataset.mob) return openSide("mob", b.dataset.mob);
    ctx.openViewer(ctx.npcMap(b.dataset.npc), { hl: [b.dataset.npc] });
  });

  Object.assign(ctx, { hasWindow, openSide });
}
