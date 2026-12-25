// Checks for finding the quest window and the level in a picture of the game.
// Usage: node scripts/test-gameui.mjs
import assert from "node:assert/strict";
import { findLevel, findQuestList, flattenRows } from "../assets/gameui.js";

function picture(width, height, rects) {
  const data = new Uint8ClampedArray(width * height * 4);
  const img = { data, width, height };
  for (const [x, y, w, h, [r, g, b]] of [[0, 0, width, height, [90, 110, 80]], ...rects])
    for (let yy = Math.round(y); yy < Math.round(y + h); yy++)
      for (let xx = Math.round(x); xx < Math.round(x + w); xx++) data.set([r, g, b, 255], (yy * width + xx) * 4);
  return img;
}
const RED = [204, 0, 0], WHITE = [255, 255, 255], PINK = [234, 101, 129], GRAY = [127, 127, 127], ORANGE = [255, 136, 17], BLACK = [31, 31, 31];

// A quest window like in the game, at several sizes, with each of the tabs open.
for (const s of [0.5, 0.75, 1, 1.5])
  for (const [i, tab] of ["available", "progress", "completed"].entries()) {
    const w = 450 * s, x = 300 * s, y = 200 * s;
    const tabs = [0, 1, 2].map((t) => [x + w * (0.01 + t * 0.31), y - w * 0.075, w * 0.29, w * 0.075, t === i ? PINK : GRAY]);
    const list = findQuestList(picture(1600 * s, 1000 * s, [...tabs, [x, y, w, Math.max(2, 5 * s), RED], [x, y + 5 * s, w, w * 1.35, WHITE]]));
    assert.equal(list?.tab, tab, `${tab} at ${s}`);
    assert.ok(list.x > x && list.x + list.w < x + w);
  }
// The red HP bar is not a quest window.
assert.equal(findQuestList(picture(1200, 700, [[400, 640, 200, 20, RED]])), null);

// Level tiles on a dark plate; other orange things are ignored.
const bar = (tiles) => findLevel(picture(1600, 900, [[300, 850, 200, 45, BLACK], ...tiles.map((x) => [x, 862, 15, 18, ORANGE]), [900, 860, 15, 18, ORANGE]]));
assert.equal(bar([380, 397]).tiles.length, 2);
assert.equal(bar([380]).tiles.length, 1);
assert.equal(bar([]), null);

// White text on blue becomes dark on white.
const row = picture(100, 1, [[0, 0, 100, 1, [51, 102, 153]], [10, 0, 5, 1, WHITE]]);
flattenRows(row);
assert.ok(row.data[12 * 4] < 60 && row.data[50 * 4] > 240);
console.log("game ui ok");
