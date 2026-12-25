// Published wants use backend matching; this file only edits and presents them.
const WANT_LABELS = {overall:'OVR',offense:'OFF',defense:'DEF',height_inches:'Height (in)',age:'Age',
  upside_remaining:'Upside',health_risk:'Injury risk',salary_millions:'Salary ($M)',contract_years:'Contract years',
  shooting:'Shooting',creation:'Creation',spacing:'Spacing',passing:'Passing',rebounding:'Rebounding',
  rim_deterrence:'Rim protection',athleticism:'Athleticism',release:'Release',range:'Range',handle:'Handle',
  rim_pressure:'Rim pressure',def_effort:'Defensive effort',screen_nav:'Screen navigation',
  lateral_agility:'Lateral agility',stamina:'Stamina',iq:'IQ'};

function wantDescription(want, roster=[]) {
  if(want.kind==='picks' && want.swap) {
    const years=want.draft_years?.length?` (${want.draft_years[0]}–${want.draft_years.at(-1)})`:'';
    return `R1 pick swaps · next ${want.from}–${want.through} drafts${years}`;
  }
  if(want.kind==='picks') {
    const years=want.draft_years?.length?` (${want.draft_years[0]}–${want.draft_years.at(-1)})`:'';
    return `${want.quality==='premium'?'Premium ':''}R${want.round} picks · next ${want.from}–${want.through} drafts${years} · ${want.protection==='unprotected'?'unprotected':want.protection==='light'?'top-4 or less protected':'any protection'}`;
  }
  const target=want.target_name || roster.find(row=>row.id===want.target_player_id)?.name || 'former roster player';
  const prefix=want.kind==='upgrade'?`Upgrade over ${target}${want.active===false?' · inactive':''}`:(want.positions||[]).join('/') || 'Players';
  const criteria=(want.conditions||[]).map(c=>`${WANT_LABELS[c.field] || c.field} ${c.op} ${c.value}`).join(' · ');
  return `${prefix}${criteria?` · ${criteria}`:''}`;
}

function teamWantsCurrent(fallback) {
  const team=state.wantsTeam || teamLabel(fallback?.team || state.dashboardTeam || userTeam());
  const cached=state.wantsRead;
  if(cached?.save===state.currentSave && cached.team===team) return cached.payload;
  if(team===teamLabel(fallback?.team || '')) return fallback?.wants;
  return null;
}

// One line per recommendation under the list: what it is, why in a few words, one click to add it.
function wantRecommendationsMarkup(payload, full) {
  const rows=payload?.recommended||[];
  if(!rows.length) return '';
  return `<div class="team-wants-recommended"><h4>Recommended</h4>${rows.map((row,index)=>`<div class="team-want-suggestion"><span class="team-want-description" title="${escapeAttr(row.reason||'')}"><b>${escapeHtml(wantDescription(row,payload.roster))}</b>${row.reason?`<small>${escapeHtml(row.reason)}</small>`:''}</span><button type="button" class="ui-command wants-command" data-want-accept="${index}" ${full?'disabled':''} aria-label="Add this want: ${escapeAttr(wantDescription(row,payload.roster))}"><img src="/assets/window-icons/plus.svg" alt=""> Add</button></div>`).join('')}</div>`;
}

