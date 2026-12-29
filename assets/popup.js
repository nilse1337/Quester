// The scan pop-up on top of the game: a small window that stays in front (Document Picture-in-Picture: Chrome, Edge),
// as on damagecheck.it. It only opens in a click; elsewhere the Sync quests window itself is all there is.
const LOW = 200; // height of the window, enough for most quests
let win = null;
export const popupOpen = () => !!win;
export const canPopup = () => !!window.documentPictureInPicture;

// Call it in the same click as getDisplayMedia and after it: the other way round the browser's picker opens inside the pop-up.
export async function openPopup({ onClick, onClose, onTick, ms }) {
  if (win || !canPopup()) return;
  try {
    const w = (win = await documentPictureInPicture.requestWindow({ width: 320, height: LOW, preferInitialWindowPlacement: true }));
    w.document.title = "Quester scan";
    w.document.head.insertAdjacentHTML("beforeend", `<style>
      * { box-sizing: border-box; } body { margin: 0; background: #141a24; color: #e6ebf3; font: 600 12px/1.25 system-ui, sans-serif; }
      button { font: inherit; color: inherit; cursor: pointer; border: 1px solid #3b4658; border-radius: 5px; background: none; } button:focus-visible { outline: 2px solid #fff; } small { font-size: 11px; color: #a9b4c6; }
      .bar { display: flex; align-items: center; gap: 4px; padding: 4px 8px; background: #3a3f47; color: #fff; } .bar b { font-size: 20px; line-height: 1; } .bar span { margin-right: auto; } .bar button { padding: 2px 5px; font-size: 11px; border-color: #6a717c; } .bar .on { background: #ea6581; border-color: #ea6581; }
      .say { padding: 4px 8px; background: #12351f; color: #c9f7dc; } .say.bad { background: #5a1a20; color: #ffd9db; }
      .head { display: flex; align-items: center; gap: 8px; padding: 5px 8px; } .head img, .head .npc { width: 30px; height: 30px; object-fit: contain; flex: none; } .head div { flex: 1; min-width: 0; } .head div b { display: block; font-size: 13px; } .head > small { flex: none; } .head > button { flex: none; width: 24px; height: 24px; padding: 0; }
      .steps { display: grid; gap: 3px; padding: 0 8px 6px; } .steps.two { grid-template-columns: 1fr 1fr; } .steps button { padding: 3px 7px; text-align: left; border-color: #f5a524; background: #3a2a0b; overflow-wrap: anywhere; } .steps button:hover { background: #5a4110; } .steps i { font-style: normal; color: #f5a524; }
      .cut::after { content: "Click here to see every step"; position: fixed; inset: auto 0 0; padding: 4px 8px; background: #f5a524; color: #141a24; text-align: center; cursor: pointer; }
    </style>`);
    w.document.body.addEventListener("click", (e) => (onClick(e), win && fit(w.document.body)));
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
  fit(b);
}
// Every step has to be in view. The browser only allows a bigger window right after a click in the pop-up; otherwise
// the text gets smaller, and when that is not enough a line asks for that click.
function fit(b) {
  const high = () => Math.ceil(b.getBoundingClientRect().height);
  const shrink = () => {
    b.classList.remove("cut");
    for (let z = 1; (b.style.zoom = z), z > 0.8 && high() > win.innerHeight; z -= 0.05);
    b.classList.toggle("cut", high() > win.innerHeight && win.outerHeight < screen.availHeight * 0.75); // at its highest it scrolls
  };
  win.onresize = shrink; // also when the player drags the window smaller
  shrink();
  if (win.navigator.userActivation?.isActive) {
    b.classList.remove("cut");
    b.style.zoom = 1;
    const wide = b.querySelector(".two") ? 440 : 320, dw = win.outerWidth - win.innerWidth, dh = win.outerHeight - win.innerHeight;
    b.style.width = `${wide}px`; // measured at the width it is going to get
    const h = Math.max(LOW, high());
    b.style.width = "";
    try {
      win.resizeTo(wide + dw, h + dh);
    } catch {}
    shrink();
  }
}
