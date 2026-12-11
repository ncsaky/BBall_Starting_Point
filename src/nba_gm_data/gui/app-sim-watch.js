/* app-sim-watch.js: what a running sim tells you (a trade offer arriving, a chosen player hurt) and the settings for
   it: the recap, and whose injury stops the sim. The game decides both (sim_watch.py); the offer notices ride on the
   sim's own progress updates, so nothing here asks the game for anything while days are being played. */

const SIM_NOTICE_LIMIT = 3;
const simNotices = {offers: [], injuries: [], save: "", lookAfter: false, lookId: ""};

// Notices close on their own (UI notes Dec 11: "Stop making these need to be X'd out. Let them just show up temporarily
// and close on their own"). Each counts its time on screen: not while a pop-up or the recap hides it, and not while the
// mouse rests on one (one already fading comes back). Then it fades out; the inbox keeps every offer. The one you asked
// to look at stays until the sim stops and opens it.
const SIM_NOTICE_LIFE = 9000;
const SIM_NOTICE_FADE = 700;
const simNoticeAges = new WeakMap();
const simNoticeKeys = new WeakMap();
const simNoticeDrawn = new WeakSet();
const simNoticeClock = {timer: 0, last: 0, held: false, next: 1};

function simNoticeKey(notice) {
  if (!simNoticeKeys.has(notice)) simNoticeKeys.set(notice, simNoticeClock.next++);
  return simNoticeKeys.get(notice);
}

// The classes a notice is drawn with: "is-new" slides it in once (redrawing the list for another notice doesn't replay
// it), "is-leaving" fades it out.
function simNoticeClasses(notice) {
  const fresh = !simNoticeDrawn.has(notice);
  simNoticeDrawn.add(notice);
  return `${fresh ? " is-new" : ""}${(simNoticeAges.get(notice) || 0) >= SIM_NOTICE_LIFE ? " is-leaving" : ""}`;
}

const simShownNotices = () => [...simNotices.injuries, ...simNotices.offers.slice(0, SIM_NOTICE_LIMIT)];
const simNoticeStays = (notice) => simNotices.lookAfter && String(notice.id ?? "") === String(simNotices.lookId);

function startSimNoticeClock() {
  if (simNoticeClock.timer || typeof setInterval !== "function") return;
  simNoticeClock.last = Date.now();
  simNoticeClock.timer = setInterval(ageSimNotices, 200);
}

function ageSimNotices() {
  const now = Date.now(), step = Math.min(1000, now - simNoticeClock.last);
  simNoticeClock.last = now;
  const shown = simShownNotices();
  if (!shown.length) { clearInterval(simNoticeClock.timer); simNoticeClock.timer = 0; return; }
  const root = document.getElementById("simNotices");
  if (!root || root.hidden || !root.getClientRects?.().length || simNoticeClock.held) return;
  const gone = [];
  for (const notice of shown) {
    if (simNoticeStays(notice)) continue;
    const age = (simNoticeAges.get(notice) || 0) + step;
    simNoticeAges.set(notice, age);
    if (age >= SIM_NOTICE_LIFE + SIM_NOTICE_FADE) gone.push(notice);
    else if (age >= SIM_NOTICE_LIFE) root.querySelector(`[data-sim-notice-key="${simNoticeKey(notice)}"]`)?.classList.add("is-leaving");
  }
  if (!gone.length) return;
  simNotices.offers = simNotices.offers.filter((notice) => !gone.includes(notice));
  simNotices.injuries = simNotices.injuries.filter((notice) => !gone.includes(notice));
  renderSimNotices();
}

// The mouse on a notice holds them all; one already fading comes back for a moment.
function holdSimNotices(held) {
  simNoticeClock.held = held;
  if (!held) return;
  const root = document.getElementById("simNotices");
  for (const notice of simShownNotices()) {
    if ((simNoticeAges.get(notice) || 0) < SIM_NOTICE_LIFE) continue;
    simNoticeAges.set(notice, SIM_NOTICE_LIFE - 2000);
    root?.querySelector(`[data-sim-notice-key="${simNoticeKey(notice)}"]`)?.classList.remove("is-leaving");
  }
}

