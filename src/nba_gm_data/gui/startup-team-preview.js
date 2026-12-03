/* startup-team-preview.js: beside the New Save team picker, what the chosen franchise looks like before you commit:
   its starting five (with the same overalls the first screen of a career shows), its payroll as one segmented bar (a
   segment per player, ticks at the cap, the tax line and the second apron) and its general manager, head coach and
   owner. The numbers come from the server's team_previews action (team_previews.py), built from the opening-day league. */
(() => {
  const root = () => document.getElementById("startupTeamPreview");
  const esc = (value) => (typeof escapeHtml === "function" ? escapeHtml(value) : String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const attr = (value) => (typeof escapeAttr === "function" ? escapeAttr(value) : esc(value));
  let teams = null;
  let loading = null;
  let failed = false;
  let wanted = "random";

  const millions = (value) => `$${Number(value).toFixed(Number(value) >= 100 ? 0 : 1)}M`;
  const overallColor = (value) => (typeof ratingInkColor === "function" ? ratingInkColor((Number(value) - 60) / 38 * 100) : "#fff");
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  function starters(row) {
    return `<ol class="stp-five" aria-label="Starting five">${(row.starters || []).map((p) => `<li>
      <span class="stp-face">${p.headshot_url ? `<img src="${attr(p.headshot_url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />` : ""}</span>
      <span class="stp-who"><b>${esc(p.name)}</b><small>${esc(p.position || "")}${p.age ? ` · ${Math.round(p.age)}` : ""}</small></span>
      <strong class="stp-ovr" style="color:${overallColor(p.overall)}" title="Overall rating">${Math.round(Number(p.overall) || 0)}</strong>
    </li>`).join("")}</ol>`;
  }

  // One scale for every team: the bar's full width is the league's highest payroll, so a longer bar is a bigger payroll.
  function leagueMax() {
    return Math.max(1, ...Object.values(teams || {}).map((team) => Number(team?.payroll?.total_millions) || 0));
  }

  function payroll(row) {
    const pay = row.payroll || {};
    const total = Number(pay.total_millions) || 0;
    const scale = leagueMax();
    const marks = [["Salary cap", pay.cap_millions, "cap"], ["Tax line", pay.tax_millions, "tax"], ["Second apron", pay.second_apron_millions, "apron"]]
      .filter(([, value]) => Number(value) > 0 && Number(value) <= scale);
    const segments = (pay.segments || []).map((seg) => `<i class="stp-seg${seg.dead ? " is-dead" : ""}" style="flex:${Number(seg.millions)} 0 0" title="${attr(`${seg.name} · ${millions(seg.millions)}`)}"></i>`).join("");
    const ticks = marks.map(([label, value, kind]) => `<s class="stp-tick is-${kind}" style="left:${clamp(Number(value) / scale * 100, 0, 100)}%" title="${attr(`${label} · ${millions(value)}`)}"></s>`).join("");
    const tax = Number(pay.tax_millions) || 0, cap = Number(pay.cap_millions) || 0;
    const status = tax && total > tax ? `${millions(total - tax)} over the tax line` : cap && total > cap ? `${millions(tax - total)} under the tax line` : cap ? `${millions(cap - total)} of cap room` : "";
    return `<div class="stp-pay" aria-label="Payroll">
      <div class="stp-pay-head"><b>Payroll</b><strong>${total ? millions(total) : "—"}</strong></div>
      <div class="stp-bar" role="img" aria-label="${attr(`Payroll ${millions(total)}, scaled to the league's highest at ${millions(scale)}${status ? `, ${status}` : ""}`)}"><span class="stp-segs" style="width:${clamp(total / scale * 100, 0, 100)}%">${segments}</span>${ticks}</div>
      <div class="stp-pay-foot"><span>${esc(status)}</span><span class="stp-key"><s class="is-cap"></s>Cap <s class="is-tax"></s>Tax <s class="is-apron"></s>Apron</span></div>
    </div>`;
  }

  // A person's traits: the telling ones as labelled bars, the rest in a drop-down. Only traits the engine uses.
  function bars(list) {
    return (list || []).map((t) => `<div class="stp-trait" title="${attr(t.help || "")}"><span class="stp-trait-label">${esc(t.label)}</span><span class="stp-trait-bar" role="meter" aria-label="${attr(t.label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Number(t.value)}"><i style="width:${clamp(Number(t.value), 0, 100)}%"></i></span><b>${esc(t.word || Math.round(t.value))}</b></div>`).join("");
  }

  function person(label, name, traits) {
    const main = traits?.main || [], more = traits?.more || [];
    return `<div class="stp-person"><div class="stp-person-head"><dt>${label}</dt><dd>${esc(name)}</dd></div>${main.length ? `<div class="stp-traits">${bars(main)}</div>` : ""}${more.length ? `<details class="stp-more"><summary>More</summary><div class="stp-traits">${bars(more)}</div></details>` : ""}</div>`;
  }

  function office(row) {
    const info = row.front_office || {};
    const rows = [["General manager", info.general_manager, info.gm_traits], ["Head coach", info.head_coach, info.coach_traits], ["Owner", info.owner, info.owner_traits]].filter(([, name]) => name);
    return rows.length ? `<dl class="stp-office">${rows.map(([label, name, traits]) => person(label, name, traits)).join("")}</dl>` : "";
  }

  function render() {
    const box = root();
    if (!box) return;
    const row = teams?.[wanted];
    if (wanted === "random") {
      box.innerHTML = `<p class="stp-empty">A random team. Pick one to see its starting five, payroll and front office.</p>`;
    } else if (failed) {
      box.innerHTML = `<p class="stp-empty">The team details could not load.</p>`;
    } else if (!row) {
      box.innerHTML = `<p class="stp-empty" role="status">Loading…</p>`;
    } else {
      box.innerHTML = `${starters(row)}${payroll(row)}${office(row)}`;
    }
    box.dataset.team = wanted;
  }

  function ensure() {
    if (teams || loading) return loading;
    loading = action("team_previews").then((result) => { teams = result?.teams || {}; failed = false; render(); })
      .catch(() => { failed = true; render(); })
      .finally(() => { loading = null; });
    return loading;
  }

  function show(abbrev) { wanted = abbrev || "random"; render(); }

  window.TeamPreview = Object.freeze({ensure, show, render});
})();
