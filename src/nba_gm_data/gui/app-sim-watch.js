/* app-sim-watch.js: what a running sim tells you (a trade offer arriving, a chosen player hurt, a player's agent
   calling with an offer) and the settings for it: the recap, and whose injury stops the sim. The game decides all of
   them (sim_watch.py); the offer and call notices ride on the sim's own progress updates, so nothing here asks the game
   for anything while days are being played. */

const SIM_NOTICE_LIMIT = 3;
const simNotices = {offers: [], injuries: [], talks: [], save: "", lookAfter: false, lookId: ""};

// Notices close on their own (UI notes Dec 11: "Stop making these need to be X'd out. Let them just show up temporarily
// and close on their own"). Each counts its time on screen: not while a pop-up or the recap hides it, and not while the
// mouse rests on one (one already fading comes back). Then it fades out; the inbox keeps every offer. The one you asked
// to look at stays until the sim stops and opens it.
const SIM_NOTICE_LIFE = 9000;
const SIM_TALK_NOTICE_LIFE = 20000;   // an agent's call: the sim stopped for it, so it stays longer once the sim has stopped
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
  return `${fresh ? " is-new" : ""}${(simNoticeAges.get(notice) || 0) >= simNoticeLife(notice) ? " is-leaving" : ""}`;
}

const simNoticeLife = (notice) => (simNotices.talks.includes(notice) ? SIM_TALK_NOTICE_LIFE : SIM_NOTICE_LIFE);

const simShownNotices = () => [...simNotices.talks, ...simNotices.injuries, ...simNotices.offers.slice(0, SIM_NOTICE_LIMIT)];
const simNoticeStays = (notice) => (simNotices.lookAfter && String(notice.id ?? "") === String(simNotices.lookId))
  || (state.simulationRunning && simNotices.talks.includes(notice));   // an agent's call waits for the sim to stop: its button works then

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
    if (age >= simNoticeLife(notice) + SIM_NOTICE_FADE) gone.push(notice);
    else if (age >= simNoticeLife(notice)) root.querySelector(`[data-sim-notice-key="${simNoticeKey(notice)}"]`)?.classList.add("is-leaving");
  }
  if (!gone.length) return;
  simNotices.offers = simNotices.offers.filter((notice) => !gone.includes(notice));
  simNotices.injuries = simNotices.injuries.filter((notice) => !gone.includes(notice));
  simNotices.talks = simNotices.talks.filter((notice) => !gone.includes(notice));
  renderSimNotices();
}

