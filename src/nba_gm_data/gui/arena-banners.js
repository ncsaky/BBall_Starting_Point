/* Championship banners in the arena behind the glass (HALL-OF-FAME, 2026-12-01). MOCK-UP STAGE: not loaded by
   index.html yet; the user picks one of three treatments first ("make sure we can do it well").

   ArenaBanners.compose(imageUrl, {style, years, main, second}) paints a team's banners into its arena picture on a
   canvas and returns a data URL of the same size, so the result drifts, cross-fades and blurs with the picture as one
   layer. Banners are drawn crisp, then lit like the room (darker at the rafters, a soft spot from below), then blurred
   to the photo's own softness, so they read as part of the place rather than pasted on top.

   style: "rafters"  one slim banner a title, hung in a row from the top of the picture either side of the scoreboard
          "close"    up to four big banners close to the camera in a top corner, far out of focus
          "combined" one tall banner listing every title year */
(() => {
  "use strict";
  const FONT = '"Helvetica Neue", "Arial Narrow", Arial, sans-serif';

  function load(url) {
    return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = url; });
  }

  // One banner, crisp, at (x, y) with width w and height h: team colour, a thin second-colour edge, a swallowtail
  // bottom, "WORLD CHAMPIONS" small over the year big.
  function banner(ctx, x, y, w, h, year, main, second, {label = "WORLD CHAMPIONS", tail = true} = {}) {
    const notch = tail ? h * 0.09 : 0;
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h);
      if (tail) { ctx.lineTo(x + w / 2, y + h - notch); }
      ctx.lineTo(x, y + h); ctx.closePath();
    };
    ctx.save();
    shape(); ctx.fillStyle = main; ctx.fill();
    // Cloth: a little lighter in the middle, darker at the sides.
    const cloth = ctx.createLinearGradient(x, 0, x + w, 0);
    cloth.addColorStop(0, "rgba(0,0,0,.28)"); cloth.addColorStop(.5, "rgba(255,255,255,.08)"); cloth.addColorStop(1, "rgba(0,0,0,.30)");
    shape(); ctx.fillStyle = cloth; ctx.fill();
    ctx.lineWidth = Math.max(1, w * 0.045); ctx.strokeStyle = second;
    const inset = w * 0.08;
    ctx.beginPath();
    ctx.moveTo(x + inset, y + inset * 0.6); ctx.lineTo(x + w - inset, y + inset * 0.6); ctx.lineTo(x + w - inset, y + h - inset * 1.1);
    if (tail) ctx.lineTo(x + w / 2, y + h - notch - inset * 1.1);
    ctx.lineTo(x + inset, y + h - inset * 1.1); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = "#f4f1e8"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const words = label.split(" ");
    const small = w * 0.15;
    ctx.font = `700 ${small}px ${FONT}`;
    words.forEach((word, i) => ctx.fillText(word, x + w / 2, y + h * 0.22 + i * small * 1.1, w * 0.8));
    if (year) {
      ctx.font = `800 ${w * 0.3}px ${FONT}`;
      ctx.fillText(String(year), x + w / 2, y + h * 0.62, w * 0.84);
    }
    ctx.restore();
  }

  // The combined banner: a title over every year in one or two columns.
  function combined(ctx, x, y, w, h, years, main, second) {
    banner(ctx, x, y, w, h, "", main, second, {label: "", tail: true});
    ctx.save();
    ctx.fillStyle = "#f4f1e8"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `800 ${w * 0.1}px ${FONT}`;
    ctx.fillText("WORLD", x + w / 2, y + h * 0.07, w * 0.8);
    ctx.fillText("CHAMPIONS", x + w / 2, y + h * 0.07 + w * 0.11, w * 0.8);
    const columns = years.length > 9 ? 2 : 1;
    const perColumn = Math.ceil(years.length / columns);
    const top = y + h * 0.2, bottom = y + h * 0.86;
    const line = Math.min(w * 0.13, (bottom - top) / Math.max(1, perColumn));
    ctx.font = `700 ${line * 0.78}px ${FONT}`;
    years.forEach((year, i) => {
      const col = Math.floor(i / perColumn), row = i % perColumn;
      const cx = columns === 1 ? x + w / 2 : x + w * (col === 0 ? 0.31 : 0.69);
      ctx.fillText(String(year), cx, top + line * (row + 0.5), w * 0.4);
    });
    ctx.restore();
  }

  // Light the banners layer like the room, then put it into the picture through the photo's own softness.
  function settle(ctx, layer, w, h, {blur, light}) {
    const lc = layer.getContext("2d");
    lc.save();
    lc.globalCompositeOperation = "source-atop";
    const shade = lc.createLinearGradient(0, 0, 0, h * 0.5);
    shade.addColorStop(0, `rgba(0,0,0,${0.72 - light * 0.3})`); shade.addColorStop(1, `rgba(0,0,0,${0.5 - light * 0.3})`);
    lc.fillStyle = shade; lc.fillRect(0, 0, w, h);
    lc.restore();
    ctx.save();
    ctx.filter = `saturate(.72) brightness(.86) blur(${blur}px)`;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  async function compose(imageUrl, {style = "rafters", years = [], main = "#335", second = "#ccc", clear = [0.38, 0.63]} = {}) {
    const img = await load(imageUrl);
    const w = img.naturalWidth, h = img.naturalHeight;
    const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    if (!years.length) return canvas.toDataURL("image/jpeg", 0.9);
    const layer = document.createElement("canvas"); layer.width = w; layer.height = h;
    const lc = layer.getContext("2d");
    if (style === "rafters") {
      // Hung from the roof either side of the scoreboard (``clear``: its left and right, as shares of the width), in
      // two depths: the front row lower and larger, the back row higher, smaller and darker, peeking between. Oldest
      // titles at the back left; each banner swings a little and hangs on two thin wires.
      // Banners hang together, as in a real roof: the front row starts beside the scoreboard and runs outwards; when
      // that side is full it carries on the other side. The back row sits between the front banners.
      const n = years.length;
      const frontCount = Math.ceil(n / 2), backCount = n - frontCount;
      const size = w * (n > 12 ? 0.05 : 0.06);
      const step = size * 1.32;
      const sides = [{from: clear[0] * w - w * 0.012 - step / 2, dir: -1, room: clear[0] * w - w * 0.02},
                     {from: clear[1] * w + w * 0.012 + step / 2, dir: 1, room: w * 0.98 - clear[1] * w}];
      const fit = sides.map((side) => Math.max(0, Math.floor(side.room / step)));
      const frontSpots = [];
      sides.forEach((side, k) => { for (let i = 0; i < fit[k] && frontSpots.length < frontCount; i += 1) frontSpots.push({x: side.from + side.dir * i * step, side: k, i}); });
      const backSpots = frontSpots.slice(0, backCount).map((spot) => ({x: spot.x + sides[spot.side].dir * step / 2, side: spot.side}));
      // Oldest at the outer ends: order the spots from the outside in.
      const outsideIn = (list) => [...list].sort((p, q) => Math.abs(q.x - w / 2) - Math.abs(p.x - w / 2));
      const spots = [...outsideIn(backSpots).map((spot) => ({...spot, depth: 1})), ...outsideIn(frontSpots).map((spot) => ({...spot, depth: 0}))];
      const order = [...years];
      const back = order.filter((_, i) => i % 2 === 0).slice(0, backCount), front = order.filter((year) => !back.includes(year));
      const seeded = (text) => { let v = 0; for (const c of String(text)) v = (v * 31 + c.charCodeAt(0)) % 9973; return v / 9973; };
      const hang = (items, depth) => {
        const at = spots.filter((spot) => spot.depth === depth);
        items.forEach((year, i) => {
          const spot = at[i]; if (!spot) return;
          const scale = depth ? 0.74 : 1, bw = size * scale, bh = bw * 1.7;
          const top = depth ? h * 0.075 : h * 0.115;   // below the strip the drifting picture crops off
          const swing = (seeded(year) - 0.5) * 0.05;
          lc.save();
          lc.translate(spot.x, top);
          lc.rotate(swing);
          lc.strokeStyle = "rgba(40,40,40,.8)"; lc.lineWidth = 1;
          lc.beginPath(); lc.moveTo(-bw * 0.35, -top); lc.lineTo(-bw * 0.35, 0); lc.moveTo(bw * 0.35, -top); lc.lineTo(bw * 0.35, 0); lc.stroke();
          banner(lc, -bw / 2, 0, bw, bh, year, main, second);
          if (depth) { lc.fillStyle = "rgba(0,0,0,.35)"; lc.fillRect(-bw / 2, 0, bw, bh); }
          lc.restore();
        });
      };
      hang(back, 1);
      hang(front, 0);
      settle(ctx, layer, w, h, {blur: 3.6, light: 0.2});
    } else if (style === "close") {
      // The newest four, near the camera in the top-left corner: the nearest is the biggest and lowest, the others
      // smaller and higher as they recede towards the scoreboard, overlapping a little. Each is painted on its own
      // layer so the nearest is the most out of focus.
      const recent = years.slice(-4).reverse();
      const sizes = [0.135, 0.1, 0.078, 0.062];
      let x = w * -0.02;
      const placed = recent.map((year, i) => {
        const bw = w * sizes[i], bh = bw * 2.05;
        const spot = {year, bw, bh, x, y: -bh * (0.12 - i * 0.08) + h * 0.03};
        x += bw * 0.86;
        return spot;
      });
      [...placed].reverse().forEach((spot, k) => {
        const i = placed.length - 1 - k;
        const one = document.createElement("canvas"); one.width = w; one.height = h;
        const oc = one.getContext("2d");
        oc.save(); oc.translate(spot.x + spot.bw / 2, spot.y); oc.rotate((i % 2 ? 1 : -1) * 0.025);
        banner(oc, -spot.bw / 2, 0, spot.bw, spot.bh, spot.year, main, second);
        oc.restore();
        settle(ctx, one, w, h, {blur: [13, 8, 5, 3.5][i], light: 0.32 - i * 0.06});
      });
      return canvas.toDataURL("image/jpeg", 0.9);
    } else {
      const bw = w * 0.12, bh = Math.min(h * 0.5, bw * (years.length > 9 ? 2.6 : years.length > 3 ? 2.1 : 1.7));
      combined(lc, clear[0] * w - bw - w * 0.03, h * 0.06, bw, bh, years, main, second);
      lc.strokeStyle = "rgba(40,40,40,.8)"; lc.lineWidth = 1;
      const left = clear[0] * w - bw - w * 0.03;
      lc.beginPath(); lc.moveTo(left + bw * 0.15, 0); lc.lineTo(left + bw * 0.15, h * 0.06); lc.moveTo(left + bw * 0.85, 0); lc.lineTo(left + bw * 0.85, h * 0.06); lc.stroke();
      settle(ctx, layer, w, h, {blur: 2.6, light: 0.25});
    }
    return canvas.toDataURL("image/jpeg", 0.9);
  }

  // Mock-ups only: paint the game's backdrop with a composed picture.
  async function preview(team, options) {
    const url = await compose(`/assets/arenas/${team}.jpg`, options);
    for (const img of document.querySelectorAll("#arenaBackdrop img")) img.src = url;
    document.documentElement.style.setProperty("--arena-image", `url("${url}")`);
    return url.length;
  }

  window.ArenaBanners = Object.freeze({compose, preview, banner});
})();
