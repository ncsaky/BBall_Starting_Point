/* Championship banners in the arena behind the glass (HALL-OF-FAME, 2026-12-01; the user picked the rafters look from
   three mock-ups: "A: Rafters").

   Your team's banners hang in its arena picture: the franchise's real titles (assets/arenas/banners.json) and every
   title it wins in this save (the save summary's `titles_in_save`). They are painted into the picture itself, so they
   drift, lean and cross-fade with it as one layer:
     - one banner a title, in two rows hung from the roof beside the scoreboard (each picture's scoreboard position is
       in banners.json; a picture that already shows real banners or jerseys, or has no roof in view, gets none);
     - the front row lower and larger, the back row higher, smaller and darker between them; oldest titles at the
       outer ends; each banner on two thin wires with a slight swing;
     - lit like the room (darker at the roof), then softened to the photo's own blur.
   They hang to the right of the scoreboard (the left is behind the sidebar), spilling left only when there are too many.
   The picture drifts about 6% larger than the screen and the page glass covers most of it, so the banners hang lower
   than real rafters, from about 8% of the picture's height, or nothing would show.

   arena.js asks `ArenaBanners.pictureUrl(team, file, baseUrl, titles)` for the picture to show: the plain file when
   the team has no banners there, otherwise a composed picture (made once a session). */
