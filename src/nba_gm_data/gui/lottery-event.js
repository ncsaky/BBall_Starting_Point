/* lottery-event.js: the draft lottery as an event on its real May date (LOTTERY-EVENT, user 2026-12-01: "a mandatory
   event, but the user can choose to watch the reveal or skip to the end result of it. Then go back to whatever else
   should be happening").

   A sim from the game's buttons stops on the lottery day (the engine: save.lottery_pause_date). This window then opens
   over everything with the odds and two buttons: watch the reveal (the draft room's envelopes, one pick at a time) or
   skip to the result. Both record the lottery as opened (draft_reveal_lottery with "event"); the order itself was drawn
   by the game on the day and is the same either way. The last button carries on with the sim that was running, or
   goes back to the playoffs. Escape does not close it, and the game refuses to sim until it has been opened.

   Uses the draft room's lottery cards (app-draft-offseason.js) and their saved reveal count, so the draft room shows
   the finished order afterwards. Loads after app-draft-offseason.js. */
(() => {
  const ev = {open: false, busy: false, data: null, stage: "odds", resume: null, runId: 0, returnFocus: null};
  const root = () => document.getElementById("lotteryEvent");
  const esc = (value) => (typeof escapeHtml === "function" ? escapeHtml(value) : String(value ?? ""));
  const room = () => ({year: ev.data?.year, lottery: ev.data?.lottery || {}});
  const total = () => (ev.data?.lottery?.reveal || []).length;
  const revealed = () => Number(state.lotteryRevealCount || 0);
  const complete = () => ev.stage !== "odds" && total() > 0 && revealed() >= total();

  function writtenDate(day) {
    if (!day) return "";
    const value = new Date(`${String(day).slice(0, 10)}T12:00:00Z`);
    return value.toLocaleDateString("en-US", {weekday: "long", month: "long", day: "numeric", timeZone: "UTC"});
  }

  // One plain line about your team: your odds before the draw, where your pick landed after it.
  function line() {
    const data = ev.data || {};
    const you = data.team || {};
    if (ev.stage === "odds") {
      const row = (data.lottery?.odds || []).find((item) => item.team?.id === you.id);
      if (!row) return "You are not in the lottery.";
      const odds = Number(row.odds || 0) * (Number(row.odds || 0) <= 1 ? 100 : 1);
      return `You go in at No. ${esc(row.seed)}, with a ${odds.toFixed(1)}% chance at the first pick.${lotteryBarredMark(row)}`;
    }
    if (!complete()) return `Pick ${esc(nextPick())} is next.`;
    const picks = (data.your_picks || []).map((pick) => `No. ${esc(pick)}`);
    if (picks.length) return `You pick ${picks.join(" and ")}.`;
    return data.in_lottery ? "Your own pick belongs to another team." : "You have no lottery pick this year.";
  }

  function nextPick() {
    const state_ = GameSimulation.lotteryRevealState(ev.data?.lottery || {}, revealed());
    return state_.nextPick || 1;
  }

  function card() {
    if (ev.stage === "odds") return draftLotteryOddsWorkspace(room());
    return draftLotteryRevealWorkspace(room());
  }

  function continueLabel() {
    if (ev.resume) return "Continue the sim";
    return String(ev.data?.phase || "") === "playoffs" ? "Back to the playoffs" : "Continue";
  }

  function buttons() {
    if (ev.stage === "odds") return `<button type="button" class="ui-command" data-lottery-event="skip"${ev.busy ? " disabled" : ""}>Skip to the result</button>
      <button type="button" class="ui-command is-primary" data-lottery-event="watch"${ev.busy ? " disabled" : ""}>Watch the reveal</button>`;
    if (!complete()) return `<button type="button" class="ui-command" data-lottery-event="finish">Skip to the result</button>`;
    return `<button type="button" class="ui-command is-primary" data-lottery-event="done">${esc(continueLabel())}</button>`;
  }

  function render() {
    const element = root();
    if (!element || !ev.data) return;
    element.hidden = false;
    element.innerHTML = `<div class="ss-backdrop" aria-hidden="true"></div>
      <article class="ss-card le-card" role="dialog" aria-modal="true" aria-labelledby="lotteryEventTitle" tabindex="-1" data-stage="${complete() ? "result" : ev.stage}">
        <header class="game-tutorial-titlebar ss-titlebar"><span>DRAFT LOTTERY</span><span>${esc(writtenDate(ev.data.date))}</span></header>
        <div class="ss-content">
          <div class="le-title-row"><h2 id="lotteryEventTitle">${esc(ev.data.year)} Draft Lottery</h2><p class="le-line" role="status">${line()}</p></div>
          <div class="le-body">${card()}</div>
        </div>
        <footer class="game-tutorial-actions ss-actions le-actions">${buttons()}</footer>
      </article>`;
    requestAnimationFrame(() => element.querySelector(".le-actions .is-primary, .le-actions button")?.focus({preventScroll: true}));
  }

  // Only the card and the line change while the envelopes open, so the buttons keep focus.
  function refreshReveal() {
    const element = root();
    const panel = element?.querySelector(".le-body .draft-lottery-card");
    if (panel) panel.outerHTML = card();
    const status = element?.querySelector(".le-line");
    if (status) status.innerHTML = line();
  }

  // The whole game sits behind it, the sidebar too: it has to be opened before anything else.
  function setInert(on) {
    const app = document.getElementById("app");
    if (on) app?.setAttribute("inert", ""); else app?.removeAttribute("inert");
  }

  function storeCount(count) {
    state.lotteryRevealKey = lotteryRevealKey(room());
    state.lotteryRevealCount = count;
    try { localStorage.setItem(state.lotteryRevealKey, String(count)); } catch {}
  }

  async function choose(mode) {
    if (ev.busy || ev.stage !== "odds") return;
    ev.busy = true;
    render();
    let result;
    try {
      result = await action("draft_reveal_lottery", {...savePayload(), team: userTeam(), year: ev.data.year, event: true});
    } catch (error) {
      ev.busy = false;
      render();
      showToast(error.message || "The lottery could not be opened.", true);
      return;
    }
    ev.busy = false;
    if (result?.status !== "revealed" || !result.event) {
      render();
      showToast(result?.notes || "The lottery could not be opened.", true);
      return;
    }
    ev.data = {...result.event, phase: ev.data.phase || result.event.phase};
    if (state.home?.save) state.home.save.lottery_event = null;
    ev.stage = "reveal";
    if (mode === "skip") {
      storeCount(total());
      render();
      return;
    }
    storeCount(0);
    render();
    await reveal();
  }

  async function reveal() {
    const runId = ++ev.runId;
    state.lotteryRevealRunning = true;   // the sim buttons wait while the envelopes open
    try {
      while (ev.open && ev.runId === runId && revealed() < total()) {
        await GameSimulation.wait(GameSimulation.reducedMotion() ? 250 : 1100);
        if (!ev.open || ev.runId !== runId) return;
        storeCount(revealed() + 1);
        globalThis.GameSound?.play("reveal");
        refreshReveal();
      }
    } finally {
      if (ev.runId === runId) {
        state.lotteryRevealRunning = false;
        if (ev.open) render();
      }
    }
  }

  function finishReveal() {
    ev.runId += 1;
    state.lotteryRevealRunning = false;
    storeCount(total());
    render();
  }

  function close() {
    ev.open = false;
    ev.runId += 1;
    state.lotteryRevealRunning = false;
    const element = root();
    if (element) { element.hidden = true; element.innerHTML = ""; }
    setInert(false);
    document.body.classList.remove("lottery-event-open");
    const focus = ev.returnFocus;
    ev.returnFocus = null;
    if (focus?.isConnected && !focus.disabled) focus.focus({preventScroll: true});
  }

  async function done() {
    const resume = ev.resume;
    ev.resume = null;
    close();
    if (resume && typeof advance === "function") {
      if (typeof waitForSimulationIdle === "function") await waitForSimulationIdle();
      await advance(resume);
      return;
    }
    if (typeof refreshHome === "function") await refreshHome().catch(() => {});
  }

  // What carries on afterwards: the date the sim was asked to reach, or the same playoff button again. A single game
  // already played on the lottery day, or a sim that reached exactly the lottery day, has nothing left to do.
  function resumeFor(checkpoint, payload, response) {
    if (!payload) return null;
    const asked = checkpoint?.requested_to_date;
    if (asked && asked > String(checkpoint.date || "")) {
      const next = {...payload, to_date: asked, next_event: false};
      delete next.days;
      return next;
    }
    if (payload.postseason_sim) {
      const played = Number(response?.result?.games_simulated || 0);
      if (payload.postseason_sim === "game" && played > 0) return null;
      return {...payload};
    }
    return null;
  }

  async function open(checkpoint = null, payload = null, response = null) {
    if (ev.open || !state.currentSave) return false;
    ev.open = true;
    ev.busy = false;
    ev.stage = "odds";
    ev.resume = resumeFor(checkpoint, payload, response);
    ev.returnFocus = document.activeElement;
    let result;
    try {
      result = await action("draft_lottery_event", {...savePayload(), team: userTeam()});
    } catch (error) {
      ev.open = false;
      showToast(error.message || "The lottery could not be loaded.", true);
      return false;
    }
    if (result?.status !== "pending" || !result.event) {
      ev.open = false;
      if (state.home?.save) state.home.save.lottery_event = null;
      return false;
    }
    ev.data = result.event;
    globalThis.CardPages?.landHome?.();
    globalThis.GameSound?.play("must");
    setInert(true);
    document.body.classList.add("lottery-event-open");
    render();
    return true;
  }

  // On loading a save (or after any refresh) a lottery still waiting opens by itself.
  function maybeOpen() {
    if (ev.open || !state.home?.save?.lottery_event || state.simulationRunning || state.hydrating) return;
    if (state.multiplayer?.session || window.SeasonSlideshow?.isOpen()) return;
    open().catch(() => {});
  }

  function keydown(event) {
    if (!ev.open) return;
    const element = root();
    if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); return; }   // it must be opened
    if (event.key === "Tab" && element) {
      const focusable = [...element.querySelectorAll("button:not(:disabled)")];
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && (document.activeElement === first || !element.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !element.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
      event.stopImmediatePropagation();
      return;
    }
    if (element && !element.contains(event.target)) { event.preventDefault(); event.stopImmediatePropagation(); }
    else event.stopPropagation();   // the game's keyboard shortcuts stay off while it is open
  }

  function wire() {
    const element = root();
    if (!element) return;
    element.addEventListener("click", (event) => {
      const button = event.target.closest("[data-lottery-event]");
      if (!button || button.disabled) return;
      const name = button.dataset.lotteryEvent;
      if (name === "watch") choose("watch");
      if (name === "skip") choose("skip");
      if (name === "finish") finishReveal();
      if (name === "done") done();
    });
    document.addEventListener("keydown", keydown, true);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
  window.LotteryEvent = Object.freeze({open, maybeOpen, close, isOpen: () => ev.open, resumeFor});
})();
