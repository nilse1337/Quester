// The character block of damagecheck.it on top of Pick quests: border, guild, medals and gear score. It is that site itself in a
// frame (../?win=char, its src/part.js), so it always looks the same. A click in it goes to Damage Check. No character: no block.
const HEIGHT = "quester.dchead"; // the last height, so the page does not jump while it loads

export function initDcHead(ctx) {
  const box = ctx.$("#dcHead");
  let frame, was = "", stale = false;

  const here = () => {
    try {
      return !!JSON.parse(localStorage.getItem("msacc-fire-ice-v4"))?.charImported; // what damagecheck.it keeps in this browser
    } catch {
      return false;
    }
  };
  async function draw() {
    const char = ctx.dcCharacter(), mine = here(), look = new URLSearchParams({ win: "char", ...window.dcWin?.look?.() });
    const now = char || mine ? `${look} ${char?.key} ${char?.at} ${mine}` : "";
    if (now === was && !stale) return;
    was = now;
    stale = false;
    if (!now) return box.replaceChildren(), (frame = null), (box.hidden = true);
    if (box.hidden) box.style.height = `${localStorage.getItem(HEIGHT) || 300}px`;
    box.hidden = false;
    const saved = await ctx.dcSaved(!mine).catch(() => null);
    if (was !== now) return; // changed meanwhile
    if (!mine && !saved?.data) return (was = ""), (box.hidden = !frame);
    window.__dcHead = { ...saved, name: char?.key };
    const next = document.createElement("iframe");
    next.title = "Your character on Damage Check";
    next.src = `../?${look}`;
    // The old one stays until the new one is ready.
    for (const f of box.children) if (f !== frame) f.remove();
    box.append(next);
  }
  addEventListener("message", (e) => {
    const h = e.data?.dcwin?.h, f = [...box.children].find((x) => x.contentWindow === e.source);
    if (!f || !(h > 0) || e.origin !== location.origin) return;
    box.style.height = `${h}px`;
    try {
      localStorage.setItem(HEIGHT, h);
    } catch {}
    if (f === frame) return;
    frame?.remove();
    frame = f;
    f.classList.add("on");
  });

  const changed = ctx.onProfileChanged;
  ctx.onProfileChanged = () => (changed?.(), draw());
  new MutationObserver(draw).observe(document.body, { attributes: true, attributeFilter: ["class"] }); // another style
  // Changed on damagecheck.it in another tab: new when you come back here.
  addEventListener("storage", (e) => { if (/^(msacc-(fire|hist)|dc_(auth|med))/.test(e.key || "msacc-fire")) stale = true; });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && stale) draw(); });
  draw();
}
