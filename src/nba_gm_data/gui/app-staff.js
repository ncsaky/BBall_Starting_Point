/* app-staff.js: the staff room: hiring, firing, negotiations, budget. Split out of app.js (2026-11-30); loads after it, in index.html order. */
function expandedStaffMarkup(report, slots, market, {popup = false} = {}) {
  const portraits = coachPortraitAssignments(market);
  // Use the dashboard's raw slots, not the room's separate derived grades.
  const currentSlots = report.dashboard_staff_slots || slots.map(({grade, ...slot}) => slot);
  const dash = {...(state.data.dashboard || {}), staff:currentSlots, staff_slots:currentSlots, staff_budget:report.budget, staff_action_permissions:report.staff_action_permissions};
  state.data.dashboard = dash;
  // The Hire and fire pop-up lists only who can be hired, under the money line (user, 2026-12-07); your own staff are
  // fired from their coach cards on Home.
  const available = report.budget?.available_millions ?? null;
  const spreads = dash.staff_grade_spreads || {};
  const scale = staffGradeScale([...Object.values(spreads).flat(), ...market.flatMap((row) => row.grade_range || [staffGrade(row)])]);
  return `<div class="season-staff-management${popup ? " is-hiring-only" : ""}">
    ${popup ? "" : `<section class="season-staff-current" aria-label="Current coaching staff">${seasonStaffCard(dash, false, {actions:true, available})}</section>`}
    <section class="season-staff-market" aria-label="Available coaching staff">
      ${popup ? staffPayrollLine(dash, available) : ""}
      <header class="season-staff-market-head"><h3>Available Staff</h3><select id="staffSlot" aria-label="Filter available staff by role"><option value="">All roles</option>${["head_coach", "performance_lead", "development_lead", "scouting_lead"].map(slot => `<option value="${slot}" ${slot === state.staffSlot ? "selected" : ""}>${staffRoleLabel(slot)}</option>`).join("")}</select></header>
      <div class="season-staff-market-list" data-house-table="staff-market"><div class="season-staff-head" data-house-head>${houseHeader("staff-market", "name", "Staff Member")}${houseHeader("staff-market", "role", "Role", {title:"Sort by role, head coach first"})}${houseHeader("staff-market", "grade", "Grade")}${houseHeader("staff-market", "contract", "Asking Contract", {title:"Sort by asking salary per season"})}<span aria-hidden="true"></span></div>${market.map((row, order) => seasonStaffRowMarkup(row, portraits.get(staffIdentity(row)), {actions:true, candidate:true, permissions:report.staff_action_permissions, order, spreads, scale})).join("") || '<div class="empty">No available staff for this role.</div>'}</div>
    </section>
  </div>`;
}

let staffRoomRefreshId = 0;
async function refreshFilteredStaffRoom(target) {
  const requestId = ++staffRoomRefreshId;
  const currentSave = state.currentSave;
  const slot = state.staffSlot;
  const wasExpanded = target.classList.contains("season-staff-expanded");
  try {
    const room = await action("staff_room", {...savePayload(), team:userTeam(), slot:slot || undefined, limit:30});
    if (requestId !== staffRoomRefreshId || currentSave !== state.currentSave || slot !== state.staffSlot) return;
    state.data.staff = room;
    if (target.isConnected && wasExpanded === target.classList.contains("season-staff-expanded")) renderStaff(target);
  } catch (error) {
    if (requestId === staffRoomRefreshId && currentSave === state.currentSave) showToast(error.message || "Available staff could not be refreshed.", true);
  }
}

