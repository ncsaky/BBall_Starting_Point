/* app-onboarding.js: the three parts of getting started, each with one job (ONBOARDING-1203).
     Welcome slideshow  = you and your situation (your team, strengths and payroll, contracts). Opens on every new save.
     Preseason Outlook  = the league ahead (season-slideshow.js; the team slides it used to repeat now live in the Welcome).
     Quick tour         = how the glass display works: a short spotlight walk-through on the first visit to Home.
     Page tips          = a small note the first time a page (Trades, Minutes, ...) is opened in a save.
   What has been seen is kept per save in localStorage under "nbaGmGuide:<save path>": {due, welcome, welcomeTeam, tour, tips}.
   Loads after app-tutorial.js (which draws the tour) in index.html order. */
const GUIDE_TIPS_OFF_KEY = "nbaGmTipsOff";
// The same words everywhere: the tour is "Quick tour", the slideshow is "Welcome", the page notes are "tips".
const WELCOME_TEAM_KEYS = ["your_team", "team_profile", "contracts"];
// What the three numbers are (impact_value.py and scripts/fit_impact_value.py); keep this true if the fit changes.
const RATINGS_BLURB = [
  "Overall is the game’s estimate of how much a player helps his team win while he is on the court. Offense and Defense are the same for each end.",
  "It starts from his skills, body, shooting and how big a role he takes on. Those are weighed to match a blend of analysts’ player rankings (60%) and advanced impact stats (40%).",
  "So it is not a box-score total or a pure impact stat. Salary, contract, future potential and injury risk are not part of it.",
  "Each dot is one player on an NBA roster. The shaded bands are a rough guide.",
].join("\n\n");

// The tour walks the glass display. It teaches the controls, never a game rule (rules come with the page tips).
const TOUR_STEPS = [
  // Home is the whole game (user, 2026-12-08): the tour points at its screens and the tools, not at pages.
  {title: "Home", target: [".pages-full-holder.is-strip", ".pages-sheet"], body: "Home is one page that scrolls sideways: Today, your Roster, the League and the Office. Scroll, or press [ and ] to move along it."},
  {title: "Tools", target: [".pages-tools", ".pages-sidebar"], body: "Things you can do from any screen: find a player, build a trade, set your trade block."},
  {title: "To do", target: [".pages-progress", ".progress-rail"], body: "Your jobs. Red rows must be done before you can sim. Click a row to open it."},
  {title: "The year", target: [".pages-year", ".pages-sheet"], body: "Where you are in the season. It fills in as you sim."},
  {title: "The sim button", target: [".pages-dock", ".card-board-phase-actions"], body: "Bottom right. It moves time forward. If a job blocks it, it names the job and opens it."},
  {title: "Names and pop-ups", target: [".pages-finder", ".pages-sidebar"], body: "Click any player or team name to open it; Back returns. Pop-ups close with Esc. A small i explains a section."},
  {title: "Help", target: [".pages-settings", ".pages-sidebar"], body: "Press ? for shortcuts. Settings can replay this tour, the Welcome and the page tips."},
];

// Page tips: one short, true line each (they name the page themselves), shown once per save the first time the page is opened.
const PAGE_TIPS = {
  trades: "Trade Finder suggests deals but never makes one. Nothing happens until you submit or accept.",
  minutes: "Drag a slider to set a player's minutes. The coach follows your targets but varies them game to game.",
  "free-agency": "Open a player to make an offer. His ask moves each day and other teams bid against you.",
  contracts: "Click a player marked extension eligible to start a talk.",
  "draft-room": "Sim To My Pick jumps to your turn. Then choose a prospect.",
};

// ---- Seen state, per save.
const guideKey = (save = state.currentSave) => `nbaGmGuide:${save}`;
function guideRead(save = state.currentSave) {
  try {
    const value = JSON.parse(localStorage.getItem(guideKey(save)) || "{}");
    return value && typeof value === "object" ? value : {};
  } catch { return {}; }
}
function guideWrite(patch, save = state.currentSave) {
  if (!save) return;
  try { localStorage.setItem(guideKey(save), JSON.stringify({...guideRead(save), ...patch})); } catch {}
}
// A save made just now: its Welcome is still to come (older saves never get one by themselves).
function guideMarkNewSave(save) { guideWrite({due: true}, save); }
function welcomeDue() {
  if (!state.currentSave) return false;
  const guide = guideRead();
  return Boolean(guide.due && !guide.welcome);
}
function tipsOn() { try { return localStorage.getItem(GUIDE_TIPS_OFF_KEY) !== "1"; } catch { return true; } }
function setTipsOn(on) {
  try { if (on) localStorage.removeItem(GUIDE_TIPS_OFF_KEY); else localStorage.setItem(GUIDE_TIPS_OFF_KEY, "1"); } catch {}
  if (!on) hidePageTip();
}
function resetPageTips() {
  guideWrite({tips: {}});
  try { localStorage.removeItem(GUIDE_TIPS_OFF_KEY); } catch {}
}