function teamWantsMarkup(assets) {
  const team=state.wantsTeam || teamLabel(assets?.team || state.dashboardTeam || userTeam());
  const payload=teamWantsCurrent(assets), editable=team===userTeam();
  return `<div class="team-wants-toolbar"><select data-wants-team aria-label="Team wants">${(state.teams||[]).map(t=>`<option value="${escapeAttr(t.abbrev)}" ${t.abbrev===team?'selected':''}>${escapeHtml(t.abbrev)}</option>`).join('')}</select>${team&&team!==userTeam()?`<button type="button" class="ui-command wants-command"${globalThis.teamPageAttr?.(team) ?? ""}>Team page</button>`:''}${editable?`<button type="button" class="ui-command wants-command" data-want-add ${payload?.entries?.length>=6?'disabled':''}><img src="/assets/window-icons/plus.svg" alt=""> Add</button>`:''}</div><div class="team-wants-list">${payload?(payload.entries||[]).map((want,index)=>`<div class="team-want-row ${want.active===false?'is-inactive':''}" data-want-id="${escapeAttr(want.id)}"><span class="team-want-priority">${index+1}</span><span class="team-want-description" title="${escapeAttr(want.reason || wantDescription(want,payload.roster))}">${escapeHtml(wantDescription(want,payload.roster))}</span>${editable?`<div class="team-want-actions"><button type="button" class="ui-command wants-command" data-want-move="${index}" data-step="-1" title="Higher priority" aria-label="Move want ${index+1} up" ${index===0?'disabled':''}>↑</button><button type="button" class="ui-command wants-command" data-want-move="${index}" data-step="1" title="Lower priority" aria-label="Move want ${index+1} down" ${index===payload.entries.length-1?'disabled':''}>↓</button><button type="button" class="ui-command wants-command" data-want-edit="${index}" title="Edit want" aria-label="Edit want ${index+1}">Edit</button><button type="button" class="ui-command wants-command" data-want-remove="${index}" title="Remove want" aria-label="Remove want ${index+1}"><img src="/assets/window-icons/x.svg" alt=""></button></div>`:''}</div>`).join('') || `<div class="team-wants-empty">${editable?'No published wants.':'No current wants.'}</div>`:'<div class="team-wants-empty" role="status">Loading wants…</div>'}</div>${editable?wantRecommendationsMarkup(payload,(payload?.entries?.length||0)>=6):''}`;
}

async function readTeamWants(team=state.wantsTeam || userTeam()) {
  const save=state.currentSave;
  const payload=await action('team_wants',{...savePayload(),team});
  if(state.currentSave!==save)return null;
  state.wantsRead={save,team,payload};
  return payload;
}

// Saving a want: the screen changes at once and the save runs in the background (user, 2026-12-15: "updating wants is
// slow and choppy": every click used to wait for the save, then for the whole assets list to load again, about 4 s).
// Quick edits in a row are sent as one save of the final list; a failed save puts the last saved list back.
const wantsSaver={timer:0,running:null,latest:null,waiters:[],confirmed:null,save:''};

function wantsEverywhere(fn) {
  if(typeof document!=='undefined') document.querySelectorAll('.assets-wants').forEach(fn);
}

function showWantsNow() {
  wantsEverywhere(surface=>redrawWants(surface,surface._wantsAssets));
  globalThis.TradeDesk?.redraw?.();   // the Wants tab of the Trade Room
}

// What the other screens that carry your wants (the assets list, the Trade Room's strip) should show.
function shareWants(payload) {
  for(const holder of [state.data?.assetsDesktop?.payload,state.data?.tradeUser]) {
    if(holder?.wants && teamLabel(holder.team)===userTeam()) holder.wants={...holder.wants,entries:payload.entries,revision:payload.revision??holder.wants.revision};
  }
}

// What makes two wants the same kind of want (a recommendation the list already covers is not offered again).
const wantKindKey=w=>JSON.stringify([w.kind,!!w.swap,w.round,w.target_player_id||'',[...(w.positions||[])].sort(),(w.conditions||[]).map(c=>c.field).filter(f=>f!=='overall'&&f!=='age').sort()]);

function showWantsLocally(entries) {
  const current=state.wantsRead?.payload;
  if(!current)return;
  const known=new Map((current.entries||[]).map(w=>[w.id,w]));
  const next={...current,entries:entries.map(w=>({active:true,...(known.get(w.id)||{}),...w}))};
  // What was just added is no longer a recommendation.
  const have=new Set(next.entries.map(wantKindKey));
  next.recommended=(next.entries.length>=6?[]:(current.recommended||[])).filter(r=>!have.has(wantKindKey(r)));
  state.wantsRead={save:state.currentSave,team:userTeam(),payload:next};
  shareWants(next);
  showWantsNow();
}

