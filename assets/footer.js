// The footer of damagecheck.it. Light / Dark is the button of the Style tab, Help is the welcome window,
// Contact and Suggestion are the feedback window.
export function initFooter(ctx) {
  const { $ } = ctx;
  const foot = $(".sitefoot");
  // The bar with the next step and the "marked as done" message stay above the footer.
  new ResizeObserver(() => document.documentElement.style.setProperty("--footH", `${foot.offsetHeight}px`)).observe(foot);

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
