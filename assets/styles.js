/* The STYLE tab on the left: the eight looks of damagecheck.it, each in dark and light.
   Taken over from src/style2.js of Damagecheck-test, with the same class names, so a change there is easy to follow:
   st1 = button 1 (Quester's own look), st2 = 2, st5 = 3, st6 = 4, st7 = 5, st8 = 6, st9 = 7, st10 = 8.
   The colours are in themes.css. Loaded at the top of <body> without "module", so the page never shows in the wrong style first. */
(() => {
  const STYLES = ["1", "2", "5", "6", "7", "8", "9", "10"];
  const get = (k) => { try { return localStorage.getItem("quester." + k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem("quester." + k, v); } catch {} };
  // Christmas season, every year: 1 December until 1 January 10:00 on the visitor's own clock (the same rule as on damagecheck.it).
  // In it everyone starts once on Christmas and can switch away; after it the button is gone and Christmas becomes style 1.
  const xmasOn = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() === 1 && d.getHours() < 10);
  const xmasYear = (d = new Date()) => String(d.getMonth() ? d.getFullYear() : d.getFullYear() - 1);
  let cur = STYLES.includes(get("style")) ? get("style") : "1", light = get("theme") === "light";

  // No graphics chip: the colours, but not the moving backgrounds. localStorage "quester.lite" = "1" / "0" forces it on / off.
  const lite = (() => {
    const v = get("lite");
    if (v === "1" || v === "0") return v === "1";
    try {
      const gl = document.createElement("canvas").getContext("webgl", { failIfMajorPerformanceCaveat: true });
      if (!gl) return true;
      const d = gl.getExtension("WEBGL_debug_renderer_info"), r = d ? String(gl.getParameter(d.UNMASKED_RENDERER_WEBGL)) : "";
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(r);
    } catch { return false; }
  })();

  if (xmasOn() && get("xmas") !== xmasYear()) { put("xmas", xmasYear()); put("style", (cur = "9")); }

  let cv = null, raf = 0;
  const FONTS = {"9":"family=Chakra+Petch:wght@500;600;700&family=Russo+One", "10":"family=Lexend:wght@500;600;700;800", "2":"family=VT323&family=Space+Mono:wght@400;700", "5":"family=Cinzel:wght@600;800&family=Crimson+Text:wght@400;600;700", "8":"family=Bungee&family=Nunito:wght@500;700;800", "7":"family=Cinzel:wght@600;800&family=Nunito:wght@500;700;800", "6":"family=Orbitron:wght@600;800&family=Rajdhani:wght@500;600;700"};
  function fonts(v){ if (!FONTS[v] || document.getElementById("stfonts" + v)) return; const l = document.createElement("link"); l.id = "stfonts" + v; l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?" + FONTS[v] + "&display=swap"; document.head.appendChild(l); }
  // style 6: a sunset sun and a moving neon grid floor behind the page
  function synth(on){ let el = document.getElementById("st6bg"); if (on && !el){ el = document.createElement("div"); el.id = "st6bg"; el.innerHTML = '<div class="sun"></div><div class="grid"></div>'; document.body.prepend(el); } else if (!on && el) el.remove(); }
  // style 7: the forest picture as a scrolling, seamless tile; Sleepywood pieces (rendered by maplestory.io) dress it up
  const MSIO = "https://maplestory.io/api/GMS/83/map/";
  const PAT = MSIO + "105040310/render/plain", TOWN = MSIO + "105040300/render/plain";
  const PIECES = {vineA:[912,1072,232,184], vineB:[912,1672,232,196], plain:[912,2272,228,120], stone:[1003,772,48,48]};
  let fro = null, fraf = 0;
  function piece(k, x, y, flip){ const [px,py,w,h] = PIECES[k]; return `<i class="p" style="left:${x};top:${y}px;width:${w}px;height:${h}px;background-position:-${px}px -${py}px${flip ? ";transform:scaleX(-1)" : ""}"></i>`; }
  // page height in page px without collapsing the background first (that collapse + rebuild made the whole site flash on every list load)
  function pageH(){ const b = document.body, cs = getComputedStyle(b), zm = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    return Math.ceil(Math.max(b.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0), innerHeight / zm)); }
  // put the pieces in, but keep the ones already there: when the page only grows, just the new pieces are added
  function setPieces(box, html){ const old = box._html || ""; if (html === old) return;
    if (old.startsWith(html)){   // page got shorter: take away only the extra pieces, or they stick out from behind the town at the bottom
      const t = document.createElement("template"); t.innerHTML = html; while (box.children.length > t.content.children.length) box.lastElementChild.remove(); box._html = html; return; }
    if (old && html.startsWith(old)) box.insertAdjacentHTML("beforeend", html.slice(old.length)); else box.innerHTML = html; box._html = html; }
  function forestLayout(el){
    const H = pageH(); if (el._H === H && el._W === innerWidth) return; el._H = H; el._W = innerWidth; el.style.height = H + "px";
    const T = 600, end = H - el.querySelector(".town").offsetHeight - 40, stones = el.offsetWidth < 500 ? 0 : 3; let html = "";   // nothing half behind the town; a narrow screen has no room for the stones
    for (let k = 1; k * T + 110 < end; k++){   // one cluster per tile row, alternating sides, so the page always has a ledge in view
      const y = k * T - 90, left = k % 2 === 1, j = (k * 53) % 7;
      const big = k % 3 === 0 ? "plain" : (k % 2 ? "vineA" : "vineB");
      html += piece(big, left ? `calc(${1 + j}% )` : `calc(${97 - j}% - 232px)`, y, !left);
      for (let s = 0; s < stones; s++) html += piece("stone", left ? `calc(${1 + j}% + ${250 + s * 70}px)` : `calc(${97 - j}% - ${300 + s * 70}px)`, y - 50 - s * 55);
      if (y + 420 < end) html += piece("plain", left ? `calc(${96 - j}% - 228px)` : `calc(${3 + j}%)`, y + 300, left);
    }
    setPieces(el.querySelector(".plats"), html);
  }
  function forest(on){
    let el = document.getElementById("st7bg");
    if (on && !el){
      el = document.createElement("div"); el.id = "st7bg"; el.innerHTML = '<div class="plats"></div><div class="gnd town"></div>';
      el.style.setProperty("--pat", `url("${PAT}")`); el.style.setProperty("--town", `url("${TOWN}")`);
      document.body.prepend(el);
      const re = () => { cancelAnimationFrame(fraf); fraf = requestAnimationFrame(() => forestLayout(el)); };
      fro = new ResizeObserver(re); fro.observe(document.body); re();
    } else if (!on && el){ if (fro) fro.disconnect(); fro = null; el.remove(); }
  }
  // style 8: Kerning City at dusk — Niels's skyline picture at the very bottom, its sky running up the page; the Kerning street (maplestory.io) in front
  let kro = null, kraf = 0;
  const SITE = MSIO + "103010000/render/plain";   // Kerning City Construction Site: floating brick islands
  // the two islands overlap in the picture: the outline (px in the piece) leaves out what belongs to a neighbour
  const KPIECES = {hoof:[3472,0,1068,580,"0 0,100% 0,100% 100%,28px 100%,28px 562px,0 562px"],
    mart:[2880,392,806,820,"0 0,585px 0,585px 150px,620px 184px,620px 190px,100% 190px,100% 700px,600px 700px,600px 100%,0 100%"]};
  function kpiece(k, sc, side, x, y, W){ const [px,py,w,h,cut] = KPIECES[k]; sc = Math.min(sc, W * .92 / w); return `<i class="p" style="${side}:${x}%;top:${y}px;width:${w}px;height:${h}px;transform:scale(${sc});transform-origin:${side} top"><b style="background-position:-${px}px -${py}px;clip-path:polygon(${cut})"></b></i>`; }
  // clouds cut from Niels's sunset sheet (kclouds.webp): [x, y, w, h]
  const KCLOUDS = [[12,12,791,273],[41,352,367,82],[27,463,326,86],[30,595,575,198],[27,830,417,272],[470,977,241,116],[324,1133,498,262],[21,1153,291,160],[20,1435,682,550]];
  let kL = 0;
  function kerningLayout(el){
    if (el._W === innerWidth && Math.abs((el._vh || 0) - innerHeight) < 160) return; el._W = innerWidth; el._vh = innerHeight;   // phone URL bar: no rebuild
    const vh = innerHeight, narrow = innerWidth < 900, KSC = (narrow ? 2700 : 4600) / 5414; kL = Math.max(3800, vh * 4.2); el.style.height = kL + "px";
    let html = "", r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const sc0 = narrow ? .45 : .8;
    for (let i = 0; i < 22; i++){   // clouds: thick at the top, thinning out towards the skyline
      const c = KCLOUDS[(rnd() * KCLOUDS.length) | 0], sc = sc0 * (.6 + rnd() * .6), y = Math.pow(rnd(), 1.5) * kL * .62 - 60;
      html += `<b class="cl" style="left:calc(${(rnd() * 100).toFixed(1)}% - ${(c[2] * sc / 2) | 0}px);top:${y | 0}px;width:${c[2]}px;height:${c[3]}px;background-position:-${c[0]}px -${c[1]}px;transform:scale(${sc.toFixed(2)});opacity:${(.6 + rnd() * .4).toFixed(2)};animation-duration:${(50 + rnd() * 70) | 0}s;animation-delay:-${(rnd() * 50) | 0}s"></b>`;
    }
    for (let k = 0, y = vh * .45; y < kL - el.querySelector(".street").offsetHeight - 720; k++, y += vh * .8 + rnd() * 200){   // floating brick islands, alternating sides
      html += kpiece(k % 2 ? "hoof" : "mart", KSC, k % 2 ? "right" : "left", 1 + rnd() * 2, y | 0, el.offsetWidth);   // whole on the page, same scale as the street at the bottom
    }
    setPieces(el.querySelector(".deco"), html); kerningScroll(el);
  }
  // the scene is one tall picture that slides by as you scroll: top of the page = night sky, end of the page = the skyline
  // progress follows the scroll movement itself, so when the monster list grows below you the picture never snaps back
  let kP = -1, kY = 0;
  function kerningScroll(el){
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight), y = scrollY;
    if (kP < 0) kP = Math.min(1, y / max); else kP = Math.max(0, Math.min(1, kP + (y - kY) / max));
    if (y <= 0) kP = 0; else if (y >= max - 2) kP = 1;
    kY = y; el.style.transform = `translate3d(0,${-(kP * (kL - innerHeight)) | 0}px,0)`;
  }
  let kTick = 0; const kOnScroll = () => { if (kTick) return; kTick = requestAnimationFrame(() => { kTick = 0; const el = document.getElementById("st8bg"); if (el) kerningScroll(el); }); };
  function kerning(on){
    let el = document.getElementById("st8bg");
    if (on && !el){
      el = document.createElement("div"); el.id = "st8bg"; el.innerHTML = '<div class="deco"></div><div class="sky"></div><div class="street"></div>';
      el.style.setProperty("--street", `url("${MSIO}103000000/render/plain")`); el.style.setProperty("--site", `url("${SITE}")`);
      document.body.prepend(el);
      const re = () => { cancelAnimationFrame(kraf); kraf = requestAnimationFrame(() => kerningLayout(el)); };
      addEventListener("resize", re); addEventListener("scroll", kOnScroll, {passive:true});
      kro = new ResizeObserver(kOnScroll); kro.observe(document.body); el._re = re; re();
    } else if (!on && el){ kP = -1; if (kro) kro.disconnect(); kro = null; removeEventListener("resize", el._re); removeEventListener("scroll", kOnScroll); el.remove(); }
  }
  // style 9: Christmas — snow, northern lights, snowy islands from "The Hill of Christmas", "Extra Frosty Snow Zone" at the bottom (all maplestory.io)
  const XSNOW = MSIO + "209080000/render/plain", XHILL = MSIO + "209000001/render/plain";
  let xro = null, xraf = 0;
  // the island is stuck to the side of the page (mirrored on the right): `cut` = the column of the picture at the edge, where only ground or fence stands (225: with the big tree, 905: the last two trees)
  const xhill = (sc, side, cut, y) => { const x = Math.round(cut * sc); return `<i class="isl" style="left:${side === "left" ? -x + "px" : `calc(100% + ${x}px)`};top:${y}px;transform:scale(${side === "left" ? sc : -sc},${sc});transform-origin:left top"></i>`; };
  const xcloud = (sc, side, x, y) => `<i class="xcloud" style="${side}:${x}px;top:${y}px;transform:scale(${sc});transform-origin:${side} top"></i>`;
  function xmasLayout(el){
    const H = pageH(); if (el._H === H && el._W === innerWidth) return; el._H = H; el._W = innerWidth; el.style.height = H + "px";
    const narrow = innerWidth < 900, sc = narrow ? .5 : .75, town = narrow ? 420 : 722; let html = "", r = 11;
    const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let k = 0, y = 460; y < H - town - 620; k++, y += 950 + ((rnd() * 320) | 0)){
      const side = k % 2 ? "right" : "left";
      const s = sc * (1 - rnd() * .2);
      html += k % 3 === 1 ? xhill(Math.min(s, el.offsetWidth * .9 / 983), side, 225, y) : xhill(s, side, 905, y);
      // now and then a small snow ledge above it, stuck to the same side
      if (rnd() < .7) html += xcloud(narrow ? .6 : 1, side, -30 - ((rnd() * 40) | 0), y - 150 - ((rnd() * 120) | 0));
    }
    setPieces(el.querySelector(".deco"), html);
  }
  // northern lights: curtains of vertical rays (green at the bottom edge, purple at the top) that ripple slowly
  function aurora(cv){
    // keep the pixel aspect of the screen so rays are never stretched on tall or narrow windows
    const W = 360; let H = 200, ys = 1;
    let fw = 0; const fit = () => { if (!cv.isConnected && H !== 200) return removeEventListener("resize", fit); if (fw === innerWidth) return; fw = innerWidth; H = Math.max(110, Math.min(560, Math.round(W * innerHeight * .72 / Math.max(1, innerWidth)))); ys = Math.min(1, H / 200); cv.width = W; cv.height = H; };
    fit(); addEventListener("resize", fit);
    const g = cv.getContext("2d");
    const ray = document.createElement("canvas"); ray.width = 1; ray.height = 128;
    const rg = ray.getContext("2d"), gr = rg.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, "rgba(150,60,255,0)"); gr.addColorStop(.35, "rgba(160,80,255,.35)"); gr.addColorStop(.7, "rgba(60,255,150,.7)");
    gr.addColorStop(.9, "rgba(120,255,190,1)"); gr.addColorStop(1, "rgba(60,255,150,0)");
    rg.fillStyle = gr; rg.fillRect(0, 0, 1, 128);
    // a few curtains: base height, amplitude, ray length, brightness, speed
    const cur = [
      {y: 86, a: 34, h: 74, b: .8, s: .07, p: 0},
      {y: 112, a: 26, h: 58, b: .65, s: .05, p: 2.1},
      {y: 62, a: 22, h: 48, b: .4, s: .09, p: 4.3}];
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let scr = -1e3; addEventListener("scroll", () => { scr = performance.now(); }, {passive:true});
    const frame = now => {
      if (!cv.isConnected) return;
      if (!still) setTimeout(() => requestAnimationFrame(frame), 40);   // 20 times a second; asking for every frame kept the whole page busy
      if (document.hidden || now - scr < 200) return;   // stands still while you scroll: all the drawing power is for the page then
      const t = now / 1000;
      g.clearRect(0, 0, W, H); g.globalCompositeOperation = "lighter";
      for (const c of cur){
        for (let x = -10; x < W + 10; x += 1.5){
          const u = x / W, ph = c.p + t * c.s;
          // the curtain line folds and drifts
          const y = ys * (c.y + c.a * Math.sin(u * 4.2 + ph * 2.3) + c.a * .45 * Math.sin(u * 9.7 - ph * 3.1) + 8 * Math.sin(u * 23 + ph * 5));
          // brightness along the curtain: broad bands plus fine rays that slide sideways
          let k = .5 + .5 * Math.sin(u * 6.3 - ph * 4 + c.p);
          k *= .55 + .45 * Math.sin(u * 2.1 + ph * 1.7);
          const fine = .6 + .4 * Math.sin(x * .9 + t * .8 + c.p) * Math.sin(x * .37 - t * .5 + Math.sin(x * .13 + c.p) * 3);
          const al = Math.max(0, k * fine * c.b);
          if (al < .02) continue;
          const h = ys * c.h * (.7 + .5 * k);
          g.globalAlpha = Math.min(1, al);
          g.drawImage(ray, x, y - h, 1.6, h + 4);
          if (x % 6 < 1.5){ g.globalAlpha = Math.min(1, al * .35); g.drawImage(ray, x - 4, y - h * 1.15, 9, h * 1.15 + 4); }
        }
      }
      g.globalAlpha = 1;
    };
    requestAnimationFrame(frame);
  }
  function xmas(on){
    let el = document.getElementById("st9bg");
    if (on && !el){
      el = document.createElement("div"); el.id = "st9bg"; el.innerHTML = '<div class="stars"></div><div class="deco"></div><div class="far"></div><div class="gnd town2"></div><div class="gnd town"></div>';
      el.style.setProperty("--snowzone", `url("${XSNOW}")`); el.style.setProperty("--hill", `url("${XHILL}")`);
      // back to front: northern lights (fixed), the islands and town (scroll with the page), falling snow (fixed)
      const au = document.createElement("canvas"); au.id = "st9aurora"; aurora(au);
      const sn = document.createElement("div"); sn.id = "st9snow"; sn.innerHTML = "<i></i><i></i><i></i>";
      document.body.prepend(sn); document.body.prepend(el); document.body.prepend(au);
      const re = () => { cancelAnimationFrame(xraf); xraf = requestAnimationFrame(() => xmasLayout(el)); };
      xro = new ResizeObserver(re); xro.observe(document.body); re();
    } else if (!on && el){ if (xro) xro.disconnect(); xro = null; el.remove(); ["st9snow", "st9aurora"].forEach(i => { const n = document.getElementById(i); if (n) n.remove(); }); }
  }
  // style 2: the spinning point silhouette, an egg shape of glowing dots
  function startCloud(){
    if (cv) return; cv = document.createElement("canvas"); cv.className = "st2cloud"; document.body.prepend(cv);
    const ctx = cv.getContext("2d"), N = 4200, pts = [], pal = ["#ffe04a", "#ffe04a", "#fff6b0", "#ffd12a", "#3ef2ff", "#ff4fd8"];
    for (let i = 0; i < N; i++){   // egg-shaped surface + a leaf ring around it
      if (i < N * .78){ const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u), sy = u < 0 ? 1.15 : .95;
        pts.push([r * Math.cos(t), u * sy, r * Math.sin(t), pal[(Math.random() * 4) | 0], Math.random()]); }
      else { const t = Math.random() * Math.PI * 2, rr = 1.55 + (Math.random() - .5) * .16; pts.push([rr * Math.cos(t), (Math.random() - .5) * .06 + .1, rr * Math.sin(t), pal[2 + ((Math.random() * 3) | 0)], Math.random()]); }
    }
    const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    let a = 0, W = 0, H = 0, dpr = 1;
    let sw = 0, sh = 0; const size = () => { if (sw === innerWidth && Math.abs(sh - innerHeight) < 160) return; sw = innerWidth; sh = innerHeight; dpr = Math.min(2, window.devicePixelRatio || 1); W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr; };   // the phone URL bar coming and going does not clear the canvas
    size(); addEventListener("resize", size);
    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      const s = Math.min(W, H) * .28, cx = W * .78, cy = H * .58, ca = Math.cos(a), sa = Math.sin(a), tilt = .35, ct = Math.cos(tilt), st = Math.sin(tilt);
      ctx.globalCompositeOperation = "lighter";
      for (const p of pts){
        const x = p[0] * ca - p[2] * sa, z = p[0] * sa + p[2] * ca, y = p[1] * ct - z * st;
        const sp = .55 + .45 * Math.sin(a * 6 + p[4] * 40);   // sparkle
        ctx.globalAlpha = .18 + .32 * sp; ctx.fillStyle = p[3];
        ctx.fillRect(cx + x * s, cy + y * s, 1.5 * dpr, 1.5 * dpr);
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      a += .004; if (!reduce) raf = requestAnimationFrame(draw);
    };
    draw();
  }
  function stopCloud(){ cancelAnimationFrame(raf); if (cv){ cv.remove(); cv = null; } }
  const box = document.getElementById("styleTab");
  function apply() {
    const c = document.body.classList, dark = ["7", "8", "9"].includes(cur); // these stay dark windows with light text, also in light
    for (const s of STYLES) c.toggle("st" + s, s === cur);
    c.toggle("light", light);
    c.toggle("lt", light && !dark);
    document.documentElement.style.colorScheme = light && !dark ? "light" : "dark";
    for (const b of box.querySelectorAll("[data-st]")) {
      b.classList.toggle("on", b.dataset.st === cur);
      b.setAttribute("aria-pressed", b.dataset.st === cur);
    }
    const t = box.querySelector("[data-theme]");
    t.textContent = light ? "🌙" : "☀️";
    t.title = light ? "Dark version" : "Light version";
    t.setAttribute("aria-label", t.title);
    fonts(cur);
    if (cur === "2" && !lite) startCloud(); else stopCloud();
    synth(cur === "6" && !lite); forest(cur === "7" && !lite); kerning(cur === "8" && !lite); xmas(cur === "9" && !lite);
  }
  const tab = box.querySelector(".sttab");
  const open = (on) => { box.classList.toggle("open", on); tab.setAttribute("aria-expanded", on); };
  open(get("stylemenu") === "open" && innerWidth > 1360); // over the page on a smaller screen, so there it starts closed
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b === tab) {
      open(!box.classList.contains("open"));
      return put("stylemenu", box.classList.contains("open") ? "open" : "closed");
    }
    if (b.dataset.st) put("style", (cur = b.dataset.st));
    else put("theme", (light = !light) ? "light" : "dark");
    apply();
  });
  apply();
  const xmasEnd = () => {
    if (xmasOn()) return;
    clearInterval(xmasTimer);
    box.querySelector('[data-st="9"]').remove();
    document.getElementById("xlights")?.remove();
    if (cur === "9") { put("style", (cur = "1")); apply(); }
  };
  const xmasTimer = setInterval(xmasEnd, 60e3); // every minute: one long timer would run late on a computer that slept
  xmasEnd();

  // Christmas lights hanging from the top bar, taken over from src/page2.html of Damagecheck-test: MapleStory's miniature bulbs
  // from maplestory.io, a glowing dot if one can't load. This script runs before the header exists.
  addEventListener("DOMContentLoaded", () => {
    if (!xmasOn()) return;
    const el = document.createElement("div");
    el.id = "xlights";
    el.setAttribute("aria-hidden", "true");
    document.querySelector("header").append(el);
    const BULBS = [[3992013, "#ff4d4d"], [3992015, "#ffd84d"], [3992016, "#4dff7a"], [3992014, "#4da6ff"], [3992011, "#ff7ad9"], [3992012, "#ffa04d"]];
    new ResizeObserver(() => {
      const w = el.clientWidth, n = Math.max(2, Math.round(w / (innerWidth < 700 ? 52 : 64))), step = w / n;
      let path = "M0 4", html = "";
      for (let i = 0; i < n; i++) {
        const [id, c] = BULBS[i % BULBS.length];
        path += ` Q${(i + 0.5) * step} 28 ${(i + 1) * step} 4`;
        html += `<img class="b${i % 2 ? " alt" : ""}" style="left:${(i + 0.5) * step}px;--c:${c}" src="https://maplestory.io/api/GMS/83/item/${id}/iconRaw" alt="">`;
      }
      el.innerHTML = `<svg viewBox="0 0 ${w} 30" preserveAspectRatio="none"><path d="${path}" fill="none" stroke="#2f5d3a" stroke-width="2"/></svg>${html}`;
      for (const im of el.querySelectorAll("img")) im.onerror = () => {
        const s = document.createElement("span");
        s.className = im.className;
        s.style.cssText = im.style.cssText;
        im.replaceWith(s);
      };
    }).observe(el);
  });
})();
