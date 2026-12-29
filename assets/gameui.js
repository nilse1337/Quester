// Find the quest window and the level in a picture of the game, by their colours and shapes.
// Sizes are relative, because the game scales its windows with the resolution.
// Pure functions on RGBA pixels, so they can be tested in Node: scripts/test-gameui.mjs

const isRed = (d, i) => d[i] > 130 && d[i] - d[i + 1] > 80 && d[i] - d[i + 2] > 80 && d[i + 1] < 95 && d[i + 2] < 95;
const isWhite = (d, i) => d[i] > 225 && d[i + 1] > 225 && d[i + 2] > 225;
const isPink = (d, i) => d[i] > 190 && d[i + 1] > 60 && d[i + 1] < 200 && d[i] - d[i + 1] > 55 && d[i + 2] - d[i + 1] > 5;
const isOrange = (d, i) => d[i] > 200 && d[i + 1] > 90 && d[i + 1] < 175 && d[i + 2] < 90;

const TABS = [["available", 0.03, 0.29], ["progress", 0.34, 0.59], ["completed", 0.64, 0.89]];

// The list in the quest window: a red line with the tabs above it and a white list under it.
// Returns {x, y, w, h, tab, label, win}: the part with the quest names, the open tab (white text on pink; null if unsure),
// the box of its name and the whole window.
export function findQuestList({ data: d, width, height }) {
  const at = (x, y) => (y * width + x) * 4;
  // Red runs of a row as [x, width]; a shared video can leave small holes in the line.
  const runs = (y, from = 0, to = width) => {
    const out = [];
    let start = -1, last = -1;
    for (let x = from; x <= to; x++) {
      if (x < to && isRed(d, at(x, y))) {
        if (start < 0) start = x;
        last = x;
      } else if (start >= 0 && (x === to || x - last > 4)) {
        if (last - start >= 100) out.push([start, last - start + 1]);
        start = -1;
      }
    }
    return out;
  };
  for (let y = 4; y < height - 60; y++) {
    for (let [x0, w] of runs(y)) {
      // The line is a few pixels thick: take its widest row.
      for (let yy = y + 1; yy < y + 7; yy++)
        for (const [a, b] of runs(yy, Math.max(0, x0 - 400), Math.min(width, x0 + w + 400))) if (b > w && a <= x0 + w && a + b >= x0) (x0 = a), (w = b);
      // Follow the white left margin of the list down to the end of the window.
      const mx = Math.round(x0 + w * 0.0125);
      let top = y;
      while (top < height && top < y + w * 0.04 && !isWhite(d, at(mx, top))) top++;
      let end = top;
      while (end < height && isWhite(d, at(mx, end))) end++;
      if (end - top < w * 0.4) continue;
      let white = 0, n = 0;
      for (let yy = top; yy < end; yy += 3)
        for (let xx = x0; xx < x0 + w; xx += 3) {
          n++;
          if (isWhite(d, at(xx, yy))) white++;
        }
      if (white / n < 0.4) continue;
      let tab = null, label = null, best = 0.3;
      for (const [name, a, b] of TABS) {
        let pink = 0, all = 0;
        for (let yy = Math.max(0, Math.round(y - w * 0.065)); yy < y - w * 0.015; yy++)
          for (let xx = Math.round(x0 + w * a); xx < x0 + w * b; xx++) {
            all++;
            if (isPink(d, at(xx, yy))) pink++;
          }
        if (pink / all > best) {
          (best = pink / all), (tab = name);
          label = { x: Math.round(x0 + w * a), y: Math.max(0, Math.round(y - w * 0.065)), w: Math.round(w * (b - a)), h: Math.max(1, Math.round(w * 0.05)) };
        }
      }
      return { x: Math.round(x0 + w * 0.157), y: top, w: Math.round(w * 0.75), h: end - top, tab, label, win: { x: x0, y: Math.max(0, Math.round(y - w * 0.1)), w, h: end - y + Math.round(w * 0.1) } };
    }
  }
  return null;
}

// The level in the bar at the bottom: one to three orange tiles, each with a white digit.
// Returns {tiles: [{x, y, w, h}], job: the box of the job name next to it} or null.
export function findLevel({ data: d, width, height }) {
  const y0 = Math.floor(height * 0.8), rows = height - y0;
  const seen = new Uint8Array(width * rows);
  const tiles = [];
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || !isOrange(d, (s + y0 * width) * 4)) continue;
    let minX = width, maxX = 0, minY = rows, maxY = 0, n = 0;
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const p = stack.pop(), x = p % width, y = (p - x) / width;
      n++;
      minX = Math.min(minX, x), maxX = Math.max(maxX, x), minY = Math.min(minY, y), maxY = Math.max(maxY, y);
      for (const [q, ok] of [[p - 1, x > 0], [p + 1, x < width - 1], [p - width, y > 0], [p + width, y < rows - 1]])
        if (ok && !seen[q] && isOrange(d, (q + y0 * width) * 4)) (seen[q] = 1), stack.push(q);
    }
    const w = maxX - minX + 1, h = maxY - minY + 1;
    if (h < 9 || h / w < 0.9 || h / w > 2 || n / (w * h) < 0.35) continue;
    // The tiles lie on a nearly black plate.
    const dark = (x, y) => {
      const i = (Math.min(rows - 1, Math.max(0, y)) + y0) * width * 4 + Math.min(width - 1, Math.max(0, x)) * 4;
      return d[i] < 90 && d[i + 1] < 90 && d[i + 2] < 90;
    };
    const gap = Math.max(2, Math.round(h * 0.25)), cx = (minX + maxX) >> 1;
    if (!dark(cx, minY - gap) || !dark(cx, maxY + gap)) continue;
    tiles.push({ x: minX, y: minY + y0, w, h });
  }
  tiles.sort((a, b) => a.x - b.x);
  for (let i = 0; i < tiles.length; i++) {
    const row = [tiles[i]];
    for (const t of tiles.slice(i + 1)) {
      const p = row[row.length - 1];
      if (Math.abs(t.y - p.y) <= p.h * 0.2 && Math.abs(t.h - p.h) <= p.h * 0.2 && t.x - (p.x + p.w) < p.h * 0.5) row.push(t);
    }
    if (row.length > 3) continue;
    const { h, y } = row[0], last = row[row.length - 1];
    const x = Math.round(last.x + last.w + h * 0.75);
    return { tiles: row, job: { x, y: Math.round(y - h * 0.6), w: Math.min(width - x, Math.round(h * 10.8)), h: Math.round(h * 1.1) } };
  }
  return null;
}

// Make every row dark text on white, whatever its own background is (list, header, selected row).
export function flattenRows({ data: d, width, height }) {
  const lum = new Uint8Array(width);
  for (let y = 0; y < height; y++) {
    const hist = new Uint32Array(256);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      lum[x] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      hist[lum[x]]++;
    }
    // The background is the most common shade (counted together with the shades next to it).
    let bg = 0, most = -1;
    for (let v = 0; v < 256; v++) {
      let n = 0;
      for (let k = Math.max(0, v - 4); k <= Math.min(255, v + 4); k++) n += hist[k] * (5 - Math.abs(k - v));
      if (n > most) (most = n), (bg = v);
    }
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = Math.max(0, 255 - Math.abs(lum[x] - bg) * 1.6);
    }
  }
}
