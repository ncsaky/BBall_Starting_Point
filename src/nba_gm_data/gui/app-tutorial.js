/* app-tutorial.js: the game tutorial and the first-run welcome. Split out of app.js (2026-11-30); loads after it, in index.html order. */
const GAME_TUTORIAL_STEPS = [
  {
    title: "Welcome to your front office",
    target: ['[data-view="dashboard"]', "#nav"],
    body: "This is your franchise workspace. Your cards bring together the roster, rotation, team trends, schedule, staff and league information. The tour introduces the main decisions and how they show up in game results.",
  },
  {
    title: "Arrange your workspace",
    target: ["[data-card-board-tools]", ".season-command-actions"],
    body: "Cards opens the gallery, where you can add or restore windows. Drag a title bar to move a card; Snap packs the visible cards together without restoring minimized ones. Windows switches among open cards.",
  },
  {
    title: "Window controls",
    card: "minutes",
    target: ['[data-board-window="minutes"] .card-board-titlebar', ".card-board-titlebar", "[data-card-board-tools]"],
    body: "Use the title bar to move a window; the corner grips resize it proportionally. M minimizes or restores, P pins, Space toggles expanded/default, Esc closes, and Shift+Esc minimizes or restores. Option+Tab cycles windows forward; Option+` goes backward (Alt on Windows).",
  },
  {
    title: "Set the rotation",
    card: "minutes",
    target: ['[data-board-window="minutes"] .card-board-titlebar', ".season-minutes-panel", "[data-card-board-tools]"],
    body: "Minutes are one of your most direct coaching decisions. Slider changes save immediately and rebalance unlocked players to 240 team minutes. Blue sliders are your fixed targets; actual game minutes can vary with health and overtime. Use player cards for ratings and context.",
  },
  {
    title: "How team performance is made",
    card: "signals",
    target: ['[data-board-window="signals"] .card-board-titlebar', ".season-signals-panel", ".season-identity-panel"],
    body: "Game results and box scores come from the players on the floor and the minutes they get, shaped by lineup fit, fatigue, injuries and coaching. Overall rating is only one input: role fit and deployment matter too. The box score reflects those interactions rather than simply repeating player ratings.",
  },
  {
    title: "Health and development",
    card: "development",
    target: ['[data-board-window="development"] .card-board-titlebar', ".season-development-panel", '[data-board-window="minutes"] .card-board-titlebar'],
    body: "Fatigue and injuries affect who is ready to play, so balance workload with recovery. Player Development separates season growth/regression from the latest month. Treat those trends as a trajectory to manage, not a guaranteed outcome.",
  },
  {
    title: "Your coaching staff",
    card: "staff",
    target: ['[data-board-window="staff"] .card-board-titlebar', ".season-staff-panel", "[data-card-board-tools]"],
    body: "The staff window is where you review coaches, roles, grades and payroll, and expand into staff management. Coaching is part of your team context, alongside the players and their deployment.",
  },
  {
    title: "Read the season",
    card: "week",
    target: ['[data-board-window="week"] .card-board-titlebar', ".season-week-panel", "[data-card-board-tools]"],
    body: "The calendar keeps played games and upcoming dates together; open a game for its result and box score. The opponent window adds form, ratings and availability so you can put each matchup in context.",
  },
  {
    title: "Compare efficiency",
    card: "efficiency",
    target: ['[data-board-window="efficiency"] .card-board-titlebar', ".season-efficiency-panel", "[data-card-board-tools]"],
    body: "Weekly Efficiency compares your offense and defense with the league average, then shows the net difference. Use it to diagnose where the team is gaining or giving up ground beyond the win-loss record.",
  },
  {
    title: "Explore a trade",
    target: ["[data-trade-menu-trigger]", "[data-card-board-tools]"],
    body: "Trades opens the trade finder, builder and incoming offers. The finder suggests packages to evaluate; it does not execute them. Review players, contracts and picks, then choose whether to submit or accept a deal.",
  },
  {
    title: "Advance the league",
    target: ["[data-sim-menu-trigger]", "[data-card-board-tools]"],
    body: "Sim to… advances to the next event, week or month. Advancing changes the save: games resolve, schedules move, and league events may occur. Your rotation, player condition, lineup fit and coaching all feed the results you review afterward.",
  },
  {
    title: "Shortcuts when you need them",
    target: ["[data-window-switcher-open]", "#nav"],
    body: "Press ? for the shortcut reference or Cmd/Ctrl+K to search commands. G then C opens Cards, G then W switches windows, S then E advances to the next event, and S then W/M advances a week or month. You can replay this tour from Settings.",
  },
];

