// Contract talks, from Send to the final view, in a real browser (pass 4, 2026-12-14): a move shows as sent the moment it
// is pressed, a double click sends once, a signing plays one "deal" sound and catches the app up once, a failed move puts
// the page back for a retry, a "Final offer" opening sends a final offer, a page rebuilt while a move travels shows it
// as sent and takes its answer, an answer that lands after the user left changes nothing on screen, and (the real room,
// its requests stubbed) his header shows the deal with the signed page while Home's one refresh keeps scroll places.
// Runs headless Chrome over its debugging protocol; skips when no Chrome is installed.
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {spawn} = require("node:child_process");

const CANDIDATES = [process.env.NBA_GM_TEST_CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].filter(Boolean);
const chromePath = CANDIDATES.find((file) => { try { return fs.statSync(file).isFile(); } catch { return false; } });
if (!chromePath || typeof WebSocket !== "function") {
  console.log("talks_signing_flow: skipped (no Chrome or no WebSocket in this Node)");
  process.exit(0);
}
const source = fs.readFileSync(path.join(__dirname, "..", "src", "nba_gm_data", "gui", "contract-talks.js"), "utf8");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Each case runs in the page; the whole returns a list of [label, actual, expected].
const CASES = String.raw`
(async () => {
  const out = [];
  const check = (label, actual, expected) => out.push([label, actual, expected]);
  const sounds = [];
  window.GameSound = {play: (name) => sounds.push(name)};
  const toasts = [];
  window.showToast = (text) => toasts.push(text);
  const CT = window.ContractTalks;
  const S = (name, id) => {
    const ctx = CT.context({player_id: id, name: "Josh Hart " + id, age: 31, headshot_url: "", team: {abbrev: "NYK"}, salary_seasons: [{season: "2026-27", salary_millions: 20.9}]});
    return JSON.parse(JSON.stringify(CT.sample(name, ctx)));
  };
  const deferred = () => { let resolve, reject; const p = new Promise((a, b) => { resolve = a; reject = b; }); return {p, resolve, reject}; };
  const host = (id) => { const h = document.createElement("div"); h.className = "ct-host"; h.setAttribute("data-ct-host", ""); h.dataset.ctPlayer = id; document.body.append(h); return h; };
  const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); };
  const deals = () => sounds.filter((n) => n === "deal").length;

  // 1. Send: shown as sent at once, one request on a double click, one sound and one catch-up when he signs.
  {
    const el = host("p1");
    const calls = [];
    const d = deferred();
    let caughtUp = 0;
    el._ct = CT.mount(el, S("counter", "p1"), {offer: (...a) => { calls.push(a); return d.p; }}, {id: "p1", real: true, onSigned: () => { caughtUp += 1; }});
    const send = el.querySelector('[data-ct-act="send"]');
    check("send: the button is there", Boolean(send && !send.disabled), true);
    send.click();
    send.click();
    check("send: a double click sends once", calls.length, 1);
    check("send: the page shows the move on its way", el.querySelector(".ct").classList.contains("is-sending"), true);
    check("send: the button reads as sent", el.querySelector('[data-ct-act="send"]').textContent, "Offer sent");
    // Phase 2: the action area has no caption under the button (captions were cut); the button itself is busy.
    check("send: the button is busy", el.querySelector('[data-ct-act="send"]').getAttribute("aria-busy"), "true");
    check("send: the salary box rests", el.querySelector("[data-ct-aav]").disabled, true);
    // OFFER-PROTO-1215 layout: the conversation is its own tab; opened while the move travels, it shows the offer sent
    // and his dots under it.
    el.querySelector('[data-ct-panel="talk"]').click();
    check("send: your offer is in the conversation", el.querySelectorAll(".ct-e.is-pending").length, 1);
    check("send: his dots under it", el.querySelectorAll(".ct-typing").length, 1);
    check("send: another tab keeps the button as sent", [el.querySelector("[data-ct-main]").textContent, el.querySelector("[data-ct-main]").disabled], ["Offer sent", true]);
    d.resolve({response: true, status: "signed", talks: S("signed-happy", "p1")});
    await settle();
    check("signed: the page shows the deal", el.querySelector(".ct").dataset.ctStatus, "signed");
    check("signed: the banner arrives", Boolean(el.querySelector(".ct-banner.is-arriving")), true);
    check("signed: one deal sound", deals(), 1);
    check("signed: the app catches up once", caughtUp, 1);
    // Home's refresh draws his page again: nothing replays.
    el.remove();
    const again = host("p1");
    again._ct = CT.mount(again, S("signed-happy", "p1"), {}, {id: "p1", real: true});
    again._ct.update(S("signed-happy", "p1"));
    check("redrawn: still one deal sound", deals(), 1);
    check("redrawn: the banner does not arrive again", Boolean(again.querySelector(".ct-banner.is-arriving")), false);
    check("redrawn: the morale bars stand still", [...again.querySelectorAll(".ct-morale b")].every((b) => b.classList.contains("is-still") && b.classList.contains("is-grown")), true);
    again.remove();
  }

  // 2. Taking his counter (Pass 6.1): one primary button beside his counter's figure and terms; one request, one sound.
  {
    const el = host("p2");
    const calls = [];
    const d = deferred();
    el._ct = CT.mount(el, S("counter", "p2"), {acceptCounter: (...a) => { calls.push(a); return d.p; }}, {id: "p2", real: true});
    const take = el.querySelector('.o3-sides [data-ct-act="accept"]');
    check("accept: one primary button beside his counter", [take.textContent, take.classList.contains("ct-main"), el.querySelectorAll('[data-ct-act="accept"]').length], ["Accept his counter", true, 1]);
    check("accept: sending a new offer is the quieter move", el.querySelector("[data-ct-main]").classList.contains("cx-chip"), true);
    take.click();
    take.click();
    check("accept: a double click sends once", calls.length, 1);
    check("accept: the button reads as sent", el.querySelector('.o3-sides [data-ct-act="accept"]').textContent, "Acceptance sent");
    check("accept: the form rests meanwhile", el.querySelector("[data-ct-aav]").disabled, true);
    const before = deals();
    d.resolve({response: true, status: "signed", talks: S("signed-grudging", "p2")});
    await settle();
    check("accept: one deal sound", deals() - before, 1);
    el.remove();
  }

  // 3. A failed move puts the page back as it was, says why, and can be sent again.
  {
    const el = host("p3");
    const calls = [];
    let d = deferred();
    el._ct = CT.mount(el, S("counter", "p3"), {offer: (...a) => { calls.push(a); return d.p; }}, {id: "p3", real: true});
    const label = el.querySelector('[data-ct-act="send"]').textContent;
    el.querySelector('[data-ct-act="send"]').click();
    d.reject(new Error("The game did not answer."));
    await settle();
    check("failed: the page is no longer sending", el.querySelector(".ct").classList.contains("is-sending"), false);
    check("failed: the button is back", el.querySelector('[data-ct-act="send"]').textContent, label);
    check("failed: the button works again", el.querySelector('[data-ct-act="send"]').disabled, false);
    check("failed: the salary box is back", el.querySelector("[data-ct-aav]").disabled, false);
    check("failed: your unsent offer left the conversation", el.querySelectorAll(".ct-e.is-pending, .ct-typing").length, 0);
    check("failed: the reason is said on the page", el.querySelector("[data-ct-blocked]").textContent, "The game did not answer.");
    d = deferred();
    el.querySelector('[data-ct-act="send"]').click();
    check("retry: sent again", calls.length, 2);
    d.resolve({response: true, status: "blocked", reason: "Over what you can pay."});
    await settle();
    check("refused: the page is back", el.querySelector(".ct").classList.contains("is-sending"), false);
    check("refused: the reason is said", el.querySelector("[data-ct-blocked]").textContent, "Over what you can pay.");
    el.remove();
  }

  // 4. The user leaves before the answer: it changes nothing on the screen he is on.
  {
    const el = host("p4");
    const d = deferred();
    el._ct = CT.mount(el, S("counter", "p4"), {offer: () => d.p}, {id: "p4", real: true});
    el.querySelector('[data-ct-act="send"]').click();
    el.remove();
    const home = document.createElement("button");
    home.textContent = "Home";
    document.body.append(home);
    home.focus();
    const page = document.body.innerHTML, toastCount = toasts.length;
    d.resolve({response: true, status: "stale", reason: "The talks moved since this window was drawn.", talks: S("rival", "p4")});
    await settle();
    check("left (page gone): the screen is unchanged", document.body.innerHTML === page, true);
    check("left (page gone): no message about the talks", toasts.length, toastCount);
    check("left (page gone): focus stays where he is", document.activeElement === home, true);
    home.remove();
  }
  {
    const el = host("p5");
    const d = deferred();
    el._ct = CT.mount(el, S("counter", "p5"), {offer: () => d.p}, {id: "p5", real: true});
    el.querySelector('[data-ct-act="send"]').click();
    el.style.display = "none";   // his page waits behind Home
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    const toastCount = toasts.length;
    d.resolve({response: true, status: "ok", talks: S("rival", "p5")});
    await settle();
    await new Promise((r) => setTimeout(r, 1100));
    check("left (page hidden): focus stays where he is", document.activeElement === field, true);
    check("left (page hidden): no message", toasts.length, toastCount);
    check("left (page hidden): the answer is drawn behind, for when he comes back", el.querySelector(".ct").dataset.ctStage, "rival");
    field.remove();
    el.remove();
  }

  // 5. His page is drawn again while a move travels: it shows the move as sent, takes no second one, and draws the answer.
  {
    const el = host("p6");
    const calls = [];
    const d = deferred();
    const handlers = {offer: () => { calls.push(1); return d.p; }};
    el._ct = CT.mount(el, S("counter", "p6"), handlers, {id: "p6", real: true});
    el.querySelector('[data-ct-act="send"]').click();
    el.remove();
    const again = host("p6");
    again._ct = CT.mount(again, S("counter", "p6"), handlers, {id: "p6", real: true});
    check("rebuilt mid-move: shows as sent", again.querySelector(".ct").classList.contains("is-sending"), true);
    const b = again.querySelector('[data-ct-act="send"]');
    b.disabled = false;
    b.click();
    check("rebuilt mid-move: no second request", calls.length, 1);
    const before = deals();
    d.resolve({response: true, status: "signed", talks: S("signed-happy", "p6")});
    await settle();
    check("rebuilt mid-move: the answer is drawn on the page showing", again.querySelector(".ct").dataset.ctStatus, "signed");
    check("rebuilt mid-move: one deal sound", deals() - before, 1);
    again.remove();
  }

  // 6. A final offer to open the talks (Phase 2: "Make it final" beside the one main button, not a fourth opening
  // button): the main button says so and the first move is a final offer, one request.
  {
    const el = host("p7");
    const calls = [];
    const opened = S("before", "p7");
    opened.status = "open";
    opened.stage = "open";
    const ok = () => ({response: true, status: "ok", talks: opened});
    el._ct = CT.mount(el, S("before", "p7"), {open: async (s) => { calls.push("open:" + s); return ok(); }, offer: async () => { calls.push("offer"); return ok(); }, finalOffer: async () => { calls.push("final"); return ok(); }}, {id: "p7", real: true});
    // OFFER-PROTO-1215 layout: before talks the form opens from "Make the first offer"; it starts empty (no number of
    // his), so a salary and a length go in first.
    el.querySelector("[data-ct-first]").click();
    const aav = el.querySelector("[data-ct-aav]");
    aav.value = "20";
    aav.dispatchEvent(new Event("input", {bubbles: true}));
    el.querySelector('[data-ct-year="3"]').click();
    const box = el.querySelector("[data-ct-final]");
    box.checked = true;
    box.dispatchEvent(new Event("change", {bubbles: true}));
    check("final opening: the form sends a final offer", el.querySelector('[data-ct-act="send"]')?.textContent, "Send final offer");
    el.querySelector('[data-ct-act="send"]').click();
    check("final opening: the button reads as sent", el.querySelector("[data-ct-main]").textContent, "Final offer sent");
    await settle();
    check("final opening: sent as a final offer", calls.join(","), "final");
    el.remove();
  }

  // 8. Keyboard and wheel (pass 4, phase 2). More opens from its button; Escape closes it and gives focus back to More.
  // Enter in the salary box sends through the same main button. The mouse wheel over a long column scrolls that column
  // and goes no further; a sideways swipe passes through to the player page strip (TALKS-STRIP-1214).
  {
    const style = document.createElement("style");
    style.textContent = ".ct-host [data-ct-scroll] { display: block; height: 80px; overflow: auto; }";
    document.head.append(style);
    const el = host("p9");
    const calls = [];
    el._ct = CT.mount(el, S("counter", "p9"), {offer: (...a) => { calls.push(a); return new Promise(() => {}); }}, {id: "p9", real: true});
    const more = el.querySelector("[data-ct-more]");
    more.focus();
    more.click();
    check("more: the menu opens", el.querySelector(".cx-menu").hidden, false);
    check("more: it says so", more.getAttribute("aria-expanded"), "true");
    check("more: focus goes to the first item", document.activeElement?.getAttribute("role"), "menuitem");
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true}));
    check("escape: the menu closes", el.querySelector(".cx-menu").hidden, true);
    check("escape: focus is back on More", document.activeElement === more, true);
    check("escape: the page stays open", el.isConnected, true);
    const seen = [];
    const outside = (ev) => seen.push(ev.type);
    window.addEventListener("wheel", outside);
    const col = el.querySelector(".o3-talks [data-ct-scroll]");   // OFFER-PROTO-1215 layout: the talks column's body
    const inner = col.querySelector(".o3-row") || col.firstElementChild;
    const down = new WheelEvent("wheel", {deltaY: 60, bubbles: true, cancelable: true});
    inner.dispatchEvent(down);
    check("wheel: the column under it scrolls", col.scrollTop > 0, true);
    check("wheel: the browser's own scroll is held", down.defaultPrevented, true);
    const side = new WheelEvent("wheel", {deltaX: 80, bubbles: true, cancelable: true});
    const top = col.scrollTop;
    inner.dispatchEvent(side);
    check("wheel sideways: the column stays, the swipe is not held", [col.scrollTop === top, side.defaultPrevented], [true, false]);
    check("wheel: only the sideways swipe reaches the page strip", seen.length, 1);
    window.removeEventListener("wheel", outside);
    const box = el.querySelector("[data-ct-aav]");
    box.focus();
    box.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}));
    check("enter: the salary box sends through the main button", calls.length, 1);
    check("enter: the main button shows it sent", el.querySelector("[data-ct-main]").textContent, "Offer sent");
    el.remove();
    style.remove();
  }

  // 7. The real room (the game's own requests, stubbed): once he signs, his header shows the deal with the signed page,
  // Home is refreshed once, and a list the refresh draws again keeps its scroll place.
  {
    const id = "p8";
    const room = {status: "ok", talks: S("counter", id), panels: null, payment: null};
    const act = deferred(), card = deferred();
    const asked = [];
    let refreshed = 0;
    window.state = {currentSave: "s1", data: {}, playerCardDetails: {[id]: {player_id: id, salary_seasons: [{season: "2026-27", salary_millions: 20.9}], deal_starts: []}},
      clipboardPlayerCards: [], home: {save: {current_date: ""}}};
    window.savePayload = () => ({save: "s1"});
    window.playerHeaderFacts = (detail) => '<div class="player-header-facts">' + detail.salary_seasons.map((r) => r.season + " " + r.salary_millions).join(", ") + "</div>";
    window.loadPlayerCardDetail = () => card.p;
    window.action = async (name) => {
      asked.push(name);
      if (name === "contract_talks_room") return room;
      if (name === "contract_talks_act") return act.p;
      if (name === "contract_promises") return {promises: {}};
      return {};
    };
    const list = () => document.querySelector(".n-depth");
    const drawList = () => { list()?.remove(); const l = document.createElement("div"); l.className = "n-depth"; l.style.cssText = "height:60px;overflow:auto"; l.innerHTML = '<div style="height:600px">rows</div>'; document.body.append(l); return l; };
    window.refreshHome = async () => { refreshed++; drawList(); };
    const pages = document.createElement("div");
    pages.setAttribute("data-player-pages", "");
    pages.innerHTML = '<div class="player-header-facts">2026-27 20.9</div><div class="ct-host" data-ct-host data-ct-real data-ct-player="' + id + '"></div>';
    document.body.append(pages);
    drawList().scrollTop = 140;
    CT.attach(pages);
    for (let i = 0; i < 20 && !pages.querySelector('[data-ct-act="send"]'); i++) await new Promise((r) => setTimeout(r, 25));
    const el = pages.querySelector("[data-ct-host]");
    el.querySelector('[data-ct-act="send"]').click();
    const signed = S("signed-happy", id);
    const before = deals();
    act.resolve({status: "signed", talks: signed});
    await settle();
    await new Promise((r) => setTimeout(r, 30));
    const start = "20" + signed.deal.rows[0].season.slice(0, 2) + "-" + signed.deal.rows[0].season.slice(3);
    check("real: his header shows the deal before his card is read again", pages.querySelector(".player-header-facts").textContent.includes(start), true);
    card.resolve({player_id: id, salary_seasons: [{season: "2026-27", salary_millions: 20.9}, ...signed.deal.rows.map((r) => ({season: "20" + r.season.slice(0, 2) + "-" + r.season.slice(3), salary_millions: r.salary}))], deal_starts: []});
    await settle();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    check("real: one deal sound", deals() - before, 1);
    check("real: one move sent", asked.filter((n) => n === "contract_talks_act").length, 1);
    check("real: Home refreshed once", refreshed, 1);
    check("real: the list Home drew again keeps its place", list().scrollTop, 140);
    check("real: the header still shows the deal", pages.querySelector(".player-header-facts").textContent.includes(start), true);
    pages.remove();
    list().remove();
  }
  return out;
})()`;

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "talks-flow-test-"));
  const chrome = spawn(chromePath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
    "--no-default-browser-check", "--disable-gpu", ...(process.platform === "linux" ? ["--no-sandbox"] : []), "about:blank"], {stdio: "ignore"});
  // Chrome is closed through its own protocol (Browser.close) and killed only if it does not go: a killed Chrome
  // leaves a copy of itself in the system's temporary folder each time (pass 4: 164 of them filled the disk).
  let closeBrowser = async () => {};
  const done = async (code) => {
    const gone = new Promise((resolve) => { if (chrome.exitCode !== null) resolve(); else chrome.once("exit", resolve); });
    try { await Promise.race([closeBrowser(), sleep(1500)]); } catch { /* closing */ }
    await Promise.race([gone, sleep(3000)]);
    if (chrome.exitCode === null) { try { chrome.kill("SIGKILL"); } catch { /* gone */ } }
    setTimeout(() => { try { fs.rmSync(profile, {recursive: true, force: true}); } catch { /* busy */ } process.exit(code); }, 200);
  };
  try {
    let port = 0;
    for (let i = 0; i < 200 && !port; i++) {
      try { port = Number(fs.readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]); } catch { await sleep(100); }
    }
    if (!port) { console.log("talks_signing_flow: skipped (Chrome did not start within 20 s)"); done(0); return; }
    let target = null;
    for (let i = 0; i < 50 && !target; i++) {
      try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"); } catch { /* starting */ }
      if (!target) await sleep(100);
    }
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let next = 0;
    const waiting = new Map();
    socket.onmessage = (event) => { const message = JSON.parse(event.data); if (waiting.has(message.id)) { waiting.get(message.id)(message); waiting.delete(message.id); } };
    const send = (method, params = {}) => new Promise((resolve) => { const id = ++next; waiting.set(id, resolve); socket.send(JSON.stringify({id, method, params})); });
    closeBrowser = async () => {
      const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      const browser = new WebSocket(version.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => { browser.onopen = resolve; browser.onerror = reject; });
      browser.send(JSON.stringify({id: 1, method: "Browser.close"}));
    };
    const evaluate = async (expression) => {
      const reply = await send("Runtime.evaluate", {expression, returnByValue: true, awaitPromise: true});
      if (reply.result?.exceptionDetails) throw new Error(reply.result.exceptionDetails.exception?.description || reply.result.exceptionDetails.text);
      return reply.result?.result?.value;
    };
    await evaluate(source);
    const results = await evaluate(CASES);
    let failed = 0;
    for (const [label, actual, expected] of results) {
      try { assert.deepStrictEqual(actual, expected, label); } catch (error) { failed += 1; console.error(`FAIL ${label}: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`); }
    }
    if (failed) throw new Error(`${failed} of ${results.length} checks failed`);
    console.log(`talks_signing_flow: ${results.length} checks passed`);
    socket.close();
    await done(0);
  } catch (error) {
    console.error(error);
    await done(1);
  }
})();
