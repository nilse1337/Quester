// The footer of damagecheck.it. Light / Dark is the button of the Style tab, Help is the welcome window,
// Contact and Suggestion are the feedback window.
export function initFooter(ctx) {
  const { $ } = ctx;
  const foot = $(".sitefoot");
  // The bar with the next step and the "marked as done" message stay above the footer.
  new ResizeObserver(() => document.documentElement.style.setProperty("--footH", `${foot.getBoundingClientRect().height}px`)).observe(foot, { box: "border-box" });

  // The top bar on a phone: the tabs and the buttons stay on screen, the name above them scrolls away.
  const head = $("header");
  new ResizeObserver(() => {
    head.style.setProperty("--hide", `${Math.max(0, $("#nav").offsetTop - 6)}px`);
    document.documentElement.style.setProperty("--headH", `${head.getBoundingClientRect().height}px`);
  }).observe(head, { box: "border-box" });
  $("#helpBtn").onclick = () => ctx.openWelcome();

  foot.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.id === "footTheme") $("#styleTab [data-theme]").click();
    else if (b.id === "footHelp") ctx.openWelcome();
    else if (b.dataset.feedback) ctx.openFeedback(b.dataset.feedback === "idea");
    else $(`#${b.dataset.foot}`).showModal();
  });
  for (const id of ["#aboutDlg", "#legalDlg"]) {
    $(id).addEventListener("click", (e) => {
      if (e.target === e.currentTarget || e.target.closest("[data-close]")) e.currentTarget.close();
    });
  }
}