async function runWantsSave() {
  const saver=wantsSaver;
  if(saver.running)return saver.running;
  saver.running=(async()=>{
    while(saver.latest){
      const entries=saver.latest, waiting=saver.waiters.splice(0);
      saver.latest=null;
      const save=saver.save;
      try {
        const payload=await action('set_team_wants',{...savePayload(),team:userTeam(),entries,revision:saver.confirmed?.revision});
        if(save!==state.currentSave)throw new Error('The previous save was updated; the active save has changed.');
        saver.confirmed=payload;
        if(!saver.latest) {
          state.wantsRead={save,team:userTeam(),payload};
          state.wantsTeam=userTeam();
          shareWants(payload);
          showWantsNow();
          refreshTradeWantHighlights(true);
        }
        waiting.forEach(w=>w.resolve(payload));
      } catch(error) {
        const later=saver.waiters.splice(0);
        saver.latest=null;
        if(saver.confirmed && save===state.currentSave) {
          state.wantsRead={save,team:userTeam(),payload:saver.confirmed};
          shareWants(saver.confirmed);
          showWantsNow();
        }
        [...waiting,...later].forEach(w=>w.reject(error));
      }
    }
  })().finally(()=>{saver.running=null;});
  return saver.running;
}

function saveTeamWants(entries, revision, {delay=0}={}) {
  const saver=wantsSaver, save=state.currentSave;
  if(saver.save!==save||(!saver.running&&!saver.latest)) {
    // The last saved list: the one to go back to if this save fails.
    const known=state.wantsRead?.payload;
    saver.save=save;
    saver.confirmed=known?{...known,revision:revision??known.revision}:{revision};
  }
  showWantsLocally(entries);
  saver.latest=structuredClone(entries);
  return new Promise((resolve,reject)=>{
    saver.waiters.push({resolve,reject});
    clearTimeout(saver.timer);
    saver.timer=setTimeout(()=>{runWantsSave();},delay);
  });
}

function redrawWants(surface, assets) {
  const body=surface.querySelector('.assets-panel-body');
  if(!body)return;
  body.innerHTML=teamWantsMarkup(assets);
  wireTeamWants(surface,assets);
  window.CardBoard?.fitContent?.('team-wants');
}

function wireTeamWants(root, assets) {
  const surface=root.matches?.('.assets-wants')?root:root.querySelector('.assets-wants');
  if(!surface)return;
  surface._wantsAssets=assets;
  const redraw=()=>redrawWants(surface,assets);
  surface.querySelector('[data-wants-team]')?.addEventListener('change',async event=>{
    state.wantsTeam=event.target.value;
    try {await readTeamWants(state.wantsTeam);redraw();} catch(error){showToast(error.message,true);}
  });
  surface.querySelector('[data-want-add]')?.addEventListener('click',()=>openWantEditor().catch(error=>showToast(error.message,true)));
  surface.querySelectorAll('[data-want-edit]').forEach(button=>button.onclick=()=>openWantEditor(Number(button.dataset.wantEdit)).catch(error=>showToast(error.message,true)));
  surface.querySelectorAll('[data-want-accept]').forEach(button=>button.onclick=()=>{
    const payload=teamWantsCurrent(assets), row=payload?.recommended?.[Number(button.dataset.wantAccept)];
    if(!row||(payload.entries||[]).length>=6)return;
    const entry={...structuredClone(row),id:`want_${globalThis.crypto?.randomUUID?.() || Date.now()}`};
    saveTeamWants([...structuredClone(payload.entries),entry],payload.revision).catch(error=>showToast(error.message,true));
  });
  surface.querySelectorAll('[data-want-remove],[data-want-move]').forEach(button=>button.onclick=()=>{
    const payload=teamWantsCurrent(assets), rows=structuredClone(payload.entries);
    if(button.dataset.wantRemove!==undefined) rows.splice(Number(button.dataset.wantRemove),1);
    else {const i=Number(button.dataset.wantMove), j=i+Number(button.dataset.step);[rows[i],rows[j]]=[rows[j],rows[i]];}
    saveTeamWants(rows,payload.revision,{delay:300}).catch(error=>showToast(error.message,true));
  });
  // Not while a save opens: the team is not known yet, and Home is drawn again once it is (LOAD-SPEED).
  if(!teamWantsCurrent(assets) && !state.wantsReading && !state.hydrating && state.home) {
    state.wantsReading=true;
    readTeamWants(state.wantsTeam || userTeam()).then(()=>{if(surface.isConnected)redraw();}).catch(error=>showToast(error.message,true)).finally(()=>{state.wantsReading=false;});
  }
}

