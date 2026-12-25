/* payroll-room.js (PASS61-MONEY): what a contract for one player leaves for the others.

   One row for each of your players whose deal is coming up (it ends after this season, he can extend now, or he is
   your free agent this summer): the most an extension may pay him today ("Ext now"), the most his Bird rights let you
   pay him when his deal ends ("Bird"), and a bar along his possible first-year salary, coloured by where that salary
   takes the team in that season: no tax, over the tax line, over the first apron, over the second apron. A draft for
   one player (the offer in contract talks, or a plan made here) is in the payroll the colours come from; thin dashed
   marks show where the lines were without it. Point at a bar (or tap it): the tax that salary adds and the line it is
   past; point at the key: what crossing each line shuts. Every number is the server's (action "payroll_room": the
   game's own rule code). Nothing is written, and no player's asking price is ever sent.

   Use:
     PayrollRoom.mount(el, {planner: true})      Your Team's payroll: tap a name to plan his next deal.
     PayrollRoom.follow(el, {playerId, draft})   Contract talks: call whenever the offer form changes (draft {aav,
                                                 years, salary_path, option}, or null for none).
   Requests wait while a sim runs (a request during a sim slows it) and are debounced while a form is edited. */
(() => {
  "use strict";

  const esc = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const money = (v) => `$${Number(v).toFixed(1)}M`;
  const short = (season) => String(season || "").replace(/^\d{2}(\d{2})-(\d{2})$/, "$1-$2");
  const lastName = (name) => String(name || "").trim().split(/\s+/).slice(1).join(" ") || String(name || "");
  const app = () => (typeof state !== "undefined" ? state : globalThis.state);
  const ZONES = [["under", "No tax", ""], ["tax", "Tax", "tax_line"], ["first", "1st apron", "first_apron"], ["second", "2nd apron", "second_apron"]];
  const DEBOUNCE_MS = 350;
  const cache = new Map();
  let lastPlan = null;   // the planner's plan survives the pop-up being drawn again: {save, playerId, name, aav, years}

  const validDraft = (d) => (d && Number(d.aav) > 0 ? d : null);
  function keyOf(opts) {
    const st = app() || {};
    const d = validDraft(opts.draft);
    return [st.currentSave || "", st.home?.save?.current_date || st.data?.dashboard?.date || "", globalThis.Smooth?.changes || 0,
      opts.planner ? "plan" : "", opts.playerId || "",
      d ? [Number(d.aav).toFixed(2), Number(d.years) || 1, d.salary_path || "", d.option || ""].join("/") : ""].join("|");
  }

  // ------------------------------------------------------------------------------------------ the request
  function request(el) {
    const inst = el.__prm;
    if (!inst || !el.isConnected) return;
    clearTimeout(inst.timer);
    if (app()?.simulationRunning) { inst.timer = setTimeout(() => request(el), 1500); return; }
    const key = keyOf(inst.opts);
    if (cache.has(key)) { inst.data = cache.get(key); inst.key = key; render(el); return; }
    if (typeof globalThis.action !== "function" || typeof globalThis.savePayload !== "function") return;
    const d = validDraft(inst.opts.draft);
    const payload = {...globalThis.savePayload(), ...(d && inst.opts.playerId ? {player_id: inst.opts.playerId,
      draft: {aav: Number(d.aav), years: Number(d.years) || 1, salary_path: d.salary_path || "", option: d.option || "none"},
      ...(inst.opts.planner ? {kind: "plan"} : {})} : {})};
    inst.asking = key;
    el.classList.add("is-waiting");
    globalThis.action("payroll_room", payload).then((data) => {
      if (cache.size > 24) cache.delete(cache.keys().next().value);
      cache.set(key, data);
      if (inst.asking !== key) return;
      inst.asking = "";
      el.classList.remove("is-waiting");
      if (!el.isConnected) return;
      inst.data = data; inst.key = key;
      render(el);
    }, () => {
      if (inst.asking !== key) return;
      inst.asking = "";
      el.classList.remove("is-waiting");
      if (!inst.data) el.innerHTML = `<p class="prm-none">The payroll room could not be worked out right now.</p>`;
    });
  }

  function mount(el, opts = {}) {
    if (!el) return;
    const st = app() || {};
    const plan = opts.planner && lastPlan && lastPlan.save === (st.currentSave || "") ? {...lastPlan} : null;
    el.__prm = {opts: {...opts, ...(plan ? {playerId: plan.playerId, draft: {aav: plan.aav, years: plan.years}} : {})},
      data: null, key: "", timer: 0, asking: "", pin: "", plan};
    el.classList.add("prm-host");
    if (!el.__prmWired) { wire(el); el.__prmWired = true; }
    request(el);
  }

  // Contract talks: the form changed. Only a different draft asks again, once the typing settles.
  function follow(el, opts = {}) {
    if (!el) return;
    if (!el.__prm) { mount(el, opts); return; }
    const inst = el.__prm;
    inst.opts = {...inst.opts, ...opts};
    const key = keyOf(inst.opts);
    if (key === inst.key || key === inst.asking) { if (!el.firstElementChild && inst.data) render(el); return; }
    clearTimeout(inst.timer);
    inst.timer = setTimeout(() => request(el), cache.has(key) ? 0 : DEBOUNCE_MS);
  }

  // ------------------------------------------------------------------------------------------ drawing
  // Where each line falls along his first-year salary (millions from 0), and where his bar ends: the most his Bird
  // rights allow (a triggered hard cap included), or the most another legal way allows when that reaches further.
  function zonesFor(row) {
    const c = row.crossings || {};
    const end = Math.max(0, Number(row.bird?.most_millions ?? 0), Number(row.other_way?.most_millions ?? 0));
    return {end, tax_line: Number(c.tax_line) || 0, first_apron: Number(c.first_apron) || 0, second_apron: Number(c.second_apron) || 0};
  }
  const scaleOf = (rows) => Math.max(10, ...rows.map((r) => Math.max(Number(r.bird?.limit_millions || 0), Number(r.other_way?.most_millions || 0),
    r.extension?.eligible ? Number(r.extension.rule_limit_millions || 0) : 0)));

  function barMarkup(row, scale, drafted) {
    const z = zonesFor(row);
    const pct = (v) => `${Math.max(0, Math.min(100, (v / scale) * 100)).toFixed(2)}%`;
    const bounds = [0, z.tax_line, z.first_apron, z.second_apron, Infinity];
    const zones = ZONES.map(([kind], i) => {
      const from = Math.min(bounds[i], z.end), to = Math.min(bounds[i + 1], z.end);
      return to > from + 1e-6 ? `<i class="prm-z is-${kind}" style="left:${pct(from)};width:calc(${pct(to)} - ${pct(from)})"></i>` : "";
    }).join("");
    // Where the lines were without the draft: what the draft takes from him.
    const before = drafted && row.payroll_before_millions != null ? Number(row.payroll_before_millions) : null;
    const ghosts = before != null && Math.abs(before - Number(row.payroll_millions)) > 0.05
      ? ZONES.slice(1).map(([kind, , line]) => {
        const qo = Number(row.payroll_millions) - Number(row.apron_payroll_millions ?? row.payroll_millions);
        const was = Math.max(0, Number(row.lines?.[line]) - (line === "tax_line" ? before : before - qo));
        return was > 0 && was <= Math.min(scale, z.end) && Math.abs(was - z[line]) > 0.05 ? `<i class="prm-ghost is-${kind}" style="left:${pct(was)}"></i>` : "";
      }).join("") : "";
    const e = row.extension;
    const ext = e?.eligible && Number(e.most_millions) > 0 ? `<i class="prm-ext" style="left:${pct(e.most_millions)}"></i>` : "";
    const capped = row.hard_cap && row.bird && Number(row.bird.most_millions ?? 0) < Number(row.bird.limit_millions) - 0.05;
    const cap = capped ? `<i class="prm-cap" style="left:${pct(z.end)}"></i>` : "";
    return `${zones}${ghosts}${cap}${ext}`;
  }

  function birdCell(row) {
    const b = row.bird, other = row.other_way;
    if (!b) {
      return other ? `<span class="prm-c prm-c-bird" title="${esc(`No Bird rights. The most another legal way allows: ${money(other.most_millions)} (${other.label}).`)}">${esc(money(other.most_millions))}</span>`
        : `<span class="prm-c prm-c-bird is-none" title="You hold no Bird rights for him.">—</span>`;
    }
    const capped = row.hard_cap && Number(b.most_millions ?? 0) < Number(b.limit_millions) - 0.05;
    const level = b.level === "full" ? "Full Bird rights" : b.level === "early" ? "Early Bird rights" : "Non-Bird rights";
    const words = `${level} (${b.seasons} season${Number(b.seasons) === 1 ? "" : "s"} with you): up to ${money(b.limit_millions)} in ${short(row.season)}, `
      + `${b.max_years} years, ${b.raise_pct}% raises.`
      + (capped ? ` You are hard-capped at ${row.hard_cap.words} (${money(row.hard_cap.amount_millions)}) after ${row.hard_cap.trigger}, so at most ${money(b.most_millions || 0)}.`
        : " Bird rights go past the cap and both aprons, unless you trigger a hard cap first.")
      + (other ? ` Another way to pay him reaches ${money(other.most_millions)} (${other.label}).` : "");
    const shown = capped ? b.most_millions : b.limit_millions;
    const tag = b.level === "full" ? "" : `<i>${b.level === "early" ? "Early" : "Non"}</i>`;
    return `<span class="prm-c prm-c-bird${capped ? " is-capped" : ""}" title="${esc(words)}">${tag}${esc(money(shown || 0))}</span>`;
  }

  function extCell(row) {
    const e = row.extension;
    if (!e) return `<span class="prm-c prm-c-ext is-none" title="He is a free agent: an extension is no longer possible.">—</span>`;
    if (!e.eligible) return `<span class="prm-c prm-c-ext is-none" title="${esc(e.reason || "He can't extend today.")}">—</span>`;
    const most = Number(e.most_millions) || 0;
    const before = e.most_before_millions != null && Math.abs(Number(e.most_before_millions) - most) > 0.05 ? ` Without this deal: ${money(e.most_before_millions)}.` : "";
    const words = most > 0
      ? `The most an extension may pay him in its first season today: ${money(most)}. His own limit is ${money(e.rule_limit_millions)} (${e.rule}).`
        + (e.apron_bound ? " Every season of an extension must also fit under the second apron, which holds it lower." : "") + before
        + (e.waits ? " He says he will wait for free agency." : "")
      : `No extension fits: every season of one must fit under the second apron, and ${short(e.start_season)} is over it.${before}`;
    return `<span class="prm-c prm-c-ext${e.apron_bound ? " is-bound" : ""}${e.waits ? " is-waits" : ""}" title="${esc(words)}">${most > 0 ? esc(money(most)) : "—"}</span>`;
  }

  function rowMarkup(row, scale, drafted, planner, alt, him) {
    const face = row.headshot_url || (typeof knownPlayerRow === "function" ? knownPlayerRow(row.player_id)?.headshot_url : "") || "";
    const z = zonesFor(row);
    const ends = row.kind === "free_agent" ? "your free agent" : `deal ends after ${short(row.ends)}`;
    const name = `${row.name}: ${ends}, ${money(row.salary_millions || 0)} now${row.restricted ? ", restricted" : ""}`;
    const label = `${row.name} in ${short(row.season)}: tax from ${money(z.tax_line)}, first apron from ${money(z.first_apron)}, second apron from ${money(z.second_apron)}; his rights reach ${money(z.end)}`;
    const nameCell = planner
      ? `<button type="button" class="prm-name" data-prm-pick="${esc(row.player_id)}" title="${esc(`${name}. Plan his next deal`)}">${esc(lastName(row.name))}</button>`
      : `<span class="prm-name" title="${esc(name)}">${esc(lastName(row.name))}</span>`;
    return `<div class="prm-row${alt ? " is-alt" : ""}${String(row.player_id) === String(him || "") ? " is-him" : ""}" role="row" data-prm-row="${esc(row.player_id)}">
      <span class="prm-c prm-c-name"><span class="prm-face">${face ? `<img src="${esc(face)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : ""}</span>${nameCell}</span>
      ${extCell(row)}${birdCell(row)}
      <span class="prm-c prm-c-bar"><span class="prm-bar" role="img" tabindex="0" aria-label="${esc(label)}" data-prm-bar="${esc(row.player_id)}">${barMarkup(row, scale, drafted)}</span></span>
    </div>`;
  }

  function seasonRow(rows, data) {
    const r = rows[0], lines = r.lines || {};
    const draft = data.draft?.ok ? data.draft : null;
    const delta = draft && r.payroll_before_millions != null ? Number(r.payroll_millions) - Number(r.payroll_before_millions) : 0;
    const overCap = Number(r.payroll_millions) - Number(lines.salary_cap);
    const tip = `Signed for ${short(r.season)} so far: ${money(r.payroll_millions)} for ${r.roster_count} player${r.roster_count === 1 ? "" : "s"}`
      + (Math.abs(delta) > 0.05 ? `, ${money(Math.abs(delta))} of it ${draft.name}'s deal` : "") + `. `
      + `Salary cap ${money(lines.salary_cap)} (${overCap >= 0 ? `${money(overCap)} over` : `${money(-overCap)} under`}), tax line ${money(lines.tax_line)}, `
      + `first apron ${money(lines.first_apron)}, second apron ${money(lines.second_apron)}.`
      + (r.hard_cap ? ` Hard-capped at ${r.hard_cap.words} (${money(r.hard_cap.amount_millions)}) after ${r.hard_cap.trigger}.` : "");
    const plus = Math.abs(delta) > 0.05 ? ` <em>${delta > 0 ? "+" : "−"}${esc(money(Math.abs(delta)))}</em>` : "";
    return `<div class="prm-season" role="row" title="${esc(tip)}"><b>${esc(short(r.season))}</b><span>${esc(money(r.payroll_millions))} signed${plus}, ${r.roster_count} players</span></div>`;
  }

  function planStrip(el) {
    const inst = el.__prm, plan = inst.plan;
    if (!inst.opts.planner || !plan) return "";
    const d = inst.data?.draft && String(inst.data.draft.player_id) === String(plan.playerId) ? inst.data.draft : null;
    const years = [1, 2, 3, 4, 5].map((n) => `<button type="button" class="g-plain" role="radio" aria-checked="${n === plan.years}" data-prm-years="${n}">${n}</button>`).join("");
    const verdict = !d ? "" : d.ok ? `<span class="prm-route">${esc(d.route_text || "")}</span>` : `<span class="prm-refused" role="alert">${esc(d.reason)}</span>`;
    return `<div class="prm-plan"><b title="${esc(plan.name)}">${esc(lastName(plan.name))}</b>
      <label class="prm-salary"><span>$</span><input type="number" min="0" step="0.5" value="${esc(Number(plan.aav).toFixed(1))}" data-prm-aav aria-label="First-year salary, millions" /><span>M ×</span></label>
      <span class="prm-years" role="radiogroup" aria-label="Years" style="--k:${plan.years - 1}"><i class="prm-thumb"></i>${years}</span>
      <button type="button" class="prm-clear" data-prm-clear>Clear</button>${verdict}</div>`;
  }

  function render(el) {
    const inst = el.__prm, data = inst?.data;
    if (!data) return;
    const rows = data.players || [];
    const drafted = Boolean(data.draft?.ok);
    const title = drafted ? "What it leaves" : "Deals coming up";
    if (!rows.length) {
      el.innerHTML = `<section class="prm"><div class="prm-head"><h4>${title}</h4></div>${planStrip(el)}<p class="prm-none">No other player's deal is coming up.</p></section>`;
      return;
    }
    const scale = scaleOf(rows);
    const seasons = [...new Set(rows.map((r) => r.season))];
    const effects = (data.effects || {})[seasons[0]] || [];
    const key = ZONES.map(([kind, label, line]) => {
      const effect = effects.find((e) => e.line === line);
      return `<span class="prm-key-item" title="${esc(effect ? `Over the ${effect.label.toLowerCase()}: ${effect.text}` : "Under the tax line: no tax, and a share of the tax payout.")}"><s class="prm-swatch is-${kind}"></s>${esc(label)}</span>`;
    }).join("") + (drafted ? `<span class="prm-key-item" title="Where each line fell before this deal"><s class="prm-swatch is-ghost"></s>Before</span>` : "")
      + `<span class="prm-key-item" title="The most an extension may pay him today"><s class="prm-swatch is-ext"></s>Ext</span>`;
    const top = Math.floor(scale / 25) * 25;
    const ticks = [0, top / 2, top].filter((v, i, all) => all.indexOf(v) === i)
      .map((v) => `<span style="left:${((v / scale) * 100).toFixed(2)}%">${v ? `$${Math.round(v)}M` : "$0"}</span>`).join("");
    el.innerHTML = `<section class="prm" aria-label="${esc(title)}">
      <div class="prm-head"><h4>${title}</h4><span class="prm-key">${key}</span></div>
      ${planStrip(el)}
      <div class="prm-table" role="table">
        <div class="prm-hrow" role="row"><span class="prm-c prm-c-name">Player</span>
          <span class="prm-c prm-c-ext" title="The most an extension may pay him in its first season today">Ext now</span>
          <span class="prm-c prm-c-bird" title="The most his Bird rights let you pay him in the first season of his next deal">Bird</span>
          <span class="prm-c prm-c-bar"><span class="prm-axis" aria-hidden="true">${ticks}</span></span></div>
        ${seasons.map((season) => {
          const group = rows.filter((r) => r.season === season);
          return `${seasonRow(group, data)}${group.map((r, i) => rowMarkup(r, scale, drafted, Boolean(inst.opts.planner), i % 2 === 1, inst.opts.playerId)).join("")}`;
        }).join("")}
      </div>
      <div class="prm-curve" data-prm-curve></div>
      <div class="prm-tip" role="status" hidden></div>
    </section>`;
    drawCurve(el, seasons[0], null);
    if (inst.pin) {
      const bar = [...el.querySelectorAll("[data-prm-bar]")].find((n) => n.dataset.prmBar === inst.pin);
      if (bar) showTip(el, bar, inst.pinX ?? null); else inst.pin = "";
    }
  }

  // ------------------------------------------------------------------------------------------ the tax curve
  // The luxury tax a next deal adds that season, by its first-year salary (the server's tax table: the tax bill with
  // repeat-taxpayer rates and the payout given up), each stretch in its zone's colour. Pointing at a bar marks that
  // salary on it. One curve a season: every row of a season starts from the same payroll.
  function drawCurve(el, season, at, words = "") {
    const box = el.querySelector("[data-prm-curve]");
    const rows = (el.__prm?.data?.players || []).filter((r) => r.season === season);
    const host = el.querySelector(".prm");
    host?.classList.remove("has-curve");
    if (!box || !rows.length) { if (box) box.innerHTML = ""; return; }
    const r0 = rows.reduce((a, b) => ((b.tax_table || []).length > (a.tax_table || []).length ? b : a));
    const step = Number(r0.tax_step_millions) || 0.5, table = r0.tax_table || [];
    const reach = Math.max(...rows.map((r) => zonesFor(r).end));
    const n = Math.min(table.length - 1, Math.ceil(reach / step));
    if (n < 2 || !(Number(table[n]) > 0.05)) { box.innerHTML = ""; return; }
    const xmax = n * step, ymaxRaw = Math.max(...table.slice(0, n + 1).map(Number));
    const yStep = [5, 10, 25, 50, 100, 200].find((s) => ymaxRaw / s <= 4) || 400, ymax = Math.ceil(ymaxRaw / yStep) * yStep;
    const W = 460, H = 130, L = 40, R = 8, T = 8, B = 18;
    const X = (v) => L + (v / xmax) * (W - L - R), Y = (v) => T + (1 - v / ymax) * (H - T - B);
    const z = zonesFor(r0);
    const cuts = [0, z.tax_line, z.first_apron, z.second_apron, Infinity];
    const bands = ZONES.map(([kind], i) => {
      const pts = [];
      for (let k = 0; k <= n; k += 1) { const v = k * step; if (v >= cuts[i] - 1e-9 && v <= Math.min(cuts[i + 1], xmax) + 1e-9) pts.push([X(v), Y(Number(table[k]))]); }
      if (pts.length < 2) return "";
      const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
      return `<polygon class="prm-cf is-${kind}" points="${pts[0][0].toFixed(1)},${Y(0).toFixed(1)} ${line} ${pts[pts.length - 1][0].toFixed(1)},${Y(0).toFixed(1)}"/><polyline class="prm-cl is-${kind}" points="${line}"/>`;
    }).join("");
    const yTicks = Array.from({length: Math.round(ymax / yStep) + 1}, (_, i) => i * yStep)
      .map((v) => `<line class="prm-grid" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="prm-yl" x="${L - 5}" y="${(Y(v) + 3.5).toFixed(1)}">${v ? `$${v}M` : "$0"}</text>`).join("");
    const xStep = [5, 10, 25, 50].find((s) => xmax / s <= 5) || 100;
    const xTicks = Array.from({length: Math.floor(xmax / xStep) + 1}, (_, i) => i * xStep)
      .map((v) => `<text class="prm-xl" x="${X(v).toFixed(1)}" y="${H - 4}">${v ? `$${v}M` : "$0"}</text>`).join("");
    let mark = "";
    if (at != null && at >= 0 && at <= xmax + 1e-9) {
      const k = Math.max(0, Math.min(n, Math.round(at / step))), v = Number(table[k]) || 0;
      mark = `<line class="prm-at" x1="${X(k * step).toFixed(1)}" x2="${X(k * step).toFixed(1)}" y1="${T}" y2="${Y(0).toFixed(1)}"/><circle class="prm-dot" cx="${X(k * step).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3.5"/>`;
    }
    host?.classList.add("has-curve");
    const head = words ? `<span class="prm-curve-read">${words}</span>` : `<b>Luxury tax a deal adds in ${esc(short(season))}</b><span>by his first-year salary</span>`;
    box.innerHTML = `<div class="prm-curve-head">${head}</div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Luxury tax added in ${season}: ${money(table[n])} at a first-year salary of ${money(xmax)}`)}">${yTicks}${bands}${xTicks}${mark}</svg>`;
  }

  // ------------------------------------------------------------------------------------------ the readout
  // His first-year salary at a point on the bar: the tax it adds that season and the line it is past.
  function readout(row, salary) {
    const z = zonesFor(row);
    const step = Number(row.tax_step_millions) || 0.5;
    const table = row.tax_table || [];
    const k = Math.max(0, Math.min(table.length - 1, Math.round(salary / step)));
    const at = k * step;
    const tax = Number(table[k] || 0);
    const where = at > z.second_apron ? "over the second apron" : at > z.first_apron ? "over the first apron" : at > z.tax_line ? "over the tax line" : "under the tax line";
    const payout = row.payout_from_millions != null && at > Number(row.payout_from_millions) && Number(row.payout_millions) > 0
      ? ` (${money(row.payout_millions)} of it the tax payout you give up)` : "";
    const head = `${lastName(row.name)} at ${money(at)}`;
    if (at > z.end + 1e-9) return `<b>${esc(head)}</b>: more than his rights allow (${esc(money(z.end))}).`;
    return `<b>${esc(head)}</b>: ${esc(where)} in ${esc(short(row.season))}${tax > 0.005 ? `, adds ${esc(money(tax))} in tax${esc(payout)}` : ", no tax"}.`;
  }

  function showTip(el, bar, clientX) {
    const inst = el.__prm, rows = inst.data?.players || [];
    const row = rows.find((r) => String(r.player_id) === bar.dataset.prmBar);
    const tip = el.querySelector(".prm-tip");
    if (!row || !tip) return;
    const box = bar.getBoundingClientRect();
    const x = clientX == null ? box.left + box.width * Math.min(1, zonesFor(row).end / scaleOf(rows)) : clientX;
    const f = box.width ? Math.max(0, Math.min(1, (x - box.left) / box.width)) : 0;
    const words = readout(row, f * scaleOf(rows));
    tip.innerHTML = words;
    tip.hidden = false;
    drawCurve(el, row.season, f * scaleOf(rows), words);
    const host = el.querySelector(".prm")?.getBoundingClientRect();
    if (host) tip.style.top = `${(box.bottom - host.top + 6).toFixed(0)}px`;
    el.querySelectorAll(".prm-row.is-read").forEach((n) => n.classList.remove("is-read"));
    bar.closest(".prm-row")?.classList.add("is-read");
  }
  function hideTip(el) {
    const tip = el.querySelector(".prm-tip");
    if (tip) tip.hidden = true;
    const first = el.__prm?.data?.players?.[0]?.season;
    if (first) drawCurve(el, first, null);
    el.querySelectorAll(".prm-row.is-read").forEach((n) => n.classList.remove("is-read"));
  }

  function wire(el) {
    el.addEventListener("pointermove", (event) => {
      const bar = event.target.closest?.("[data-prm-bar]");
      if (el.__prm?.pin) return;
      if (bar) showTip(el, bar, event.clientX); else hideTip(el);
    });
    el.addEventListener("pointerleave", () => { if (!el.__prm?.pin) hideTip(el); });
    el.addEventListener("click", (event) => {
      const inst = el.__prm;
      if (!inst) return;
      const bar = event.target.closest?.("[data-prm-bar]");
      if (bar) {
        inst.pin = inst.pin === bar.dataset.prmBar ? "" : bar.dataset.prmBar;
        inst.pinX = event.clientX;
        if (inst.pin) showTip(el, bar, event.clientX); else hideTip(el);
        return;
      }
      const pick = event.target.closest?.("[data-prm-pick]");
      if (pick && inst.opts.planner) {
        const row = (inst.data?.players || []).find((r) => String(r.player_id) === pick.dataset.prmPick);
        if (!row) return;
        inst.plan = {save: app()?.currentSave || "", playerId: row.player_id, name: row.name,
          aav: Math.round((Number(row.salary_millions) || 10) * 2) / 2, years: 2};
        replan(el);
        return;
      }
      const years = event.target.closest?.("[data-prm-years]");
      if (years && inst.plan) { inst.plan.years = Number(years.dataset.prmYears); replan(el); return; }
      if (event.target.closest?.("[data-prm-clear]")) {
        inst.plan = null; lastPlan = null;
        inst.opts = {...inst.opts, playerId: "", draft: null};
        request(el);
      }
    });
    el.addEventListener("change", (event) => {
      const input = event.target.closest?.("[data-prm-aav]");
      const inst = el.__prm;
      if (input && inst?.plan) { inst.plan.aav = Math.max(0, Math.round((Number(input.value) || 0) * 10) / 10); replan(el); }
    });
    el.addEventListener("keydown", (event) => {
      const bar = event.target.closest?.("[data-prm-bar]");
      if (bar && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); showTip(el, bar, null); }
      if (event.key === "Escape" && el.__prm) { el.__prm.pin = ""; hideTip(el); }
    });
  }

  function replan(el) {
    const inst = el.__prm, plan = inst.plan;
    lastPlan = {...plan};
    inst.opts = {...inst.opts, playerId: plan.playerId, draft: {aav: plan.aav, years: plan.years}};
    request(el);
  }

  globalThis.PayrollRoom = {mount, follow, readout, zonesFor};
})();
