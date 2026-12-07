/* startup-backdrop.js: the start screen's picture (UI-SCREENS-1202; replaces the halftone film and the sliding photos).
   One still arena photo, the same pictures the game puts behind its glass (arena.js), held still, softened and darkened so
   the panels read on it. Choosing a team in New Save shows that team's arena. With no team chosen an empty arena in one neutral
   tone shows (assets/arenas/start.jpg: no team's colours, banners or signs), so nothing hints at which team the dice will give. Nothing moves and nothing downloads but one small photo. */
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
    html.dataset.startupArena = "1";
    window.ArenaBackdrop.show(selected === "random" ? "start" : selected, "");
  }

  function selectTeam(value) {
    selected = value || "random";
    sync();
  }

  window.StartupBackdrop = Object.freeze({sync, selectTeam});
  window.addEventListener("arena-phases-ready", sync);
})();
