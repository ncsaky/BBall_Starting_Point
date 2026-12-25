/* keep-both.js (pass 11): "can I keep both?" in the Payroll window.

   One row for each of your players whose deal ends this season or next, with the price the game expects. Tick some and
   drag their prices: they join the payroll chart beside the signed money, and one line per season says what that does
   (tax bill, the aprons, players signed). A sketch: every number but the price range is the server's rule code on a
   copy (action "payroll_room", kind "keep"), nothing is written, and closing the window forgets it. The "Limits" tab is
   the payroll room's one-player planner (payroll-room.js), as before. */
(() => {
  "use strict";

  const esc = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const money = (v) => `$${Number(v).toFixed(1)}M`;
  const short = (season) => String(season || "").replace(/^\d{2}(\d{2})-(\d{2})$/, "$1-$2");
  const app = () => (typeof state !== "undefined" ? state : globalThis.state);
  const OVER = {tax_line: "over the tax line", first_apron: "over the first apron", second_apron: "over the second apron"};
  const COLUMNS = [["name", "Player"], ["age", "Age"], ["overall", "Ovr"], ["price", "New deal"], ["years", "Yrs"]];
  const DEBOUNCE_MS = 300;

  let box = null;   // {el, chart, data, ticked: Map(id -> {aav, years}), sort, tab, asking, timer}
  let pending = "";   // the player whose talk was opened from here: Back from his page returns to Payroll

  const fresh = () => ({data: null, ticked: new Map(), sort: {key: "", down: true}, tab: "keep", asking: "", timer: 0, error: "", stamp: "", retried: false, dragging: false});

  // Opening Payroll again keeps the sketch; the server's stamp drops it once the date moves or a deal is signed.
  function reset() {
    pending = "";
    if (box?.timer) clearTimeout(box.timer);
    if (box) Object.assign(box, {asking: "", error: "", retried: false, dragging: false});
  }

  function takeReturn(key) {
    const id = /^(?:dashboard|signing):(.+)$/.exec(key || "")?.[1];
    if (!id || !pending) return false;
    const hit = pending === id;
    pending = "";
    return hit;
  }

  function mount(el, options = {}) {
    if (!el) return;
    box = box && box.save === (app()?.currentSave || "") ? box : {...fresh(), save: app()?.currentSave || ""};
    box.el = el;
    box.chart = options.chart || null;
    el.classList.add("kb-host");
    if (!el.__kbWired) { wire(el); el.__kbWired = true; }
    render();
    request();
  }

  const picks = () => [...box.ticked].map(([player_id, v]) => ({player_id, aav: v.aav, years: v.years}));

  function request() {
    const mine = box;
    if (!mine) return;
    clearTimeout(mine.timer);
    if (app()?.simulationRunning) { mine.timer = setTimeout(request, 1500); return; }
    if (typeof globalThis.action !== "function" || typeof globalThis.savePayload !== "function") return;
    const sent = picks(), key = JSON.stringify(sent);
    mine.asking = key;
    mine.el.classList.add("is-waiting");
    globalThis.action("payroll_room", {...globalThis.savePayload(), kind: "keep", picks: sent}).then((data) => {
      if (box !== mine || mine.asking !== key) return;
      if (!data?.players) { failed(mine, key); return; }
      mine.asking = "";
      mine.error = "";
      mine.retried = false;
      mine.el.classList.remove("is-waiting");
      const stale = mine.stamp && mine.stamp !== data.stamp && mine.ticked.size;
      mine.stamp = data.stamp;
      if (stale) { mine.ticked.clear(); request(); return; }
      mine.data = data;
      if (mine.dragging) return;   // drawn when the slider is let go
      render();
      drawChart();
    }, () => failed(mine, key));
  }

  // A league still loading answers with a failure once: ask again by itself, then offer a button.
  function failed(mine, key) {
    if (box !== mine || mine.asking !== key) return;
    mine.asking = "";
    mine.el.classList.remove("is-waiting");
    if (!mine.retried) { mine.retried = true; mine.timer = setTimeout(request, 2000); return; }
    mine.error = "This could not be worked out right now.";
    render();
  }
  const later = () => { clearTimeout(box.timer); box.timer = setTimeout(request, DEBOUNCE_MS); };

  // The chart beside the table, with the ticked deals that the rules allow in it.
  function drawChart() {
    if (!box?.chart) return;
    const accepted = (box.data?.deals || []).filter((d) => d.ok && box.ticked.has(d.player_id));
    const names = new Map((box.data?.players || []).map((p) => [p.player_id, p.name]));
    box.chart(accepted.map((d) => ({...d, name: names.get(d.player_id) || ""})));
  }

  // One season's consequences: only what the deals change or cross.
  function seasonLine(row, shut) {
    const parts = [];
    const bill = Number(row.tax_bill_millions || 0), was = Number(row.tax_bill_before_millions || 0);
    if (bill > 0.005) parts.push(`tax bill ${money(bill)}${Math.abs(bill - was) > 0.05 && was > 0.005 ? ` (was ${money(was)})` : ""}`);
    const top = (row.over || [])[row.over.length - 1];
    if (top) {
      const crossed = (row.crossed || []).includes(top);
      const words = `${OVER[top]}${shut?.[top] ? `: ${shut[top]}` : ""}`;
      parts.push(crossed ? `<em>now ${esc(words)}</em>` : esc(words));
    } else parts.push("under the tax line");
    if (row.past_hard_cap) parts.push("<em>past your hard cap</em>");
    parts.push(`${row.signed} signed`);
    const text = `<b>${esc(short(row.season))}</b> ${parts.join(" · ")}`;
    return `<p class="kb-line" title="${text.replace(/<[^>]+>/g, "")}">${text}</p>`;
  }

  function summary() {
    const data = box.data;
    if (box.error) return `<p class="kb-line is-bad" role="alert">${esc(box.error)} <button type="button" class="ui-command" data-kb-retry>Try again</button></p>`;
    if (!data) return `<p class="kb-line">Working out your players' next deals…</p>`;
    if (!box.ticked.size) return `<p class="kb-line">Tick players to add them to the payroll.</p>`;
    return (data.seasons || []).map((row) => seasonLine(row, data.shut)).join("") || `<p class="kb-line">No ticked deal can be paid.</p>`;
  }

  function sorted(rows) {
    const {key, down} = box.sort;
    if (!key) return rows;
    const value = (r) => key === "name" ? String(r.name) : key === "price" ? Number(box.ticked.get(r.player_id)?.aav ?? r.price_millions)
      : key === "years" ? Number(box.ticked.get(r.player_id)?.years ?? r.years) : Number(r[key]);
    return [...rows].sort((a, b) => {
      const x = value(a), y = value(b);
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * (down ? -1 : 1);
    });
  }

  const whole = (v) => `$${Number(v) >= 10 ? Math.round(v) : Number(v).toFixed(1)}M`;

  function rowMarkup(row) {
    const id = esc(row.player_id), pick = box.ticked.get(row.player_id);
    const deal = (box.data?.deals || []).find((d) => d.player_id === row.player_id);
    const refused = pick && deal && !deal.ok ? deal : null;
    // What he should cost: a range, never one number.
    const figure = row.low_millions == null ? "no estimate"
      : row.capped ? `${whole(row.high_millions)} (his max)`
      : whole(row.low_millions) === whole(row.high_millions) ? whole(row.low_millions) : `${whole(row.low_millions)} to ${whole(row.high_millions)}`;
    const note = row.free_agent ? "your free agent" : row.option || `ends ${short(row.ends)}`;
    const under = refused
      ? `<small class="kb-refused" title="${esc(refused.reason)}">Not counted</small>`
      : `<small title="${esc(note)}">${esc(note)}</small>`;
    let price;
    if (!pick) {
      price = `<span class="kb-figure">${esc(figure)}</span>`;
    } else {
      let second = String(refused?.short_reason || ""), hover = refused?.reason || "";
      if (!refused) {
        const cost = deal?.ok && deal.cost_millions != null ? `${money(deal.cost_millions)} ${deal.cost_taxed ? "with tax" : "no tax"}` : "";
        const moved = row.low_millions != null && (pick.aav < row.low_millions - 0.05 || pick.aav > row.high_millions + 0.05);
        second = [cost, moved ? `exp. ${figure}` : ""].filter(Boolean).join(" · ");
        hover = cost ? `Letting him go would save ${money(deal.cost_millions)} in ${short(deal.start_season)}${deal.cost_taxed ? ", salary and tax" : ""}.` : "";
      }
      price = `<span class="kb-price"><input type="range" min="${row.min_millions}" max="${row.max_millions}" step="0.1" value="${pick.aav}" data-kb-price="${id}" aria-label="${esc(`${row.name}, salary a season`)}" /><span class="kb-amount">$<input type="text" inputmode="decimal" value="${Number(pick.aav).toFixed(1)}" data-kb-amount="${id}" aria-label="${esc(`${row.name}, salary in millions`)}" />M</span></span><small${refused ? ` class="kb-refused"` : ""} title="${esc(hover)}">${esc(second)}</small>`;
    }
    const years = pick
      ? `<select data-kb-years="${id}" aria-label="${esc(`${row.name}, years`)}">${[1, 2, 3, 4, 5].map((n) => `<option${n === pick.years ? " selected" : ""}>${n}</option>`).join("")}</select>`
      : esc(row.years);
    return `<tr class="${[pick ? "is-ticked" : "", refused ? "is-refused" : ""].join(" ").trim()}">
      <td class="kb-tick"><input type="checkbox" data-kb-tick="${id}"${pick ? " checked" : ""} aria-label="${esc(`Add ${row.name}`)}" /></td>
      <td class="kb-name"><div><span class="kb-face">${row.headshot_url ? `<img src="${esc(row.headshot_url)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : ""}</span><span class="kb-who"><b title="${esc(row.name)}">${esc(row.name)}</b>${under}</span></div></td>
      <td>${esc(row.age)}</td><td>${esc(row.overall)}</td>
      <td class="kb-deal">${price}</td>
      <td class="kb-years">${years}</td>
      <td class="kb-talk"${row.no_talk ? ` title="${esc(row.no_talk)}"` : ""}><button type="button" class="ui-command" data-kb-talk="${id}"${row.no_talk ? " disabled" : ""}>Talk</button></td></tr>`;
  }

  function table() {
    const rows = box.data?.players || [];
    if (!box.data) return "";
    if (!rows.length) return `<p class="kb-line">No deal of yours ends this season or next.</p>`;
    const head = COLUMNS.map(([key, label]) => `<th scope="col" class="kb-${key}"><button type="button" data-kb-sort="${key}">${label}${box.sort.key === key ? `<i aria-hidden="true">${box.sort.down ? "▾" : "▴"}</i>` : ""}</button></th>`).join("");
    const cols = ["tick", "name", "age", "overall", "price", "years", "talk"].map((key) => `<col class="kb-col-${key}" />`).join("");
    return `<div class="kb-scroll"><table class="kb-table"><colgroup>${cols}</colgroup><thead><tr><th class="kb-tick"></th>${head}<th class="kb-talk"></th></tr></thead><tbody>${sorted(rows).map(rowMarkup).join("")}</tbody></table></div>`;
  }

  function render() {
    if (!box?.el) return;
    const el = box.el;
    const room = box.tab === "limits";
    const scroll = el.querySelector(".kb-scroll")?.scrollTop || 0;
    const focused = document.activeElement?.closest?.("[data-kb-tick], [data-kb-years], [data-kb-price], [data-kb-amount], [data-kb-sort], [data-kb-tab]");
    const keep = focused && el.contains(focused) ? ["kbTick", "kbYears", "kbPrice", "kbAmount", "kbSort", "kbTab"].filter((k) => focused.dataset[k] != null)
      .map((k) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${CSS.escape(focused.dataset[k])}"]`)[0] : "";
    const typed = focused?.dataset.kbAmount != null ? focused.value : null;   // half-typed figures survive a redraw
    const tabs = [["keep", "Keep"], ["limits", "Limits"]].map(([key, label]) => `<button type="button" class="ui-command" role="tab" aria-selected="${box.tab === key}" data-kb-tab="${key}">${label}</button>`).join("");
    el.innerHTML = `<div class="kb-tabs" role="tablist">${tabs}</div>${room ? `<div class="kb-limits" data-kb-limits></div>` : `<div class="kb-summary${(box.data?.seasons || []).length > 1 ? " is-two" : ""}" aria-live="polite">${summary()}</div>${table()}`}`;
    if (room) globalThis.PayrollRoom?.mount(el.querySelector("[data-kb-limits]"), {planner: true});
    const list = el.querySelector(".kb-scroll");
    if (list) list.scrollTop = scroll;
    const back = keep ? el.querySelector(keep) : null;
    if (back && typed != null) back.value = typed;
    back?.focus({preventScroll: true});
  }

  // A price from the slider, the typed figure or the arrow keys: held to what the league allows.
  function setPrice(id, value) {
    const pick = box.ticked.get(id), row = box.data?.players?.find((p) => p.player_id === id);
    if (!pick || !row || !Number.isFinite(value)) return;
    pick.aav = Math.round(Math.min(row.max_millions, Math.max(row.min_millions, value)) * 10) / 10;
    box.el.querySelectorAll?.(`[data-kb-price="${CSS.escape(id)}"]`).forEach((slider) => { slider.value = pick.aav; });
    box.el.querySelectorAll?.(`[data-kb-amount="${CSS.escape(id)}"]`).forEach((input) => { input.value = pick.aav.toFixed(1); });
    later();
  }

  function talk(id) {
    pending = id;
    globalThis.closeModal?.();
    const free = (box?.data?.players || []).find((p) => p.player_id === id)?.free_agent;
    if (free && globalThis.freeAgencyCandidate?.(id)) globalThis.openFreeAgentNegotiation?.(id);
    else globalThis.dashboardPlayerCard?.(id);
  }

  function wire(el) {
    el.addEventListener("click", (event) => {
      const hit = (name) => event.target.closest?.(`[data-${name}]`);
      const tab = hit("kb-tab");
      if (tab) { box.tab = tab.dataset.kbTab; render(); return; }
      const sort = hit("kb-sort");
      if (sort) { const key = sort.dataset.kbSort; box.sort = {key, down: box.sort.key === key ? !box.sort.down : key !== "name"}; render(); return; }
      if (hit("kb-retry")) { box.error = ""; box.retried = true; render(); request(); return; }
      const open = hit("kb-talk");
      if (open && !open.disabled) talk(open.dataset.kbTalk);
    });
    el.addEventListener("change", (event) => {
      const tick = event.target.closest?.("[data-kb-tick]");
      const years = event.target.closest?.("[data-kb-years]");
      const amount = event.target.closest?.("[data-kb-amount]");
      if (amount) {
        const id = amount.dataset.kbAmount, value = parseFloat(String(amount.value).replace(/[$,M\s]/gi, ""));
        setPrice(id, Number.isFinite(value) ? value : box.ticked.get(id)?.aav);
        return;
      }
      if (tick) {
        const id = tick.dataset.kbTick, row = box.data?.players?.find((p) => p.player_id === id);
        if (tick.checked && row) box.ticked.set(id, {aav: row.price_millions, years: row.years});
        else box.ticked.delete(id);
      } else if (years) {
        const pick = box.ticked.get(years.dataset.kbYears);
        if (pick) pick.years = Number(years.value);
      } else return;
      render();
      request();
    });
    el.addEventListener("input", (event) => {
      const slider = event.target.closest?.("[data-kb-price]");
      if (slider) setPrice(slider.dataset.kbPrice, Number(slider.value));
    });
    el.addEventListener("keydown", (event) => {
      const field = event.target.closest?.("[data-kb-price], [data-kb-amount]");
      if (!field) return;
      if (event.key === "Enter") { event.preventDefault(); field.blur?.(); return; }
      const step = {ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1}[event.key];
      // Left and right still move the caret in the typed figure.
      if (!step || (field.dataset.kbAmount != null && (event.key === "ArrowLeft" || event.key === "ArrowRight"))) return;
      event.preventDefault();
      const id = field.dataset.kbPrice ?? field.dataset.kbAmount, pick = box.ticked.get(id);
      if (pick) setPrice(id, pick.aav + step * (event.shiftKey ? 1 : 0.1));
    });
    el.addEventListener("pointerdown", (event) => {
      if (!event.target.closest?.("[data-kb-price]")) return;
      box.dragging = true;
      globalThis.addEventListener?.("pointerup", () => { if (box) { box.dragging = false; later(); } }, {once: true});
    });
  }

  globalThis.KeepBoth = Object.freeze({mount, reset, seasonLine, takeReturn});
})();
