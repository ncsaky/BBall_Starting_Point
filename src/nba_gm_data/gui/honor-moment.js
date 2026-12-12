/* The moment one of your players is named Player of the Week or Month, or Rookie of the Month (honors.py).

   Display only. It reads the "honor" events the home payload already carries, and shows each of your winners once: a
   small card at the top right with his picture and his line; a click opens his player card. It waits while a sim is
   running or a window or slideshow is open, so it never covers them. What has been shown is remembered per save. */
(() => {
  "use strict";
  const LABELS = {POTW: "Player of the Week", POTM: "Player of the Month", ROTM: "Rookie of the Month"};
  const RECENT_DAYS = 8;      // an honor older than this is history, not a moment
  const STAY_MS = 14000;
  const MEDAL = `<svg viewBox="0 0 12 16" aria-hidden="true"><path class="hm-ribbon" d="M2.6 0.6 H5.2 L6.8 6 H4.4 Z M9.4 0.6 H6.8 L5.2 6 H7.6 Z"/><circle class="hm-disc" cx="6" cy="10.4" r="5"/><path class="hm-star" d="M6 7.4 L6.9 9.3 L9 9.6 L7.5 11 L7.9 13.1 L6 12.1 L4.1 13.1 L4.5 11 L3 9.6 L5.1 9.3 Z"/></svg>`;
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const call = (name, ...args) => { try { return typeof globalThis[name] === "function" ? globalThis[name](...args) : undefined; } catch { return undefined; } };
  const app = () => (typeof state !== "undefined" ? state : null);

  // Your winners announced in the last few days and not shown yet, the month's before the week's.
  function fresh(home, seen) {
    const mine = home?.save?.user_team?.id;
    const today = Date.parse(`${String(home?.save?.current_date || "").slice(0, 10)}T00:00:00Z`);
    if (!mine || !Number.isFinite(today)) return [];
    const order = {POTM: 0, ROTM: 1, POTW: 2};
    return (home?.league_events?.events || []).filter((event) => {
      const details = event?.details || {};
      const age = (today - Date.parse(`${event?.date}T00:00:00Z`)) / 86400000;
      return event?.kind === "honor" && details.team_id === mine && LABELS[details.kind] && age >= 0 && age <= RECENT_DAYS && !seen.has(event.id);
    }).sort((a, b) => order[a.details.kind] - order[b.details.kind]);
  }

  function rowMarkup(event) {
    const details = event.details || {};
    const person = (event.activity_groups || []).flatMap((group) => group.subjects || []).find((item) => item.id === details.player_id) || {};
    const name = person.name || "";
    if (!name) return "";
    const face = call("playerHeadshotMarkup", {name, headshot_url: person.headshot_url}, "hm-face") || "";
    return `<button type="button" class="hm-row is-${esc(String(details.kind).toLowerCase())}" data-hm-player="${esc(details.player_id)}">
      <span class="hm-shot">${face}</span>
      <span class="hm-text"><span class="hm-award">${MEDAL}${esc(LABELS[details.kind])}</span><b>${esc(name)}</b><span class="hm-line">${esc(Number(details.points).toFixed(1))} points · ${esc(details.wins)}-${esc(details.losses)}</span></span>
    </button>`;
  }

  function markup(events) {
    const rows = events.map(rowMarkup).join("");
    return rows ? `<aside class="honor-moment" role="status" aria-label="Your player was honored"><button type="button" class="hm-close" data-hm-close aria-label="Close">×</button>${rows}</aside>` : "";
  }

  // ---------- When to show it.
  const keyOf = () => `honorSeen:${app()?.currentSave || ""}`;
  function seenIds() {
    try { return new Set(JSON.parse(localStorage.getItem(keyOf()) || "[]")); } catch { return new Set(); }
  }
  function remember(ids) {
    try { localStorage.setItem(keyOf(), JSON.stringify([...seenIds(), ...ids].slice(-200))); } catch { /* private window: it shows again next time */ }
  }
  let timer = 0;
  function close() {
    clearTimeout(timer);
    document.querySelector(".honor-moment")?.remove();
  }
  function arm(box) {
    clearTimeout(timer);
    timer = setTimeout(() => (box.matches(":hover, :focus-within") ? arm(box) : close()), STAY_MS);
  }
  const busy = () => {
    const st = app();
    return !st?.home || st.simulationRunning || st.hydrating || st.modal || st.lotteryRevealRunning
      || document.body.classList.contains("season-slideshow-open") || document.body.classList.contains("simulation-live");
  };
  function check() {
    if (busy() || document.querySelector(".honor-moment")) return;
    const events = fresh(app().home, seenIds());
    if (!events.length) return;
    const html = markup(events);
    if (!html) return;
    document.body.insertAdjacentHTML("beforeend", html);
    remember(events.map((event) => event.id));
    arm(document.querySelector(".honor-moment"));
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      if (event.target.closest?.("[data-hm-close]")) { close(); return; }
      const row = event.target.closest?.("[data-hm-player]");
      if (!row) return;
      close();
      call("dashboardPlayerCard", row.dataset.hmPlayer);
    });
    let frame = 0;
    const watch = new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(check); });
    const start = () => watch.observe(document.body, {childList: true, subtree: true});
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }

  if (typeof window !== "undefined") window.HonorMoment = Object.freeze({fresh, markup});
})();
