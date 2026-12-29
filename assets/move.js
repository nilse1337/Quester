// Quester moved from nilse1337.github.io/Quester to damagecheck.it/quester (December 2026). The old address sends everyone
// on and gives what this browser kept there along behind the #, which no server gets to see. First script of the page.
(() => {
  const OLD = "https://nilse1337.github.io", STORE = "quester.v1", AUTH = "quester.auth.v1", DC = "quester.dc.v1";
  // Only these are taken over: never quester.authUrl or quester.dcUrl, which decide where the login is sent.
  const KEYS = [STORE, AUTH, DC, "quester.style", "quester.theme", "quester.xmas", "quester.lite"];

  if (location.origin === OLD && /^\/Quester\//.test(location.pathname)) {
    const kept = {};
    try {
      for (const k of KEYS) if (localStorage.getItem(k) !== null) kept[k] = localStorage.getItem(k);
      if (kept[DC]) kept[DC] = JSON.stringify({ ...JSON.parse(kept[DC]), chars: undefined, updated: undefined }); // pictures: read again there
    } catch {}
    location.replace(`https://damagecheck.it/quester/${location.search}#move=${encodeURIComponent(JSON.stringify(kept))}&to=${location.hash.slice(1)}`);
    return;
  }

  const m = location.hash.match(/^#move=([^&]*)&to=(.*)$/);
  if (!m) return;
  history.replaceState(null, "", location.pathname + location.search + (m[2] && `#${m[2]}`));
  try {
    // Once, and only straight from the old address: a link made by someone else can't put anything here.
    if (new URL(document.referrer).origin !== OLD || localStorage.getItem("quester.moved")) return;
    const kept = JSON.parse(decodeURIComponent(m[1])), here = JSON.parse(localStorage.getItem(STORE) || "null");
    if (here && kept[STORE]) {
      // Already used here before the old address was opened again: keep the quests of both.
      const old = JSON.parse(kept[STORE]), both = (k) => [...new Set([...(here[k] || []), ...(old[k] || [])])];
      for (const k of ["done", "stepsDone", "scanned", "selected"]) here[k] = both(k);
      here.selected = here.selected.filter((id) => !here.done.includes(id));
      here.level = Math.max(here.level || 1, old.level || 1);
      here.profile ||= old.profile;
      localStorage.setItem(STORE, JSON.stringify(here));
      if (kept[AUTH]) kept[AUTH] = JSON.stringify({ ...JSON.parse(kept[AUTH]), base: 0 }); // the account gets both as well
    }
    for (const k of KEYS) if (typeof kept[k] === "string" && localStorage.getItem(k) === null) localStorage.setItem(k, kept[k]);
    localStorage.setItem("quester.moved", "1");
  } catch {}
})();