// The mouse on a notice holds them all; one already fading comes back for a moment.
function holdSimNotices(held) {
  simNoticeClock.held = held;
  if (!held) return;
  const root = document.getElementById("simNotices");
  for (const notice of simShownNotices()) {
    if ((simNoticeAges.get(notice) || 0) < simNoticeLife(notice)) continue;
    simNoticeAges.set(notice, simNoticeLife(notice) - 2000);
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

// PASS6-CALL: one of your players (or a free agent) has made you an offer in contract talks: his call, his answer with a
// counter, a call back. The sim stops at the end of that day; the button opens his talks.
function simTalkNoticeMarkup(talk, index) {
  if (talk.what === "owner") {
    // PASS12: the owner's January talk; the button lands on it on Home.
    return `<article class="sim-notice is-talk${simNoticeClasses(talk)}" data-sim-notice-key="${simNoticeKey(talk)}">
    <div class="sim-notice-body"><h4>The owner wants a word</h4>
      <p>Answer by Jan 25</p>
      <button type="button" class="sim-notice-action" data-sim-talk-open data-index="${index}">Open talk</button></div>
  </article>`;
  }
  if (talk.what === "pocket") {
    // PASS6-1215: a pocketed deal's reminder came due (the sim stopped at the end of that day); the button restores it.
    return `<article class="sim-notice is-talk is-pocket${simNoticeClasses(talk)}" data-sim-notice-key="${simNoticeKey(talk)}">
    <div class="sim-notice-body"><h4>Pocketed deal</h4>
      <p>${escapeHtml(talk.text || "")}</p>
      <button type="button" class="sim-notice-action" data-sim-talk-open data-index="${index}">Open the deal</button></div>
  </article>`;
  }
  const face = (typeof knownPlayerRow === "function" ? knownPlayerRow(talk.player_id) : null)?.headshot_url || talk.headshot_url || "";
  if (talk.result) return simResultNoticeMarkup(talk, index, face);
  const title = talk.what === "counter" ? `${talk.name}'s agent answered` : `${talk.name}'s agent called`;
  const offer = talk.offer ? `${money(talk.offer.aav)} × ${Number(talk.offer.years)}` : "";
  const stands = !talk.until ? "" : talk.until <= (talk.delivered || talk.date) ? "good today only" : `open through ${talk.untilLabel || formatDashboardShortDate(talk.until)}`;
  const line = offer ? `<strong>${escapeHtml(offer)}</strong>${stands ? ` · ${escapeHtml(stands)}` : ""}`
    : escapeHtml(talk.what === "dried_up" ? "Nobody else is bidding. He would like to talk again." : "He is ready to talk again.");
  return `<article class="sim-notice is-talk${simNoticeClasses(talk)}" data-sim-notice-key="${simNoticeKey(talk)}">
    ${face ? `<span class="sim-notice-art"><img src="${escapeAttr(face)}" alt="" referrerpolicy="no-referrer" /></span>` : ""}
    <div class="sim-notice-body"><h4>${escapeHtml(title)}</h4>
      <p>${line}</p>
      <button type="button" class="sim-notice-action" data-sim-talk-open data-index="${index}">Open talks</button></div>
  </article>`;
}

// PASS61-MONEY: a result in your contract talks while the days went by (a deal agreed on a later day, an answer without
// a counter, an offer lapsing, a deadline, a withdrawn offer, a minutes promise): one notice each, worded by the game
// (contract_talks.contract_result). The terms only when they are a deal or his own offer.
function simResultNoticeMarkup(talk, index, face) {
  const offer = talk.offer ? `${money(talk.offer.aav)} × ${Number(talk.offer.years)}` : "";
  const line = offer ? `<strong>${escapeHtml(offer)}</strong>${talk.line ? ` · ${escapeHtml(talk.line)}` : ""}`
    : escapeHtml(talk.line || talk.text || "");
  return `<article class="sim-notice is-talk is-result${simNoticeClasses(talk)}" data-sim-notice-key="${simNoticeKey(talk)}">
    ${face ? `<span class="sim-notice-art"><img src="${escapeAttr(face)}" alt="" referrerpolicy="no-referrer" /></span>` : ""}
    <div class="sim-notice-body"><h4>${escapeHtml(talk.title || talk.name || "")}</h4>
      <p>${line}</p>
      <button type="button" class="sim-notice-action" data-sim-talk-open data-index="${index}">${escapeHtml(talk.button || "Open talks")}</button></div>
  </article>`;
}

function renderSimNotices() {
  if (simNotices.save !== state.currentSave) { simNotices.offers = []; simNotices.injuries = []; simNotices.talks = []; }
  if (!simNotices.offers.length && !simNotices.injuries.length && !simNotices.talks.length && !document.getElementById("simNotices")) return;
  const root = simNoticeRoot();
  const more = simNotices.offers.length - SIM_NOTICE_LIMIT;
  root.innerHTML = [
    ...simNotices.talks.map(simTalkNoticeMarkup),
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
  simNotices.talks = [];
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

// Calls from the progress updates, or with the sim's (or a market day's) result: each player's call once.
function showSimTalkNotices(talks) {
  if (!talks?.length) return;
  if (simNotices.save !== state.currentSave) { clearSimNotices(); simNotices.save = state.currentSave; }
  const known = new Set(simNotices.talks.map((row) => String(row.id)));
  const fresh = talks.filter((row) => row && !known.has(String(row.id)));
  if (!fresh.length) return;
  simNotices.talks = [...simNotices.talks, ...fresh];
  renderSimNotices();
}

const simListWords = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);

function simStopMessage(injuries, date, talks = []) {
  const hurt = [...new Set((injuries || []).map((row) => row.name))];
  const stops = (talks || []).filter((row) => row.stops !== false);   // PASS61-MONEY: a result that only tells never stops
  const callers = [...new Set(stops.filter((row) => row.what !== "pocket" && row.what !== "owner" && !row.result).map((row) => row.name))];
  const results = [...new Set(stops.filter((row) => row.result).map((row) => row.title || row.name))];
  const pocketed = stops.filter((row) => row.what === "pocket").length;
  const parts = [];
  if (hurt.length) parts.push(`${simListWords(hurt)} ${hurt.length > 1 ? "are" : "is"} hurt`);
  if (callers.length) parts.push(`${callers.length > 1 ? `the agents of ${simListWords(callers)} called` : `${callers[0]}'s agent called`}`);
  if (results.length) parts.push(simListWords(results));
  if (pocketed) parts.push(pocketed > 1 ? `${pocketed} pocketed deals can be made` : "a pocketed deal can be made");
  if (stops.some((row) => row.what === "owner")) parts.push("the owner wants a word");
  const words = parts.join(". ");
  return `Stopped ${formatDashboardShortDate(date) || "today"}: ${words.charAt(0).toUpperCase()}${words.slice(1)}.`;
}

// His talks: an extension opens as the extension talks; a free agent opens as his signing talks when the market has
// him, else his page (its first tab is the talks).
async function openSimTalk(talk) {
  if (!talk) return;
  simNotices.talks = simNotices.talks.filter((row) => row !== talk);
  renderSimNotices();
  window.SimRecap?.cancel();
  if (window.SeasonSlideshow?.isOpen()) window.SeasonSlideshow.close();
  closeAllModals();
  if (talk.what === "owner") return showOwnerTalk();
  if (talk.what === "pocket") {
    // A pocketed deal: the Trade Room's Pocketed tab, then the deal itself restored into the Builder.
    if (typeof openTradeRoomModal !== "function") return;
    await openTradeRoomModal("builder", {pocket: true});
    if (talk.deal_id && globalThis.TradePocket?.restore) return globalThis.TradePocket.restore(talk.deal_id);
    return;
  }
  const id = String(talk.player_id || "");
  if (talk.talks === "extension" && typeof openExtensionNegotiation === "function") return openExtensionNegotiation(id);
  if (typeof freeAgencyCandidate === "function" && typeof openFreeAgentNegotiation === "function" && freeAgencyCandidate(id)) return openFreeAgentNegotiation(id);
  if (typeof dashboardPlayerCard === "function") return dashboardPlayerCard(id);
}

// PASS12: Home, with the owner's talk in view and lit for a moment. The block is filled by its own request, so wait.
function showOwnerTalk(tries = 20) {
  if (tries === 20) window.CardPages?.landHome?.();
  const block = document.querySelector(".ex-talk");
  if (!block) return tries > 0 ? setTimeout(() => showOwnerTalk(tries - 1), 500) : undefined;
  block.classList.add("is-lit");
  setTimeout(() => block.classList.remove("is-lit"), 2400);
}

// Answered on Home: its notice has done its job.
function dropOwnerTalkNotice() {
  if (!simNotices.talks.some((row) => row.what === "owner")) return;
  simNotices.talks = simNotices.talks.filter((row) => row.what !== "owner");
  renderSimNotices();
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
    adoptSimInbox(fresh);
  } catch { /* keep the copy already held */ }
  return state.data.dashboardOffers;
}

function adoptSimInbox(fresh) {
  state.data.offers = fresh;
  state.data.dashboardOffers = fresh;
  const count = Number(fresh.offer_count ?? (fresh.offers || []).length);
  for (const counts of [state.home?.save?.pending_counts, state.home?.pending?.pending_counts]) if (counts) counts.user_trade_offers = count;
  window.CardBoard?.updateOfferCount?.(count);
}

// PASS61: the inbox the sim's result carried (app-sim.js), taken once: a sim's end needs no second read of the save.
function takeSimInbox() {
  const fresh = globalThis.SimInboxFresh;
  globalThis.SimInboxFresh = null;
  if (!fresh || fresh.save !== state.currentSave || !fresh.inbox) return null;
  adoptSimInbox(fresh.inbox);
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
  const carried = takeSimInbox();
  if (simNotices.offers.length && !carried) await refreshSimInbox();
  dropLapsedOfferNotices();
  if (!look || simNotices.save !== state.currentSave) return renderSimNotices();
  window.SimRecap?.cancel();
  await openSimOffers(target, carried);
}

// Where a notice leads: a conversation (a team asked about, would move, or is shopping a player) opens the inbox on
// that talk's card; a plain offer opens the inbox. Never an empty window: a talk or offer that is gone says so instead.
async function openSimOffers(notice, carried = null) {
  const inbox = carried || await refreshSimInbox();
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
  if (!gone && notice?.talk && await globalThis.TradeOffer?.open?.(String(notice.id))) return;  // PASS61-DESK: in the Trade Room
  if (notice && !gone) globalThis.TradeDesk?.showOffer?.(notice.id);
  await openTradeOffersModal();
  if (gone || !notice) return;
  const id = String(notice.id);
  const card = document.querySelector?.(`.trade-talk[data-talk-id="${globalThis.CSS?.escape ? CSS.escape(id) : id}"]`);
  card?.scrollIntoView?.({block: "nearest"});
  card?.classList?.add("is-fresh");
}

function onSimNoticeClick(event) {
  const talk = event.target.closest("[data-sim-talk-open]");
  if (talk) {
    if (state.simulationRunning) return showToast("It opens once the sim has stopped.");
    if (state.quietDayRunning) return showToast("It opens once the clock has played this day.");
    return openSimTalk(simNotices.talks[Number(talk.dataset?.index) || 0]).catch((error) => showToast(error.message || "Could not open the talks.", true));
  }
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