// ---- The Welcome slideshow: your team and your situation.
// The starting five and the rotation from today's roster, as the slide the outlook's Your team renderer draws.
function welcomeTeamSlide() {
  const team = userTeam();
  const dash = state.data.statusDashboard || state.data.dashboard || {};
  const healthy = (row) => Number(playerOverallToday(row)?.healthy ?? NaN);
  const minutes = (row) => Number(row.minutes_projection ?? row.coach_minutes_projection ?? 0) || 0;
  const rows = rosterRows(dash);
  const starters = rows.filter((row) => Number(row.starting_slot) > 0).sort((a, b) => Number(a.starting_slot) - Number(b.starting_slot));
  if (starters.length < 5) return null;
  const rotation = [...rows].sort((a, b) => minutes(b) - minutes(a));
  const hurt = (row) => (typeof isPlayerInjured === "function" && isPlayerInjured(row.health) ? {label: row.health?.label || "Injured", games: Number(row.health?.expected_games_missed || row.health?.games_out || 0)} : null);
  const asRow = (row) => ({id: row.id, name: row.name, position: row.position, headshot_url: row.headshot_url, age: row.age, overall: Number.isFinite(healthy(row)) ? healthy(row) : null,
    minutes: Math.round(minutes(row)), off_role: row.primary_off_role, def_role: row.primary_def_role, injury: hurt(row)});
  return {key: "your_team", title: String(dashboardTeamName(team) || team), logo: team, rotation: rotation.map(asRow), starters: starters.map((row) => row.id)};
}

// The stored outlook predates today's scouting read; add the current board only for the current season.
async function addProspectWatchScouting(slides, season) {
  const slide = (slides || []).find((row) => row.key === "prospects");
  if (!slide || season !== state.home?.save?.season) return slides;
  try {
    const board = await action("draft_board", {...savePayload(), team: userTeam()});
    const byId = new Map((board.entries || []).map((entry) => [String(entry.prospect?.id || entry.prospect_id || ""), entry]));
    return slides.map((row) => row !== slide ? row : {...row, prospects: (row.prospects || []).map((p) => {
      const entry = byId.get(String(p.id));
      const scout = entry?.scout_display || {};
      return {...p, height: entry?.prospect ? heightFromRow(entry.prospect) : "", scout_now: scout.now,
        scout_ceiling: scout.ceiling, scout_floor: scout.floor, scout_peak: scout.potential};
    })});
  } catch { return slides; }
}

// Every rostered player's overall, offense and defense (the same numbers every screen shows), so a new GM can see what
// a rating means before meeting their own. `mine` are your starters, put on the chart by the next press.
async function ratingsSpreadSlide(board) {
  try {
    const response = await action("player_finder", savePayload());
    const players = (response.rows || []).filter((row) => row.team_id).map((row) => ({id: row.id, name: row.name,
      headshot_url: row.headshot_url, salary: row.salary_by_year?.[state.home?.save?.season], overall: row.ratings?.overall, offense: row.ratings?.offense, defense: row.ratings?.defense}));
    if (!players.length) return null;
    return {key: "ratings_spread", title: "Player ratings", note: RATINGS_BLURB,
      players, mine: (board?.starters || []).slice(0, 5),
      // The next five seasons (the chart's last step); the slideshow asks when the slide is up.
      loadOutlook: () => action("league_outlook", savePayload())};
  } catch { return null; }
}

async function welcomeSlideshowData() {
  const save = state.home?.save || {};
  const team = userTeam();
  const name = String(dashboardTeamName(team) || team);
  const slides = [{key: "title", title: "Welcome", heading: "Welcome", season_label: `${save.season || ""} season`, logo: team || "", team_name: name !== team ? name : ""}];
  let team_slides = false, outlook_included = false;
  if (String(save.phase || "") === "fantasy_draft") {
    // A fantasy league redrafts everyone: today's roster and its projection would not be yours.
    slides.push({key: "text", title: name, logo: team, text: "You build this roster in the fantasy draft."});
  } else {
    const live = welcomeTeamSlide();
    let outlook = [];
    try {
      const response = await action("season_slideshow", {...savePayload(), kind: "outlook", season: save.season});
      if (state.home?.save) state.home.save.season_slideshow = {pending: response.pending, available: response.available};
      outlook = await addProspectWatchScouting(response.slideshow?.slides || [], save.season);
    } catch {}
    const picked = outlook.filter((slide) => WELCOME_TEAM_KEYS.includes(slide.key) && !slide.unavailable);
    const board = live || picked.find((slide) => slide.key === "your_team");
    const spread = await ratingsSpreadSlide(board);
    if (spread) slides.push(spread);
    if (board) slides.push(board);
    slides.push(...picked.filter((slide) => slide.key !== "your_team"));
    slides.push(...outlook.filter((slide) => !WELCOME_TEAM_KEYS.includes(slide.key) && slide.key !== "title"));
    outlook_included = outlook.length > 0;
    team_slides = slides.length > 1;
  }
  return {kind: "welcome", label: "Welcome", season: save.season, period: save.season, user_team_id: team, slides, team_slides, outlook_included};
}

