// Notes bar for scripts/annotate_preview.py. Runs only in the annotated preview, never in the game itself.
(() => {
  if (window.top !== window || window.__uiNotes) return;
  window.__uiNotes = true;
  const host = document.createElement('ui-notes');
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  const root = host.attachShadow({mode: 'open'});
  root.innerHTML = `<style>
    *{box-sizing:border-box;font:500 13px/1.35 -apple-system,system-ui,sans-serif}
    [hidden]{display:none!important}
    #veil{position:fixed;inset:0;cursor:crosshair;pointer-events:auto}
    .mark{position:fixed;border:2px solid #ff2d87;border-radius:3px;background:rgba(255,45,135,.1);pointer-events:none}
    .pin{position:fixed;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#c2185b;color:#fff;
      font-weight:700;font-size:12px;line-height:20px;text-align:center;pointer-events:none}
    #bar,#note,#list{position:fixed;pointer-events:auto;background:#17191e;color:#fff;border:1px solid #59606d;
      border-radius:10px;box-shadow:0 8px 28px rgba(0,0,0,.45)}
    #bar{left:50%;bottom:14px;display:flex;gap:6px;padding:6px;align-items:center}
    #grip{cursor:grab;padding:4px 6px;color:#c6ccd6;user-select:none}
    button{border:1px solid #697180;border-radius:7px;background:#2c3038;color:#fff;padding:6px 10px;cursor:pointer;white-space:nowrap}
    button:hover{background:#414753} button:focus-visible{outline:2px solid #fff}
    button.on,button.main{background:#c2185b;border-color:#e0558c} button.main:hover,button.on:hover{background:#a3134c}
    button:disabled{opacity:.5;cursor:default}
    #note{width:320px;padding:10px} #note b{display:block;margin-bottom:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    textarea{width:100%;height:84px;resize:vertical;border:1px solid #697180;border-radius:7px;background:#fff;color:#111;padding:8px;font-size:14px}
    .row{display:flex;gap:6px;justify-content:flex-end;margin-top:8px}
    #list{width:340px;max-height:50vh;overflow:auto;padding:8px}
    .item{display:flex;gap:8px;align-items:flex-start;padding:6px;border-bottom:1px solid #3b414c}
    .item span{flex:1;overflow-wrap:anywhere} .item button{padding:2px 7px}
    #toast{position:fixed;left:50%;top:16px;transform:translateX(-50%);padding:9px 14px;border-radius:8px;background:#17191e;color:#fff;border:1px solid #59606d}
  </style>
  <div id="veil" hidden></div><div id="pins"></div><div id="hover" class="mark" hidden></div>
  <div id="note" hidden><b></b><textarea placeholder="What should change?"></textarea>
    <div class="row"><button data-act="cancel">Cancel</button><button class="main" data-act="save">Save note</button></div></div>
  <div id="list" hidden></div>
  <div id="bar"><span id="grip">⠿</span><button data-act="toggle" title="Option+A">Annotate</button>
    <button data-act="list">0 notes</button><button class="main" data-act="send" disabled>Copy notes</button></div>
  <div id="toast" hidden></div>`;
  const $ = (id) => root.getElementById(id);
  const veil = $('veil'), hover = $('hover'), noteBox = $('note'), area = root.querySelector('textarea'), bar = $('bar');
  let on = false, notes = [], start = null, pending = null, editing = null, grip = null, busy = false, toastTimer;
  const anchors = new Map();   // note id -> {el, dx, dy}: where its number sits on the live page

  const call = async (route, data) => {
    const response = await fetch('/__notes/' + route, data
      ? {method: 'POST', headers: {'X-Notes': '1'}, body: JSON.stringify(data)} : {});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'That did not work.');
    return result;
  };
  const toast = (text) => {
    $('toast').textContent = text; $('toast').hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
  };
  const place = (node, r) => Object.assign(node.style, {left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px'});
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return {x: r.left, y: r.top, w: r.width, h: r.height}; };
  const under = (x, y) => document.elementsFromPoint(x, y).find((el) => el !== host) || document.body;
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '')
    + [...el.classList].slice(0, 4).map((c) => '.' + c).join('');
  const selector = (el) => {
    const path = [];
    for (let node = el; node && node !== document.documentElement && path.length < 7; node = node.parentElement) {
      path.unshift(name(node)); if (node.id) break;
    }
    return path.join(' > ');
  };
  const label = (el) => {
    const text = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 50);
    return name(el) + (text ? ` "${text}"` : '');
  };

  let shown = new Set();   // rules already listed for this note; catch-all rules are left out
  function matchedCss(el) {
    const found = [];
    const walk = (rules, file, context) => {
      for (const rule of rules) {
        if (rule.selectorText && !shown.has(rule) && !/\*\s*(,|$)/.test(rule.selectorText)) {
          let hit = false;
          try { hit = el.matches(rule.selectorText); } catch { /* selectors with pseudo-elements */ }
          if (hit) shown.add(rule);
          if (hit) found.push(`/* ${file}${context} */ ${rule.selectorText.slice(0, 300)} { ${rule.style.cssText} }`);
        }
        if (rule.cssRules?.length) {
          const condition = rule.media?.mediaText || rule.conditionText || '';
          if (rule.media && !matchMedia(condition).matches) continue;
          walk(rule.cssRules, file, condition ? ` ${condition}` : context);
        }
      }
    };
    for (const sheet of document.styleSheets) {
      try { walk(sheet.cssRules, (sheet.href || 'inline').split('/').pop().split('?')[0], ''); } catch { /* other site */ }
    }
    const style = getComputedStyle(el), r = rectOf(el);
    const computed = ['display', 'position', 'text-align', 'vertical-align', 'justify-content', 'align-items', 'padding',
      'margin', 'gap', 'font-size', 'font-weight', 'line-height', 'color', 'background-color', 'grid-template-columns', 'table-layout']
      .map((key) => `${key}: ${style.getPropertyValue(key)}`).join('; ');
    return [`/* final values */ ${Math.round(r.w)}x${Math.round(r.h)} px; ${computed}`, ...found.slice(-25)].join('\n');
  }
  const part = (role, el, limit) => ({role, selector: selector(el), css: matchedCss(el),
    html: el.outerHTML.replace(/data:[^"')]{80,}/g, 'data:...').slice(0, limit)});

  // What a drawn box covers: the outermost things fully inside it, and what holds them.
  function inside(r) {
    const fits = (el) => {
      const b = rectOf(el);
      return b.w > 1 && b.h > 1 && b.x >= r.x - 6 && b.y >= r.y - 6 && b.x + b.w <= r.x + r.w + 6 && b.y + b.h <= r.y + r.h + 6;
    };
    let holder = under(r.x + r.w / 2, r.y + r.h / 2);
    const covers = (el) => { const b = rectOf(el); return b.x <= r.x && b.y <= r.y && b.x + b.w >= r.x + r.w && b.y + b.h >= r.y + r.h; };
    while (holder.parentElement && holder !== document.body && (fits(holder) || !covers(holder))) holder = holder.parentElement;
    const top = [];
    const visit = (el) => { for (const child of el.children) {
      if (top.length >= 5 || child === host) return;
      if (fits(child) && getComputedStyle(child).visibility !== 'hidden') top.push(child); else visit(child);
    } };
    visit(holder);
    return {holder, top};
  }

  // A still copy of the page as it looks now; the server turns it into the screenshot.
  function snapshot() {
    const live = [document.documentElement, ...document.documentElement.querySelectorAll('*')];
    const copy = document.documentElement.cloneNode(true);
    const twin = [copy, ...copy.querySelectorAll('*')];
    live.forEach((el, i) => {
      const other = twin[i], tag = el.tagName;
      if (el.scrollTop || el.scrollLeft) other.setAttribute('data-notes-scroll', `${el.scrollLeft},${el.scrollTop}`);
      if (tag === 'INPUT') { other.setAttribute('value', el.value); other.toggleAttribute('checked', el.checked); }
      else if (tag === 'TEXTAREA') other.textContent = el.value;
      else if (tag === 'OPTION') other.toggleAttribute('selected', el.selected);
      else if (tag === 'CANVAS' || tag === 'VIDEO' || (tag === 'IMG' && el.src.startsWith('blob:'))) {
        try {
          let source = el;
          if (tag !== 'CANVAS') {
            source = document.createElement('canvas');
            source.width = el.videoWidth || el.naturalWidth; source.height = el.videoHeight || el.naturalHeight;
            source.getContext('2d').drawImage(el, 0, 0);
          }
          const image = document.createElement('img'), box = getComputedStyle(el);
          for (const a of other.attributes) if (!/^(src|width|height)$/.test(a.name)) image.setAttribute(a.name, a.value);
          image.src = source.toDataURL();
          image.style.width = box.width; image.style.height = box.height; image.style.objectFit = box.objectFit;
          other.replaceWith(image);
        } catch { /* leave it blank */ }
      }
    });
    copy.querySelectorAll('script,ui-notes,link[rel=preload],link[rel=modulepreload]').forEach((el) => el.remove());
    copy.querySelector('head').insertAdjacentHTML('afterbegin', `<base href="${location.origin}/">`);
    copy.querySelector('head').insertAdjacentHTML('beforeend', '<style>*,*::before,*::after{animation-duration:0s!important;'
      + 'animation-delay:0s!important;transition:none!important;caret-color:transparent!important}</style>');
    const restore = 'const go=()=>document.querySelectorAll("[data-notes-scroll]").forEach(e=>{const[x,y]=e.dataset.notesScroll.split(",");'
      + 'e.style.scrollBehavior="auto";e.scrollLeft=x;e.scrollTop=y});go();addEventListener("load",go)';
    return '<!doctype html>' + copy.outerHTML.replace(/<\/body>\s*<\/html>\s*$/i, '')
      + `<script nonce="__NOTES_NONCE__">${restore}</` + 'script></body></html>';
  }

  function pick(kind, rect, el) {
    shown = new Set();
    const found = kind === 'box' ? inside(rect) : null;
    const main = found ? found.holder : el;
    const heading = [...document.querySelectorAll('h1,h2')].find((h) => h.offsetParent)?.innerText.trim() || '';
    pending = {
      kind, rect: Object.fromEntries(Object.entries(rect).map(([k, v]) => [k, Math.round(v)])),
      viewport: {w: innerWidth, h: innerHeight}, page: [heading, location.hash].filter(Boolean).join(' '),
      label: found ? `box over ${label(found.top[0] || main)}` : label(el),
      parts: found ? [...found.top.map((t) => part('Inside the box', t, 1500)), part('Container', main, 600)]
        : [part('Selected', el, 3000), ...(el.parentElement ? [part('Parent', el.parentElement, 600)] : [])],
      snapshot: snapshot(),
    };
    const at = rectOf(main);
    pending.anchor = {el: main, dx: rect.x - at.x, dy: rect.y - at.y};
    place(hover, rect); hover.hidden = false;
    openNote(pending.label, '', rect);
  }
  function openNote(title, text, rect) {
    noteBox.querySelector('b').textContent = title; area.value = text; noteBox.hidden = false;
    const h = noteBox.offsetHeight, below = rect.y + rect.h + 10;
    const top = below + h < innerHeight ? below : rect.y - h - 10;
    noteBox.style.left = Math.max(8, Math.min(innerWidth - 328, rect.x)) + 'px';
    noteBox.style.top = Math.max(8, Math.min(innerHeight - h - 8, top)) + 'px';
    area.focus();
  }
  function closeNote() { pending = editing = null; noteBox.hidden = true; hover.hidden = true; }
  function setOn(value) { on = value; veil.hidden = !on; hover.hidden = true; start = null; draw(); }

  function draw() {
    bar.querySelector('[data-act=toggle]').classList.toggle('on', on);
    bar.querySelector('[data-act=toggle]').textContent = on ? 'Stop' : 'Annotate';
    bar.querySelector('[data-act=list]').textContent = notes.length === 1 ? '1 note' : `${notes.length} notes`;
    const send = bar.querySelector('[data-act=send]');
    send.disabled = busy || !notes.length; send.textContent = busy ? 'Copying...' : 'Copy notes';
    const list = $('list'); list.replaceChildren();
    if (!notes.length) list.hidden = true;
    notes.forEach((note, i) => {
      const row = document.createElement('div'); row.className = 'item';
      row.innerHTML = '<b></b><span></span><button data-act="edit">Edit</button><button data-act="delete">Delete</button>';
      row.querySelector('b').textContent = i + 1; row.querySelector('span').textContent = note.text; row.dataset.id = note.id;
      list.append(row);
    });
    const b = bar.getBoundingClientRect();
    list.style.left = Math.max(8, Math.min(innerWidth - 348, b.left)) + 'px';
    if (b.top > innerHeight / 2) { list.style.bottom = innerHeight - b.top + 8 + 'px'; list.style.top = 'auto'; }
    else { list.style.top = b.bottom + 8 + 'px'; list.style.bottom = 'auto'; }
    pins();
  }
  function pins() {
    const layer = $('pins'); layer.replaceChildren();
    notes.forEach((note, i) => {
      const a = anchors.get(note.id);
      if (!a?.el.isConnected || !a.el.getClientRects().length) return;
      const r = rectOf(a.el), pin = document.createElement('div');
      pin.className = 'pin'; pin.textContent = i + 1;
      pin.style.left = Math.max(0, r.x + a.dx - 8) + 'px'; pin.style.top = Math.max(0, r.y + a.dy - 8) + 'px';
      layer.append(pin);
    });
  }
  const refresh = async () => { notes = await call('list'); draw(); };

  const actions = {
    toggle() { closeNote(); setOn(!on); },
    cancel: closeNote,
    list() { $('list').hidden = !$('list').hidden || !notes.length; },
    async save() {
      const text = area.value.trim();
      if (!text) return area.focus();
      if (busy) return;
      busy = true;
      try {
        if (editing) await call('edit', {id: editing, text});
        else if (pending) {
          const {anchor, ...data} = pending;
          anchors.set((await call('add', {...data, text})).id, anchor);
        }
        closeNote();
      } finally { busy = false; }
      await refresh();
    },
    edit(id) {
      closeNote(); editing = id;
      const b = bar.getBoundingClientRect();
      openNote('Edit note', notes.find((n) => n.id === id).text, {x: b.left, y: b.top, w: b.width, h: b.height});
      $('list').hidden = true;
    },
    async delete(id) { await call('delete', {id}); await refresh(); },
    async send() {
      if (!noteBox.hidden) return toast('Save or cancel the open note first.');
      busy = true; draw();
      try {
        const result = await call('send', {});
        toast(result.copied ? `${result.count} copied. Paste into the chat with Cmd+V.` : 'Saved, but not copied. Tell Claude to read the latest notes.');
        setOn(false);
      } finally { busy = false; await refresh(); }
    },
  };
  const run = (act, id) => Promise.resolve().then(() => actions[act](id)).catch((error) => toast(error.message));

  function handle(event, target) {
    const type = event.type;
    if (type === 'click') {
      const button = target.closest?.('[data-act]');
      if (button && !button.disabled) run(button.dataset.act, button.closest('.item')?.dataset.id);
    } else if (type === 'keydown' && target === area && event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault(); run('save');
    } else if (type === 'pointerdown' && target === $('grip')) {
      const r = bar.getBoundingClientRect(); grip = {x: event.clientX - r.left, y: event.clientY - r.top};
      event.preventDefault();
    } else if (target === veil) {
      if (type === 'wheel') {
        event.preventDefault();
        for (let el = under(event.clientX, event.clientY); el; el = el.parentElement) {
          const left = el.scrollLeft, top = el.scrollTop;
          el.scrollBy({left: event.deltaX, top: event.deltaY, behavior: 'instant'});
          if (el.scrollLeft !== left || el.scrollTop !== top) break;
        }
        pins();
      } else if (type === 'pointerdown' && event.button === 0 && noteBox.hidden) {
        event.preventDefault(); start = {x: event.clientX, y: event.clientY}; veil.setPointerCapture(event.pointerId);
      } else if (type === 'pointermove' && noteBox.hidden) {
        place(hover, start && dragged(event) ? boxTo(event) : rectOf(under(event.clientX, event.clientY)));
        hover.hidden = false;
      } else if (type === 'pointerup' && start) {
        const box = dragged(event) ? boxTo(event) : null, el = under(start.x, start.y);
        start = null;
        if (box) pick('box', box); else pick('element', rectOf(el), el);
      }
    }
  }
  const dragged = (e) => Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6;
  const boxTo = (e) => {
    const x2 = Math.max(0, Math.min(innerWidth, e.clientX)), y2 = Math.max(0, Math.min(innerHeight, e.clientY));
    return {x: Math.min(start.x, x2), y: Math.min(start.y, y2), w: Math.abs(x2 - start.x), h: Math.abs(y2 - start.y)};
  };

  // This runs before the game's own listeners, so typing a note never triggers game shortcuts or closes a popup.
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointerover', 'pointerout', 'mousedown', 'mousemove', 'mouseup',
    'mouseover', 'mouseout', 'click', 'dblclick', 'contextmenu', 'keydown', 'keyup', 'keypress', 'input', 'focusin', 'focus', 'wheel']) {
    window.addEventListener(type, (event) => {
      if (grip && type === 'pointermove') {
        bar.style.left = Math.max(0, Math.min(innerWidth - bar.offsetWidth, event.clientX - grip.x)) + 'px';
        bar.style.top = Math.max(0, Math.min(innerHeight - bar.offsetHeight, event.clientY - grip.y)) + 'px';
        bar.style.bottom = 'auto'; bar.style.transform = 'none';
      }
      if (type === 'pointerup' && grip) { grip = null; draw(); }
      if (type === 'keydown' && event.altKey && event.code === 'KeyA') {
        event.preventDefault(); event.stopImmediatePropagation(); run('toggle'); return;
      }
      if (type === 'keydown' && event.key === 'Escape' && (on || !noteBox.hidden)) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (!noteBox.hidden) closeNote(); else setOn(false);
        return;
      }
      const path = event.composedPath();
      if (!path.includes(host)) return;
      event.stopImmediatePropagation();
      handle(event, path[0]);
    }, {capture: true, passive: false});
  }

  const mount = () => {
    document.documentElement.append(host);
    bar.style.transform = 'translateX(-50%)';
    refresh().catch(() => {});
    addEventListener('scroll', pins, {capture: true, passive: true});
    addEventListener('resize', draw);
    setInterval(() => { if (notes.length) pins(); }, 500);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