function renderStaff(target = els.content) {
  const room = state.data.staff || {};
  const report = room.team_report || {};
  const slots = report.gameplay_staff_slots || [];
  const market = [...(room.market?.candidates || [])].sort((a,b)=>Number(b.grade||0)-Number(a.grade||0));
  target.innerHTML = target.classList.contains("season-staff-expanded") ? expandedStaffMarkup(report, slots, market, {popup:Boolean(target.matches?.("[data-staff-room-modal]"))}) : `
    <div class="staff-workspace">
      <section class="section featured">
        <div class="section-head"><h3>Coaching Staff</h3><span>${money(report.budget?.annual_spend_millions)} / ${money(report.budget?.annual_budget_millions)}</span><span class="pill">${signedMoney(report.budget?.available_millions)} available</span></div>
        ${table(["Role", "Name", "Grade", "Contract", ""], slots, (row) => [rowLabel(row.slot || row.role), row.name, row.grade, `${money(row.contract?.annual_salary_millions)} × ${row.contract?.years_remaining || 0}`, `<button data-fire-slot="${escapeAttr(row.slot)}" ${staffActionAttributes(row.slot, "fire", report.staff_action_permissions)}>Fire</button>`])}
      </section>
      <section class="section">
        <div class="section-head">
          <h3>Staff Market</h3>
          <select id="staffSlot">
            <option value="">All roles</option>
            ${["head_coach", "development_lead", "scouting_lead", "performance_lead"].map((slot) => `<option value="${slot}" ${slot === state.staffSlot ? "selected" : ""}>${rowLabel(slot)}</option>`).join("")}
          </select>
        </div>
        ${table(["Name", "Role", "Grade", "Specialty", "Asking contract", ""], market, (candidate) => [candidate.name, rowLabel(candidate.slot), html(`<span class="staff-grade-cell"><i><b style="${performanceBarStyle(Number(candidate.grade||0))}"></b></i>${candidate.grade_range ? staffGradeText(candidate) : draftMetric(candidate.grade)}</span>`), candidate.archetype || "—", contractLabel(candidate.asking_salary_millions, candidate.asking_years || 2), html(`<button type="button" data-staff-id="${escapeAttr(candidate.id)}" ${staffActionAttributes(candidate.slot, "negotiate", report.staff_action_permissions)}>Negotiate</button>`)], "staff-market")}
      </section>
    </div>`;
  wireDashboardStaffCards(target);
  wireHouseTables(target);
  target.querySelector("#staffSlot").addEventListener("change", async (event) => {
    state.staffSlot = event.target.value;
    await refreshFilteredStaffRoom(target);
  });
  target.querySelectorAll("[data-staff-id]").forEach((button) => {
    button.addEventListener("click", () => openDashboardStaffNegotiation(button.dataset.staffId));
  });
  target.querySelectorAll("[data-fire-slot]").forEach((button) => {
    button.addEventListener("click", () => fireStaff(button.dataset.fireSlot, target));
  });
}

// Hire and fire as a pop-up from Home's staff card (user, 2026-12-07): the Team > Staff room, grown out of the card.
async function openStaffRoomModal() {
  state.modal = {kind: "staffRoom", title: "Hire and fire", subtitle: "", body: `<section class="season-command-panel season-staff-panel season-staff-expanded" data-staff-room-modal></section>`, flyFrom: ".season-home-staff-panel"};
  renderModal();
  standingsFlight(els.modalRoot?.querySelector(".modal-shell"), false, state.modal.flyFrom);
}

async function setStaffCardExpanded(expanded, card) {
  if (!card) return;
  card.classList.toggle("season-staff-expanded", expanded);
  if (!expanded) {
    card.innerHTML = seasonStaffCard(state.data.dashboard || {}, false);
    wireDashboardStaffCards(card);
    wireHouseTables(card);
    return;
  }
  if (!state.data.staff || String(state.data.staff.market?.slot || "") !== state.staffSlot) {
    card.innerHTML = `<div class="season-staff-expanded-loading">Loading staff room...</div>`;
    try {
      const currentSave = state.currentSave;
      state.data.staff = await action("staff_room", {...savePayload(), team:userTeam(), slot:state.staffSlot || undefined, limit:30});
      if (state.currentSave !== currentSave || !card.isConnected || !card.classList.contains("season-staff-expanded")) return;
    } catch (error) {
      if (card.isConnected && card.classList.contains("season-staff-expanded")) {
        card.innerHTML = `<div class="season-staff-expanded-loading">Staff room unavailable.</div>`;
      }
      showToast(error.message || String(error), true);
      return;
    }
  }
  if (card.isConnected && card.classList.contains("season-staff-expanded")) {
    renderStaff(card);
    GameInterface.enhance(card);
  }
}