function wantPreset(kind, payload) {
  const base={id:`want_${globalThis.crypto?.randomUUID?.() || Date.now()}`,kind:'player',positions:[],conditions:[]};
  if(kind.startsWith('suggestion:'))return {...structuredClone((payload.recommended||payload.suggestions)[Number(kind.split(':')[1])]),id:base.id};
  if(kind==='picks')return {id:base.id,kind:'picks',round:1,from:1,through:3,protection:'any',quality:'any'};
  if(kind==='swap')return {id:base.id,kind:'picks',swap:true,round:1,from:1,through:3,protection:'any',quality:'any'};
  if(kind==='upgrade')return {...base,kind:'upgrade',target_player_id:payload.roster?.[0]?.id || ''};
  if(kind==='youth')base.conditions=[{field:'age',op:'<=',value:23},{field:'overall',op:'>=',value:75},{field:'upside_remaining',op:'>=',value:1}];
  if(kind==='rotation')base.conditions=[{field:'overall',op:'>=',value:78}];
  return base;
}

// The want to edit, on the newest saved list. The Trade Room's Wants tab draws its own form from it.
async function prepareWantEditor(index=null) {
  const save=state.currentSave;
  // A remove or a move still waiting to be sent goes first (review, Dec 15: the editor read the old list).
  if(wantsSaver.latest){clearTimeout(wantsSaver.timer);runWantsSave();}
  if(wantsSaver.running)await wantsSaver.running.catch(()=>{});
  const payload=await readTeamWants(userTeam());
  if(!payload || save!==state.currentSave)return false;
  state.wantEditor={save,payload,index,draft:structuredClone(index===null?wantPreset('player',payload):payload.entries[index])};
  return true;
}

async function openWantEditor(index=null) {
  if(await prepareWantEditor(index))renderWantEditor();
}

function renderWantEditor() {
  state.modal={kind:'teamWants',title:state.wantEditor.index===null?'Add Team Want':'Edit Team Want',body:wantEditorMarkup()};
  renderModal();
}

function wantEditorMarkup() {
  const {draft:w,payload}=state.wantEditor;
  const option=(value,label,selected)=>`<option value="${escapeAttr(value)}" ${selected?'selected':''}>${escapeHtml(label)}</option>`;
  const pick=w.kind==='picks', swap=pick&&w.swap;
  return `<form class="want-editor" data-want-form><label>Profile<select data-want-preset>${[['player','Player profile'],['youth','Young upside'],['rotation','Rotation help'],['upgrade','Upgrade a player'],['picks','Draft capital'],['swap','First-round pick swap']].map(([key,label])=>option(key,label,key===(swap?'swap':w.kind))).join('')}${(payload.recommended||payload.suggestions||[]).map((row,i)=>option(`suggestion:${i}`,`Suggested: ${wantDescription(row,payload.roster)}`,false)).join('')}</select></label>
    ${pick?`<div class="want-pick-fields">${swap?'':`<label>Round<select data-want-prop="round">${[1,2].map(n=>option(n,`Round ${n}`,w.round===n)).join('')}</select></label>`}<label>From draft<select data-want-prop="from">${Array.from({length:7},(_,i)=>option(i+1,`Next ${i+1}`,w.from===i+1)).join('')}</select></label><label>Through draft<select data-want-prop="through">${Array.from({length:7},(_,i)=>option(i+1,`Next ${i+1}`,w.through===i+1)).join('')}</select></label>${swap?'':`<label>Protection<select data-want-prop="protection">${[['any','Any'],['light','Top-4 or less'],['unprotected','Unprotected only']].map(([key,label])=>option(key,label,w.protection===key)).join('')}</select></label><label>Quality<select data-want-prop="quality">${[['any','Any'],['premium','Premium']].map(([key,label])=>option(key,label,w.quality===key)).join('')}</select></label>`}</div>`:`${w.kind==='upgrade'?`<label>Upgrade over<select data-want-prop="target_player_id">${!payload.roster.some(p=>p.id===w.target_player_id)?option(w.target_player_id,'Former roster player · inactive',true):''}${payload.roster.map(p=>option(p.id,`${p.name} · ${p.position || ''}`,w.target_player_id===p.id)).join('')}</select></label>`:''}<fieldset class="want-positions"><legend>Positions</legend>${['PG','SG','SF','PF','C'].map(pos=>`<label><input type="checkbox" data-want-position="${pos}" ${(w.positions||[]).includes(pos)?'checked':''}>${pos}</label>`).join('')}</fieldset><div class="want-conditions">${(w.conditions||[]).map((c,i)=>`<div class="want-condition" data-want-condition="${i}"><select data-condition-field aria-label="Condition ${i+1} attribute">${Object.entries(WANT_LABELS).map(([key,label])=>option(key,label,c.field===key)).join('')}</select><select data-condition-op aria-label="Condition ${i+1} comparison">${['>=','>','<=','<','='].map(op=>option(op,op,c.op===op)).join('')}</select><input type="number" data-condition-value aria-label="Condition ${i+1} value" value="${escapeAttr(c.value)}" step="0.1" required><button type="button" class="ui-command wants-command" data-condition-remove="${i}" aria-label="Remove condition ${i+1}" title="Remove condition"><img src="/assets/window-icons/x.svg" alt=""></button></div>`).join('')}</div><button type="button" class="ui-command wants-command" data-condition-add ${(w.conditions||[]).length>=8?'disabled':''}><img src="/assets/window-icons/plus.svg" alt="">Condition</button>`}
    <div class="want-editor-footer"><span role="alert" data-want-error></span><button type="submit" class="ui-command wants-command">Publish</button></div></form>`;
}

