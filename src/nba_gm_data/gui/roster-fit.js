// OFFER-PROTO-1215 (the user's overnight brief, Dec 15): what a player lets our team do, and what we would lose.
// One read-only explanation (roster_fit.py, action "roster_fit") shared by the player card's Team Fit page, the Trade
// Room's fit section and the Minutes chart. Each line says where it comes from: the game's own rules for a lineup
// ("Game"), a scouting read of ratings ("Scouting"), real season stats ("Stats") or minutes really shared ("Seen").
// Nothing here predicts points, wins or minutes, and nothing is shown when nothing changes.
(() => {
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;
  const short = (name) => { const parts = String(name || "").split(/\s+/).filter(Boolean); while (parts.length > 1 && SUFFIX.test(parts.at(-1))) parts.pop(); return parts.at(-1) || ""; };
  const KIND = {
    game: ["Game", "How the game plays a lineup: the rule behind this line runs in every game"],
    scouting: ["Scouting", "A scouting read of his ratings against rotation players across the league"],
    stats: ["Stats", "His real season numbers"],
    seen: ["Seen", "Minutes they really shared on the floor"],
  };
  const TONE = {lost: "lost", gained: "gained", covered: "quiet", eased: "gained", new: "cost", plus: "gained", mixed: "cost"};
  const COVERED = {screens: "ball screens", roll: "a pick-and-roll partner", stopper: "a bigger scorer to draw their best defender",
    spacing: "spacing around him", rim: "rim protection behind him", cover: "a stopper on their top scorer"};

  // ---- Loading: one answer per save, date, save change and question, kept while the page is open, so going back to a
  // deal (or undoing a change) shows its answer at once, and a trade, signing or minutes change the same day asks
  // afresh (Smooth.changes counts the requests that changed the save). A look-up never goes out while a sim runs.
  // app.js declares `state` with const: it is a global name, not a property of globalThis (review, Dec 15).
  const cache = new Map();
  const st = () => (typeof state !== "undefined" ? state : globalThis.state) || null;
  const busy = () => Boolean(st()?.simulationRunning);
  const keyFor = (payload) => JSON.stringify([st()?.currentSave, st()?.home?.save?.current_date, globalThis.Smooth?.changes || 0, payload]);
  const cached = (payload) => cache.get(keyFor(payload))?.data || null;
  function load(payload) {
    const key = keyFor(payload);
    const hit = cache.get(key);
    if (hit?.data) return Promise.resolve(hit.data);
    if (hit?.promise) return hit.promise;
    if (busy() || typeof globalThis.action !== "function") return Promise.resolve(null);
    const promise = globalThis.action("roster_fit", {...globalThis.savePayload(), ...payload}).then((data) => {
      cache.set(key, {data});
      while (cache.size > 80) cache.delete(cache.keys().next().value);
      return data;
    }, (error) => { cache.delete(key); throw error; });
    cache.set(key, {promise});
    return promise;
  }

  // ---- Lines. A line reads at a glance; its reason shows on hover (title), on focus and on a tap (under the line).
  function row(text, {tone = "plain", kind = "", why = "", who = "", sub = ""} = {}) {
    const label = KIND[kind];
    return `<li class="rf-row is-${tone}"${why ? ` tabindex="0" title="${esc(why)}" data-rf-why="${esc(why)}"` : ""}><span class="rf-mark" aria-hidden="true"></span><span class="rf-text">${who ? `<b>${esc(who)}</b> ` : ""}${esc(text)}${sub ? `<small class="rf-sub">${esc(sub)}</small>` : ""}</span>${label ? `<small class="rf-kind" title="${esc(label[1])}">${label[0]}</small>` : ""}${why ? `<span class="rf-why" hidden></span>` : ""}</li>`;
  }
  const list = (rows) => rows.length ? `<ul class="rf-list">${rows.join("")}</ul>` : "";

  // A comparison (a trade, a signing, a player out): each remaining teammate once, the clear changes first; covered ones
  // collapse into one quiet line (a backup who does the same thing says less).
  function changeRows(data, {limit = 4} = {}) {
    const loud = [], quiet = [];
    for (const group of data?.teammates || []) {
      const items = group.items || [];
      if (group.quiet) { for (const item of items) quiet.push({label: COVERED[item.key] || "", who: short(group.name), text: `${short(group.name)}: ${item.text}`}); continue; }
      const tone = TONE[items[0]?.status] || "plain";
      loud.push(row(items.map((item) => item.text).join("; "), {tone, kind: "game", who: short(group.name), why: items.map((item) => item.why).filter((v, i, all) => all.indexOf(v) === i).join(" ")}));
    }
    for (const job of data?.jobs || []) {
      if (job.status === "covered") { quiet.push({label: job.label.toLowerCase(), who: "", text: job.text}); continue; }
      loud.push(row(job.text, {tone: TONE[job.status] || "plain", kind: "scouting", why: job.why}));
    }
    const rows = loud.slice(0, limit);
    if (quiet.length) {
      const labels = [];
      for (const item of quiet) {
        const found = labels.find((entry) => entry.label === item.label);
        if (found) { if (item.who && !found.who.includes(item.who)) found.who.push(item.who); } else labels.push({label: item.label, who: item.who ? [item.who] : []});
      }
      const text = labels.filter((entry) => entry.label).map((entry) => entry.who.length ? `${entry.label} for ${entry.who.join(" and ")}` : entry.label).join(" · ");
      if (text) rows.push(row(`Still covered: ${text}`, {tone: "quiet", why: quiet.map((item) => item.text).join(". ") + "."}));
    }
    return {rows, loud: loud.length, quiet: quiet.length};
  }
  // The one line a deal's answer shows: its biggest change for a teammate, or nothing.
  function headline(data) {
    const group = (data?.teammates || []).find((g) => !g.quiet);
    if (group) return {tone: TONE[group.items[0]?.status] || "plain", text: `${short(group.name)} ${group.items[0].text}`};
    const job = (data?.jobs || []).find((j) => j.status !== "covered");
    return job ? {tone: TONE[job.status] || "plain", text: job.text} : null;
  }
  // Every clear line of a comparison as plain text (the counter-offer compares these with your own offer's).
  function loudTexts(data) {
    return [...(data?.teammates || []).filter((g) => !g.quiet).flatMap((g) => g.items.map((item) => `${short(g.name)} ${item.text}`)),
      ...(data?.jobs || []).filter((j) => j.status !== "covered").map((j) => j.text)];
  }

  // ---- The player card's Team Fit page.
  function pageSection(detail) {
    const id = detail?.player_id ?? detail?.id;
    if (!id || detail.is_prospect) return "";
    return `<section class="player-card-page player-card-page--fit" data-player-page="fit" data-page-title="Team Fit" aria-label="How he fits with your team" hidden><div class="rf-page" data-rf-page="${esc(id)}"><p class="rf-wait" role="status">Reading the rotation…</p></div></section>`;
  }
  function seasonShort(label) { const m = /^(\d{4})-(\d{2})$/.exec(String(label || "")); return m ? `${m[1].slice(2)}-${m[2]}` : String(label || ""); }
  // PASS 5 (user, Dec 15): on-court roles and relationships lead the card. The left column is Your Team's Fit read
  // (fit-map.js, lineup_fit): each named teammate with the four-colour icons, read in the five the two would most likely
  // share; a player of another team is read on the roster as if he joined, with the coach's projected minutes for him
  // (PASS 6), and opens the full map with him added. What the team would lose without him (replaceability) stays in
  // the Trade Room. The right column keeps his standout skills
  // (scouting), his threes (stats) and the minutes he really shared (seen).
  function pageBody(data, fit) {
    if (!data) return `<p class="rf-wait">Fit is not available right now.</p>`;
    const id = String(data.player_id || "");
    const stand = (data.standouts || []).map((item) => row(`${item.label} · ${item.level}`, {tone: "plain", kind: "scouting", why: item.why,
      sub: [item.text.slice(item.label.length + 2), item.next ? `Next best: ${item.next.name} (${item.next.level})` : "", item.beside || ""].filter(Boolean).join(". ")}));
    const shots = (data.shooting || []).length ? [row(data.shooting.map((s) => `${s.pct.toFixed(1)}% on ${s.attempts.toFixed(1)} a game (${seasonShort(s.season)})`).join(" · "),
      {tone: "plain", kind: "stats", who: "Threes:", why: "Seasons of 20 games or more with at least one three a game, newest first."})] : [];
    const seen = data.seen?.pairs?.length ? [row(data.seen.pairs.map((p) => `${p.name} ${p.minutes.toFixed(1)}`).join(" · "),
      {tone: "plain", kind: "seen", who: `Most minutes together a game (${seasonShort(data.seen.season)}):`, why: `Minutes a game on the floor together over the ${data.seen.games} games he played that season. What happened, not a prediction.`})] : [];
    const head = (title, body) => body ? `<div class="rf-block"><h4>${esc(title)}</h4>${body}</div>` : "";
    const mates = fit === undefined ? `<p class="rf-wait" role="status">Reading the floor…</p>`
      : fit && globalThis.FitMap ? globalThis.FitMap.moveList(fit, [id], {roles: false, limit: 8, none: "No link the game's rules name with his teammates."}) : "";
    // PASS 6: another team's player opens the full fit map with him added to your team (trade-fit.js).
    const map = data.mode !== "ours" && fit && globalThis.TradeFit ? `<p class="rf-map">${globalThis.TradeFit.button({adding: [id]})}</p>` : "";
    const left = head(data.mode === "ours" ? "With his teammates" : "With your players", mates + map);
    const right = head("Stands out", list([...stand, ...shots])) + head("Played together", list(seen));
    return `<div class="rf-cols"><div class="rf-col">${left}</div><div class="rf-col">${right || `<p class="rf-quiet">None of his skills is in the league's top fifth.</p>`}</div></div>`;
  }
  // Fill the page once the card is up (a moment later, so opening the card is never slower); a page drawn again later
  // fills from what is known at once. Both reads are asked together; the page fills as each arrives.
  function attach(root) {
    const host = root?.querySelector?.("[data-rf-page]");
    if (!host) return;
    const id = String(host.dataset.rfPage);
    const payload = {player_id: id};
    const fitPayload = {adding: [id], focus: [id], swaps: false};
    let data = cached(payload), fit;
    const paint = () => { if (host.isConnected && data) host.innerHTML = (host.matches?.(".px-fit") && globalThis.PlayerStrip?.fitBody || pageBody)(data, fit); };
    if (data && !globalThis.FitMap) { fit = null; paint(); return; }
    setTimeout(() => {
      if (!host.isConnected) return;
      if (globalThis.FitMap) {
        globalThis.FitMap.load(fitPayload).then((answer) => { fit = answer || null; paint(); }, () => { fit = null; paint(); });
      } else fit = null;
      if (data) { paint(); return; }
      load(payload).then((answer) => { if (!host.isConnected) return; if (!answer) { host.innerHTML = `<p class="rf-wait">Fit shows when the simulation stops.</p>`; return; } data = answer; paint(); },
        () => { if (host.isConnected) host.innerHTML = `<p class="rf-wait">The fit could not be read.</p>`; });
    }, data ? 0 : 250);
  }

  // ---- Minutes: each player's effect if he left the rotation (or joined it), read once for the chart as it stands;
  // a slider crossing the line shows his line at once, with no call while it moves.
  const scan = (minutes) => load({scan: true, minutes});
  const scanCached = (minutes) => cached({scan: true, minutes});

  // A tap (or Enter / Space on a focused line) shows its reason under it; again hides it.
  function toggleWhy(line) {
    const box = line.querySelector(":scope > .rf-why");
    if (!box) return;
    const open = box.hidden;
    line.closest(".rf-list")?.querySelectorAll(".rf-why").forEach((node) => { node.hidden = true; });
    line.closest(".rf-list")?.querySelectorAll(".rf-row[aria-expanded]").forEach((node) => node.removeAttribute("aria-expanded"));
    if (open) { box.textContent = line.dataset.rfWhy || ""; box.hidden = false; line.setAttribute("aria-expanded", "true"); }
  }
  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => { const line = event.target.closest?.(".rf-row[data-rf-why]"); if (line) toggleWhy(line); });
    document.addEventListener("keydown", (event) => {
      const line = event.target.closest?.(".rf-row[data-rf-why]");
      if (line && event.target === line && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); toggleWhy(line); }
    });
  }

  globalThis.RosterFit = Object.freeze({load, cached, short, row, list, changeRows, headline, loudTexts, pageSection, pageBody, attach, scan, scanCached});
})();