async function negotiateStaff(staffId, slot, ask, years) {
  const result = await action("negotiate_staff", { ...savePayload(), team: userTeam(), staff_id: staffId, slot, salary_millions: ask, years, seed: 7 });
  const negotiation = result.negotiation;
  if (negotiation.accepted) {
    const hired = await action("hire_staff", { ...savePayload(), negotiation_id: negotiation.id });
    showToast(`Staff hire: ${hired.status}`);
    state.data.staff = hired.room;
  } else {
    showToast(negotiation.decision === "reject_season_limit" ? negotiation.notes : `Staff declined: ${negotiation.decision}`, true);
    state.data.staff = result.room;
  }
  renderStaff();
}

async function fireStaff(slot, target = els.content) {
  const currentSave = state.currentSave;
  const result = await action("fire_staff", { ...savePayload(), team: userTeam(), slot });
  if (currentSave !== state.currentSave) return;
  // A mutation response contains an unfiltered market. Keep the visible
  // filtered candidates until a matching room refresh has completed.
  state.data.staff = {...state.data.staff, team_report:result.room?.team_report || state.data.staff?.team_report};
  showToast(result.result?.notes || `Staff move: ${result.status}`, result.status !== "applied");
  await refreshFilteredStaffRoom(target);
}

function dashboardStaffCandidate(staffId) {
  return marketCandidates(state.data.staff?.market).find((candidate) => String(candidate.id || "") === String(staffId || ""));
}

function dashboardCurrentStaff(slot) {
  const dashStaff = staffRows(state.data.dashboard || {});
  const roomStaff = state.data.staff?.team_report?.gameplay_staff_slots || [];
  return [...roomStaff, ...dashStaff].find((staff) => String(staff.slot || staff.role || "") === String(slot || "")) || null;
}

function staffOfferInterestScore(salary, years, askingSalary, askingYears) {
  const salaryPart = 52 * Math.min(1.3, Math.max(0, Number(salary) || 0) / Math.max(Number(askingSalary) || 0, 0.1));
  const yearsPart = 16 * Math.min(1, Math.max(1, Number(years) || 1) / Math.max(1, Number(askingYears) || 1));
  return Math.round(clampNumber(salaryPart + yearsPart, 0, 100));
}

function staffOfferInterestBand(score) {
  return score < 40 ? "low" : score < 70 ? "medium" : "high";
}

function updateStaffOfferInterest(modal = state.modal) {
  if (!modal || modal.kind !== "staffNegotiation") return;
  const root = els.modalRoot.querySelector("[data-staff-offer-interest]");
  const salaryInput = els.modalRoot.querySelector("[data-staff-offer-salary]");
  const yearsInput = els.modalRoot.querySelector("[data-staff-offer-years]");
  const meter = root?.querySelector("[role='progressbar']");
  const bar = root?.querySelector("[data-staff-interest-bar]");
  const value = root?.querySelector("[data-staff-interest-value]");
  if (!root || !salaryInput || !yearsInput || !meter || !bar || !value) return;
  const salary = Math.min(Number(modal.maxOffer || 0), Math.max(0, Number(salaryInput.value) || 0));
  const years = clampNumber(Number(yearsInput.value) || 1, 1, 5);
  const score = staffOfferInterestScore(salary, years, modal.askingSalary, modal.askingYears);
  const band = staffOfferInterestBand(score);
  root.classList.remove("is-low", "is-medium", "is-high");
  root.classList.add(`is-${band}`);
  bar.style.width = `${score}%`;
  value.textContent = `${score}%`;
  meter.setAttribute("aria-valuenow", String(score));
  meter.setAttribute("aria-valuetext", `${score}% estimated interest`);
}

