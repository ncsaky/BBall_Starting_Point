/* startup-backdrop.js: the start screen's picture (UI-SCREENS-1202; replaces the halftone film and the sliding photos).
   One still arena photo, the same pictures the game puts behind its glass (arena.js), held still, softened and darkened so
   the panels read on it. Choosing a team in New Save shows that team's arena; with Random team chosen no arena shows (a neutral dark
   background), so nothing hints at which team the dice will give. Nothing moves and nothing downloads but one small photo. */
(() => {
  const html = document.documentElement;
  let selected = "random";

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
    if (selected === "random") {
      // No team chosen: no arena, so no team's banners or colours show; the plain dark start-screen background does.
      delete html.dataset.startupArena;
      window.ArenaBackdrop.hide();
      return;
    }
    html.dataset.startupArena = "1";
    window.ArenaBackdrop.show(selected, "");
  }

  function selectTeam(value) {
    selected = value || "random";
    sync();
  }

  window.StartupBackdrop = Object.freeze({sync, selectTeam});
  window.addEventListener("arena-phases-ready", sync);
})();