// auto: opened by itself on a new save (waits for any open window, and is remembered the moment it is on screen).
async function openWelcome({auto = false} = {}) {
  if (!state.currentSave || !globalThis.SeasonSlideshow || globalThis.SeasonSlideshow.isOpen() || state.slideshowOpening) return false;
  state.slideshowOpening = true;
  const savePath = state.currentSave;
  try {
    const data = await welcomeSlideshowData();
    if (state.currentSave !== savePath || state.tutorial || globalThis.SeasonSlideshow.isOpen()) return false;
    if (state.modal) {
      if (auto) return false;
      closeAllModals();
    }
    const shown = globalThis.SeasonSlideshow.present(data, {lock: auto});
    if (shown && auto) {
      guideWrite({welcome: true, due: false, ...(data.team_slides ? {welcomeTeam: true} : {})});
      const pending = state.home?.save?.season_slideshow?.pending;
      if (data.outlook_included && pending?.kind === "outlook" && pending.season === data.season) {
        const seen = await action("season_slideshow_seen", {...savePayload(), kind: "outlook", season: data.season});
        if (state.home?.save) state.home.save.season_slideshow = {pending: seen.pending, available: seen.available};
      }
    }
    return shown;
  } finally {
    state.slideshowOpening = false;
  }
}

// The outlook leaves out the slides the Welcome already showed, once this save has had that Welcome.
function outlookSlidesFor(slides) { return slides || []; }

// ---- Starting: the Welcome first, the outlook after it, then the tour.
let onboardingTimer = null;
function onboardingBlocked() {
  // The Quick tour captures clicks outside its card. Keep it behind the queue until
  // the lottery closes, including the result screen after the save clears its flag.
  return Boolean(state.tutorial || state.slideshowOpening || state.hydrating || state.simulationRunning || state.modal
    || state.home?.save?.lottery_event || globalThis.LotteryEvent?.isOpen?.()
    || state.multiplayer?.session || globalThis.SeasonSlideshow?.isOpen()
    || state.view !== "dashboard" || !state.currentSave || state.home?.save?.postseason_exit_required);
}
function queueOnboarding() {
  clearTimeout(onboardingTimer);
  if (onboardingBlocked()) return;
  onboardingTimer = window.setTimeout(() => {
    if (onboardingBlocked() || !document.querySelector(".pages-nav, [data-card-board-tools]")) return;
    if (welcomeDue()) { openWelcomeLocked(); return; }
    if (state.home?.save?.season_slideshow?.pending && String(state.home?.save?.phase || "") !== "fantasy_draft") return maybeOpenSeasonSlideshow();
    if (!guideRead().tour) startGameTutorial();
  }, 450);
}

// A new save's Welcome comes first: the sidebar is off from now (building the slides takes a moment) until it closes.
function openWelcomeLocked() {
  document.body.classList.add("welcome-locked");
  const release = () => { if (!globalThis.SeasonSlideshow?.isOpen()) document.body.classList.remove("welcome-locked"); };
  openWelcome({auto: true}).then(release, release);
}

// ---- Page tips.
let tipPage = "";
function hidePageTip() {
  document.getElementById("pageTip")?.remove();
  tipPage = "";
}
function maybeShowPageTip(pageId) {
  hidePageTip();
  const tip = PAGE_TIPS[pageId];
  if (!tip || !tipsOn() || !state.currentSave || onboardingBlocked() || welcomeDue()) return;
  const guide = guideRead();
  if (guide.tips?.[pageId]) return;
  guideWrite({tips: {...(guide.tips || {}), [pageId]: 1}});
  const root = document.createElement("aside");
  root.id = "pageTip";
  root.className = "page-tip";
  root.setAttribute("role", "note");
  root.innerHTML = `<p>${escapeHtml(tip)}</p>
    <button type="button" class="page-tip-ok" data-page-tip="ok">Got it</button>
    <button type="button" class="page-tip-off" data-page-tip="off">Turn off tips</button>`;
  document.body.append(root);
  tipPage = pageId;
}
document.addEventListener("click", (event) => {
  const button = event.target.closest?.("[data-page-tip]");
  if (!button) return;
  if (button.dataset.pageTip === "off") { setTipsOn(false); showToast("Page tips are off. Settings turns them back on."); }
  hidePageTip();
});
document.addEventListener("gm:pagechange", (event) => {
  const page = event.detail?.page;
  if (page === tipPage) return;
  window.setTimeout(() => maybeShowPageTip(page), 350);
});
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && tipPage && !state.modal) hidePageTip(); });