(() => {
  "use strict";
  const FONT = '"Helvetica Neue", Arial, sans-serif';
  let config = null;
  const cache = new Map();   // key -> Promise<url>

  function load(url) {
    return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = url; });
  }

  // The team's banners: its real titles and the titles won in this save, oldest first.
  function yearsFor(team, savedTitles = []) {
    const real = config?.real?.[team] || {};
    const years = new Set([...(real.years || []).map(String), ...(savedTitles || []).map(String)]);
    return {label: real.label || "WORLD CHAMPIONS", years: [...years].sort()};
  }

  // One banner, crisp: team colour, a thin edge in the second colour, a swallowtail bottom, the label small over the
  // year big.
  function banner(ctx, x, y, w, h, year, main, second, label) {
    const notch = h * 0.09;
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w / 2, y + h - notch); ctx.lineTo(x, y + h); ctx.closePath();
    };
    ctx.save();
    shape(); ctx.fillStyle = main; ctx.fill();
    const cloth = ctx.createLinearGradient(x, 0, x + w, 0);
    cloth.addColorStop(0, "rgba(0,0,0,.30)"); cloth.addColorStop(.5, "rgba(255,255,255,.07)"); cloth.addColorStop(1, "rgba(0,0,0,.32)");
    shape(); ctx.fillStyle = cloth; ctx.fill();
    const inset = w * 0.08;
    ctx.lineWidth = Math.max(1, w * 0.045); ctx.strokeStyle = second;
    ctx.beginPath();
    ctx.moveTo(x + inset, y + inset * 0.6); ctx.lineTo(x + w - inset, y + inset * 0.6); ctx.lineTo(x + w - inset, y + h - inset * 1.1);
    ctx.lineTo(x + w / 2, y + h - notch - inset * 1.1); ctx.lineTo(x + inset, y + h - inset * 1.1); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = "#e9e5da"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const small = w * 0.15;
    ctx.font = `700 ${small}px ${FONT}`;
    String(label).split(" ").forEach((word, i) => ctx.fillText(word, x + w / 2, y + h * 0.22 + i * small * 1.1, w * 0.8));
    ctx.font = `800 ${w * 0.3}px ${FONT}`;
    ctx.fillText(String(year), x + w / 2, y + h * 0.62, w * 0.84);
    ctx.restore();
  }

  const seeded = (text) => { let v = 0; for (const c of String(text)) v = (v * 31 + c.charCodeAt(0)) % 9973; return v / 9973; };

  // Where each banner hangs (x in pixels). The left of the picture sits behind the sidebar and the control pane, so the
  // banners hang on the right of the scoreboard: the front row starts beside it and runs to the right edge, packed a
  // little tighter when the titles are many; only what still does not fit carries on to the left of the scoreboard.
  // The back row sits between the front banners. Ordered from the outside in.
  function layout(count, w, clear) {
    const frontCount = Math.ceil(count / 2), backCount = count - frontCount;
    const size = w * (count > 12 ? 0.05 : 0.06);
    const normal = size * 1.32, tight = size * 1.12;
    const rightRoom = w * 0.98 - clear[1] * w;
    // Tighten the right side (never below `tight`) before spilling over to the left.
    const rightStep = Math.max(tight, Math.min(normal, rightRoom / Math.max(1, frontCount)));
    const sides = [{from: clear[1] * w + w * 0.012 + rightStep / 2, dir: 1, room: rightRoom, step: rightStep},
                   {from: clear[0] * w - w * 0.012 - normal / 2, dir: -1, room: clear[0] * w - w * 0.02, step: normal}];
    const fit = sides.map((side) => Math.max(0, Math.floor(side.room / side.step)));
    const front = [];
    sides.forEach((side, k) => { for (let i = 0; i < fit[k] && front.length < frontCount; i += 1) front.push({x: side.from + side.dir * i * side.step, side: k}); });
    const back = front.slice(0, backCount).map((spot) => ({x: spot.x + sides[spot.side].dir * sides[spot.side].step / 2, side: spot.side}));
    const outsideIn = (list) => [...list].sort((p, q) => Math.abs(q.x - w / 2) - Math.abs(p.x - w / 2));
    return {size, front: outsideIn(front), back: outsideIn(back)};
  }

  // Which titles hang in which row: alternate, so old and new sit in both rows.
  function rows(years, backRoom) {
    const back = years.filter((_, i) => i % 2 === 0).slice(0, backRoom);
    return {back, front: years.filter((year) => !back.includes(year))};
  }

  // Soften a layer to the photo's blur without canvas filters (which not every browser has): shrink, then enlarge.
  function soften(layer, factor) {
    const small = document.createElement("canvas");
    small.width = Math.max(1, Math.round(layer.width / factor)); small.height = Math.max(1, Math.round(layer.height / factor));
    const sc = small.getContext("2d");
    sc.imageSmoothingEnabled = true; sc.imageSmoothingQuality = "high";
    sc.drawImage(layer, 0, 0, small.width, small.height);
    return small;
  }

  async function compose(baseUrl, {years, label, main, second, clear}) {
    const img = await load(baseUrl);
    const w = img.naturalWidth, h = img.naturalHeight;
    const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const layer = document.createElement("canvas"); layer.width = w; layer.height = h;
    const lc = layer.getContext("2d");
    const spots = layout(years.length, w, clear);
    const split = rows(years, spots.back.length);
    const hang = (row, items, depth) => items.forEach((year, i) => {
      const spot = row[i]; if (!spot) return;
      const bw = spots.size * (depth ? 0.74 : 1), bh = bw * 1.7;
      const top = depth ? h * 0.075 : h * 0.115;
      lc.save();
      lc.translate(spot.x, top);
      lc.rotate((seeded(year) - 0.5) * 0.05);
      lc.strokeStyle = "rgba(40,40,40,.8)"; lc.lineWidth = 1;
      lc.beginPath(); lc.moveTo(-bw * 0.35, -top); lc.lineTo(-bw * 0.35, 0); lc.moveTo(bw * 0.35, -top); lc.lineTo(bw * 0.35, 0); lc.stroke();
      banner(lc, -bw / 2, 0, bw, bh, year, main, second, label);
      if (depth) { lc.fillStyle = "rgba(0,0,0,.35)"; lc.fillRect(-bw / 2, 0, bw, bh); }
      lc.restore();
    });
    hang(spots.back, split.back, 1);
    hang(spots.front, split.front, 0);
    // The room's light: darker towards the roof, and a little dimmer overall.
    lc.save();
    lc.globalCompositeOperation = "source-atop";
    const shade = lc.createLinearGradient(0, 0, 0, h * 0.5);
    shade.addColorStop(0, "rgba(8,10,14,.66)"); shade.addColorStop(1, "rgba(8,10,14,.44)");
    lc.fillStyle = shade; lc.fillRect(0, 0, w, h);
    lc.restore();
    const soft = soften(layer, 4.6);
    ctx.save();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(soft, 0, 0, w, h);
    ctx.restore();
    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : canvas.toDataURL("image/jpeg", 0.9)), "image/jpeg", 0.9));
  }

  // A key that changes whenever the composed picture would.
  function keyFor(team, file, baseUrl, savedTitles = []) {
    const spot = config?.pictures?.[file];
    const {years} = yearsFor(team, savedTitles);
    return config && spot?.clear && years.length ? `${baseUrl}|${years.join(",")}` : baseUrl;
  }

  // The picture to show: the plain file, or the file with this team's banners (composed once a session).
  function pictureUrl(team, file, baseUrl, savedTitles = []) {
    const key = keyFor(team, file, baseUrl, savedTitles);
    if (key === baseUrl || typeof document === "undefined") return Promise.resolve(baseUrl);
    if (!cache.has(key)) {
      const {label, years} = yearsFor(team, savedTitles);
      const [main, second] = config.colours?.[team] || ["#2f6fb7", "#c8563a"];
      cache.set(key, compose(baseUrl, {years, label, main, second, clear: config.pictures[file].clear}).catch(() => baseUrl));
    }
    return cache.get(key);
  }

  if (typeof fetch === "function") {
    fetch("/assets/arenas/banners.json", {cache: "no-cache"}).then((response) => (response.ok ? response.json() : null)).then((table) => {
      config = table;
      globalThis.dispatchEvent?.(new Event("arena-banners-ready"));
    }).catch(() => { config = null; });
  }

  globalThis.ArenaBanners = Object.freeze({pictureUrl, keyFor, yearsFor, layout, rows, setConfig: (value) => { config = value; cache.clear(); }});
})();