async function openDashboardStaffNegotiation(staffId) {
  const candidate = dashboardStaffCandidate(staffId);
  if (!candidate) return showToast("That staff candidate is no longer available.", true);
  const slot = String(candidate.slot || candidate.role_preference || "");
  const permission = staffActionPermission(slot);
  if (permission.can_negotiate === false) return showToast(permission.negotiate_reason, true);
  const current = dashboardCurrentStaff(slot);
  const currentSave = state.currentSave;
  const info = current?.id ? await action("coach_card", {...savePayload(), staff_id:current.id}) : {};
  if (state.currentSave !== currentSave || (current?.id && !info)) return;
  const currentCoach = info.staff || current;
  const budget = state.data.staff?.team_report?.budget || state.data.dashboard?.staff_budget || {};
  const currentSalary = staffAav(current || {});
  const spend = Number(budget.annual_spend_millions ?? staffBudgetSummary(staffRows(state.data.dashboard || {})).used ?? 0);
  const maxBudget = Number(budget.annual_budget_millions ?? staffBudgetSummary(staffRows(state.data.dashboard || {})).max ?? 0);
  const maxOffer = Math.max(0, Math.floor((maxBudget - Math.max(0, spend - currentSalary) + 0.000001) * 10) / 10);
  const askingSalary = Number(candidate.asking_salary_millions || staffAav(candidate) || 0);
  const askingYears = Number(candidate.asking_years || staffYears(candidate) || 1);
  const initialOffer = Math.min(Math.round(askingSalary * 10) / 10, maxOffer);
  const initialYears = Math.max(1, Math.min(5, askingYears));
  const initialInterest = staffOfferInterestScore(initialOffer, initialYears, askingSalary, askingYears);
  const initialInterestBand = staffOfferInterestBand(initialInterest);
  const upgrade = Number(staffGrade(candidate) || 0) - Number(staffGrade(currentCoach || {}) || 0);
  const currentPortraits = coachPortraitAssignments(staffRows(state.data.dashboard || {}));
  const candidatePortraits = coachPortraitAssignments(marketCandidates(state.data.staff?.market));

  state.modal = {
    kind: "staffNegotiation",
    title: "Staff Negotiation",
    staffId: String(candidate.id || ""),
    slot,
    maxOffer,
    askingSalary,
    askingYears,
    body: `<div class="staff-negotiation-profiles">
      <section aria-label="Candidate staff card">${coachProfileCardMarkup(candidate, candidatePortraits.get(staffIdentity(candidate)), {...info, staff:candidate}, {candidate:true, context:"Candidate", gradeChange:current ? upgrade : null})}${slot === "head_coach" && globalThis.CoachDesk ? CoachDesk.compareButton(candidate.id) : ""}</section>
      ${currentCoach ? `<div class="staff-negotiation-swap" role="img" aria-label="Hire ${escapeAttr(staffName(candidate))} to replace ${escapeAttr(staffName(currentCoach))}" title="Staff replacement"><svg viewBox="0 0 32 28" aria-hidden="true"><path d="M10 24V4m-6 6 6-6 6 6M22 4v20m-6-6 6 6 6-6"/></svg></div><section aria-label="Current staff card">${coachProfileCardMarkup(currentCoach, currentPortraits.get(staffIdentity(currentCoach)), info, {context:"Current coach"})}</section>` : `<p class="staff-negotiation-vacancy">This staff position is vacant.</p>`}
    </div>
    <section class="staff-negotiation-budget" aria-label="Staff budget">
      <div><span>Current payroll</span><strong>${money(spend)}</strong></div>
      <div><span>Staff budget</span><strong>${money(maxBudget)}</strong></div>
      <div><span>Maximum offer</span><strong>${money(maxOffer)}</strong></div>
    </section>
    <form class="staff-contract-offer" data-staff-negotiation-form>
      <header>Contract Offer</header>
      <div class="staff-contract-controls">
      <label>Annual salary
        <div class="money-input"><span>$</span><input type="number" min="0.1" max="${maxOffer.toFixed(1)}" step="0.1" value="${initialOffer.toFixed(1)}" data-staff-offer-salary required><span>M</span></div>
      </label>
      <span class="staff-contract-times" aria-hidden="true">×</span>
      <label>Years
        <input type="number" min="1" max="5" step="1" value="${initialYears}" data-staff-offer-years required>
      </label>
      <div class="staff-offer-interest is-${initialInterestBand}" data-staff-offer-interest>
        <div><span>Coach interest</span><strong data-staff-interest-value>${initialInterest}%</strong></div>
        <i role="progressbar" aria-label="Estimated coach signing interest" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${initialInterest}" aria-valuetext="${initialInterest}% estimated interest"><b data-staff-interest-bar style="width:${initialInterest}%"></b></i>
      </div>
      <button type="submit" ${maxOffer < 0.1 ? "disabled" : ""}>${current ? `Offer &amp; Replace ${escapeHtml(staffName(current))}` : "Offer &amp; Hire"}</button>
      </div>
      ${askingSalary > maxOffer + 0.001 ? `<p class="staff-budget-warning">Asking salary exceeds your budget. A lower offer may be declined.</p>` : ""}
    </form>`,
  };
  renderModal();
}

