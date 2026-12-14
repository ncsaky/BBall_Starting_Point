(() => {
  const screen = document.getElementById("startupScreen");
  if (!screen) return;
  const panes = [...screen.querySelectorAll("[data-startup-pane]")];
  let active = null;
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  // A panel opens in one smooth move (UI-SCREENS-1202): its width and its height grow together from the closed tile, the
  // contents already laid out at their final width so nothing re-wraps on the way. The height is set in pixels for the move
  // and handed back to the page when it ends.
  function setHeight(pane, from, to, onEnd) {
    if (still.matches || from === to) { pane.style.height = ""; onEnd?.(); return; }
    pane.style.height = `${from}px`;
    void pane.offsetHeight;
    pane.style.height = `${to}px`;
    const done = (event) => {
      if (event && (event.target !== pane || event.propertyName !== "height")) return;
      pane.removeEventListener("transitionend", done);
      clearTimeout(pane._startupTimer);
      pane.style.height = "";
      onEnd?.();
    };
    pane.addEventListener("transitionend", done);
    pane._startupTimer = setTimeout(done, 700);   // a move interrupted or never started still ends cleanly
  }

  // Both moves measure the far end with the panel's transitions switched off, its contents' too (is-measuring), put it
  // back at the start (still with no transition), then switch them on and head for the far end. The header's own height
  // move used to be measured at its start: the panel grew 42 px too far and snapped back when the move ended (pass 3,
  // 2026-12-14).
  function expand(pane) {
    const content = pane.querySelector(".startup-pane-content");
    const from = pane.offsetHeight;
    pane.classList.add("is-measuring");
    pane.style.transition = "none";
    pane.style.height = "";
    content.hidden = false;
    content.inert = false;
    pane.classList.add("is-expanded");
    const to = pane.offsetHeight;   // the open panel's height
    pane.classList.remove("is-expanded");
    void pane.offsetWidth;          // back at the closed size, with no move
    pane.classList.remove("is-measuring");
    pane.style.transition = "";
    pane.classList.add("is-expanded");
    setHeight(pane, from, to, centerChosenTeam);
  }

  // The team wheel scrolls its chosen logo to the middle once the panel is open (doing it while the panel is still
  // narrow scrolled the whole panel sideways).
  function centerChosenTeam() {
    active?.querySelector('[aria-checked="true"]')?.scrollIntoView({behavior: "auto", block: "nearest", inline: "center"});
  }

  function collapse(pane) {
    const content = pane.querySelector(".startup-pane-content");
    content.inert = true;
    const from = pane.offsetHeight;
    pane.classList.add("is-measuring");
    pane.style.transition = "none";
    content.hidden = true;
    pane.classList.remove("is-expanded");
    pane.style.height = "";
    const to = pane.offsetHeight;   // the closed tile's height
    content.hidden = false;         // the contents stay in view, clipped by the shrinking panel, until the move ends
    pane.classList.add("is-expanded");
    void pane.offsetWidth;
    pane.classList.remove("is-measuring");
    pane.style.transition = "";
    pane.classList.remove("is-expanded");
    setHeight(pane, from, to, () => { if (!pane.classList.contains("is-expanded")) content.hidden = true; });
  }

  function open(pane) {
    if (active === pane) return;
    for (const item of panes) {
      const expanded = item === pane;
      const was = item.classList.contains("is-expanded");
      item.querySelector(".startup-pane-preview").setAttribute("aria-expanded", String(expanded));
      if (expanded && !was) expand(item);
      else if (!expanded && was) collapse(item);
    }
    active = pane;
    if (pane?.dataset.startupPane === "new") window.TeamPreview?.ensure();
  }

  for (const pane of panes) {
    pane.addEventListener("scroll", () => { if (pane.scrollLeft) pane.scrollLeft = 0; });   // a panel never slides sideways
    pane.querySelector(".startup-pane-preview").addEventListener("click", () => open(active === pane ? null : pane));
  }
  screen.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !active) return;
    const previous = active;
    open(null);
    previous.querySelector(".startup-pane-preview").focus({preventScroll: true});
    event.preventDefault();
  });
  // Forms stay open through pointer movement, focus changes and outside clicks.
  new MutationObserver(() => { if (screen.hidden) open(null); }).observe(screen, {attributes: true, attributeFilter: ["hidden"]});
})();
