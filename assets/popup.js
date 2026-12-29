// The scan pop-up on top of the game: a small window that stays in front (Document Picture-in-Picture: Chrome, Edge),
// as on damagecheck.it. It only opens in a click; elsewhere the Sync quests window itself is all there is.
let win = null;
export const popupOpen = () => !!win;
export const canPopup = () => !!window.documentPictureInPicture;

// Call it in the same click as getDisplayMedia and after it: the other way round the browser's picker opens inside the pop-up.
export async function openPopup({ onClick, onClose, onTick, ms }) {
  if (win || !canPopup()) return;
  try {
    const w = (win = await documentPictureInPicture.requestWindow({ width: 400, height: 380, preferInitialWindowPlacement: true }));
    w.document.title = "Quester scan";
    w.document.head.insertAdjacentHTML("beforeend", `<style>
      * { box-sizing: border-box; } body { margin: 0; height: 100vh; display: flex; flex-direction: column; background: #141a24; color: #e6ebf3; font: 600 13px/1.35 system-ui, sans-serif; }
      button { font: inherit; color: inherit; cursor: pointer; } button:focus-visible { outline: 2px solid #fff; }
      .bar { flex: none; display: flex; align-items: center; gap: 8px; padding: 6px 12px; background: #3a3f47; color: #fff; } .bar b { font-size: 24px; line-height: 1; }
      .tabs { flex: none; display: flex; gap: 4px; padding: 6px 12px 0; } .tabs button { flex: 1; padding: 4px; border: 1px solid #3b4658; border-radius: 6px; background: none; } .tabs .on { background: #ea6581; border-color: #ea6581; color: #fff; }
      .say { flex: none; margin: 6px 12px 0; padding: 5px 9px; border-radius: 6px; background: #12351f; color: #c9f7dc; } .say.bad { background: #5a1a20; color: #ffd9db; }
      .rest { flex: 1; overflow: auto; padding: 8px 12px; } .last { display: flex; align-items: center; gap: 10px; } .last img, .last .npc { width: 38px; height: 38px; object-fit: contain; flex: none; } .last b { display: block; font-size: 15px; }
      small { color: #a9b4c6; } .ask { margin-top: 8px; padding-top: 8px; border-top: 1px solid #3b4658; } .ask > div { margin-bottom: 6px; } .ask button { display: block; width: 100%; margin-top: 5px; padding: 6px 10px; text-align: left; border: 1px solid #f5a524; border-radius: 7px; background: #3a2a0b; } .ask button:hover { background: #5a4110; } .ask small { display: block; } .ask .no { border-color: #3b4658; background: none; }
    </style>`);
    w.document.body.addEventListener("click", onClick);
    // The page behind the game gets slow timers from the browser; this window is in view, so its timer keeps going.
    w.setInterval(onTick, ms);
    w.addEventListener("pagehide", () => {
      if (win !== w) return;
      win = null;
      onClose();
    });
  } catch {
    win = null;
  }
}
export const closePopup = () => win?.close();
export function drawPopup(html) {
  const b = win?.document.body;
  if (!b || b.dataset.v === html) return; // the same again: left alone, so it never flashes
  b.dataset.v = html;
  b.innerHTML = html;
}