async function submitDashboardStaffNegotiation() {
  const modal = state.modal;
  if (!modal || modal.kind !== "staffNegotiation" || modal.submitting || modal.outcome) return;
  const salaryInput = els.modalRoot.querySelector("[data-staff-offer-salary]");
  const yearsInput = els.modalRoot.querySelector("[data-staff-offer-years]");
  const maxOffer = Number(modal.maxOffer || 0);
  const salary = Math.min(maxOffer, Math.max(0.1, Number(salaryInput?.value || 0)));
  const years = Math.max(1, Math.min(5, Number(yearsInput?.value || 1)));
  if (salary > maxOffer + 0.001 || maxOffer < 0.1) return showToast("That offer exceeds the available staff budget.", true);
  modal.submitting = true;
  showStaffNegotiationOutcome(modal, {kind:"pending", title:"Sending offer…", message:"Waiting for the staff member’s decision."});
  try {
    const result = await action("negotiate_staff", {
      ...savePayload(),
      team: userTeam(),
      staff_id: modal.staffId,
      slot: modal.slot,
      salary_millions: salary,
      years,
      seed: 7,
    });
    const negotiation = result.negotiation || {};
    if (!negotiation.accepted) {
      state.data.staff = result.room;
      const blocked = negotiation.decision === "reject_season_limit";
      modal.staffNeedsRefresh = blocked;
      modal.submitting = false;
      showStaffNegotiationOutcome(modal, {
        kind:"declined", title:blocked || negotiation.decision === "reject_budget" ? "Offer blocked" : "Offer declined",
        message:blocked ? negotiation.notes : negotiation.decision === "reject_budget" ? "This offer exceeds the available staff budget." : "The staff member declined this contract. Adjust the salary or years to make another offer.",
        allowRetry:!blocked,
      });
      return;
    }
    const hired = await action("hire_staff", { ...savePayload(), negotiation_id: negotiation.id });
    if (hired.status !== "applied") {
      state.data.staff = hired.room;
      modal.staffNeedsRefresh = true;
      modal.submitting = false;
      showStaffNegotiationOutcome(modal, {kind:"declined", title:"Replacement not completed", message:hired.result?.notes || "The staff replacement could not be completed. Close this result to refresh the staff list.", allowRetry:false});
      return;
    }
    state.data.staff = hired.room;
    modal.staffNeedsRefresh = true;
    modal.submitting = false;
    showStaffNegotiationOutcome(modal, {kind:"accepted", title:"Offer accepted", message:`${staffName(negotiation.candidate || {})} is now your ${staffRoleLabel(modal.slot)}.`});
  } catch (error) {
    modal.staffNeedsRefresh = true;
    modal.submitting = false;
    showStaffNegotiationOutcome(modal, {kind:"declined", title:"Offer not confirmed", message:error.message || "The offer could not be confirmed. Close this result to refresh the staff list.", allowRetry:false});
  }
}