function simNoticeRoot() {
  let root = document.getElementById("simNotices");
  if (root) return root;
  root = document.createElement("div");
  root.id = "simNotices";
  root.className = "sim-notices";
  root.setAttribute("aria-live", "polite");
  root.addEventListener("click", onSimNoticeClick);
  root.addEventListener("pointerenter", () => holdSimNotices(true));
  root.addEventListener("pointerleave", () => holdSimNotices(false));
  root.addEventListener("focusin", () => holdSimNotices(true));
  root.addEventListener("focusout", () => holdSimNotices(false));
  document.body.append(root);
  return root;
}

function simNoticeTeam(teamId) {
  return state.teams.find((team) => String(team.id || team.team_id || "") === String(teamId))?.abbrev || teamLabel(teamId) || "A team";
}

function simNoticeNames(names) {
  const list = (names || []).map(String);
  return list.length > 3 ? `${list.slice(0, 3).join(", ")} +${list.length - 3}` : list.join(", ") || "Nothing";
}

function simOfferNoticeMarkup(offer, index) {
  const abbrev = simNoticeTeam(offer.team_id);
  const logo = teamLogoSrc(abbrev);
  const label = !state.simulationRunning ? "View offer" : simNotices.lookAfter ? "Stopping…" : "Stop and look";
  return `<article class="sim-notice is-offer${simNoticeClasses(offer)}" data-sim-notice-key="${simNoticeKey(offer)}">
    ${logo ? `<img class="sim-notice-art is-logo" src="${escapeAttr(logo)}" alt="" />` : ""}
    <div class="sim-notice-body">${offer.talk ? `<h4>${escapeHtml(abbrev)} ${offer.talk === "buy" ? "asked about" : offer.talk === "shopping" ? "is taking offers on" : offer.talk === "callback" ? "called back about" : "would move"} ${escapeHtml(offer.player || "a player")}</h4>` : `<h4>${escapeHtml(abbrev)} sent an offer</h4>
      <dl><dt>You get</dt><dd>${escapeHtml(simNoticeNames(offer.gets))}</dd><dt>You give</dt><dd>${escapeHtml(simNoticeNames(offer.gives))}</dd></dl>`}
      <button type="button" class="sim-notice-action" data-sim-offer-look data-index="${index}"${simNotices.lookAfter && state.simulationRunning ? " disabled" : ""}>${label}</button></div>
  </article>`;
}

function simInjuryNoticeMarkup(injury, index) {
  const games = Number(injury.games);
  return `<article class="sim-notice is-injury${simNoticeClasses(injury)}" data-sim-notice-key="${simNoticeKey(injury)}">
    ${injury.headshot_url ? `<span class="sim-notice-art"><img src="${escapeAttr(injury.headshot_url)}" alt="" referrerpolicy="no-referrer" /></span>` : ""}
    <div class="sim-notice-body"><h4>${escapeHtml(injury.name)} is hurt</h4>
      <p><b>${games} ${games === 1 ? "game" : "games"} out</b>${injury.diagnosis ? ` · ${escapeHtml(injury.diagnosis.replace(/^./, (c) => c.toUpperCase()))}` : ""}</p>
      <button type="button" class="sim-notice-action" data-sim-injury-minutes>Set minutes</button></div>
  </article>`;
}

function renderSimNotices() {
  if (simNotices.save !== state.currentSave) { simNotices.offers = []; simNotices.injuries = []; }
  if (!simNotices.offers.length && !simNotices.injuries.length && !document.getElementById("simNotices")) return;
  const root = simNoticeRoot();
  const more = simNotices.offers.length - SIM_NOTICE_LIMIT;
  root.innerHTML = [
    ...simNotices.injuries.map(simInjuryNoticeMarkup),
    ...simNotices.offers.slice(0, SIM_NOTICE_LIMIT).map(simOfferNoticeMarkup),
    more > 0 ? `<p class="sim-notice-more">+${more} more in your inbox</p>` : "",
  ].join("");
  root.hidden = !root.innerHTML;
  if (!root.hidden) startSimNoticeClock();
}

function clearSimNotices() {
  simNotices.offers = [];
  simNotices.injuries = [];
  simNotices.lookAfter = false;
  renderSimNotices();
}

// New offers from a progress update. Each goes under the ones already up, so none moves while you reach for it.
function showSimOfferNotices(offers) {
  if (simNotices.save !== state.currentSave) { clearSimNotices(); simNotices.save = state.currentSave; }
  simNotices.offers = [...simNotices.offers, ...offers];
  renderSimNotices();
}

