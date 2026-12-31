// The footer of damagecheck.it. Light / Dark is the button of the Style tab, Help is the welcome window,
// Contact and Suggestion are the feedback window.
import { DC_URL } from "./damagecheck.js";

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
  $(".sf-kofi").onclick = (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (!$("#kofiFrame").firstChild) $("#kofiFrame").innerHTML = '<iframe src="https://ko-fi.com/damagecheck/?hidefeed=true&widget=true&embed=true&preview=true" title="Ko-fi"></iframe>';
    $("#kofiDlg").showModal();
  };
  // Online and scans under the logo, the same counts as on damagecheck.it, and how much of this month's
  // website costs came in. Without an answer both stay away.
  const online = () => fetch(`${DC_URL}/online`).then((r) => r.json()).then((d) => {
    if (d.n >= 0 && d.scans >= 0) {
      const [n, scans] = $("#onlineNow").querySelectorAll("b");
      n.textContent = d.n.toLocaleString("en-US");
      scans.textContent = d.scans.toLocaleString("en-US");
      $("#onlineNow").hidden = false;
    }
    if (!d.goal) return;
    const money = (n) => (n > 999 ? +n.toPrecision(3) : n || 0).toLocaleString("en", { style: "currency", currency: d.cur || "EUR", maximumFractionDigits: 0 });
    const text = `${money(d.got)} of ${money(d.goal)}`;
    document.documentElement.style.setProperty("--cost", `${Math.min(100, ((d.got || 0) / d.goal) * 100)}%`);
    $("#costNow b").textContent = text;
    $(".sf-kofi").title = `${text} of the website costs this month`;
    $("#costNow").hidden = $(".sf-kofi .costbar").hidden = false;
  }).catch(() => {});
  online();
  setInterval(() => document.visibilityState === "visible" && online(), 60e3);

  for (const id of ["#aboutDlg", "#legalDlg", "#kofiDlg"]) {
    $(id).addEventListener("click", (e) => {
      if (e.target === e.currentTarget || e.target.closest("[data-close]")) e.currentTarget.close();
    });
  }
}