// The handshake that marks a done deal: a hired coach, and a completed trade (app-trades.js).
function staffHandshakeArt() {
  return `<svg class="staff-result-handshake" viewBox="0 0 400 240" aria-hidden="true">
    <g class="staff-handshake-shake" stroke="#495968" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
      <g class="staff-hand staff-hand-left">
        <path class="staff-hand-sleeve" d="M24 113 86 79 121 140 59 175Z"/><path class="staff-hand-cuff" d="m86 79 21-11 35 61-21 11Z"/>
        <path class="staff-hand-skin" d="m110 77 30-16q15-8 29 0l42 23 38 44q6 8 0 15l-8 7q-1 11-13 15l-8 9q-8 8-17 1l-10 6q-9 5-17-2l-43-40-8-4Z"/>
        <path class="staff-hand-detail" d="m177 128 43 46m-28-62 47 49m-78-19 36 36"/>
      </g>
      <g class="staff-hand staff-hand-right">
        <path class="staff-hand-sleeve" d="m376 113-62-34-35 61 62 35Z"/><path class="staff-hand-cuff" d="m314 79-21-11-35 61 21 11Z"/>
        <path class="staff-hand-skin" d="m290 77-26-15q-12-6-25 0l-23 13h-17q-9 0-15 6l-24 24q-7 8 0 15 7 7 15 0l24-20 23 10 33 31 20-7Z"/>
        <path class="staff-hand-detail" d="m199 100 12-9m42 41 11-9"/>
      </g>
    </g>
  </svg>`;
}

function staffNegotiationOutcomeMarkup(outcome) {
  const accepted = outcome.kind === "accepted";
  const pending = outcome.kind === "pending";
  const handshake = staffHandshakeArt();
  const mark = `<svg class="staff-result-mark" viewBox="0 0 240 240" aria-hidden="true">${accepted
    ? '<circle class="staff-result-halo" cx="120" cy="120" r="101"/><path class="staff-result-check" pathLength="1" d="m56 121 43 43 86-91"/>'
    : '<path class="staff-result-cross staff-result-cross-first" pathLength="1" d="m32 32 176 176"/><path class="staff-result-cross staff-result-cross-second" pathLength="1" d="m208 32-176 176"/>'}</svg>`;
  return `<div class="staff-result-art" aria-hidden="true">${pending ? '<span class="staff-result-pending"></span>' : `${accepted ? handshake : ""}${mark}`}</div>
    <div class="staff-result-copy" role="status" aria-live="polite" aria-atomic="true"><h2>${escapeHtml(outcome.title)}</h2><p>${escapeHtml(outcome.message || "")}</p></div>
    ${pending ? "" : `<button type="button" data-staff-result-dismiss>${accepted ? "Continue" : outcome.allowRetry ? "Revise offer" : "Close"}</button>`}`;
}

function showStaffNegotiationOutcome(modal, outcome) {
  modal.outcome = outcome;
  if (state.modal !== modal) return;
  mountStaffNegotiationOutcome(modal);
}

function mountStaffNegotiationOutcome(modal) {
  const body = els.modalRoot.querySelector(".modal-staff-negotiation > .modal-body");
  const content = body?.querySelector(".staff-negotiation-content");
  if (!body || !content || !modal.outcome) return;
  body.querySelector(".staff-negotiation-result")?.remove();
  body.classList.add("has-staff-result");
  content.inert = true;
  const close = els.modalRoot.querySelector("[data-close-modal]");
  if (close) close.disabled = Boolean(modal.submitting);
  const overlay = document.createElement("div");
  overlay.className = `staff-negotiation-result staff-outcome--${modal.outcome.kind}`;
  overlay.setAttribute("role", "region");
  overlay.setAttribute("aria-label", "Staff contract result");
  overlay.tabIndex = -1;
  overlay.innerHTML = staffNegotiationOutcomeMarkup(modal.outcome);
  body.append(overlay);
  const dismiss = overlay.querySelector("[data-staff-result-dismiss]");
  dismiss?.addEventListener("click", () => {
    if (state.modal !== modal || modal.submitting) return;
    if (modal.outcome.kind === "accepted" || !modal.outcome.allowRetry) return closeModal();
    delete modal.outcome;
    overlay.remove();
    body.classList.remove("has-staff-result");
    content.inert = false;
    body.querySelector("[data-staff-offer-salary]")?.focus({preventScroll:true});
  });
  (dismiss || overlay).focus({preventScroll:true});
}

