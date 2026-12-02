/* startup-backdrop.js: the start screen's picture (UI-SCREENS-1202; replaces the halftone film and the sliding photos).
   One still arena photo, the same pictures the game puts behind its glass (arena.js), held still, softened and darkened so
   the panels read on it. Choosing a team in New Save shows that team's arena; until one is chosen (Random team) it is the
   arena of a team picked at random for this visit. Nothing moves and nothing downloads but one small photo. */
(() => {
  const html = document.documentElement;
  let selected = "random";
  let visit = "";   // the arena shown for "Random team"

  function randomTeam() {
    if (!visit) {
      const pool = (typeof state !== "undefined" && state.teams?.length ? state.teams.map((team) => team.abbrev) : Object.keys(typeof TEAM_BRAND_COLORS !== "undefined" ? TEAM_BRAND_COLORS : {})).filter(Boolean);
      visit = pool.length ? pool[Math.floor(Math.random() * pool.length)] : "";
    }
    return visit;
  }

  function onScreen() {
    const screen = document.getElementById("startupScreen");
    return Boolean(screen && !screen.hidden);
  }

  function sync() {
    if (!window.ArenaBackdrop) return;
    if (!onScreen()) {
      delete html.dataset.startupArena;
      return;
    }
    const team = selected === "random" ? randomTeam() : selected;
    if (!team) return;
    html.dataset.startupArena = "1";
    window.ArenaBackdrop.show(team, "");
  }

  function selectTeam(value) {
    selected = value || "random";
    sync();
  }

  window.StartupBackdrop = Object.freeze({sync, selectTeam});
  window.addEventListener("arena-phases-ready", sync);
})();
