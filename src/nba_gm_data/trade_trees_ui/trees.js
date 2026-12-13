/* The graph is per team. Changing sides always starts from the same deal. */
"use strict";
const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const edition = window.edition;
// A long league list reuses the same 30 logos. Keep large data URLs out of the markup.
const urls=new Map();
function image(path) {
  if(!edition)return "/assets/"+path;
  const src=edition.images[path];
  if(!src || !URL.createObjectURL)return src;
  if(!urls.has(path)){
    const [mime,encoded]=src.split(",");
    const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));
    urls.set(path,URL.createObjectURL(new Blob([bytes],{type:mime.slice(5,-7)})));
  }
  return urls.get(path);
}
const logo = t => `<img class="logo" src="${esc(image("team_logos/" + t + ".png"))}" alt="">`;
const teamTag = t => `<span class="team">${logo(t)}${esc(t)}</span>`;
const day = d => new Date(d + "T12:00:00").toLocaleDateString("en-US",{day:"numeric", month:"short", year:"numeric"});
const multiple = (n, noun) => `${n} ${noun}${n===1 ? "" : "s"}`;
const sentenceList = items => new Intl.ListFormat("en").format(items);
const normalize = s => s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
const owned = a => ["On roster","Pick held","Swap right"].includes(a.status);
const display = a => a.draft?.name || a.name;
const other = (d,t) => Object.keys(d.sides).filter(x => x!==t);
const primary = side => side.sent.find(a => a.kind==="player") || side.sent[0] || side.got[0];
const icons = {
  play:'<path fill="currentColor" stroke="none" d="M5 3l14 9-14 9z"/>',
  pause:'<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  close:'<path d="M5 5l14 14M19 5L5 19"/>',
  right:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
  swap:'<path d="M3 8h17l-4-4M21 16H4l4 4"/>',
  draft:'<path d="M2 12a10 10 0 0020 0 10 10 0 00-20 0M2 12h20M12 2v20M5 5q8 7 0 14M19 5q-8 7 0 14"/>',
  player:'<path d="M8 3Q12 9 16 3l4 2-2 6 1 10H5l1-10-2-6zM9 12h6m-6 4h6"/>',
  focus:'<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${icons[name]}</svg>`;
let data, root, side, tree, frames, timer, step, loadId=0;
const club = t => data.teams[t]?.split(" ").at(-1) || t;
const city = t => data.teams[t]?.split(" ").slice(0,-1).join(" ") || t;

function portrait(a) {
  let src = a.draft?.face || a.face || "";
  if (src.startsWith("/assets/")) src = image(src.slice(8));
  else if (!/^https:\/\/a\.espncdn\.com\/i\/headshots\//.test(src)) src="";
  const glyph = a.draft || a.kind==="player" ? "player" : a.kind==="pick_swap" ? "swap" : "draft";
  return `<span class="face ${glyph}">${icon(glyph)}${src ? `<img src="${esc(src)}" referrerpolicy="no-referrer" alt="">` : ""}</span>`;
}

function graph(deals, first, t) {
  const found = new Map();
  function visit(id) {
    if (found.has(id) || !deals[id]?.sides[t]) return;
    const d=deals[id];
    found.set(id,{id, date:d.date, peers:other(d,t), ...d.sides[t], parents:[], depth:0});
    for (const a of d.sides[t].got) if (a.next) visit(a.next);
  }
  visit(first);
  for (const node of found.values()) for (const a of node.got) {
    const child=found.get(a.next);
    if (child && child.id!==first) child.parents.push({node,a});
  }
  const nodes = [...found.values()].sort((a,b)=>a.date.localeCompare(b.date));
  for (const node of nodes) {
    const paid = new Set(node.parents.map(p=>p.a.used));
    node.extra=node.sent.filter(a => !paid.has(a.key));
    node.depth=Math.max(0,...node.parents.map(p=>p.node.depth+1));
  }
  return nodes;
}
function priority(nodes) {
  const all=nodes.flatMap(n=>n.got);
  return 10*(nodes.length-1) + all.reduce((s,a)=>s+Number(!!a.draft)*4+Number(!!a.fromSlot)*5+Number(owned(a))*.5,0);
}

function story(nodes,t) {
  const all=nodes.flatMap(n=>n.got);
  const d=all.find(a=>a.fromSlot && a.draft) || all.find(a=>a.draft);
  if (d) {
    const plus=d.honors?.[0] ? ` He earned ${d.honors[0]} honors.` : "";
    const grades=nodes[0].grades;
    if(grades.length>1 && d.fromSlot && nodes[0].got.includes(d) && !d.production && d.honors?.length) {
      return `${city(t)} moved from No. ${d.fromSlot} to No. ${d.draft.number} and took ${d.draft.name}. He made the ${d.honors[0]}. The ${grades.at(-1).grade} regrade gives no credit for the swap.`;
    }
    return (d.fromSlot ? `The swap moved ${city(t)} from No. ${d.fromSlot} to No. ${d.draft.number} in ${d.draft.year}. They took ${d.draft.name}.` :
      `${city(t)} used the ${d.name} to take ${d.draft.name} at No. ${d.draft.number}.`) + plus;
  }
  if(nodes.length>1) {
    const sent=nodes[0].got.filter(a=>a.next).map(display);
    const live=all.filter(owned);
    const names=live.filter(a=>a.status==="On roster").map(display);
    const picks=live.filter(a=>a.status==="Pick held").length;
    const rights=live.filter(a=>a.status==="Swap right").length;
    const pieces=[...names,picks && multiple(picks,"pick"),rights && multiple(rights,"swap right")].filter(Boolean);
    const what = pieces.length>3 ? multiple(live.length,"piece") : sentenceList(pieces);
    return `${sentenceList(sent)} ${sent.length===1?"was":"were"} part of ${multiple(nodes.length-1,"later deal")}. ${live.length ? city(t)+" still has "+what+"." : "No pieces from this chain remain with "+city(t)+"."}`;
  }
  const a=all.find(a=>a.production?.games);
  if(a) return `Through ${a.production.through}, ${a.name} had played ${multiple(a.production.games,"game")} for ${city(t)} since the trade.`;
  return `${city(t)} received ${sentenceList(all.map(display)) || "no players or picks"} in the deal.`;
}
function menu() {
  const team=$("team").value, q=normalize($("query").value.trim());
  $("badge").innerHTML=team ? logo(team) : icon("draft");
  const entries=[];
  for (const [id,d] of Object.entries(data.deals)) {
    if(team && !d.sides[team]) continue;
    const keys=Object.keys(d.sides);
    const t=team || keys.find(x=>x===data.team) || keys[0];
    const nodes=graph(data.deals,id,t);
    const terms=nodes.flatMap(n=>[n.date,...n.peers,...n.peers.map(p=>data.teams[p]), ...[...n.got,...n.sent].flatMap(a=>[a.name,a.draft?.name,a.terms])]);
    if(q && !normalize([t,data.teams[t],...terms].join(" ")).includes(q)) continue;
    entries.push({id,t,d,score:priority(nodes),n:nodes.length});
  }
  entries.sort((a,b)=>($("order").value==="stories" ? b.score-a.score : 0) ||
    ($("order").value==="old" ? 1:-1)*a.d.date.localeCompare(b.d.date));
  $("count").textContent=multiple(entries.length,"trade");
  $("list").innerHTML=entries.map(({id,t,d,n})=>{
    const peer=other(d,t), a=primary(d.sides[t]);
    return `<button data-root="${id}" data-side="${t}" aria-pressed="${id===root}">${logo(peer[0])}
      <span><strong>${esc(a?.name || "Trade")}</strong>
      <small>${team?"":esc(t)+" → "}${esc(peer.join(" + "))} · ${day(d.date)}</small></span>
      ${n>1 ? `<i title="${n} connected trades"><img src="${document.querySelector("h1 img").src}" alt="">${n}</i>`:""}</button>`;
  }).join("") || `<p class="hint">${q ? "No match. Try a surname or draft year." : "No trades here yet. Try All teams or another career."}</p>`;
  return entries[0];
}

function choose(id,t) {
  stop();
  $("detail").close();
  document.body.classList.remove("browsing");
  root=id; side=t;
  menu();
  if(!id) {
    document.body.classList.remove("focus");
    document.title="Trade Trees · NBA GM";
    $("main").innerHTML='<div class="message">No trades yet. Choose another team or career to explore.</div>';
    return;
  }
  tree=graph(data.deals,root,side);
  frames=timeline(tree);
  step=frames.length;
  const d=data.deals[root], start=tree[0], asset=primary(start);
  const cost=["player","pick","pick_swap"].map((k,i)=>{
    const n=start.sent.filter(a=>a.kind===k).length;
    return n ? multiple(n,["player","pick","swap"][i]) : "";
  }).filter(Boolean);
  const otherTeam=start.peers[0];
  $("arena").style.backgroundImage=`url('${image("arenas/"+side+".jpg")}')`;
  $("main").innerHTML=`<section class="hero">
    <div class="copy">
      <div class="match">${teamTag(side)} ${icon("swap")} ${start.peers.map(teamTag).join(" + ")} <time>${day(start.date)}</time></div>
      <h2>${esc(asset.name)}</h2>
      <p id="caption" aria-live="polite"></p>
      <button class="package" data-detail="${root}">${start.sent.length>1 ? "Sent "+cost.join(" + ") : "Original deal"} ${icon("right")}</button>
    </div>
    <div class="art" aria-hidden="true"><div class="rings"></div>${logo(otherTeam)}${logo(side)}</div>
  </section>
  <div class="bar">
    <div class="sides">${Object.keys(d.sides).map(x=>`<button data-view="${x}" aria-pressed="${x===side}">${logo(x)}${esc(club(x))}</button>`).join("")}</div>
    <div class="actions"><button id="play">${icon("play")}Replay</button><button id="focus" aria-label="Toggle full map" title="Toggle full map">${icon("focus")}</button></div>
  </div>
  <section id="map" tabindex="0" aria-label="Trade tree"></section>
  <footer id="summary"></footer>`;
  $("play").onclick=replay;
  $("focus").onclick=()=>{document.body.classList.toggle("focus"); draw()};
  $("main").scrollTop=0;
  draw();
  $("list").querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest"});
  document.title=asset.name+" · Trade Trees";
  const fragment="#"+new URLSearchParams({career:$("career").value,root,side});
  try { history.replaceState(null,"",fragment) }
  catch { /* Some local file viewers disallow changing the URL. */ }
}

function timeline(nodes) {
  const events=new Map();
  function add(date,text) {
    if(date && text)events.set(date,[events.get(date),text].filter(Boolean).join(" "));
  }
  for(const n of nodes) {
    const price=n.sent.map(a=>a.name);
    const got=n.got.map(a=>a.name);
    const packageText=xs=>xs.length<=3 ? sentenceList(xs) : xs[0]+" and "+multiple(xs.length-1,"other piece");
    const first=n===nodes[0];
    const grade=n.grades.find(g=>g.label==="Trade day");
    const who=city(side);
    const deal=first ? `${who} sent ${packageText(price)} to ${sentenceList(n.peers.map(city))} for ${packageText(got)}.`
      : `${who} moved ${packageText(n.parents.map(p=>display(p.a)))}${n.extra.length?" plus "+packageText(n.extra.map(a=>a.name)):""} for ${packageText(got)}.`;
    add(n.date,deal+(first && grade ? ` The initial grade was ${grade.grade}.`:""));
    for(const a of n.got) {
      if(a.draft?.date) {
        const move=a.fromSlot ? `moved up from No. ${a.fromSlot} to No. ${a.draft.number} and took ${a.draft.name}` :
          `selected ${a.draft.name} at No. ${a.draft.number}`;
        add(a.draft.date,`${who} ${move}.`);
      }
      if(!a.next && a.moved && a.moved!==n.date) {
        if(a.status==="Signed")add(a.moved,`${display(a)} left ${who} and signed with ${city(a.to)}.`);
        if(a.status==="Waived")add(a.moved,`${who} waived ${display(a)}.`);
        if(a.status==="Bought out")add(a.moved,`${who} bought out ${display(a)}.`);
      }
    }
  }
  const frames=[...events].map(([date,text])=>({date,text})).sort((a,b)=>a.date.localeCompare(b.date));
  return frames.length>1 ? [...frames,{date:data.date,final:true}] : [{date:data.date,final:true}];
}

// Only reveal a draft result or the next destination as its date passes.
// Details and "Still with" always describe the latest saved snapshot.
function asShown(item,frame) {
  if(frame.final)return item;
  const a={...item};
  if(a.draft && (!a.draft.date || a.draft.date>frame.date))delete a.draft;
  if(!a.moved || a.moved>frame.date) {
    delete a.to;
    delete a.next;
    a.status="";
    a.replayNote=a.draft ? `${a.draft.year} draft · #${a.draft.number}` :
      a.kind==="player" ? a.position || "Acquired" : a.kind==="pick_swap" ? "Swap right" : "Draft pick";
  }
  return a;
}

function subline(a) {
  if(a.replayNote)return a.replayNote;
  if (a.draft) return a.fromSlot ? `${a.draft.year} swap · #${a.fromSlot} → #${a.draft.number}` : `${a.name} · #${a.draft.number}`;
  if (a.fallback) return "Protected → " + a.fallback;
  if (a.moved) return a.status + " · " + day(a.moved);
  if (a.status==="On roster") return a.honors?.[0] || [a.position, "On roster"].filter(Boolean).join(" · ");
  if (a.status==="Pick held") return a.slot ? "Pick #" + a.slot : "Future pick";
  if (a.status==="Swap right") return "Future swap";
  return a.status;
}
function nodeHtml(n,index) {
  const extras=n.extra.map(a=>a.name);
  const pieces=n.got.map(a=>asShown(a,frames[step-1]));
  const grades=frames[step-1].final ? n.grades : n.grades.slice(0,1);
  const mark=grades.length>1 ? grades[0].grade+" → "+grades.at(-1).grade : grades[0]?.grade;
  return `<article data-id="${n.id}" style="--i:${index}">
    <button class="deal" data-detail="${n.id}">${logo(n.peers[0])}
      <span><strong>${esc(n.peers.map(club).join(" + "))}</strong><small>${day(n.date)}</small></span>
      ${mark ? `<span class="grade" title="Trade day to most recent review">${esc(mark)}</span>` : icon("right")}</button>
    ${pieces.map((a,i)=>`<button data-detail="${n.id}" data-item="${i}" class="piece ${owned(a)?"kept":a.next?"moved":"gone"}">
      ${portrait(a)}<span><strong>${esc(display(a))}</strong><small>${esc(subline(a))}</small></span>
      ${a.to ? logo(a.to) : owned(a) ? '<i aria-label="Still here"></i>' : ""}</button>`).join("")}
    ${extras.length ? `<button class="cost" data-detail="${n.id}"><b>${index?"Added":"Sent"}</b> ${esc(sentenceList(extras))}</button>` : ""}
  </article>`;
}

function comparison(d) {
  // When the chain stops here, give the other side equal space.
  return `<div id="comparison">${Object.entries(d.sides).map(([t,s])=>{
    const grades=s.grades;
    const later=graph(data.deals,root,t).length-1;
    return `<section class="return">
      <button class="deal" data-compare="${t}">${logo(t)}<span>
        <strong>${esc(club(t))} received</strong><small>${later?multiple(later,"later trade"):"View deal"}</small>
      </span>${icon("right")}</button>
      ${s.got.map((a,i)=>`<button class="piece ${owned(a)?"kept":a.next?"moved":"gone"}" data-compare="${t}" data-item="${i}">
        ${portrait(a)}<span><strong>${esc(display(a))}</strong><small>${esc(subline(a))}</small></span>
        ${a.to?teamTag(a.to):owned(a)?'<i aria-label="Still here"></i>':""}</button>`).join("")}
      ${grades.length?`<div class="grades">${grades.map(g=>`<span>${esc(g.label)}<b>${esc(g.grade)}</b></span>`).join("")}</div>`:""}
    </section>`;
  }).join("")}</div>`;
}

function draw() {
  if (!root) return;
  const map=$("map"), frame=frames[step-1], final=step===frames.length;
  const nodes=final ? tree : tree.filter(n=>n.date<=frame.date);
  $("caption").textContent=final ? story(tree,side) : frame.text;
  const matchup=$("main").querySelector(".match");
  const current=final ? tree[0] : nodes.find(n=>n.date===frame.date);
  matchup.innerHTML=teamTag(side)+(current ? icon("swap")+current.peers.map(teamTag).join(" + ") : "")+
    `<time>${day(final ? tree[0].date : frame.date)}</time>`;
  $("main").querySelector(".package").style.visibility=final || step===1 ? "visible" : "hidden";
  const playing=!!timer;
  $("play").hidden=frames.length===1;
  $("summary").hidden=false;
  const live=tree.flatMap(n=>n.got).filter(owned);
  const counts=["On roster","Pick held","Swap right"].map((status,i)=>{
    const count=live.filter(a=>a.status===status).length;
    return count ? multiple(count,["player","pick","swap"][i]) : "";
  }).filter(Boolean);
  const parents=Object.entries(data.deals).filter(([,d])=>d.sides[side]?.got.some(a=>a.next===root));
  $("summary").innerHTML=`<button id="hold"><i></i> Still with ${esc(club(side))} <strong>${esc(counts.join(" · ") || "None")}</strong> ${icon("right")}</button>
    ${parents.length?`<button id="earlier">Earlier trades (${parents.length})</button>`:""}
    ${frames.length>1?`<div class="steps">${frames.map((n,i)=>`<button data-step="${i+1}" aria-pressed="${i<step}" aria-label="${i===frames.length-1?"Full tree":day(n.date)}" title="${day(n.date)}"></button>`).join("")}</div>
    <span>${step} / ${frames.length}</span>`:""}`;
  $("hold").onclick=holdings;
  if(parents.length)$("earlier").onclick=()=>dialog("Earlier trades",parents.map(([id,d])=>{
    const parts=d.sides[side].got.filter(a=>a.next===root);
    return `<button class="holding" data-start="${id}">${logo(other(d,side)[0])}<span><strong>${esc(sentenceList(parts.map(display)))}</strong><small>${day(d.date)} · ${esc(other(d,side).map(club).join(" + "))}</small></span>${icon("right")}</button>`;
  }).join(""));
  if(frames.length>1)$("play").innerHTML=playing ? icon("pause")+"Pause" : icon("play")+(step<frames.length?"Resume":"Replay");
  if(tree.length===1 && final) {
    map.innerHTML=comparison(data.deals[root]);
    return;
  }
  map.innerHTML=`<div id="canvas"><svg id="edges" aria-hidden="true"></svg>${nodes.map(nodeHtml).join("")}</div>`;
  const articles=[...map.querySelectorAll("article")];
  const columns=[];
  nodes.forEach((n,i)=>(columns[n.depth] ||= []).push(articles[i]));
  const pad=28, gap=62;
  const w=Math.max(248,Math.min(330,Math.floor((map.clientWidth-2*pad-(columns.length-1)*gap)/columns.length)));
  const W=Math.max(map.clientWidth,columns.length*(w+gap)-gap+2*pad);
  articles.forEach(el=>el.style.width=w+"px");
  const heights=columns.map(col=>col.reduce((h,el)=>h+el.offsetHeight+18,-18));
  const H=Math.max(map.clientHeight,...heights.map(h=>h+64));
  const canvas=$("canvas");
  canvas.style.width=W+"px";canvas.style.height=H+"px";
  columns.forEach((col,i)=>{
    let y=(H-heights[i])/2;
    const x=(W-columns.length*(w+gap)+gap)/2+i*(w+gap);
    for(const el of col) {
      el.style.left=x+"px";el.style.top=y+"px";y+=el.offsetHeight+18;
    }
  });
  const byId=new Map(nodes.map((n,i)=>[n.id,articles[i]]));
  let paths="";
  for(const n of nodes){
    const target=byId.get(n.id);
    n.parents.forEach(({node,a},index)=>{
      const origin=byId.get(node.id);
      if(!origin)return;
      const button=origin.querySelectorAll(".piece")[node.got.indexOf(a)];
      const x=origin.offsetLeft+origin.offsetWidth, y=origin.offsetTop+button.offsetTop+button.offsetHeight/2;
      const tx=target.offsetLeft, ty=target.offsetTop+24+index*14;
      const mid=(tx-x)*.56;
      let path=`M${x} ${y} C${x+mid} ${y} ${tx-mid} ${ty} ${tx} ${ty}`;
      if(n.depth-node.depth>1){
        const top=15+index*4;
        path=`M${x} ${y} Q${x+18} ${y} ${x+18} ${y-18} V${top+16} q0 -16 16 -16 H${tx-34} q16 0 16 16 V${ty-16} q0 16 18 16`;
      }
      const label=`${node.id}-${node.got.indexOf(a)}`;
      paths+=`<g data-edge="${label}"><path d="${path}"/><circle cx="${x}" cy="${y}" r="3.5"/><circle cx="${tx}" cy="${ty}" r="3.5"/></g>`;
      const highlight=on=>{
        $("edges").querySelector(`[data-edge="${label}"]`)?.classList.toggle("lit",on);
        target.classList.toggle("lit",on);
      };
      button.onmouseenter=button.onfocus=()=>highlight(true);
      button.onmouseleave=button.onblur=()=>highlight(false);
    });
  }
  $("edges").innerHTML=paths;
  if(playing || step<frames.length) articles.at(-1).scrollIntoView({block:"nearest",inline:"nearest",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
}
function stop() {
  clearInterval(timer);timer=null;
  if($("play"))$("play").innerHTML=icon("play")+(step<frames.length?"Resume":"Replay");
}
function replay() {
  if(timer){stop();return}
  if(frames.length===1)return;
  step=step===frames.length?1:step;
  timer=setInterval(()=>{
    step++;
    draw();
    if(step===frames.length)stop();
  },3100);
  draw();
}

function dialog(title,inner) {
  stop();
  const el=$("detail");
  el.innerHTML=`<div class="dialogtop"><h2>${esc(title)}</h2><button aria-label="Close" id="close">${icon("close")}</button></div>${inner}`;
  $("close").onclick=()=>el.close();
  el.showModal();
  el.scrollTop=0;
}
function holdings() {
  const all=tree.flatMap(n=>n.got.filter(owned).map(a=>({n,a})));
  const extras=tree.slice(1).flatMap(n=>n.extra.map(a=>({n,a})));
  const rows=items=>items.map(({n,a})=>`<button class="holding" data-detail="${n.id}">${portrait(a)}<span><strong>${esc(display(a))}</strong><small>${day(n.date)} · ${esc(n.peers.map(club).join(" + "))}</small></span>${icon("right")}</button>`).join("");
  dialog("Still with "+city(side),`<p>${day(data.date)} · ${multiple(tree.length,"connected trade")}</p>
    ${rows(all)||"<p>No players, picks or swap rights remain from these deals.</p>"}
    ${extras.length?`<h3>What else it cost</h3><p>${esc(city(side))} added these pieces in later trades.</p>${rows(extras)}`:""}`);
}
function details(id,selected) {
  const n=tree.find(n=>n.id===id);
  if(!n)return;
  const grades=n.grades;
  const uncredited=n.got.filter(a=>a.kind==="pick_swap" && a.draft && !a.production).map(display);
  const caveat=grades.length>1 && uncredited.length ? ` The regrade does not count ${sentenceList(uncredited)} because the pick came through a swap.` : "";
  const itemHtml=(a,i)=>{
    const p=a.production;
    const lines=[];
    if(a.terms)lines.push(a.terms);
    if(a.allocation)lines.push("Allocated "+a.allocation);
    if(a.draft)lines.push(`${a.draft.year} draft · ${a.fromSlot?"From #"+a.fromSlot+" to ":""}#${a.draft.number} · ${a.draft.name}`);
    if(a.honors?.length)lines.push(a.honors.join(" · "));
    if(a.moved)lines.push(`${a.status}${a.to?" to "+a.to:""} · ${day(a.moved)}`);
    if(p)lines.push(`${multiple(p.games,"game")} · ${p.wins>0?"+":""}${p.wins.toFixed(2)} estimated wins through ${p.through}`);
    if(a.now)lines.push("Now · "+a.now);
    else if(!a.moved)lines.push(subline(a));
    return `<div class="receipt ${String(i)===selected?"selected":""}">${portrait(a)}<span><strong>${esc(a.name)}</strong>
      ${n.peers.length>1 ? teamTag(a.via):""}${lines.map(l=>`<small>${esc(l)}</small>`).join("")}
      ${a.next?`<button class="link" data-detail="${a.next}">Follow the deal ${icon("right")}</button>`:""}</span></div>`;
  };
  dialog(n.peers.map(club).join(" + ")+" trade",`<div class="match">${teamTag(side)}${icon("swap")}${n.peers.map(teamTag).join("")} <time>${day(n.date)}</time></div>
    ${grades.length ? `<div class="grades">${grades.map(g=>`<span>${esc(g.label)}<b>${esc(g.grade)}</b></span>`).join("")}</div><p>Grades cover this deal alone.${esc(caveat)}</p>`:""}
    <h3>${esc(club(side))} sent</h3>
    ${n.sent.map(a=>`<div class="sent"><span>${esc(a.name)}${a.signed?" · Sign-and-trade":""}${a.terms && a.terms!==a.name ? `<small>${esc(a.terms)}</small>`:""}</span>${n.peers.length>1?teamTag(a.to):""}${n.id!==root&&n.extra.includes(a)?"<b>Added</b>":""}</div>`).join("")}
    <h3>${esc(club(side))} received</h3>${n.got.map(itemHtml).join("")}
    ${id!==root?`<button class="link" data-start="${id}">Start a tree here ${icon("right")}</button>`:""}`);
  $("detail").querySelector(".selected")?.scrollIntoView({block:"nearest"});
}

async function get(url) {
  const response=await fetch(url);
  if(!response.ok)throw Error("Unavailable");
  return response.json();
}
async function load(keep=false) {
  const request=++loadId;
  const name=$("career").value;
  stop();
  try {
    const fresh=edition ? edition.careers[name] : await get("/career/"+encodeURIComponent(name));
    if(request!==loadId)return;
    data=fresh;
    const hash=new URLSearchParams(location.hash.slice(1));
    const first=keep && hash.get("career")===name && Object.hasOwn(fresh.deals,hash.get("root")) &&
      Object.hasOwn(fresh.deals[hash.get("root")].sides,hash.get("side"));
    $("asof").textContent="As of "+day(data.date);
    $("refresh").querySelector("b").hidden=true;
    $("team").innerHTML=`<option value="">All teams</option>`+Object.keys(data.teams).sort().map(x=>`<option value="${esc(x)}">${esc(data.teams[x])}</option>`).join("");
    $("team").value=first ? hash.get("side") : data.team;
    $("query").value="";
    if(!first && !Object.values(data.deals).some(d=>d.sides[data.team]))$("team").value="";
    const top=menu();
    choose(first?hash.get("root"):top?.id,first?hash.get("side"):top?.t);
  } catch(error) {
    if(request!==loadId)return;
    console.error(error);
    root=null;
    $("list").replaceChildren();
    $("main").innerHTML='<div class="message">Could not read this career. Try again after the game finishes saving.</div>';
  }
}
async function init() {
  const careers=edition ? Object.keys(edition.careers).map(name=>({name})) : await get("/careers");
  if(!careers.length) {
    $("main").innerHTML='<div class="message">No careers saved in the work game yet.</div>';
    return;
  }
  const names=new Map();
  $("career").innerHTML=careers.map(({name})=>{
    const f=edition?.careers[name];
    const label=f ? f.teams[f.team]+" · "+f.date.slice(0,4) : name.replace(/_(\d+)$/, " · $1").toUpperCase();
    const number=(names.get(label)||0)+1;
    names.set(label,number);
    return `<option value="${esc(name)}">${esc(label)}${number>1?" ("+number+")":""}</option>`;
  }).join("");
  const wanted=new URLSearchParams(location.hash.slice(1)).get("career");
  if(careers.some(c=>c.name===wanted))$("career").value=wanted;
  else if(edition) {
    // Open a career with a story even when the newest save is still at setup.
    let best=-1;
    for(const {name} of careers) {
      const f=edition.careers[name];
      for(const [id,d] of Object.entries(f.deals)){
        if(!d.sides[f.team])continue;
        const score=priority(graph(f.deals,id,f.team));
        if(score>best){best=score;$("career").value=name}
      }
    }
  }
  $("refresh").hidden=!!edition;
  await load(true);
}
$("query").oninput=$("order").onchange=menu;
$("team").onchange=()=>{
  $("query").value="";
  const top=menu();
  choose(top?.id,top?.t);
};
$("career").onchange=()=>load();
$("refresh").onclick=init;
$("menu").onclick=()=>document.body.classList.toggle("browsing");
document.addEventListener("load",e=>{if(e.target.matches?.(".face img"))e.target.parentNode.classList.add("loaded")},true);
document.addEventListener("error",e=>{if(e.target.matches?.(".face img"))e.target.remove()},true);
document.addEventListener("click",event=>{
  const button=event.target.closest("button");
  if(event.target===$("detail")){
    const r=event.target.getBoundingClientRect();
    if(event.clientX<r.x || event.clientX>r.right || event.clientY<r.y || event.clientY>r.bottom)event.target.close();
  }
  if(!button)return;
  const a=button.dataset;
  if(a.root)choose(a.root,a.side);
  if(a.view) choose(root,a.view);
  if(a.compare){
    if(a.compare!==side) choose(root,a.compare);
    if(tree.length===1 || a.item!==undefined) details(root,a.item);
  }
  if(a.start){$("team").value=side;$("query").value="";choose(a.start,side)}
  if(a.detail)details(a.detail,a.item);
  if(a.step){stop();step=Number(a.step);draw()}
});
document.addEventListener("keydown",event=>{
  if($("detail").open || /INPUT|SELECT/.test(event.target.tagName))return;
  if(event.key==="Escape"){document.body.classList.remove("browsing","focus");draw()}
  if(root && ["ArrowLeft","ArrowRight"].includes(event.key)){
    event.preventDefault();stop();step=Math.min(frames.length,Math.max(1,step+(event.key==="ArrowRight"?1:-1)));draw();
  }
});
let resize;
window.addEventListener("resize",()=>{clearTimeout(resize);resize=setTimeout(draw,100)});
if(!edition)setInterval(async()=>{
  if(document.hidden || !data)return;
  try {
    const names=await get("/careers");
    const current=names.find(x=>x.name===$("career").value);
    $("refresh").querySelector("b").hidden=current?.version===data.version && names.length===$("career").length;
  }catch{ /* Keep the last good tree while the server is offline. */ }
},15000);
init();