async function fireDashboardStaff(slot, name, onFired) {
  const permission = staffActionPermission(slot, state.data.dashboard?.staff_action_permissions);
  if (permission.can_fire === false) return showToast(permission.fire_reason, true);
  if (!await askConfirm(`Fire ${name}? An interim ${staffRoleLabel(slot)} will take over immediately.`)) return;
  try {
    const result = await action("fire_staff", { ...savePayload(), team: userTeam(), slot, reason: "user decision" });
    showToast(result.status === "applied" ? `${name} fired. An interim has been appointed.` : result.result?.notes || `Staff move: ${result.status}`, result.status !== "applied");
    if (result.room) state.data.staff = result.room;
    if (result.status === "applied") onFired?.();
    await refreshHome();
  } catch (error) {
    showToast(error.message || "Staff firing failed.", true);
  }
}

function staffDashboardCard(rows, dash, editable = true) {
  const room = state.data.staff || {};
  const report = room.team_report || {};
  const staff = staffRows(dash).length
    ? staffRows(dash)
    : report.gameplay_staff_slots || [];
  const budget = staffBudgetSummary(staff, dash);

  return `
    <div class="section-head staff-card-head">
      <div class="staff-card-title">
        <h3>Staff</h3>
        <span class="staff-budget-inline">${money(budget.used)} / ${money(budget.max)}</span>
      </div>
      ${editable ? `<button type="button" class="staff-market-disclosure" data-staff-market-toggle aria-expanded="false" aria-label="Show available staff" title="Show available staff">▸</button>` : ""}
    </div>
    <div class="staff-dashboard-grid">
      <div class="staff-role-list">
        ${staff.length
          ? staff.map((row) => staffRoleButton(row, editable)).join("")
          : `<div class="empty">No staff data loaded.</div>`}
      </div>
    </div>
    ${editable ? staffMarketPopover() : ""}`;
}

function staffRoleButton(row, editable = true) {
  const role = row.slot || row.role || "";
  const name = staffName(row);
  const grade = staffGrade(row);
  const aav = staffAav(row);
  const years = staffYears(row);

  return `<button class="staff-role-button" data-staff-role="${escapeAttr(role)}" data-staff-name="${escapeAttr(name)}" ${editable ? staffActionAttributes(role, "fire") : "disabled"}>
    <span class="staff-role">${escapeHtml(rowLabel(role))}</span>
    <span class="staff-name-row">
      <strong>${escapeHtml(name)}</strong>
      <em>${staffGradeText(row, 1)}</em>
    </span>
    <span class="staff-meta">
      ${aav ? `${money(aav)}${years ? ` × ${years}` : ""}` : "No contract data"}
    </span>
    ${editable ? `<span class="staff-fire-hover">Fire</span>` : ""}
  </button>`;
}

function staffMarketPopover() {
  const candidates = [...marketCandidates(state.data.staff?.market)]
    .sort((left, right) => Number(staffGrade(right) || 0) - Number(staffGrade(left) || 0));
  const roles = [
    ["all", "All Roles"],
    ["head_coach", "Head Coach"],
    ["development_lead", "Development Lead"],
    ["performance_lead", "Performance Lead"],
    ["scouting_lead", "Scouting Lead"],
  ];
  return `<aside class="staff-market-popover" data-staff-market-popover hidden>
    <div class="staff-market-popover-head">
      <div><strong>Available Staff</strong><small>Sorted by grade</small></div>
      <button type="button" class="icon-button" data-staff-market-close aria-label="Close available staff" title="Close">×</button>
    </div>
    <select class="staff-market-role-filter" data-staff-market-filter aria-label="Filter available staff by role">
      ${roles.map(([value, label]) => `<option value="${escapeAttr(value)}">${escapeHtml(label)}</option>`).join("")}
    </select>
    <div class="staff-market-popover-list">
      ${candidates.map((candidate) => {
        const role = String(candidate.slot || candidate.role_preference || "");
        return `<button type="button" class="staff-market-candidate" data-staff-candidate="${escapeAttr(candidate.id || "")}" data-staff-candidate-slot="${escapeAttr(role)}" ${staffActionAttributes(role, "negotiate")}>
          <span class="staff-market-candidate-main"><strong>${escapeHtml(staffName(candidate))}</strong><small>${escapeHtml(candidate.first_time_head_coach ? candidate.background || "First-time head coach" : rowLabel(role))}</small></span>
          <span class="staff-market-candidate-grade">${staffGradeText(candidate, 1)}</span>
          <span class="staff-market-candidate-ask">${money(candidate.asking_salary_millions || staffAav(candidate))} × ${escapeHtml(candidate.asking_years || staffYears(candidate) || 1)}</span>
        </button>`;
      }).join("") || `<div class="empty">No available staff.</div>`}
    </div>
  </aside>`;
}