// The welcome for the pages layout (UI polish pass, Stage B; user decision 3): four short screens in the slideshow
// style, drawn from the save itself, then the Preseason Outlook, then Home. The page tips the old eleven-card tour
// carried sit behind the small "i" beside each section title (PAGE_SECTION_TIPS).
const FIRST_RUN_STEPS = [
  {title: "Team", next: "Next", body: firstRunTeamSlide},
  {title: "The year", next: "Next", body: firstRunYearSlide},
  {title: "To do", next: "Next", body: firstRunButtonSlide},
  {title: "Pages", next: "", body: firstRunPagesSlide},
];
const PAGE_SECTION_TIPS = {
  minutes: "Minutes are one of your most direct coaching decisions. Slider changes save immediately and rebalance unlocked players to 240 team minutes. Blue sliders are your fixed targets; actual game minutes can vary with health and overtime. Use player cards for ratings and context.",
  signals: "Game results and box scores come from the players on the floor and the minutes they get, shaped by lineup fit, fatigue, injuries and coaching. Overall rating is only one input: role fit and deployment matter too. The box score reflects those interactions rather than simply repeating player ratings.",
  development: "Fatigue and injuries affect who is ready to play, so balance workload with recovery. Player Development separates season growth/regression from the latest month. Treat those trends as a trajectory to manage, not a guaranteed outcome.",
  staff: "Coaching Staff sits beside Player Development: review coaches, roles, grades and payroll, and hire from the available staff below. Coaching is part of your team context, alongside the players and their deployment.",
  week: "The calendar keeps played games and upcoming dates together; open a game for its result and box score. Next Opponent adds form, ratings and availability so you can put each matchup in context. Schedule shows the whole month.",
  efficiency: "Weekly Efficiency compares your offense and defense with the league average, then shows the net difference. Use it to diagnose where the team is gaining or giving up ground beyond the win-loss record.",
  "league-block": "The Trades page holds the league's trading block, your own block and what teams want; its buttons open the trade finder, builder, incoming offers and the market. The finder suggests packages to evaluate; it does not execute them.",
};

// The starting five and the rotation from the dashboard rows, drawn by the outlook's own Your team renderer
// (season-slideshow.js), so the welcome and the Preseason Outlook show the same board.
function firstRunTeamBoard(dash) {
  const render = globalThis.SeasonSlideshow?.RENDER?.your_team;
  if (typeof render !== "function") return "";
  const healthy = (row) => Number(playerOverallToday(row)?.healthy ?? NaN);
  const minutes = (row) => Number(row.minutes_projection ?? row.coach_minutes_projection ?? 0) || 0;
  const rows = rosterRows(dash).filter((row) => Number.isFinite(healthy(row)));
  const starters = rows.filter((row) => Number(row.starting_slot) > 0).sort((a, b) => Number(a.starting_slot) - Number(b.starting_slot));
  if (starters.length < 5) return "";
  const rotation = rows.filter((row) => starters.includes(row) || minutes(row) > 0).sort((a, b) => minutes(b) - minutes(a)).slice(0, 10);
  const hurt = (row) => (typeof isPlayerInjured === "function" && isPlayerInjured(row.health) ? {label: row.health?.label || "Injured", games: Number(row.health?.expected_games_missed || row.health?.games_out || 0)} : null);
  const asRow = (row) => ({id: row.id, name: row.name, position: row.position, headshot_url: row.headshot_url, age: row.age, overall: healthy(row),
    minutes: Math.round(minutes(row)), off_role: row.primary_off_role, def_role: row.primary_def_role, injury: hurt(row)});
  return render({rotation: rotation.map(asRow), starters: starters.map((row) => row.id)});
}

