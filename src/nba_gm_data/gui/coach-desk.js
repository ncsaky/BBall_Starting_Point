// A coach's alternative to Healthy, plus a quiet invitation to discuss a stagger.
// The interval counts team games, never days spent browsing. No simulation stops.
(() => {
  "use strict";
  const levels = {off: ["Only when I ask", Infinity], rare: ["Rarely", 15], normal: ["Occasionally", 8], often: ["Often", 3]};
  const esc = value => escapeHtml(String(value ?? ""));
  const store = new Map();
  const key = () => "coach-desk:v1:" + JSON.stringify([state.currentSave, state.data.dashboard?.team?.id]);
  function preferences() {
    try { return store.get(key()) || JSON.parse(localStorage.getItem(key())) || {}; }
    catch { return store.get(key()) || {}; }
  }
  function change(fields) {
    const value = {...preferences(), ...fields};
    store.set(key(), value);
    try { localStorage.setItem(key(), JSON.stringify(value)); } catch {}
  }
  const pair = note => [...note.ids].sort().join("|");
  function due(note, prefs) {
    if (!note?.suggest || note.mode !== "auto" || prefs.level === "off") return false;
    if (note.season !== prefs.season || note.games < prefs.last) return true;
    const gap = note.games - prefs.last;
    if (prefs.declined === pair(note) && gap < 15) return false;
    return gap >= (levels[prefs.level] || levels.normal)[1];
  }
  function context() {
    const dash = state.data.dashboard;
    const head = dash?.staff_slots?.find(s => s.slot === "head_coach");
    if (!head || !dash.coach_note) return null;
    const data = dash.coach_note;
    const rows = dash.rotation || [];
    const players = (data.ids || []).map(id => rows.find(r => r.id === id));
    const valid = players.length === 2 && players.every(r => r && !r.next_out && !r.out_reason && r.plan_minutes >= 15
      && (r.next_minutes == null || r.next_minutes >= 12));
    const note = valid && ["regular_season", "play_in", "playoffs"].includes(dash.phase) ? data : null;
    return {dash, head, rows, players, note, invite: due(note, preferences())};
  }
  function label() {
    const ctx = context();
    if (!ctx) return "";
    return 'Coach’s plan' + (ctx.invite ? '<span class="cd-notice">Rotation idea</span>' : '');
  }
  function button() {
    if (!label()) return "";
    return '<button type="button" class="depth-scope-tool" data-coach-desk>' + label() + '</button>';
  }
  function refresh() {
    document.querySelectorAll("[data-coach-desk]").forEach(el => { el.innerHTML = label(); });
  }
  const minute = value => Math.round(Number(value) || 0);
  function comparison(row) {
    if (row.coach_plan_minutes == null) return "";
    const value = minute(row.coach_plan_minutes), delta = value - minute(row.plan_minutes);
    return '<span class="cd-delta" title="Coach compared with your saved Healthy minutes. No changes applied.">' +
      value + ' min <b>' + (delta ? (delta > 0 ? '+' : '−') + Math.abs(delta) : 'Same') + '</b></span>';
  }
  const short = name => String(name || "").split(" ").slice(1).join(" ") || String(name || "");
  const gap = (from, to) => {
    const a = minute(from), b = minute(to);
    return '<td data-v="' + (b - a) + '" class="' + (a === b ? '' : a < b ? 'cd-up' : 'cd-down') + '">' + (a === b ? '—' : b > a ? '+' + (b - a) : '−' + (a - b)) + '</td>';
  };
  // One table for every comparison: the minutes now, the other plan, a white mark for "now" on its bar.
  function table(players, from, to, labels, locks = false) {
    const rows = players.filter(p => p[from] > 0 || p[to] > 0)
      .sort((a, b) => b[to] - a[to] || b[from] - a[from] || a.name.localeCompare(b.name));
    const head = ["Player", labels[0], "0 – 48 min", labels[1], "Change"].map((label, i) => i === 2 ? '<th>' + label + '</th>' :
      '<th><button type="button" data-cd-sort="' + i + '">' + esc(label) + '</button></th>').join("");
    const locked = p => locks && p.locked;
    const body = rows.map(p => '<tr' + (locked(p) ? ' class="cd-locked"' : '') + '><th scope="row">' + esc(p.name) + '</th><td data-v="' + p[from] + '">' + p[from] +
      '</td><td><span class="cd-track"><i style="width:' + p[to] / 48 * 100 + '%"></i><b style="left:' + p[from] / 48 * 100 +
      '%"></b></span></td><td data-v="' + p[to] + '">' + p[to] + '</td>' +
      (locked(p) ? '<td data-v="0" class="cd-lockmark">Locked</td>' : gap(p[from], p[to])) + '</tr>').join("");
    return '<table class="cd-plan" data-no-sort><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
  }
  function sort(button) {
    const tableNode = button.closest("table"), column = Number(button.dataset.cdSort);
    const up = button.getAttribute("aria-sort") === "descending";
    tableNode.querySelectorAll("[data-cd-sort]").forEach(other => other.removeAttribute("aria-sort"));
    button.setAttribute("aria-sort", up ? "ascending" : "descending");
    const value = row => column ? Number(row.children[column].dataset.v) : row.children[0].textContent;
    const rows = [...tableNode.tBodies[0].rows].sort((a, b) => column ? value(b) - value(a) : value(a).localeCompare(value(b)));
    if (up) rows.reverse();
    rows.forEach(row => tableNode.tBodies[0].append(row));
  }
  // Why the changes in the table happen: the server names only what is true of them (coach_desk.reasons).
  function why(data, from, to) {
    const list = ids => ids.map(p => esc(p.name)).join(", ");
    const lines = (data.reasons || []).map(reason => {
      if (!reason.habit) {
        const others = reason.others.map(p => esc(p.name)).join(" and ");
        return '<li><b>' + esc(reason.player.name) + '</b> ' + (reason.player.minutes < 0 ?
          'He puts ' + others + ' ahead of him.' : 'He puts him ahead of ' + others + '.') + '</li>';
      }
      const more = reason.players.filter(p => p.minutes > 0), less = reason.players.filter(p => p.minutes < 0);
      return '<li><b>' + esc(reason.habit) + '</b> ' + [more.length ? 'more ' + list(more) : '', less.length ? 'less ' + list(less) : ''].filter(Boolean).join('; ') + '</li>';
    }).join("");
    if (lines) return '<ul class="cd-why">' + lines + '</ul>';
    // He is already setting the minutes: there is nothing of yours to differ from.
    if (from === "yours" && data.handover_blocked === "He is already setting your minutes.") return "";
    const same = data.players.every(p => Math.abs(p[to] - p[from]) < 3);
    return same ? '<ul class="cd-why"><li>' + (from === "yours" ? "He’d run it about the way you do." : "About the same plan.") + '</li></ul>' : '';
  }
  function planSection(data, preview) {
    if (preview) {
      const players = data.players.map(p => ({...p, after: p.handover ?? p.yours}));
      return '<h3>Your unlocked minutes, his way</h3>' + table(players, "yours", "after", ["Now", "After"], true) +
        '<div class="cd-actions"><button data-cd-apply>Apply</button><button data-cd-back>Cancel</button></div>' +
        '<small>Locked players, zeroes and your starting five stay.</small>';
    }
    const action = data.can_undo ? '<div class="cd-actions"><button data-cd-undo>Undo hand-over</button></div>' :
      data.handover_blocked ? '<small>' + esc(data.handover_blocked) + '</small>' :
      '<div class="cd-actions"><button data-cd-preview>Give him my unlocked minutes…</button></div>';
    return '<h3>Full-strength rotation</h3>' + why(data, "yours", "coach") + table(data.players, "yours", "coach", ["Yours", "His"]) + action;
  }
  const request = (name, fields = {}) => action(name, {...savePayload(), team: userTeam(), ...fields});
  function report(ctx) {
    const {note:n, players:p} = ctx;
    if (!n) return '<section><h3>Rotation check</h3><p>No recommendation right now. I’ll look at how we score when our two leading playmakers rest. I need at least five games with both playing and 30 minutes with both sitting.</p></section>';
    const names = p.map(row => esc(row.name)).join(' and ');
    const subject = n.mode === 'stagger' ? 'Stagger is on' : n.mode === 'together' ? 'Together is on' :
      n.suggest ? 'I’d stagger their minutes' : 'I’d keep the rotation';
    const read = n.mode !== 'auto' ? 'Your pairing instruction takes priority for ' + names + '.' : n.suggest ?
      'We’ve struggled to score when ' + names + ' both sit. With your current rotation, I’d keep one of them out there more often.' :
      'I don’t see enough reason to separate ' + names + ' right now.';
    const body = ['At least one on', 'Both resting'].map((text,i) =>
      '<tr><th scope="row">'+text+'</th><td>'+n.minutes[i].toFixed(1)+'</td><td>'+n.points[i]+'</td><td><strong>'+n.rates[i].toFixed(1)+'</strong></td></tr>').join("");
    const benched = p.filter(row => row.coach_plan_minutes === 0).map(row => esc(row.name));
    const own = n.suggest && benched.length ? '<p>My own plan would sit ' + benched.join(' and ') + '.</p>' : '';
    return '<section><h3>'+subject+'</h3><p>'+read+'</p>'+own+'<h4>Team scoring · '+n.sample+' games together in our last '+n.window+'</h4>' +
      '<table><thead><tr><th>On court</th><th>Min</th><th>Pts</th><th>Pts / 48</th></tr></thead><tbody>'+body+'</tbody></table>' +
      '<p>Per game, they share <strong>'+n.together.toFixed(1)+' min</strong> and sit together for <strong>'+n.neither.toFixed(1)+' min</strong>.</p>' +
      (n.suggest && n.mode === 'auto' ? '<p><strong>Trade-off</strong> · Fewer stretches together. Minute targets stay the same. Stagger stays on until you change it in Fit.</p>' +
      '<div class="cd-actions"><button data-cd-approve>Approve stagger</button><button data-cd-pass>Decline</button></div>' : '') +
      '<small>They lead the available rotation in assists per game. Different opponents and bench units can affect these numbers.</small></section>';
  }
  function dialog(title, kicker, tools = "") {
    const dlg = document.createElement("dialog");
    dlg.id = "coach-desk";
    dlg.setAttribute("aria-labelledby", "cd-heading");
    dlg.innerHTML = '<header><div><small>' + esc(kicker) + '</small><h2 id="cd-heading">' + esc(title) + '</h2></div>' + tools +
      '<button aria-label="Close" data-cd-close>×</button></header><div class="cd-status" role="status" hidden></div><div class="cd-content"></div>';
    dlg.message = text => { const line = dlg.querySelector(".cd-status"); line.textContent = text; line.hidden = !text; };
    dlg.querySelector("[data-cd-close]").onclick = () => dlg.close();
    dlg.onkeydown = e => { e.stopPropagation(); if (dlg.saving) e.preventDefault(); };
    dlg.oncancel = e => { if (dlg.saving) e.preventDefault(); };
    dlg.onclose = () => { dlg.remove(); refresh(); };
    document.body.append(dlg);
    dlg.showModal();
    return dlg;
  }
  async function load(dlg, fields) {
    try {
      const data = await request("coach_desk", fields);
      if (data?.status !== "ok") throw new Error(data?.reason || "His plan could not be read.");
      return dlg.isConnected ? data : null;
    } catch (error) {
      if (dlg.isConnected) dlg.message(error.message);
      return null;
    }
  }
  async function open() {
    if (state.simulationRunning || document.querySelector("#coach-desk")) return;
    const ctx = context();
    if (!ctx) return;
    const {note, head} = ctx;
    if (note?.suggest && note.mode === "auto" && (ctx.invite || preferences().level === "off")) {
      change({season:note.season,last:note.games,declined:null});
    }
    const options = Object.entries(levels).map(([id, [name]]) => '<option value="'+id+'">'+name+'</option>').join("");
    const dlg = dialog(head.name, "Head coach", '<label>Rotation advice <select>' + options + '</select></label>');
    dlg.querySelector(".cd-content").innerHTML = report(ctx) + '<section class="cd-planside"><p>Reading your roster…</p></section>';
    const side = dlg.querySelector(".cd-planside");
    let data = null;
    const paint = preview => { side.innerHTML = planSection(data, preview); };
    const select = dlg.querySelector("select");
    select.value = preferences().level || "normal";
    select.onchange = () => {
      change({level: select.value});
      const wait = levels[select.value][1];
      dlg.message((isFinite(wait) ? 'I’ll flag a new idea at most once every ' + wait + ' team games.' : 'Open Coach’s plan whenever you want advice.') + ' I won’t pause a sim.');
    };
    const write = async (fields, done) => {
      if (state.simulationRunning) return dlg.message("Wait until the simulation stops.");
      dlg.saving = true;
      dlg.querySelectorAll('button,select').forEach(el => el.disabled = true);
      try {
        const result = await request("coach_handover", fields);
        if (result?.status !== "updated") throw new Error(result?.reason || "Your minutes were not changed.");
        state.data.dashboard = result.dashboard;
        renderDashboard();
        data = await load(dlg);
        if (data) paint(false);
        showToast(done);
      } catch (error) {
        dlg.message(error.message);
      } finally {
        dlg.saving = false;
        dlg.querySelectorAll('button,select').forEach(el => el.disabled = false);
      }
    };
    dlg.addEventListener("click", async e => {
      e.stopPropagation();
      if (dlg.saving) return;
      if (e.target === dlg && !dlg.matches(':hover')) { dlg.close(); return; }
      if (e.target.matches("[data-cd-sort]")) return sort(e.target);
      if (e.target.matches("[data-cd-preview]")) return paint(true);
      if (e.target.matches("[data-cd-back]")) return paint(false);
      if (e.target.matches("[data-cd-apply]")) return write({op: "apply"}, "He has your unlocked minutes.");
      if (e.target.matches("[data-cd-undo]")) return write({op: "undo"}, "Your minutes are back as they were.");
      if (e.target.matches("[data-cd-pass]")) {
        change({season:note.season,last:note.games,declined:pair(note)});
        dlg.close();
        return;
      }
      if (!e.target.matches("[data-cd-approve]")) return;
      if (state.simulationRunning || note.mode !== "auto") return dlg.message("The rotation changed. Reopen the coach’s plan.");
      dlg.saving = true;
      dlg.querySelectorAll('button,select').forEach(el => el.disabled = true);
      dlg.message("Saving stagger…");
      try {
        const [a,b] = note.ids;
        const saved = await globalThis.PairFit.setMode(a,b,"stagger");
        if (saved?.status !== "updated") throw new Error(saved?.reason || "Could not save the pairing.");
        note.mode = "stagger";
        globalThis.HomeDepth?.clearFit?.();
        dlg.saving = false;
        dlg.close();
        showToast("Stagger saved. You can change it under Fit.");
      } catch (error) {
        dlg.message(error.message);
        dlg.saving = false;
        dlg.querySelectorAll('button,select').forEach(el => el.disabled = false);
      }
    });
    data = await load(dlg);
    if (data) paint(false);
    else if (dlg.isConnected) side.innerHTML = "";
  }
  // How a head coach (a candidate, or your own before you re-sign him) would play this roster. Read-only.
  async function compare(staffId) {
    if (state.simulationRunning || document.querySelector("#coach-desk")) return;
    const dlg = dialog("Reading your roster…", "His rotation on your roster");
    dlg.classList.add("cd-one");
    dlg.addEventListener("click", e => {
      e.stopPropagation();
      if (e.target === dlg && !dlg.matches(':hover')) return dlg.close();
      if (e.target.matches("[data-cd-sort]")) sort(e.target);
    });
    // A candidate's plan has a switch: everyone healthy, or without your best player. Nothing is saved.
    const show = async without => {
      const data = await load(dlg, {staff_id: staffId, ...(without ? {without: true} : {})});
      if (data) paint(data);
    };
    dlg.addEventListener("click", e => {
      const choice = e.target.closest("[data-cd-without]");
      if (choice && choice.getAttribute("aria-pressed") !== "true") show(choice.dataset.cdWithout === "1");
    }, true);
    const paint = data => {
    dlg.querySelector("#cd-heading").textContent = data.coach.name;
    const own = data.coach.current;
    const from = own ? "yours" : "current";
    const labels = own ? ["Yours", "His"] : [short(data.current_name) || "Now", short(data.coach.name)];
    const players = own ? data.players : data.players.map(p => ({...p}));
    const choice = (value, label) => '<button type="button" data-cd-without="' + value + '" aria-pressed="' +
      (data.without === Boolean(value)) + '">' + esc(label) + '</button>';
    const switcher = data.best_player ? '<div class="cd-switch" role="group" aria-label="Who is available">' +
      choice(0, "Everyone healthy") + choice(1, "Without " + data.best_player) + '</div>' : '';
    dlg.querySelector(".cd-content").innerHTML = '<section>' + switcher + (data.without ? '' : why(data, from, "coach")) +
      table(players, from, "coach", labels) + '<small>Changes with health and trades.</small></section>';
    };
    await show(false);
  }
  const compareButton = staffId => '<button type="button" class="cd-compare" data-coach-compare="' + esc(staffId) + '">How would he play my roster?</button>';
  globalThis.document?.addEventListener("click", e => {
    const target = e.target.closest?.("[data-coach-compare]");
    if (!target) return;
    e.preventDefault();
    e.stopPropagation();
    compare(target.dataset.coachCompare);
  }, true);
  globalThis.CoachDesk = {button, open, compare, compareButton, comparison, due, refresh};
})();