function staffBudgetSummary(staff, dash = state.data.dashboard || {}) {
  const paidStaff = staff
    .map((row, index) => ({
      row,
      index,
      aav: staffAav(row),
    }))
    .filter((item) => item.aav > 0);
  return {
    paidStaff,
    used: paidStaff.reduce((sum, item) => sum + item.aav, 0),
    max: staffBudgetMillions(staff, paidStaff, dash),
  };
}

function staffAav(row) {
  return normalizeStaffMoney(
    row.aav_millions ??
    row.salary_millions ??
    row.contract_aav_millions ??
    row.annual_salary_millions ??
    row.asking_salary_millions ??
    row.aav ??
    row.salary ??
    row.contract?.aav_millions ??
    row.contract?.salary_millions ??
    row.contract?.annual_salary_millions ??
    row.contract?.aav ??
    row.contract?.salary ??
    row.staff?.aav_millions ??
    row.staff?.salary_millions ??
    row.staff?.contract?.aav_millions ??
    row.staff?.contract?.salary_millions ??
    0
  );
}

function staffName(row) {
  return (
    row.name ??
    row.staff?.name ??
    row.person?.name ??
    row.employee?.name ??
    "Vacant"
  );
}

function staffGrade(row) {
  const direct = (
    row.grade ??
    row.rating ??
    row.overall ??
    row.staff_grade ??
    row.reputation_grade_target ??
    row.staff?.grade ??
    row.staff?.rating ??
    row.staff?.overall ??
    row.evaluation?.grade ??
    ""
  );
  if (direct !== "") return direct;
  const traitValues = [
    ...Object.values(row.skill_traits || {}),
    ...Object.values(row.personality_traits || {}),
  ].map(Number).filter(Number.isFinite);
  if (!traitValues.length) return "";
  return traitValues.reduce((sum, value) => sum + value, 0) / traitValues.length;
}

function staffYears(row) {
  return (
    row.years ??
    row.contract_years ??
    row.years_remaining ??
    row.contract?.years ??
    row.contract?.years_remaining ??
    row.staff?.contract?.years ??
    row.staff?.contract?.years_remaining ??
    ""
  );
}

function normalizeStaffMoney(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number) || number <= 0) return 0;

  // Backend may return raw dollars instead of millions.
  if (number > 100000) return number / 1000000;

  return number;
}

function staffBudgetMillions(staff, paidStaff, dash = state.data.dashboard || {}) {
  const room = state.data.staff || {};
  const report = room.team_report || {};
  const reportBudget = report.budget || {};
  const dashboardBudget = dash.staff_budget || {};

  const explicit =
    dashboardBudget.annual_budget_millions ??
    reportBudget.annual_budget_millions ??
    report.staff_budget_millions ??
    report.budget_millions ??
    report.staff_salary_budget_millions ??
    room.staff_budget_millions ??
    room.budget_millions;

  if (explicit !== undefined && explicit !== null) return Number(explicit);

  const total = paidStaff.reduce((sum, item) => sum + item.aav, 0);

  // Fallback until we know the exact backend field name.
  return Math.max(20, Math.ceil(total * 1.25));
}