function firstRunTeamSlide() {
  const team = userTeam();
  const dash = state.data.statusDashboard || state.data.dashboard || {};
  const identity = dash.team_identity || {};
  const rank = Number(identity.ranks?.overall || 0);
  const count = Number(identity.league_team_count || identity.team_count || 30);
  // The same overall the Minutes table shows (healthy rating; the injury drop is shown there, not here).
  const overall = (row) => Number(playerOverallToday(row)?.healthy ?? NaN);
  const stars = [...rosterRows(dash)].filter((row) => Number.isFinite(overall(row))).sort((a, b) => overall(b) - overall(a)).slice(0, 3);
  const logo = teamLogoSrc(team);
  // A fantasy league redrafts everyone: the stars and the projection of today's roster would not be yours.
  if (String(state.home?.save?.phase || "") === "fantasy_draft") return `${logo ? `<img class="first-run-logo" src="${escapeAttr(logo)}" alt="" />` : ""}
    <h2 id="gameTutorialTitle">${escapeHtml(String(dashboardTeamName(team) || team))}</h2>
    <p id="gameTutorialCopy">You build this roster in the fantasy draft.</p>`;
  const projected = rank ? `Projected ${rank}${["th", "st", "nd", "rd"][rank % 100 > 10 && rank % 100 < 14 ? 0 : rank % 10] || "th"} of ${count}` : "";
  // The first screen of a career shows the team as the Preseason Outlook's Your team slide draws it: the starting five
  // as tiles and the rest of the rotation as a depth chart (UI-SCREENS-1202; it was the top three players).
  const board = firstRunTeamBoard(dash);
  if (board) return `<div class="first-run-team">
      <div class="first-run-team-head">${logo ? `<img class="first-run-logo" src="${escapeAttr(logo)}" alt="" />` : ""}<div>
        <h2 id="gameTutorialTitle">${escapeHtml(String(dashboardTeamName(team) || team))}</h2>
        <p id="gameTutorialCopy">${escapeHtml(projected)}</p></div></div>
      <div class="first-run-team-board season-slideshow is-embedded"><div class="ss-body">${board}</div></div></div>`;
  return `${logo ? `<img class="first-run-logo" src="${escapeAttr(logo)}" alt="" />` : ""}
    <h2 id="gameTutorialTitle">${escapeHtml(String(dashboardTeamName(team) || team))}</h2>
    ${rank ? `<p id="gameTutorialCopy">${projected}</p>` : `<p id="gameTutorialCopy"></p>`}
    <div class="first-run-stars">${stars.map((row) => `<div>${playerHeadshotMarkup(row, "first-run-face")}<b>${escapeHtml(overall(row).toFixed(0))}</b><span>${escapeHtml(row.name || "")}</span></div>`).join("")}</div>`;
}

function firstRunYearSlide() {
  const progress = globalThis.GameProgress, c = progress?.context();
  const head = c ? progress.heading(c) : {step: 0, sub: ""};
  return `<h2 id="gameTutorialTitle">The year</h2>
    ${progress?.yearMarkup?.("first-run-year") || ""}
    <p id="gameTutorialCopy">${escapeHtml(head.sub || "")}</p>`;
}

function firstRunButtonSlide() {
  const progress = globalThis.GameProgress;
  return `<h2 id="gameTutorialTitle">To do</h2>
    <div class="first-run-demo"><div class="progress-rail" inert>${(progress?.listMarkup(() => false) || "").replace(/<h3>.*?<\/h3>/, "").replace(/<button type="button" class="progress-job([^"]*)"[^>]*>/g, '<div class="progress-job$1">').replaceAll("</button>", "</div>")}</div><div class="first-run-dock pages-dock" inert><div class="card-board-phase-actions">${(progress?.dockMarkup() || "").replace(/ id="[^"]*"/g, "").replace(/ data-(?:phase-command|advance|pages-go)="[^"]*"/g, "")}</div></div></div>
    <p id="gameTutorialCopy">Red rows have to be done before you can sim.</p>`;
}

