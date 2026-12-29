// Reading text from the game: shared by "Scan game" (scan.js) and "Sync quests" (profile.js).
// OCR is done by Tesseract.js in the browser; no picture leaves the device.
import { findLevel, findQuestList, flattenRows } from "./gameui.js";
import { readCharacter } from "./inventory.js";

const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js";

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = res;
    s.onerror = () => rej(new Error("could not load the text reader"));
    document.head.append(s);
  });
}

let reader = null;
// The text reader, loaded once per page. onLoading is called when it still has to be downloaded.
export function getReader(onLoading) {
  if (reader) return reader;
  onLoading?.();
  reader = (async () => {
    if (!window.Tesseract) await loadScript(TESSERACT);
    return window.Tesseract.createWorker("eng");
  })();
  reader.catch(() => (reader = null)); // try again next time
  return reader;
}

const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const pen = (cv) => cv.getContext("2d", { willReadFrequently: true });

// Cut a box out of the picture and scale it.
function cut(src, b, scale) {
  const cv = canvas(b.w * scale, b.h * scale);
  pen(cv).drawImage(src, b.x, b.y, b.w, b.h, 0, 0, cv.width, cv.height);
  return cv;
}
function flat(cv) {
  const img = pen(cv).getImageData(0, 0, cv.width, cv.height);
  flattenRows(img);
  pen(cv).putImageData(img, 0, 0);
  return cv;
}
// The digits of the level: white on orange -> black on white, with room around them.
function digits(src, tiles) {
  const s = 64 / tiles[0].h, pad = 30;
  const cv = canvas(tiles.reduce((n, t) => n + t.w * s + 12, pad * 2), 64 + pad * 2);
  const g = pen(cv);
  g.fillStyle = "#fff";
  g.fillRect(0, 0, cv.width, cv.height);
  let x = pad;
  for (const t of tiles) {
    const c = cut(src, t, s), img = pen(c).getImageData(0, 0, c.width, c.height), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      // Blue is low in orange and high in white; the corners outside the tile are dark.
      const v = d[i] < 150 ? 255 : 255 - d[i + 2];
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    pen(c).putImageData(img, 0, 0);
    g.drawImage(c, x, pad);
    x += c.width + 12;
  }
  return cv;
}
// The whole picture: scale small text up and make it dark-on-light.
function whole(src) {
  const cv = cut(src, { x: 0, y: 0, w: src.width, h: src.height }, src.width < 1400 ? 2 : 1);
  const img = pen(cv).getImageData(0, 0, cv.width, cv.height), d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i] = d[i + 1] = d[i + 2] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  if (sum / (d.length / 4) < 128) for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
  pen(cv).putImageData(img, 0, 0);
  return cv;
}
function signature(cvs) {
  let sig = 0;
  for (const cv of cvs) {
    const d = pen(cv).getImageData(0, 0, cv.width, cv.height).data;
    // Rounded, so the noise of a shared video does not count as a change.
    for (let i = 0; i < d.length; i += 148) sig = (sig * 31 + (d[i] >> 6)) | 0;
  }
  return sig;
}

// Take the (cropped) picture and cut out the parts to read: the list in the quest window and
// the level and job in the bar at the bottom. Without a quest window the whole picture is read.
// source: a video, image or bitmap of vw × vh; crop: {x,y,w,h} as fractions, or null.
export function prepare(source, vw, vh, crop) {
  if (!vw || !vh) return null;
  const c = crop || { x: 0, y: 0, w: 1, h: 1 };
  const src = cut(source, { x: Math.round(c.x * vw), y: Math.round(c.y * vh), w: Math.max(1, Math.round(c.w * vw)), h: Math.max(1, Math.round(c.h * vh)) }, 1);
  const img = pen(src).getImageData(0, 0, src.width, src.height);
  const list = findQuestList(img), level = findLevel(img);
  const pic = { tab: list?.tab || null, found: !!list, label: null, list: null, all: null, level: null, job: null, beside: null };
  // The colours of the rows as well: the row you click in the game lights up, and what it asks for is read then.
  const rows = list && cut(src, list, 1);
  if (list) pic.list = flat(cut(src, list, Math.min(4, Math.max(1, 1000 / list.w))));
  else pic.all = whole(src);
  if (list?.label) pic.label = flat(cut(src, list.label, 48 / list.label.h));
  if (list) {
    // What is next to the quest list: the game can show there what the clicked quest asks for.
    const { x, y, w, h } = list.win, x0 = Math.max(0, x - w * 1.2), y0 = Math.max(0, y - w * 0.2);
    pic.beside = () => {
      const part = cut(src, { x: x0, y: y0, w: Math.min(src.width, x + w * 2.5) - x0, h: Math.min(src.height, y + h + w * 0.2) - y0 }, 1), g = pen(part);
      g.fillRect(x - x0, y - y0, w, h);
      return whole(part);
    };
  }
  if (level) {
    pic.level = digits(src, level.tiles);
    pic.job = flat(cut(src, level.job, 56 / level.job.h));
  }
  pic.sig = signature([rows, pic.label, pic.list, pic.all, pic.level, pic.job].filter(Boolean));
  return pic;
}

