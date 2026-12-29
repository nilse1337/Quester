// The Feedback button on the left: which part of the website, and what the problem is.
// It is kept at damagecheck-auth (POST /suggest, app "quester") and read on the damagecheck.it
// admin page: Requests → Quester. The parts are QUESTER_PARTS in its worker.js.
const PARTS = [
  ["quests", "Pick quests"],
  ["route", "Route"],
  ["supplies", "Supplies"],
  ["here", "Where am I?"],
  ["scan", "Scan game"],
  ["sync", "Sync quests"],
  ["account", "Login & My Profile"],
  ["other", "Something else"],
];
const MIN = 10; // shorter is refused by the worker

export function initFeedback(ctx) {
  const { $ } = ctx;
  const dlg = $("#feedbackDlg"), form = $("#feedbackForm"), part = $("#fbPart"), msg = $("#fbMsg"), status = $("#fbStatus"), send = $("#fbSend");
  for (const [k, name] of PARTS) part.add(new Option(name, k));
  let sending = false;

  const say = (text, bad = false) => {
    status.textContent = text;
    status.classList.toggle("bad", bad);
  };
  // idea: opened with "Give a suggestion" in the footer
  ctx.openFeedback = (idea) => {
    $("#fbTitle").textContent = idea ? "💡 Give a suggestion" : "💬 Feedback";
    $("#fbMsgLabel").textContent = idea ? "Suggestion" : "Problem";
    msg.placeholder = idea ? "What would you like to see on Quester?" : "What goes wrong, and what did you expect?";
    // A message that was not sent yet stays, with the part it is about.
    if (!msg.value.trim()) {
      const page = location.hash.slice(1).split("/")[0];
      part.value = PARTS.some(([k]) => k === page) ? page : "quests";
    }
    form.hidden = false;
    $("#fbDone").hidden = true;
    if (!sending) say("");
    dlg.showModal();
    msg.focus();
  };
  $("#feedbackBtn").onclick = () => ctx.openFeedback();
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
  });

  msg.addEventListener("input", () => !sending && say(""));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (sending) return;
    const text = msg.value.trim();
    if (text.length < MIN) {
      say("Please describe it in a few more words.", true);
      return msg.focus();
    }
    sending = send.disabled = true;
    say("Sending…");
    try {
      await ctx.dcFeedback({ part: part.value, msg: text });
      msg.value = "";
      say("");
      form.hidden = true;
      $("#fbDone").hidden = false;
    } catch (err) {
      say(err.message === "too many" ? "You sent a lot of feedback already. Please try again in an hour." : "Could not send it. Your text is still here, please try again.", true);
    } finally {
      sending = send.disabled = false;
    }
  });
}
