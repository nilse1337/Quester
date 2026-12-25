// Reading text from the game: shared by "Scan game" (scan.js) and "Sync quests" (profile.js).
// OCR is done by Tesseract.js in the browser; no picture leaves the device.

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

// Take the (cropped) picture, scale small text up and make it dark-on-light.
// source: a video, image or bitmap of vw × vh; crop: {x,y,w,h} as fractions, or null.
export function prepare(source, vw, vh, crop) {
  if (!vw || !vh) return null;
  const c = crop || { x: 0, y: 0, w: 1, h: 1 };
  const sx = Math.round(c.x * vw), sy = Math.round(c.y * vh), sw = Math.max(1, Math.round(c.w * vw)), sh = Math.max(1, Math.round(c.h * vh));
  const scale = sw < 1400 ? 2 : 1;
  const cv = document.createElement("canvas");
  cv.width = sw * scale;
  cv.height = sh * scale;
  const g = cv.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingEnabled = true;
  g.drawImage(source, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  const img = g.getImageData(0, 0, cv.width, cv.height);
  const d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = d[i + 1] = d[i + 2] = y;
    sum += y;
  }
  const invert = sum / (d.length / 4) < 128; // dark windows: make text dark on light
  let sig = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (invert) d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
    if (i % 4096 === 0) sig = (sig * 31 + d[i]) | 0;
  }
  g.putImageData(img, 0, 0);
  return { canvas: cv, sig };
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
