/* Players as people, slice 3: talking to one of your players who has spoken up (slice 5: or who is at odds with a
   teammate; the teammate's face sits at the right of the header and "Trade ..." buttons open the trade room).

   He says what is wrong in one line; you answer with a stance or a promise (player_talks.py on the server). Opened
   from his page ("Talk to him") and from the Locker room row of the to-do list (the first player still waiting for
   an answer). Promises made here carry the same mark beside his name as contract talks' promises. */
(() => {
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]));
  let current = null;

  function markup(room) {
    if (!room || room.status === "quiet") return `<div class="pt-room"><p class="pt-quiet">He has nothing to talk about.</p></div>`;
    const mood = room.mood || {};
    const word = [mood.word, mood.reason].filter(Boolean).join(" · ");
    const face = room.headshot_url ? `<img class="pt-face" src="${esc(room.headshot_url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : "";
    const mate = room.teammate ? `<span class="pt-mate">${room.teammate.headshot_url ? `<img class="pt-face is-small" src="${esc(room.teammate.headshot_url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ""}<small>${esc(room.teammate.name)}</small></span>` : "";
    const thread = (room.thread || []).map((entry) => `<div class="pt-msg is-${entry.who === "you" ? "you" : "him"}"><p>${esc(entry.text)}</p></div>`).join("");
    const fair = (room.fair?.text ? `<p class="pt-fair">${esc(room.fair.text)}</p>` : "")
      + (room.note ? `<p class="pt-fair pt-note">${esc(room.note)}</p>` : "");   // refusing to play, suspended
    const promises = (room.promises || []).length ? `<ul class="pt-promises">${room.promises.map((text) => `<li>${esc(text)}</li>`).join("")}</ul>` : "";
    const answerButton = (option) => {
      // The slider is only the number promised: it does not set his minutes. He judges the promise by what he really
      // plays, and his minutes are set on Home > Players (user, 2026-12-07: say what it does).
      const slider = option.minutes ? `<div class="pt-minutes"><label for="pt-minutes">Minutes to promise <output data-pt-minutes-out>${esc(option.minutes.value)}</output></label><input id="pt-minutes" type="range" data-pt-minutes min="${esc(option.minutes.min)}" max="${esc(option.minutes.max)}" step="${esc(option.minutes.step)}" value="${esc(option.minutes.value)}"><small>${option.minutes.played === false ? "The coach has him down for" : "He plays"} ${esc(Math.round(option.minutes.playing))} now. He'll judge you on what he plays; set his minutes on Home › Players.</small></div>` : "";
      const off = option.disabled ? ` disabled title="${esc(option.disabled)}"` : "";
      const label = option.minutes ? `Promise him <span data-pt-minutes-label>${esc(option.minutes.value)}</span> minutes` : esc(option.label);
      // PASS7: what an answer means sits in the tooltip, not on the button (less text); quiet answers sit in a row below
      const tip = option.hint && !off ? ` title="${esc(option.hint)}"` : "";
      return `${slider}<button type="button" class="ui-command pt-answer${option.kind === "promise" ? " is-promise" : ""}${option.secondary ? " is-quiet" : ""}" data-pt-answer="${esc(option.key)}"${off}${tip}>${label}</button>`;
    };
    const mainOptions = (room.options || []).filter((option) => !option.secondary);
    const quietOptions = (room.options || []).filter((option) => option.secondary);
    const answers = mainOptions.map(answerButton).join("");
    const quiet = quietOptions.map(answerButton).join("");
    // Slice 5: a tension or feud with a teammate. Trading either one ends it (the trade room, that player picked).
    const trades = (room.trade_targets || []).map((t) => `<button type="button" class="ui-command pt-trade" data-pt-trade="${esc(t.id)}">${esc(t.label)}</button>`).join("");
    let foot = "";
    if (room.status === "content") foot = `<p class="pt-quiet">${(room.promises || []).length ? "He'll wait and see." : "He's fine for now."}</p>`;
    else if (room.answered) foot = `<p class="pt-quiet">${(room.promises || []).length ? "He'll wait and see." : "He's heard you."}</p>`;
    // What the reply did (UI notes Dec 9, night): each morale number that moved, before and after, shown right after
    // answering. The server reports it with the answer (player_talks.answer_effect).
    const effect = effectMarkup(room.effect);
    return `<div class="pt-room" data-pt-player="${esc(room.player_id)}">
      <header class="pt-head">${face}<div><b>${esc(room.name)}</b><span class="pt-mood is-${esc(room.stage || "content")}">${esc(word)}</span></div>${mate}</header>
      <div class="pt-thread">${thread}</div>${fair}${promises}
      ${answers ? `<div class="pt-answers">${answers}</div>` : ""}${quiet ? `<div class="pt-answers is-quiet">${quiet}</div>` : ""}${trades ? `<div class="pt-trades">${trades}</div>` : ""}${foot}${effect}
    </div>`;
  }

  function effectMarkup(effect) {
    if (!effect) return "";
    const change = (item) => {
      const delta = Number(item.after) - Number(item.before);
      const sign = delta > 0 ? "+" : "−";
      return `<li><span>${esc(item.label)}</span><b>${esc(Math.round(item.before))} → ${esc(Math.round(item.after))}</b><em class="${delta > 0 ? "is-up" : "is-down"}">${sign}${esc(Math.abs(delta).toFixed(1))}</em></li>`;
    };
    const rows = [
      ...(effect.mood ? [`<div class="pt-effect-who"><b>Mood</b><ul><li><span>${esc(effect.mood[0])} → ${esc(effect.mood[1])}</span></li></ul></div>`] : []),
      ...(effect.players || []).map((row) => `<div class="pt-effect-who"><b>${esc(row.name)}</b><ul>${row.changes.map(change).join("")}</ul></div>`),
      ...(effect.teams || []).map((row) => `<div class="pt-effect-who"><b>${esc(row.abbrev)}</b><ul>${row.changes.map(change).join("")}</ul></div>`),
    ];
    return `<section class="pt-effect"><h4>What your answer did</h4>${rows.length ? rows.join("") : `<p>No one's morale moved.</p>`}</section>`;
  }

  function show(room) {
    current = room;
    if (typeof state === "undefined" || typeof renderModal !== "function") return;
    state.modal = {kind: "playerTalk", title: "Locker room", subtitle: "", body: markup(room)};
    renderModal();
  }

  async function open(playerId) {
    if (!playerId || typeof action !== "function") return;
    try {
      show(await action("player_talk", {...savePayload(), player_id: playerId}));
    } catch (error) {
      if (typeof showToast === "function") showToast(error.message || String(error), true);
    }
  }

  // The first of your players still waiting for an answer (the to-do list's Locker room row).
  function openNext() {
    const dash = (typeof state !== "undefined" && (state.data?.statusDashboard || state.data?.dashboard)) || {};
    // Only someone still on your roster (a list read before a trade can still name a player who has left).
    const roster = new Set((dash.rotation || []).map((row) => String(row.id)));
    const next = (dash.locker_room_waiting || []).find((id) => !roster.size || roster.has(String(id)))
      || (dash.rotation || []).find((row) => row.mood && row.mood.stage !== "content")?.id;
    if (next) open(next);
  }

  async function refreshAfter() {
    try {
      globalThis.ContractTalks?.loadPromises?.();
      if (typeof loadDashboardSnapshot === "function" && typeof userTeam === "function") await loadDashboardSnapshot(userTeam());
      if (typeof render === "function") render();
    } catch { /* the marks catch up on the next refresh */ }
  }

  async function send(key) {
    if (!current || typeof action !== "function") return;
    const minutesInput = document.querySelector("[data-pt-minutes]");
    const payload = {...savePayload(), player_id: current.player_id, answer: key};
    if (key.endsWith("minutes") && minutesInput) payload.minutes = Number(minutesInput.value);
    try {
      const room = await action("player_talk_answer", payload);
      if (key === "open_talks" && typeof dashboardPlayerCard === "function") {
        state.modal = null;
        renderModal();
        dashboardPlayerCard(current.player_id);
      } else show(room);
      refreshAfter();
    } catch (error) {
      if (typeof showToast === "function") showToast(error.message || String(error), true);
    }
  }

  document.addEventListener("click", (event) => {
    const answer = event.target.closest?.("[data-pt-answer]");
    if (answer && !answer.disabled) { send(answer.dataset.ptAnswer); return; }
    const trade = event.target.closest?.("[data-pt-trade]");
    if (trade && typeof openTradeRoomModal === "function") { openTradeRoomModal("builder", {targetPlayerId: trade.dataset.ptTrade}); return; }
    const opener = event.target.closest?.("[data-pt-open]");
    if (opener) { event.preventDefault(); open(opener.dataset.ptOpen); }
  });
  document.addEventListener("input", (event) => {
    if (!event.target.matches?.("[data-pt-minutes]")) return;
    for (const out of document.querySelectorAll("[data-pt-minutes-out], [data-pt-minutes-label]")) out.textContent = event.target.value;
  });

  globalThis.PlayerTalk = Object.freeze({open, openNext, markup});
})();