function wireWantModal(root) {
  const form=root.querySelector('[data-want-form]');
  if(form) {
    const {draft,payload}=state.wantEditor;
    form.querySelector('[data-want-preset]').onchange=e=>{state.wantEditor.draft=wantPreset(e.target.value,payload);renderWantEditor();};
    form.querySelectorAll('[data-want-prop]').forEach(input=>input.onchange=()=>{draft[input.dataset.wantProp]=['round','from','through'].includes(input.dataset.wantProp)?Number(input.value):input.value;});
    form.querySelectorAll('[data-want-position]').forEach(input=>input.onchange=()=>{draft.positions=[...form.querySelectorAll('[data-want-position]:checked')].map(el=>el.dataset.wantPosition);});
    form.querySelectorAll('[data-want-condition]').forEach(row=>{
      const c=draft.conditions[Number(row.dataset.wantCondition)];
      row.querySelector('[data-condition-field]').onchange=e=>{c.field=e.target.value;};
      row.querySelector('[data-condition-op]').onchange=e=>{c.op=e.target.value;};
      row.querySelector('[data-condition-value]').oninput=e=>{c.value=e.target.value===''?null:Number(e.target.value);};
    });
    form.querySelector('[data-condition-add]')?.addEventListener('click',()=>{draft.conditions.push({field:'overall',op:'>=',value:75});renderWantEditor();});
    form.querySelectorAll('[data-condition-remove]').forEach(button=>button.onclick=()=>{draft.conditions.splice(Number(button.dataset.conditionRemove),1);renderWantEditor();});
    form.onsubmit=event=>{
      event.preventDefault();
      const rows=structuredClone(payload.entries);
      if(state.wantEditor.index===null)rows.push(draft);else rows[state.wantEditor.index]=draft;
      // The list changes behind the editor at once; a want the server refuses puts the old list back and says why.
      saveTeamWants(rows,payload.revision).catch(error=>showToast(error.message,true));
      closeModal();
    };
  }
  root.querySelector('[data-wants-keep]')?.addEventListener('click',()=>dismissWantReminder(false));
  root.querySelector('[data-wants-review]')?.addEventListener('click',()=>dismissWantReminder(true));
}

