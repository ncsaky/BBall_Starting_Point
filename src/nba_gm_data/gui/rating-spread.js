/* rating-spread.js: the league's overall, offense and defense side by side, one dot a player (user, 2026-12-04).
   Each column is a line from low to high; players with the same rating (to the half point) sit side by side, so the
   column takes the league's shape. Shaded bands name what an overall means. Before the second step two well-paid players in
   each band are named on every column; reveal(true) swaps them for your starters without moving a dot. Drawn by season-slideshow.js on the Welcome. */
(() => {
  const COLUMNS = [["overall", "Overall"], ["offense", "Offense"], ["defense", "Defense"]];
  // A guide for reading the numbers, set on the opening league's overall: about 4, 12, 30, 150, 300 players and the rest.
  const TIERS = [["Superstar", 90], ["All-NBA", 85], ["All-Star", 82], ["Starter", 77], ["Rotation", 73], ["Deep bench", -Infinity]];
  const SPINE_INSET = 12; // the line starts under the season typed beneath a column's title
  const STEP = 0.5, EXAMPLE_GAP = 27, GUTTER = 118, TOP = 30, BOTTOM = 8, LABEL_GAP = 30, FACE = 13;

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const rated = (value) => value !== null && value !== undefined && Number.isFinite(Number(value));
  const tierOf = (value) => TIERS.find(([, floor]) => value >= floor)[0];

  // Labels beside a column, as near their dot as they can be without covering each other.
  function stack(dots, gap, height) {
    const labels = [...dots].sort((a, b) => a.y - b.y).map((dot) => ({dot, y: dot.y}));
    labels.forEach((label, i) => { label.y = Math.max(label.y, i ? labels[i - 1].y + gap : TOP + FACE); });
    for (let i = labels.length - 1; i >= 0; i -= 1) {
      labels[i].y = Math.min(labels[i].y, i === labels.length - 1 ? height - FACE - 1 : labels[i + 1].y - gap);
    }
    return labels;
  }

  // One face per band shows what the band means, your starters aside: at the very top the highest-rated player, and
  // in every other band the best-paid one, whom a new GM is most likely to know.
  function examplesOf(dots, mine) {
    const others = dots.filter((d) => !mine.includes(d.player.id));
    const paid = (d) => Number(d.player.salary) || 0;
    const top = [...others].sort((a, b) => b.value - a.value || paid(b) - paid(a))[0];
    return TIERS.flatMap(([name]) => {
      if (top && tierOf(top.value) === name) return [top];
      return others.filter((d) => tierOf(d.value) === name).sort((a, b) => paid(b) - paid(a) || b.value - a.value).slice(0, 1);
    });
  }

  // Where every dot, band and label goes for a chart of this size. Pure, so it can be tested.
  function layout(slide, width, height) {
    const players = slide.players || [];
    // `span` stretches the scale to values drawn later (a range that reaches past every rating on the chart).
    const values = [...(slide.span || []), ...COLUMNS.flatMap(([key]) => players.map((p) => p[key]).filter(rated).map(Number))];
    const low = Math.floor(Math.min(...values) / 5) * 5, high = Math.ceil(Math.max(...values) / 5) * 5;
    const y = (value) => TOP + (high - value) / Math.max(STEP, high - low) * (height - TOP - BOTTOM);
    const columns = COLUMNS.map(([key, title]) => {
      const bins = new Map();
      for (const p of players) {
        if (!rated(p[key])) continue;
        const bin = Math.round(Number(p[key]) / STEP) * STEP;
        if (!bins.has(bin)) bins.set(bin, []);
        bins.get(bin).push(p);
      }
      return {key, title, bins};
    });
    const colWidth = (width - GUTTER) / columns.length;
    const widest = Math.max(1, ...columns.flatMap((c) => [...c.bins.values()].map((list) => list.length)));
    const binHeight = (y(low) - y(high)) / Math.max(1, (high - low) / STEP);
    const size = Math.max(2, Math.min(binHeight, colWidth * 0.56 / widest));
    const mine = slide.mine || [];
    columns.forEach((column, index) => {
      column.left = GUTTER + colWidth * index;
      column.x = column.left + colWidth * 0.33;
      column.dots = [];
      for (const [bin, list] of column.bins) {
        list.forEach((p, i) => column.dots.push({player: p, value: Number(p[column.key]), x: column.x + (i - (list.length - 1) / 2) * size, y: y(bin)}));
      }
      column.labelX = column.left + colWidth * 0.65;
      column.labelWidth = colWidth * 0.35 - 4;
      column.labels = stack(column.dots.filter((d) => mine.includes(d.player.id)), LABEL_GAP, height);
      column.examples = stack(examplesOf(column.dots, mine), EXAMPLE_GAP, height);
    });
    const bands = bandsFor(low, high, y);
    // One line for every column, in every step: it never grows or shrinks with the ratings on it.
    const spine = [y(high) + SPINE_INSET, y(low)];
    return {low, high, y, columns, bands, size, spine};
  }

  function bandsFor(low, high, y) {
    return TIERS.map(([name, floor], i) => ({name, floor, top: y(Math.min(high, i ? TIERS[i - 1][1] : high)), bottom: y(Math.max(low, floor))}))
      .filter((band) => band.bottom > band.top);
  }

  // The tier bands, their cutoffs and the ends of the scale, behind both views of the chart.
  function bandMarkup(plan, width) {
    const bands = bandsFor(plan.low, plan.high, plan.y).map((band, i) => `<rect class="rs-band${i % 2 ? "" : " is-alt"}" x="0" y="${band.top}" width="${width}" height="${band.bottom - band.top}"/>
      <text class="rs-tier" x="10" y="${(band.top + band.bottom) / 2}" dominant-baseline="central">${band.name}</text>
      ${Number.isFinite(band.floor) && band.floor > plan.low ? `<line class="rs-edge" x1="0" x2="${width}" y1="${band.bottom}" y2="${band.bottom}"/><text class="rs-axis" x="${GUTTER - 8}" y="${band.bottom}" text-anchor="end" dominant-baseline="central">${band.floor}</text>` : ""}`).join("");
    const ends = [plan.high, plan.low].map((v, i) => `<text class="rs-axis" x="${GUTTER - 8}" y="${plan.y(v) + (i ? -4 : 4)}" text-anchor="end" dominant-baseline="central">${v}</text>`).join("");
    return bands + ends;
  }

  function svg(slide, width, height, color) {
    const plan = layout(slide, width, height);
    const mine = slide.mine || [];
    const r = (plan.size * 0.42).toFixed(2);
    const columns = plan.columns.map((column) => {
      return `<g class="rs-col" data-col="${column.key}" style="--drop:${height}px"><text class="rs-title" x="${column.x}" y="16" text-anchor="middle">${column.title}</text>
        <line class="rs-spine" x1="${column.x}" x2="${column.x}" y1="${plan.spine[0]}" y2="${plan.spine[1]}"/>
        ${column.dots.map((d) => `<circle class="rs-dot" data-id="${esc(d.player.id)}" cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${r}" fill="${color(d.value)}"><title>${esc(d.player.name)} · ${d.value.toFixed(1)}${column.key === "overall" ? ` · ${tierOf(d.value)}` : ""}</title></circle>`).join("")}</g>`;
    }).join("");
    // One named player: a ring on his dot, a line out to his face and name.
    const callout = (column, label, id, kind, order) => {
      const {dot} = label;
      const cx = column.labelX + FACE, elbow = column.labelX - 12;
      return `<g class="${kind}" style="--i:${order}">
        <path class="rs-leader" pathLength="1" d="M${dot.x.toFixed(1)} ${dot.y.toFixed(1)} L${elbow} ${label.y} L${column.labelX} ${label.y}"/>
        <circle class="rs-ring" cx="${dot.x.toFixed(1)}" cy="${dot.y.toFixed(1)}" r="${Math.max(4.5, plan.size * 0.8)}" fill="${color(dot.value)}"/>
        <g class="rs-label">
          <clipPath id="${id}"><circle cx="${cx}" cy="${label.y}" r="${FACE}"/></clipPath>
          <circle class="rs-face-back" cx="${cx}" cy="${label.y}" r="${FACE}"/>
          ${dot.player.headshot_url ? `<image href="${esc(dot.player.headshot_url)}" x="${cx - FACE * 1.3}" y="${label.y - FACE}" width="${FACE * 2.6}" height="${FACE * 2}" preserveAspectRatio="xMidYMax slice" clip-path="url(#${id})" referrerpolicy="no-referrer"/>` : ""}
          <text class="rs-name" x="${column.labelX + FACE * 2 + 6}" y="${label.y}" dominant-baseline="central" data-full="${esc(dot.player.name)}" data-room="${column.labelWidth - FACE * 2 - 6}">${esc(dot.player.name)}</text>
        </g></g>`;
    };
    // Drawn over every column. Your starters arrive one player at a time across the three, in the order of the five.
    const calls = (draw) => plan.columns.map((column, c) => `<g class="rs-calls">${draw(column, c)}</g>`).join("");
    const examples = calls((column, c) => column.examples.map((label, i) => callout(column, label, `rs-example-${c}-${i}`, "rs-example", i)).join(""));
    const faces = calls((column, c) => column.labels.map((label) => {
      const i = mine.indexOf(label.dot.player.id);
      return callout(column, label, `rs-face-${c}-${i}`, "rs-mine", i);
    }).join(""));
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Every rostered player's overall, offense and defense rating">${bandMarkup(plan, width)}${columns}${examples}${faces}</svg>`;
  }

  // A name too long for its room loses the first name: "Kasparas Jakučionis" -> "K. Jakučionis" -> "Jakučionis".
  function fitNames(root) {
    for (const text of root.querySelectorAll(".rs-name")) {
      if (typeof text.getComputedTextLength !== "function" || text.getComputedTextLength() <= Number(text.dataset.room)) continue;
      const [first, ...rest] = String(text.dataset.full || "").split(" ");
      if (!rest.length) continue;
      text.textContent = `${first[0]}. ${rest.join(" ")}`;
      if (text.getComputedTextLength() > Number(text.dataset.room)) text.textContent = rest.join(" ");
    }
  }

  function mount(el, slide, {color, revealed = false} = {}) {
    let shown = revealed, drawn = "", outlook = null, added = null, stage = null, waiting = false;
    // The later seasons are added to this same chart (rating-outlook.js), so nothing already on it is redrawn.
    const extend = (width, height) => {
      added = globalThis.RatingOutlook.attach(el, slide, layout(slide, width, height), outlook, width, height, {color});
      fitNames(el);
    };
    const draw = () => {
      const width = Math.round(el.clientWidth), height = Math.round(el.clientHeight);
      if (!width || !height || drawn === `${width}x${height}`) return;
      drawn = `${width}x${height}`;
      added?.destroy();
      added = null;
      el.classList.remove("is-animated", "is-years", "is-team", "is-ranges");
      el.innerHTML = svg(slide, width, height, color);
      el.classList.toggle("is-revealed", shown);
      // Names are measured with their labels laid out (a hidden group still measures).
      fitNames(el);
      if (outlook) {
        extend(width, height);
        added.stage(stage, {animate: false});
      }
      el.classList.toggle("is-waiting", waiting);
    };
    draw();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => draw()) : null;
    observer?.observe(el);
    return {
      reveal(on) {
        shown = on;
        el.classList.toggle("is-animated", on);
        el.classList.toggle("is-revealed", on);
      },
      // One of the later steps ("years", "team", "ranges"), or back to this season's three columns when `to` is null.
      outlook(data, to, {animate = true} = {}) {
        waiting = false;
        el.classList.remove("is-waiting");
        stage = to;
        if (data) outlook = data;
        if (!outlook || !drawn) return;
        if (!added) {
          if (!to) return;
          const [width, height] = drawn.split("x").map(Number);
          extend(width, height);
        }
        added.stage(to, {animate});
      },
      // The projection is still being worked out.
      waiting() {
        waiting = true;
        el.classList.add("is-waiting");
      },
      destroy() { observer?.disconnect(); added?.destroy(); },
    };
  }

  globalThis.RatingSpread = Object.freeze({html: () => `<div class="ss-spread"></div>`, layout, svg, mount, tierOf, TIERS});
})();