function firstRunPagesSlide() {
  // The sidebar's pages, each with its tabs (the playoff tabs appear with the playoffs).
  const pages = globalThis.CardPages;
  const groups = (pages?.GROUPS || []).map(([id, name]) => [name, (pages.PAGES || []).filter((page) => page.group === id && !/^playoff/.test(page.id)).map((page) => String(page.label))]);
  return `<h2 id="gameTutorialTitle">Pages</h2>
    <div class="first-run-pages">${groups.map(([name, items]) => `<div><b>${escapeHtml(name)}</b>${items.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>`).join("")}</div>
    <p id="gameTutorialCopy"></p>`;
}

function renderFirstRun() {
  const index = state.tutorial.index, steps = FIRST_RUN_STEPS, step = steps[index], last = index === steps.length - 1;
  const outlook = Boolean(state.home?.save?.season_slideshow?.pending);
  els.gameTutorial.hidden = false;
  els.gameTutorial.classList.add("is-first-run");
  els.gameTutorial.innerHTML = `
    <article class="first-run" role="dialog" aria-modal="true" aria-labelledby="gameTutorialTitle" aria-describedby="gameTutorialCopy" tabindex="-1">
      <div class="first-run-sheet">
        <header class="first-run-head"><span>Welcome</span><span>${String(index + 1).padStart(2, "0")} / ${String(steps.length).padStart(2, "0")}</span></header>
        <div class="first-run-body" aria-live="polite">${step.body()}</div>
      </div>
      <footer class="first-run-foot">
        <button type="button" class="first-run-skip" data-tutorial-action="skip">Skip</button>
        <div class="first-run-dots" aria-hidden="true">${steps.map((_, n) => `<i class="${n === index ? "is-now" : ""}"></i>`).join("")}</div>
        <button type="button" class="first-run-back" data-tutorial-action="previous" ${index === 0 ? "disabled" : ""}>Back</button>
        <button type="button" class="first-run-next" data-tutorial-action="next">${last ? (outlook ? "See the league" : "Go to Home") : "Next"}</button>
      </footer>
    </article>`;
  requestAnimationFrame(() => state.tutorial && els.gameTutorial.querySelector('[data-tutorial-action="next"]')?.focus({ preventScroll: true }));
}
function firstRunLayout() { return Boolean(globalThis.CardPages?.enabled?.() && globalThis.GameProgress); }
// A save's first run is still to come: the welcome goes first, the Preseason Outlook after it.
function firstRunDue() {
  if (!firstRunLayout() || state.tutorial || state.view !== "dashboard" || !state.currentSave || state.home?.save?.postseason_exit_required) return false;
  try { return !localStorage.getItem(TUTORIAL_COMPLETED_KEY); } catch { return false; }
}
const tutorialSteps = () => (firstRunLayout() ? FIRST_RUN_STEPS : GAME_TUTORIAL_STEPS);

function queueFirstRunTutorial() {
  if (state.home?.save?.postseason_exit_required) return;
  if (state.slideshowOpening || window.SeasonSlideshow?.isOpen()) return;
  if (state.tutorial || state.view !== "dashboard" || !state.currentSave || !document.querySelector("[data-card-board-tools]") || localStorage.getItem(TUTORIAL_COMPLETED_KEY)) return;
  clearTimeout(state.tutorialStartTimer);
  state.tutorialStartTimer = window.setTimeout(() => {
    if (!state.tutorial && state.view === "dashboard" && state.currentSave && !state.hydrating) startGameTutorial();
  }, 450);
}

function startGameTutorial(force = false) {
  if (!state.currentSave || state.view !== "dashboard" || (!force && localStorage.getItem(TUTORIAL_COMPLETED_KEY))) return;
  clearTimeout(state.tutorialStartTimer);
  state.tutorialReturnFocus = document.activeElement;
  state.tutorial = { index: 0 };
  document.getElementById("app").inert = true;
  renderGameTutorial();
}

function finishGameTutorial() {
  if (!state.tutorial) return;
  window.CardBoard?.endTutorialPreview();
  state.tutorial = null;
  localStorage.setItem(TUTORIAL_COMPLETED_KEY, "1");
  document.getElementById("app").inert = false;
  els.gameTutorial.hidden = true;
  els.gameTutorial.innerHTML = "";
  if (els.gameTutorial.classList.contains("is-first-run")) {
    // The welcome leads into the Preseason Outlook when one is waiting, then Home.
    els.gameTutorial.classList.remove("is-first-run");
    document.querySelector('.pages-nav-item[data-pages-go="home"]')?.click();
    maybeOpenSeasonSlideshow();
  }
  const returnFocus = state.tutorialReturnFocus;
  state.tutorialReturnFocus = null;
  if (returnFocus?.isConnected && !returnFocus.disabled) returnFocus.focus({ preventScroll: true });
  else document.querySelector("[data-window-switcher-open]")?.focus({ preventScroll: true });
}

function moveGameTutorial(direction) {
  if (!state.tutorial) return;
  const nextIndex = state.tutorial.index + direction;
  if (nextIndex < 0) return;
  if (nextIndex >= tutorialSteps().length) return finishGameTutorial();
  state.tutorial.index = nextIndex;
  renderGameTutorial();
}

function handleGameTutorialKeydown(event) {
  if (!state.tutorial) return;
  const root = els.gameTutorial;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopImmediatePropagation();
    finishGameTutorial();
    return;
  }
  if (event.key === "ArrowRight") {
    event.preventDefault();
    event.stopImmediatePropagation();
    moveGameTutorial(1);
    return;
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    event.stopImmediatePropagation();
    moveGameTutorial(-1);
    return;
  }
  if (event.key === "Tab") {
    const focusable = [...root.querySelectorAll("button:not(:disabled)")];
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) {
      event.preventDefault();
      first?.focus();
    }
    event.stopImmediatePropagation();
    return;
  }
  if (!root.contains(event.target)) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

