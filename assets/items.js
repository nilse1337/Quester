// Reward items: the item window of damagecheck.it (itemHtml in its src/droplist.js; stats in data/items.json, see
// scripts/build-items.mjs) on a click, and the usual price behind the item for 3 seconds on mouse-over.
export function initItems(ctx) {
  const { data, state, P, esc, fmt, $, itemIcon, mobIcon, thing, mapLink, priceTag, priceText, rewardFrom } = ctx;
  const { icons, items } = ctx.dcItems;
  const TYPES = { 1: "Equip", 2: "Use", 3: "Setup", 4: "Etc" };
  const nameOf = (id) => data.items[id] || id;

  const label = (l) => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[l]}</svg>${esc(l)}`;
  const statBlock = (big, rows) => `<div class="mstat"><div class="msmain">${big
    .map(([l, v, sub, cls]) => `<div class="${cls}"><span>${label(l)}</span><b${String(v).length > 12 ? ' class="sm"' : ""}>${esc(v)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div>`)
    .join("")}</div>${rows.length ? `<dl class="msrows">${rows.map(([l, v, wide]) => `<div${wide ? ' class="wide"' : ""}><dt>${label(l)}</dt><dd${l === "Item level" && v > state.level ? ' class="bad" title="Above your level"' : ""}>${esc(v)}</dd></div>`).join("")}</dl>` : ""}</div>`;

  function windowHtml(id) {
    const x = items[id], mobs = P.mobSources(id), maps = [...(P.needMaps({ k: "item", id }) || [])], from = rewardFrom(id);
    return `<div class="mw-head"><span class="mw-mark">${itemIcon(id)}</span>
        <div><h3>${esc(nameOf(id))}</h3><span class="iw-kind" style="--qc:${x?.col || "#94a3b8"}">${esc(x?.kind || TYPES[id[0]] || "Item")}</span>${priceTag(id, nameOf(id))}</div>
        <button class="btn ghost" data-close title="Close" aria-label="Close">✕</button></div>
      ${x?.big ? statBlock(x.big, x.rows) : `<p class="muted">${x && !/^1/.test(id) ? "This item has no stats." : "Its stats are not known here yet."}</p>`}
      ${mobs.length
        ? `<h4>👾 Dropped by <small>${mobs.length} monster${mobs.length === 1 ? "" : "s"}, fewest kills first</small></h4><div class="mw-mobs">${mobs
            .map(({ mob, p }) => `<div>${mobIcon(mob)}<span><b>${thing("mob", mob, esc(data.mobs[mob]?.name || mob))}</b><small>Lv ${data.mobs[mob]?.level ?? "?"}${p ? ` · 1 in ${fmt(Math.round(1 / p))} kills` : ""}</small></span></div>`)
            .join("")}</div>`
        : `<p class="muted">No monster is known to drop this.</p>`}
      ${maps.length ? `<h4>📍 Best maps</h4><p>${maps.slice(0, 6).map(([m]) => mapLink(m)).join(", ")}</p>` : ""}
      ${from ? `<h4>🎁 Quests</h4><p class="iw-from">${from}</p>` : ""}`;
  }

  const dlg = $("#itemDlg");
  dlg.addEventListener("click", (e) => {
    // a quest in the window opens its own window (see app.js), in place of this one
    if (e.target === dlg || e.target.closest("[data-close], [data-info]")) dlg.close();
  });
  document.addEventListener("click", (e) => {
    const id = e.target.closest?.("[data-item]")?.dataset.item;
    if (!id || ctx.openSide("item", id)) return;
    dlg.innerHTML = windowHtml(id);
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
  });

  // ---- the price behind an item: the css animation pops it in, keeps it for 3 seconds and pops it out ----
  function popPrice(pill) {
    const text = !pill.querySelector(".pricepop") && priceText(pill.dataset.item, nameOf(pill.dataset.item), Number(pill.dataset.count));
    if (!text) return;
    document.querySelectorAll(".pricepop").forEach((x) => x.remove());
    const pop = document.createElement("span");
    pop.className = "pricepop";
    pop.textContent = text;
    pop.addEventListener("animationend", () => pop.remove());
    pill.append(pop);
    // no room behind it: above it
    const room = (pill.closest("dialog") || document.body).getBoundingClientRect().right;
    if (pill.getBoundingClientRect().right + pop.offsetWidth + 10 > room) pop.classList.add("above");
  }
  document.addEventListener("pointerover", (e) => {
    const pill = e.pointerType === "mouse" && e.target.closest?.("[data-count]");
    if (pill && !pill.contains(e.relatedTarget)) popPrice(pill);
  });
  document.addEventListener("focusin", (e) => {
    if (e.target.matches?.("[data-count]:focus-visible")) popPrice(e.target);
  });
}