async function maybeShowWantReminder() {
  if(!state.currentSave || state.view!=='dashboard' || state.hydrating || state.simulationRunning || state.draftPlaybackRunning || state.modal || state.tutorial || state.wantsReminderReading)return;
  state.wantsReminderReading=true;
  try {
    const payload=await readTeamWants(userTeam());
    if(!payload?.reminder?.length || state.modal || state.simulationRunning || state.draftPlaybackRunning)return;
    if(state.wantsReminderShown===`${state.currentSave}:${payload.reminder_token}`)return;
    state.wantsReminderShown=`${state.currentSave}:${payload.reminder_token}`;
    state.wantReminder={...payload,saveId:state.currentSave};
    state.modal={kind:'teamWants',title:'Acquisitions Match Your Wants',body:`<section class="want-reminder"><ul>${payload.reminder.map(row=>`<li>${escapeHtml(row.name)}${row.matches.some(m=>m.status==='exact')?'':' · near match'}</li>`).join('')}</ul><div><button type="button" class="ui-command wants-command" data-wants-review>Review Wants</button><button type="button" class="ui-command wants-command" data-wants-keep>Keep</button></div></section>`};
    renderModal();
  }catch(error){console.warn('Wants reminder:',error.message);}finally{state.wantsReminderReading=false;}
}

async function dismissWantReminder(review) {
  try {
    const payload=state.wantReminder;
    if(!payload || payload.saveId!==state.currentSave)return;
    await action('acknowledge_team_wants',{...savePayload(),team:userTeam(),revision:payload.revision,reminder_token:payload.reminder_token});
    state.wantReminder=null;
    closeModal();
    if(review){state.wantsTeam=userTeam();await readTeamWants();state.view='dashboard';renderDashboard();window.CardBoard?.open('team-wants');}
  }catch(error){showToast(error.message,true);}
}

function acknowledgeClosedWantReminder() {
  if(state.modal?.kind!=='teamWants' || !state.wantReminder || state.modal.title!=='Acquisitions Match Your Wants')return;
  const payload=state.wantReminder;state.wantReminder=null;
  if(payload.saveId!==state.currentSave)return;
  action('acknowledge_team_wants',{...savePayload(),team:userTeam(),revision:payload.revision,reminder_token:payload.reminder_token}).catch(error=>showToast(error.message,true));
}

// The finder's strip: one line per want, its kind in a fixed column and each condition as its own chip, so every want
// reads the same way and nothing runs together (user, 2026-12-11: the old strip was one long dotted sentence).
function tradeWantsStrip(payload) {
  // Each draw of the Trade Room's lists makes sure the marks for this partner are loaded (one read, then in place).
  if(typeof setTimeout==='function')setTimeout(()=>refreshTradeWantHighlights(),0);
  const wants=payload?.wants;
  if(!wants?.entries?.length)return '';
  const chip=text=>`<span class="want-chip">${escapeHtml(text.replace(/ <= /g,' ≤ ').replace(/ >= /g,' ≥ '))}</span>`;
  const lines=wants.entries.filter(w=>w.active!==false).map(w=>{
    const kind=w.kind==='picks'?'Draft picks':w.kind==='upgrade'?'Upgrade':'Players';
    return `<li class="want-line"><b>${kind}</b><span class="want-chips">${wantDescription(w,wants.roster).split(' · ').map(chip).join('')}</span></li>`;
  }).join('');
  return `<div class="trade-wants-strip is-lines"><strong>${escapeHtml(teamLabel(payload.team))} wants</strong><ul class="want-lines">${lines}</ul></div>`;
}

function tradeWantsOfferSummary(candidate) {
  const matches=candidate?.wants_matches || [];
  if(!matches.length)return '';
  const teams=[...new Set(matches.map(row=>row.team_id))];
  return `<div class="trade-wants-strip">${teams.map(team=>{
    const rows=matches.filter(row=>row.team_id===team);
    const exact=new Set(rows.filter(row=>row.status==='exact').map(row=>row.asset_id)).size;
    const near=new Set(rows.filter(row=>row.status==='near' && !rows.some(m=>m.asset_id===row.asset_id && m.status==='exact')).map(row=>row.asset_id)).size;
    return `<span>${escapeHtml(teamLabel(team))}: ${exact?`${exact} want match${exact===1?'':'es'}`:''}${exact&&near?' · ':''}${near?`${near} near match${near===1?'':'es'}`:''}</span>`;
  }).join('')}</div>`;
}