function handleGameTutorialWheel(event) {
  if (state.tutorial && !els.gameTutorial.contains(event.target)) event.preventDefault();
}

function blockGameTutorialBackgroundEvent(event) {
  if (!state.tutorial || els.gameTutorial.contains(event.target)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

function resolveGameTutorialTarget(step) {
  for (const selector of step.target) {
    const target = document.querySelector(selector);
    if (!target || !target.getClientRects().length) continue;
    const style = getComputedStyle(target);
    if (style.visibility === "hidden" || style.display === "none") continue;
    const rect = target.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return target;
  }
  return document.querySelector("#nav") || document.querySelector("#content");
}

function renderGameTutorial() {
  if (!state.tutorial) return;
  if (firstRunLayout()) return renderFirstRun();
  const index = state.tutorial.index;
  const step = tutorialSteps()[index];
  const last = index === tutorialSteps().length - 1;
  window.CardBoard?.previewTutorialWindow(step.card);
  els.gameTutorial.hidden = false;
  els.gameTutorial.innerHTML = `
    <div class="game-tutorial-shade game-tutorial-shade--top" aria-hidden="true"></div>
    <div class="game-tutorial-shade game-tutorial-shade--left" aria-hidden="true"></div>
    <div class="game-tutorial-shade game-tutorial-shade--right" aria-hidden="true"></div>
    <div class="game-tutorial-shade game-tutorial-shade--bottom" aria-hidden="true"></div>
    <div class="game-tutorial-spotlight" aria-hidden="true"></div>
    <article class="game-tutorial-card" role="dialog" aria-modal="true" aria-labelledby="gameTutorialTitle" aria-describedby="gameTutorialCopy" tabindex="-1">
      <header class="game-tutorial-titlebar"><span>FRANCHISE FIELD GUIDE</span><span>${String(index + 1).padStart(2, "0")} / ${String(tutorialSteps().length).padStart(2, "0")}</span></header>
      <div class="game-tutorial-content" aria-live="polite">
        <p class="game-tutorial-kicker">${String(index + 1).padStart(2, "0")} · ${escapeHtml(step.kicker || "THE FRONT OFFICE")}</p>
        <h2 id="gameTutorialTitle">${escapeHtml(step.title)}</h2>
        <p id="gameTutorialCopy">${escapeHtml(step.body)}</p>
      </div>
      <footer class="game-tutorial-actions">
        <button type="button" class="game-tutorial-skip" data-tutorial-action="skip">Skip tutorial</button>
        <div class="game-tutorial-arrows">
          <button type="button" class="game-tutorial-arrow" data-tutorial-action="previous" aria-label="Previous step" title="Previous step" ${index === 0 ? "disabled" : ""}>←</button>
          <button type="button" class="game-tutorial-arrow" data-tutorial-action="next" aria-label="${last ? "Finish tutorial" : "Next step"}" title="${last ? "Finish tutorial" : "Next step"}">${last ? "✓" : "→"}</button>
        </div>
      </footer>
    </article>`;
  const target = resolveGameTutorialTarget(step);
  target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  requestAnimationFrame(() => {
    if (!state.tutorial) return;
    positionGameTutorial(target);
    els.gameTutorial.querySelector('[data-tutorial-action="next"]')?.focus({ preventScroll: true });
  });
}

function positionGameTutorial(target) {
  if (!target || !state.tutorial) return;
  const root = els.gameTutorial;
  const rect = target.getBoundingClientRect();
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const padding = 7;
  const left = Math.max(0, rect.left - padding);
  const top = Math.max(0, rect.top - padding);
  const right = Math.min(viewportWidth, rect.right + padding);
  const bottom = Math.min(viewportHeight, rect.bottom + padding);
  const panes = {
    top: [0, 0, viewportWidth, top],
    left: [0, top, left, Math.max(0, bottom - top)],
    right: [right, top, Math.max(0, viewportWidth - right), Math.max(0, bottom - top)],
    bottom: [0, bottom, viewportWidth, Math.max(0, viewportHeight - bottom)],
  };
  for (const [name, [x, y, width, height]] of Object.entries(panes)) {
    const pane = root.querySelector(`.game-tutorial-shade--${name}`);
    Object.assign(pane.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
  }
  const spotlight = root.querySelector(".game-tutorial-spotlight");
  Object.assign(spotlight.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });

  const card = root.querySelector(".game-tutorial-card");
  const cardRect = card.getBoundingClientRect();
  const gap = 18;
  const choices = [
    { side: "right", room: viewportWidth - rect.right, left: rect.right + gap, top: rect.top + rect.height / 2 - cardRect.height / 2 },
    { side: "left", room: rect.left, left: rect.left - cardRect.width - gap, top: rect.top + rect.height / 2 - cardRect.height / 2 },
    { side: "bottom", room: viewportHeight - rect.bottom, left: rect.left + rect.width / 2 - cardRect.width / 2, top: rect.bottom + gap },
    { side: "top", room: rect.top, left: rect.left + rect.width / 2 - cardRect.width / 2, top: rect.top - cardRect.height - gap },
  ].sort((a, b) => b.room - a.room);
  const placement = choices.find((choice) => choice.room >= (choice.side === "left" || choice.side === "right" ? cardRect.width + gap : cardRect.height + gap)) || choices[0];
  const cardLeft = Math.max(12, Math.min(placement.left, viewportWidth - cardRect.width - 12));
  const cardTop = Math.max(12, Math.min(placement.top, viewportHeight - cardRect.height - 12));
  card.dataset.side = placement.side;
  Object.assign(card.style, { left: `${cardLeft}px`, top: `${cardTop}px` });
}

function repositionGameTutorial() {
  if (!state.tutorial || firstRunLayout()) return;
  const target = resolveGameTutorialTarget(tutorialSteps()[state.tutorial.index]);
  positionGameTutorial(target);
}