// Text lines, cut where there is a wide gap: windows next to each other are not one line.
function segments(blocks) {
  const out = [];
  for (const b of blocks || [])
    for (const p of b.paragraphs)
      for (const l of p.lines) {
        let cur = [], end = null;
        for (const w of l.words) {
          if (end !== null && w.bbox.x0 - end > (w.bbox.y1 - w.bbox.y0) * 1.5) {
            out.push(cur.join(" "));
            cur = [];
          }
          cur.push(w.text);
          end = w.bbox.x1;
        }
        out.push(cur.join(" "));
      }
  return out;
}

// Read a picture made by prepare(): {tab, lines: possible quest names, job, level}.
export async function readPicture(pic, onLoading) {
  const w = await getReader(onLoading);
  const text = async (cv, mode, only = "") => {
    await w.setParameters({ tessedit_pageseg_mode: mode, tessedit_char_whitelist: only });
    return (await w.recognize(cv, {}, { text: true, blocks: true })).data;
  };
  const out = { tab: pic.tab, lines: [], job: null, level: null };
  if (pic.label) {
    // The name on the open tab says more than its place.
    const name = (await text(pic.label, "7")).text;
    out.tab = /avail/i.test(name) ? "available" : /progr/i.test(name) ? "progress" : /compl/i.test(name) ? "completed" : out.tab;
  }
  if (pic.list) out.lines = (await text(pic.list, "6")).text.split(/\r?\n/);
  else {
    const all = await text(pic.all, "3");
    out.lines = segments(all.blocks);
    const char = readCharacter(all.text);
    out.job = char.job;
    if (!pic.level) out.level = char.level; // the digits in the bar are often misread this way
  }
  if (pic.level) {
    const n = Number((await text(pic.level, "7", "0123456789")).text.replace(/\D/g, ""));
    if (n >= 1 && n <= 200) out.level = n;
    out.job = readCharacter((await text(pic.job, "7")).text).job || out.job;
  }
  return out;
}

// The text next to the quest list, as lines.
export async function readBeside(pic) {
  const w = await getReader();
  await w.setParameters({ tessedit_pageseg_mode: "3", tessedit_char_whitelist: "" });
  return segments((await w.recognize(pic.beside(), {}, { text: true, blocks: true })).data.blocks);
}

// Drag a box over the preview to read only that part; a click clears it.
export function cropBox({ stage, video, box, active, onChange }) {
  let crop = null, drag = null;
  const show = () => {
    box.hidden = !crop;
    if (crop) Object.assign(box.style, { left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` });
  };
  stage.addEventListener("pointerdown", (e) => {
    if (!active()) return;
    const r = video.getBoundingClientRect();
    drag = { x0: (e.clientX - r.left) / r.width, y0: (e.clientY - r.top) / r.height, r };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const { r, x0, y0 } = drag;
    const x1 = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y1 = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    crop = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
    show();
  });
  stage.addEventListener("pointerup", () => {
    if (!drag) return;
    drag = null;
    if (crop && (crop.w < 0.03 || crop.h < 0.02)) crop = null;
    show();
    onChange?.();
  });
  return { get: () => crop };
}