// Your offers are on screen (however you got there): their notices have done their job.
function seenSimOfferNotices() {
  if (!simNotices.offers.length) return;
  simNotices.offers = [];
  renderSimNotices();
}

function showSimInjuryNotices(injuries) {
  if (!injuries?.length) return;
  simNotices.save = state.currentSave;
  simNotices.injuries = injuries;
  renderSimNotices();
}

function simStopMessage(injuries, date) {
  const names = [...new Set((injuries || []).map((row) => row.name))];
  const who = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)} are hurt` : `${names[0]} is hurt`;
  return `Stopped ${formatDashboardShortDate(date) || "today"}: ${who}.`;
}

// Offers that lapsed or fell through before the sim ended lose their notice (the inbox no longer holds them).
function dropLapsedOfferNotices() {
  const inbox = state.data.dashboardOffers?.offers;
  if (!inbox) return;
  const waiting = new Set(inbox.flatMap((offer) => [offer.proposal?.id, offer.id, ...(offer.duplicate_offer_ids || [])]).filter(Boolean).map(String));
  simNotices.offers = simNotices.offers.filter((offer) => waiting.has(String(offer.id)));
}

// The inbox as it is now. The copy kept from before the sim is stale (offers and talks that arrived during the sim are
// not in it), so anything that sends you to the inbox reads it fresh first.
async function refreshSimInbox() {
  if (typeof action !== "function") return state.data.dashboardOffers;
  const save = state.currentSave;
  try {
    const fresh = await action("user_trade_offers", savePayload());
    if (state.currentSave !== save || !fresh) return state.data.dashboardOffers;
    state.data.offers = fresh;
    state.data.dashboardOffers = fresh;
    const count = Number(fresh.offer_count ?? (fresh.offers || []).length);
    for (const counts of [state.home?.save?.pending_counts, state.home?.pending?.pending_counts]) if (counts) counts.user_trade_offers = count;
    window.CardBoard?.updateOfferCount?.(count);
  } catch { /* keep the copy already held */ }
  return state.data.dashboardOffers;
}

function inboxHoldsNotice(inbox, notice) {
  const id = String(notice?.id ?? "");
  return Boolean(id) && (inbox?.offers || []).some((offer) => [offer.proposal?.id, offer.id, ...(offer.duplicate_offer_ids || [])].filter(Boolean).map(String).includes(id));
}

// The sim has ended: open the inbox if you asked to look, otherwise the notices stay with a "View offer" button.
async function simWatchEnded() {
  const look = simNotices.lookAfter;
  const target = simNotices.offers.find((row) => String(row.id) === String(simNotices.lookId)) || simNotices.offers[0];
  simNotices.lookAfter = false;
  simNotices.lookId = "";
  if (simNotices.offers.length) await refreshSimInbox();
  dropLapsedOfferNotices();
  if (!look || simNotices.save !== state.currentSave) return renderSimNotices();
  window.SimRecap?.cancel();
  await openSimOffers(target);
}

// Where a notice leads: a conversation (a team asked about, would move, or is shopping a player) opens the inbox on
// that talk's card; a plain offer opens the inbox. Never an empty window: a talk or offer that is gone says so instead.
async function openSimOffers(notice) {
  const inbox = await refreshSimInbox();
  const held = (inbox?.offers || []).length > 0;
  const gone = Boolean(notice) && !inboxHoldsNotice(inbox, notice);
  simNotices.offers = notice ? simNotices.offers.filter((row) => String(row.id) !== String(notice.id)) : [];
  renderSimNotices();
  if (!held) {
    const abbrev = notice ? simNoticeTeam(notice.team_id) : "";
    return showToast(!notice ? "No offers are waiting." : notice.talk ? `${abbrev} has closed that conversation.` : `${abbrev} withdrew that offer.`, true);
  }
  if (window.SeasonSlideshow?.isOpen()) window.SeasonSlideshow.close();
  closeAllModals();
  await openTradeOffersModal();
  if (gone || !notice) return;
  const id = String(notice.id);
  const card = document.querySelector?.(`.trade-talk[data-talk-id="${globalThis.CSS?.escape ? CSS.escape(id) : id}"]`);
  card?.scrollIntoView?.({block: "nearest"});
  card?.classList?.add("is-fresh");
}

function onSimNoticeClick(event) {
  const look = event.target.closest("[data-sim-offer-look]");
  if (look) {
    const notice = simNotices.offers[Number(look.dataset?.index) || 0];
    if (state.simulationRunning) {
      simNotices.lookAfter = true;
      simNotices.lookId = notice?.id ?? "";
      renderSimNotices();
      return requestSimulationStop();
    }
    return openSimOffers(notice).catch((error) => showToast(error.message || "Could not open the offer.", true));
  }
  if (event.target.closest("[data-sim-injury-minutes]")) {
    if (state.simulationRunning) return showToast("Your minutes open once the sim has stopped.");
    simNotices.injuries = [];
    renderSimNotices();
    window.SimRecap?.cancel();
    if (window.SeasonSlideshow?.isOpen()) window.SeasonSlideshow.close();
    closeAllModals();
    window.CardBoard?.open("minutes");
  }
}

// Settings > Game: the recap. Whose injury stops a sim is the sidebar's Stop when hurt tool.
const INJURY_STOP_LABELS = [["off", "Off"], ["starters", "Starters"], ["chosen", "My list"]];

function injuryStopChoice() {
  return state.home?.game_settings?.injury_stop || "off";
}

function simWatchSettingsRows(onOff) {
  const game = state.home?.game_settings || {};
  return settingsRow("Recap after a sim", onOff("data-sim-recap-choice", game.sim_recap === true), "A few slides after a week or longer: your games, the best performances, streaks and milestones.");
}

// The sidebar's Coach rest and Stop when hurt tools (user, 2026-12-08: they were Settings rows). A small pop-up holds
// the same control the row had, with its one-line explanation under it; the sidebar row shows the current choice.
function openGameTool(id) {
  if (state.tutorial || !state.currentSave) return;
  const onOff = (attr, on) => settingsPill("", [["off", "Off"], ["on", "On"]].map(([key, label]) => `<button type="button" ${attr}="${key}" aria-pressed="${(key === "on") === Boolean(on)}">${label}</button>`).join(""));
  let title, control, note;
  if (id === "rest") {
    title = "Coach rest";
    control = onOff("data-coach-rest-choice", typeof coachRestsPlayers === "function" && coachRestsPlayers());
    note = "Off: you set the minutes and nobody is rested automatically; the blue zZ shows when your coach would rest a player.<br>On: your coach rests players by the same rules as the AI coaches.";
  } else {
    const game = state.home?.game_settings || {};
    const choice = injuryStopChoice();
    const count = (game.injury_stop_player_ids || []).length;
    const buttons = INJURY_STOP_LABELS.map(([key, label]) => `<button type="button" data-injury-stop-choice="${key}" aria-pressed="${key === choice}">${label}</button>`).join("");
    title = "Stop when hurt";
    control = `<div class="settings-injury-stop">${settingsPill("Stop when hurt", buttons)}<button type="button" class="ui-command" data-injury-stop-pick${choice === "chosen" ? "" : " hidden"}>${count} ${count === 1 ? "player" : "players"}</button></div>`;
    note = "The sim stops at the end of the day one of these players gets an injury that costs games.";
  }
  state.modal = {kind: "gameTool", title, subtitle: "", body: `<div class="game-tool"><div class="game-tool-control">${control}</div><p class="game-tool-note">${note}</p></div>`};
  renderModal();
}

async function saveSimSetting(settings, message) {
  const result = await action("update_game_settings", {...savePayload(), settings});
  if (state.home) state.home.game_settings = result.game_settings || {...(state.home.game_settings || {}), ...settings};
  if (message) showToast(message);
  document.dispatchEvent(new Event("game-tool-changed"));
}

function wireSimWatchSettings(root) {
  const press = (button, selector) => button.parentElement.querySelectorAll(selector).forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
  const failed = (error) => showToast(`Setting not saved. ${error.message || String(error)}`, true);
  root.querySelectorAll("[data-sim-recap-choice]").forEach((button) => button.addEventListener("click", () => {
    const on = button.dataset.simRecapChoice === "on";
    press(button, "[data-sim-recap-choice]");
    if (!on) window.SimRecap?.cancel();
    saveSimSetting({sim_recap: on}, on ? "Recaps on" : "Recaps off").catch(failed);
  }));
  root.querySelectorAll("[data-injury-stop-choice]").forEach((button) => button.addEventListener("click", async () => {
    const choice = button.dataset.injuryStopChoice;
    press(button, "[data-injury-stop-choice]");
    const pick = root.querySelector("[data-injury-stop-pick]");
    if (pick) pick.hidden = choice !== "chosen";
    try {
      await saveSimSetting({injury_stop: choice});
      // A first "My list" opens the list straight away.
      if (choice === "chosen" && !(state.home?.game_settings?.injury_stop_player_ids || []).length) await openInjuryStopPicker();
    } catch (error) { failed(error); }
  }));
  root.querySelector("[data-injury-stop-pick]")?.addEventListener("click", () => openInjuryStopPicker().catch((error) => showToast(error.message || "Could not open the list.", true)));
}

async function injuryStopRoster() {
  const dash = state.data.statusDashboard || (state.data.statusDashboard = await action("team_dashboard", {...savePayload(), team: userTeam()}));
  const rows = rosterRows(dash);
  const starters = new Set(Object.values(savedStartingFiveMap(rows, dash)).filter(Boolean).map(String));
  const minutes = (row) => Number(row.rotation_target_minutes ?? row.minutes_projection ?? 0);
  return {starters, rows: [...rows].sort((a, b) => Number(starters.has(String(b.id))) - Number(starters.has(String(a.id))) || minutes(b) - minutes(a) || String(a.name).localeCompare(String(b.name)))};
}

// The list starts as your starters; tick and untick, then save.
async function openInjuryStopPicker() {
  const {rows, starters} = await injuryStopRoster();
  const saved = (state.home?.game_settings?.injury_stop_player_ids || []).filter((id) => rows.some((row) => String(row.id) === String(id)));
  const chosen = new Set((saved.length ? saved : [...starters]).map(String));
  const minutes = (row) => Number(row.rotation_target_minutes ?? row.minutes_projection ?? 0);
  const list = rows.map((row) => {
    const id = String(row.id);
    return `<tr><td class="injury-pick-name"><label><input type="checkbox" data-injury-player="${escapeAttr(id)}"${chosen.has(id) ? " checked" : ""} />
      <span class="injury-pick-face">${row.headshot_url ? `<img src="${escapeAttr(row.headshot_url)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : ""}</span><b>${escapeHtml(row.name)}</b></label></td>
      <td>${starters.has(id) ? "Starter" : "Bench"}</td><td>${Math.round(minutes(row))}</td></tr>`;
  }).join("");
  state.modal = {
    kind: "injuryStop", title: "Stop when hurt", subtitle: "", starters: [...starters],
    body: `<div class="injury-pick">
      <div class="injury-pick-scroll"><table class="injury-pick-table" aria-label="Players whose injury stops the sim"><thead><tr><th scope="col">Player</th><th scope="col">Role</th><th scope="col">Minutes</th></tr></thead><tbody>${list}</tbody></table></div>
      <div class="injury-pick-actions"><button type="button" class="ui-command is-primary" data-injury-save>Save</button><button type="button" class="ui-command" data-injury-starters>Tick starters</button></div>
    </div>`,
  };
  renderModal();
}

function wireInjuryStopPicker(root) {
  const boxes = () => [...root.querySelectorAll("[data-injury-player]")];
  root.querySelector("[data-injury-starters]")?.addEventListener("click", () => {
    const starters = new Set(state.modal?.starters || []);
    boxes().forEach((box) => { box.checked = starters.has(box.dataset.injuryPlayer); });
  });
  root.querySelector("[data-injury-save]")?.addEventListener("click", async () => {
    const ids = boxes().filter((box) => box.checked).map((box) => box.dataset.injuryPlayer);
    try {
      await saveSimSetting({injury_stop: "chosen", injury_stop_player_ids: ids}, ids.length ? `The sim will stop for ${ids.length} ${ids.length === 1 ? "player" : "players"}` : "No one picked: injuries will not stop the sim");
      closeModal();
      if (state.modal?.kind === "dashboardSettings") openSettingsModal();
      else if (!state.modal) openGameTool("hurt");   // the picker opens from the sidebar's tool
    } catch (error) {
      showToast(`List not saved. ${error.message || String(error)}`, true);
    }
  });
}
