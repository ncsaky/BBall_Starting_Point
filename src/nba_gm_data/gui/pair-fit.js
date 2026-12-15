/* pair-fit.js: how two teammates fit, drawn small (user, 2026-12-13). The reusable pieces: reason chips (offense and
   defense, from the game's scouting projection), the quiet "what happened in played games" line, the friend heart (off
   the court, never mixed with on-court fit), the Auto / Together / Stagger control, and the two server calls.
   home-depth.js uses them in the depth chart; the trade builder and free agency can use the same pieces later.
   Every piece takes the plain objects the `team_fit` action returns for one teammate and gives back markup. */
(() => {
  "use strict";

  const esc = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const MODES = [["auto", "Auto"], ["together", "Together"], ["stagger", "Stagger"]];
  const TONES = ["plus", "minus", "mixed"];

  // One reason as a button-looking chip: the short text, a tiny Off/Def tag, the sentence behind it on hover and on tap.
  function chip(reason, side, ownerId) {
    const tone = TONES.includes(reason?.tone) ? reason.tone : "mixed";
    const why = String(reason?.why || "");
    return `<button type="button" class="pf-chip is-${tone}" data-pf-chip="${esc(ownerId)}" data-pf-why="${esc(why)}" title="${esc(`Scouting read: ${why || reason?.text || ""}`)}" aria-label="${esc(`${side === "offense" ? "Offense" : "Defense"}: ${reason?.text || ""}. ${why}`)}"><i>${side === "offense" ? "Off" : "Def"}</i><span>${esc(reason?.text || "")}</span></button>`;
  }
  const chips = (mate) => [...(mate?.offense || []).map((r) => chip(r, "offense", mate.player_id)), ...(mate?.defense || []).map((r) => chip(r, "defense", mate.player_id))].join("");

  // "Shared 21 min a game": the last ten games both played (measured on-floor time). The score with both on is a small,
  // swingy sample, so it stays in the tooltip.
  function observedText(observed) {
    if (!observed || !(Number(observed.games) > 0)) return "";
    const perGame = Number(observed.per_game ?? (Number(observed.minutes) / Number(observed.games)));
    return Number.isFinite(perGame) && perGame >= 0.5 ? `Shared ${Math.round(perGame)} min a game` : "Rarely on together";
  }
  function observedTitle(observed) {
    if (!observed || !(Number(observed.games) > 0)) return "";
    const recent = Number(observed.recent_games) || 0;
    const diff = Math.round(Number(observed.plus_minus));
    const score = Number(observed.minutes) >= 1 && Number.isFinite(diff)
      ? ` Score with both on this season: ${diff > 0 ? "+" : diff < 0 ? "−" : ""}${Math.abs(diff)} in ${Math.round(Number(observed.minutes))} minutes.` : "";
    return `From the last ${recent || observed.games} games both played.${score}`;
  }
  const observedLine = (observed) => {
    const text = observedText(observed);
    return text ? `<span class="pf-observed" title="${esc(observedTitle(observed))}">${esc(text)}</span>` : "";
  };

  // Friendship is not on-court fit: a heart apart from the chips.
  function friendMark(friend) {
    if (!friend) return "";
    const text = friend.close ? "Close friends off the court" : "Friends off the court";
    return `<span class="pf-friend${friend.close ? " is-close" : ""}" role="img" tabindex="0" title="${esc(text)}" aria-label="${esc(text)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-8-4.9-8-10.6A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 8 2.6c0 5.7-8 10.6-8 10.6z"/></svg></span>`;
  }

  // Auto / Together / Stagger. Disabled with its reason as the title when the pair cannot be set.
  function modeControl(mate, ownerId, editable, note = "") {
    const mode = MODES.some(([id]) => id === mate?.mode) ? mate.mode : "auto";
    const canSet = Boolean(editable) && mate?.can_pair !== false;
    const reason = !editable ? "Only your own team's rotation can be set" : mate?.can_pair === false ? "Out of the rotation" : note;
    return `<span class="pf-modes" role="radiogroup" aria-label="${esc(`Rotation with ${mate?.name || "teammate"}`)}"${reason ? ` title="${esc(reason)}"` : ""}>${MODES.map(([id, label]) =>
      `<button type="button" role="radio" class="pf-mode${mode === id ? " is-on" : ""}" aria-checked="${mode === id}" data-pf-mode="${id}" data-pf-owner="${esc(ownerId)}" data-pf-partner="${esc(mate?.player_id)}"${canSet ? "" : " disabled"}${reason ? ` title="${esc(reason)}"` : ""}>${label}</button>`).join("")}</span>`;
  }

  // A teammate with nothing to say (no reasons, Auto, no friend) shows only the quiet control, on hover or focus; his
  // shared minutes go in its tooltip, so a chart of ordinary pairs stays calm once games have been played.
  const isQuiet = (mate) => !(mate?.offense?.length || mate?.defense?.length || mate?.friend || (mate?.mode && mate.mode !== "auto"));

  // A Together / Stagger choice rests while either player is out (the coach plays the night without it) and comes
  // back with him; the game sends `hold` (who is out) so the chart says so.
  const holdNote = (mate) => mate?.hold && mate.mode && mate.mode !== "auto"
    ? `<small class="pf-hold" title="${esc(/ and /.test(mate.hold) ? `The coach sets this aside while ${mate.hold} are out and goes back to it when both are back` : `The coach sets this aside while ${mate.hold} is out and goes back to it on his return`)}">On hold: ${esc(mate.hold)} out</small>` : "";

  function lineMarkup(mate, ownerId, editable) {
    if (!mate) return "";
    const quiet = isQuiet(mate);
    const observed = observedLine(mate.observed), heart = friendMark(mate.friend), reasons = chips(mate);
    return `<span class="pf-line${quiet ? " is-quiet" : ""}" data-pf-line="${esc(mate.player_id)}">`
      + (reasons || heart ? `<span class="pf-chips">${reasons}${heart}</span>` : "")
      + (observed && !quiet ? `<span class="pf-row">${observed}</span>` : "")
      + `<span class="pf-row pf-row-mode">${modeControl(mate, ownerId, editable, quiet ? [observedText(mate.observed), observedTitle(mate.observed)].filter(Boolean).join(". ") : "")}${holdNote(mate)}</span>`
      + `<span class="pf-why" role="status" hidden></span></span>`;
  }

  const barMarkup = (name, loading) => `<span class="pf-bar-text">Fit with <b>${esc(name)}</b>${loading ? ' <small class="pf-loading">Loading\u2026</small>' : ""}</span><button type="button" class="pf-clear" data-pf-clear>Clear</button>`;

  // ---- The server calls. A look-up never goes out while a sim runs (one process serves both).
  // app.js keeps its state in a top-level const: a shared global name, not a property of globalThis.
  const busy = () => Boolean((typeof state !== "undefined" ? state : globalThis.state)?.simulationRunning);
  const call = (name, payload) => globalThis.action(name, {...globalThis.savePayload(), ...payload});
  async function load(playerId, options = {}) {
    if (busy()) return null;
    return call("team_fit", {player_id: playerId, ...(options.team ? {team: options.team} : {})});
  }
  // The same fit read for a move (trade builder, free agency): who leaves and who joins the user's team.
  async function moveFit(payload = {}) {
    if (busy()) return null;
    return call("move_fit", {without: [], adding: [], ...payload});
  }
  // A teammate's chips and friend heart on their own, tappable for the sentence behind each (no rotation control).
  function mateLine(mate) {
    if (!mate) return "";
    const reasons = chips(mate), heart = friendMark(mate.friend);
    if (!reasons && !heart) return "";
    return `<span class="pf-line" data-pf-line="${esc(mate.player_id)}"><span class="pf-chips">${reasons}${heart}</span><span class="pf-why" role="status" hidden></span></span>`;
  }
  async function setMode(playerId, partnerId, mode) {
    if (busy()) throw new Error("Wait for the simulation to finish.");
    return call("set_pair_preference", {player_id: playerId, partner_id: partnerId, mode});
  }

  // Tapping a chip shows its sentence under the chips (hover and long-press show it as a tooltip already).
  function showWhy(button) {
    const line = button.closest(".pf-line");
    const box = line?.querySelector(".pf-why");
    if (!box) return;
    const why = button.dataset.pfWhy || "";
    const same = !box.hidden && box.dataset.for === button.dataset.pfChip + "|" + why;
    line.querySelectorAll(".pf-chip[aria-expanded]").forEach((node) => node.removeAttribute("aria-expanded"));
    if (same || !why) { box.hidden = true; return; }
    box.textContent = why;
    box.dataset.for = button.dataset.pfChip + "|" + why;
    box.hidden = false;
    button.setAttribute("aria-expanded", "true");
  }
  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      const button = event.target.closest?.("[data-pf-chip]");
      if (button) showWhy(button);
    });
  }

  globalThis.PairFit = Object.freeze({MODES, chip, chips, observedText, observedTitle, observedLine, friendMark, modeControl, isQuiet, holdNote, lineMarkup, barMarkup, load, moveFit, mateLine, setMode, showWhy});
})();