// ---- The Trade Room's lists: which of the pieces on screen the other side's wants call for, and which of theirs
// answer yours (PASS6-WANTS). Two marks on a row's name, no new captions: a filled dot where THEY want what you
// would give, a ring where it is what YOU want. The server does the matching (team_wants with the assets listed),
// one read for each direction per partner, and the marks are put on the rows in place so the lists never redraw.
const tradeWantHighlights={key:'',theirs:{},ours:{},pending:false};

function tradeWantMark(side, asset) {
  const found=side==='from'?tradeWantHighlights.theirs[`${asset.kind}:${asset.id}`]:side==='to'?tradeWantHighlights.ours[`${asset.kind}:${asset.id}`]:null;
  if(!found)return null;
  const who=side==='from'?teamLabel(state.tradePartner):'You';
  const verb=side==='from'?`${who} want${found.status==='near'?'s something close to':'s'} this`:`${found.status==='near'?'Close to':'Meets'} one of your wants`;
  const title=`${verb}${found.text?`: ${found.text}`:''}`;
  return {cls:side==='from'?'is-wanted-by-them':'meets-our-wants',title,html:`<span class="tr-want-dot ${side==='from'?'is-theirs':'is-ours'}" title="${escapeAttr(title)}" role="img" aria-label="${escapeAttr(title)}"></span>`};
}

function applyTradeWantMarks(root=typeof document!=='undefined'?document:null) {
  root?.querySelectorAll?.('tr[data-trade-row]').forEach(row=>{
    const box=row.querySelector('input[data-asset-id]');
    if(!box)return;
    const mark=tradeWantMark(box.dataset.assetSide,{kind:box.dataset.assetKind,id:box.dataset.assetId});
    row.classList.remove('is-wanted-by-them','meets-our-wants');
    row.querySelector('.tr-want-dot')?.remove();
    if(!mark)return;
    row.classList.add(mark.cls);
    row.querySelector('th.tr-col-name :is(button,strong)')?.insertAdjacentHTML('beforeend',mark.html);
  });
}

async function refreshTradeWantHighlights(force=false) {
  const mine=state.data?.tradeUser, theirs=state.data?.tradePartner, partner=state.tradePartner;
  if(!state.currentSave||!mine?.assets||!theirs?.assets||!partner||teamLabel(theirs.team)!==teamLabel(partner)||teamLabel(mine.team)!==userTeam())return;
  const key=[state.currentSave,partner,state.home?.save?.current_date,mine.wants?.revision,theirs.wants?.revision,mine.assets.length,theirs.assets.length].join('|');
  if(!force&&key===tradeWantHighlights.key)return;
  tradeWantHighlights.key=key;
  // Another partner or save: the old marks belonged to the old partner (review, Dec 15).
  const who=`${state.currentSave}|${partner}`;
  if(tradeWantHighlights.who!==who){tradeWantHighlights.who=who;tradeWantHighlights.theirs={};tradeWantHighlights.ours={};applyTradeWantMarks();}
  const listed=rows=>rows.map(a=>({kind:a.kind||'player',id:a.id}));
  const read=async(team,rows,holder)=>{
    const result=await action('team_wants',{...savePayload(),team,assets:listed(rows)});
    const byId=new Map((result.entries||[]).map(w=>[w.id,w]));
    const found={};
    for(const row of rows){
      const id=`${row.kind||'player'}:${row.id}`, hits=result.matches?.[row.id]||[];
      const best=hits.filter(m=>byId.has(m.want_id)&&byId.get(m.want_id).active!==false).sort((a,b)=>(b.score||0)-(a.score||0))[0];
      if(best)found[id]={status:best.status,text:wantDescription(byId.get(best.want_id),result.roster||[])};
    }
    return found;
  };
  try {
    const [theirWants,ourWants]=await Promise.all([read(partner,mine.assets),read(userTeam(),theirs.assets)]);
    if(tradeWantHighlights.key!==key||state.tradePartner!==partner)return;
    tradeWantHighlights.theirs=theirWants;
    tradeWantHighlights.ours=ourWants;
    applyTradeWantMarks();
  } catch(error) {
    tradeWantHighlights.key='';   // try again at the next draw; the marks are a help, never a block
    if(tradeWantHighlights.who===`${state.currentSave}|${partner}`){tradeWantHighlights.theirs={};tradeWantHighlights.ours={};applyTradeWantMarks();}
  }
}
