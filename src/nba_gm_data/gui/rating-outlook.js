/* The last three steps of the Welcome's Player ratings slide, drawn onto the rating spread's own chart
   (rating-spread.js) so that its Overall column never moves or changes size:
     years  - offense and defense drop away, this season is typed under Overall, the next seasons' columns rise from
              the bottom and every player's dots are joined by lines;
     team   - everyone who is not on your team is removed, one after another;
     ranges - the range around each of your players' lines opens.
   The numbers are the game's own projection (app action league_outlook). */
(() => {
  const STEP = 0.5, RIGHT = 270, LABELS = 176, FACE = 11, LABEL_GAP = 26, TOP = 30;
  const CONE_MS = 1100, CONE_NEXT = 60, REMOVE_MS = 2600, RESTORE_MS = 500, TYPE_MS = 70;
  const COLORS = ["#6fb3ff", "#ff8a80", "#7ee0a0", "#ffd166", "#c79bff", "#5fd6d0", "#ffab70", "#f48fb1", "#b5d96a",
                  "#9fa8ff", "#e6c79c", "#80cbc4", "#ff9ecd", "#d4e157", "#b0bec5"];
  const STAGES = ["years", "team", "ranges"];
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));

  // Labels keep their height where they can and never overlap.
  function spread(items, gap, top, bottom) {
    const labels = [...items].sort((a, b) => a.y - b.y).map((item) => ({item, y: item.y}));
    labels.forEach((label, i) => { label.y = Math.max(label.y, i ? labels[i - 1].y + gap : top); });
    for (let i = labels.length - 1; i >= 0; i -= 1) {
      labels[i].y = Math.min(labels[i].y, i === labels.length - 1 ? bottom : labels[i + 1].y - gap);
    }
    return labels;
  }

  // Where every player sits in every season, on the spread's own scale: this season's dots are the Overall column's,
  // untouched, and the later columns use the same dot size. Pure, so it can be tested.
  function layout(base, slide, data, width, height) {
    const known = new Map((slide.players || []).map((p) => [p.id, p]));
    const now = new Map(base.columns[0].dots.map((d) => [d.player.id, d]));
    const ids = Object.keys(data.paths || {}).filter((id) => now.has(id) && (data.paths[id] || []).length === data.seasons.length);
    const first = base.columns[0].x;
    const pitch = (width - RIGHT - first) / Math.max(1, data.seasons.length - 1);
    const columnX = data.seasons.map((_, i) => first + pitch * i);
    const points = new Map(ids.map((id) => [id, [{x: now.get(id).x, y: now.get(id).y, value: now.get(id).value}]]));
    for (let year = 1; year < data.seasons.length; year += 1) {
      const bins = new Map();
      for (const id of ids) {
        const key = Math.round(data.paths[id][year] / STEP) * STEP;
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(id);
      }
      const widest = Math.max(1, ...[...bins.values()].map((list) => list.length));
      const size = Math.min(base.size, (pitch * 0.72) / widest);
      for (const [key, list] of bins) {
        list.forEach((id, i) => { points.get(id)[year] = {x: columnX[year] + (i - (list.length - 1) / 2) * size, y: base.y(key), value: data.paths[id][year]}; });
      }
    }
    // Your players, best first now: their colour, their range and their name at the end of the line.
    const mine = Object.keys(data.team || {}).filter((id) => points.has(id)).sort((a, b) => data.paths[b][0] - data.paths[a][0])
      .map((id, i) => {
        const dots = points.get(id);
        const rows = data.team[id];
        const edge = (key) => dots.map((d, year) => ({x: d.x, y: year ? base.y(rows[year]?.[key] ?? d.value) : d.y}));
        return {id, color: COLORS[i % COLORS.length], player: known.get(id) || {id, name: id}, dots, high: edge("high"), low: edge("low")};
      });
    const labels = spread(mine.map((m) => ({...m, y: m.dots[m.dots.length - 1].y})), LABEL_GAP, TOP + FACE, height - FACE - 1);
    // Everyone else leaves one at a time, from the bottom of the league up (`leaves` is in that order).
    const team = new Set(mine.map((m) => m.id));
    const others = [...now.keys()].filter((id) => !team.has(id)).sort((a, b) => now.get(a).value - now.get(b).value);
    const leaves = new Map(others.map((id, i) => [id, i]));
    return {columnX, points, mine, labels, leaves, spine: base.spine, size: base.size, labelX: width - LABELS};
  }

  const line = (points) => points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  // The range as a shape; `share` 0 is the line itself and 1 the full range.
  function cone(m, share) {
    const toward = (edge) => edge.map((p, year) => ({x: p.x, y: m.dots[year].y + (p.y - m.dots[year].y) * share}));
    return `${line(toward(m.high))} ${line(toward(m.low).reverse()).replace(/^M/, "L")} Z`;
  }

  // What is added to the spread's chart. `plan` comes from layout().
  function markup(plan, data, width, height, {color}) {
    const first = data.seasons[0];
    const typed = `<text class="ro-year ro-typed" x="${plan.columnX[0]}" y="34" text-anchor="middle">${[...String(first)].map((c, i) => `<tspan style="--d:${i * TYPE_MS}ms">${esc(c)}</tspan>`).join("")}</text>`;
    const gone = (id) => (plan.leaves.has(id) ? ` data-leaves="${plan.leaves.get(id)}"` : "");
    const lines = [...plan.points].map(([id, dots]) => `<g class="ro-path${plan.leaves.has(id) ? " ro-drop" : " ro-swap"}"${gone(id)}>${dots.slice(1).map((b, i) =>
      `<path d="M${dots[i].x.toFixed(1)} ${dots[i].y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}" stroke="${color(b.value)}"/>`).join("")}</g>`).join("");
    const r = (plan.size * 0.42).toFixed(2);
    const columns = data.seasons.slice(1).map((label, i) => {
      const year = i + 1, x = plan.columnX[year];
      const dots = [...plan.points].map(([id, points]) => [id, points[year]]);
      return `<g class="ro-column" style="--i:${i};--drop:${height}px">
        <text class="rs-title" x="${x}" y="16" text-anchor="middle">Overall</text>
        <text class="ro-year" x="${x}" y="34" text-anchor="middle">${esc(label)}</text>
        <line class="rs-spine" x1="${x}" x2="${x}" y1="${plan.spine[0]}" y2="${plan.spine[1]}"/>
        ${dots.map(([id, d]) => `<circle class="${plan.leaves.has(id) ? "ro-drop" : "ro-swap"}"${gone(id)} cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${r}" fill="${color(d.value)}"/>`).join("")}
      </g>`;
    }).join("");
    const cones = plan.mine.map((m) => `<path class="ro-cone" data-ro="${esc(m.id)}" d="${cone(m, 0)}" fill="${m.color}"/>`).join("");
    const players = plan.mine.map((m) => `<g class="ro-player" data-ro="${esc(m.id)}">
        <path class="ro-line" d="${line(m.dots)}" stroke="${m.color}"/>
        ${m.dots.map((d) => `<circle class="ro-dot" cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="3.5" fill="${m.color}"><title>${esc(m.player.name)} · ${d.value.toFixed(1)}</title></circle>`).join("")}
        ${m.dots.map((d) => `<text class="ro-value" x="${d.x.toFixed(1)}" y="${(d.y - 10).toFixed(1)}" text-anchor="middle">${d.value.toFixed(1)}</text>`).join("")}
      </g>`).join("");
    const labels = plan.labels.map(({item: m, y}, i) => {
      const end = m.dots[m.dots.length - 1];
      const cx = plan.labelX + FACE;
      return `<g class="ro-label" data-ro="${esc(m.id)}" tabindex="0">
        <rect class="ro-hit" x="${plan.labelX - 4}" y="${y - LABEL_GAP / 2}" width="${width - plan.labelX + 4}" height="${LABEL_GAP}"/>
        <path d="M${end.x.toFixed(1)} ${end.y.toFixed(1)} L${plan.labelX - 14} ${y} L${plan.labelX - 2} ${y}" stroke="${m.color}" fill="none"/>
        <clipPath id="ro-face-${i}"><circle cx="${cx}" cy="${y}" r="${FACE}"/></clipPath>
        <circle class="rs-face-back" cx="${cx}" cy="${y}" r="${FACE}" style="stroke:${m.color}"/>
        ${m.player.headshot_url ? `<image href="${esc(m.player.headshot_url)}" x="${cx - FACE * 1.3}" y="${y - FACE}" width="${FACE * 2.6}" height="${FACE * 2}" preserveAspectRatio="xMidYMax slice" clip-path="url(#ro-face-${i})" referrerpolicy="no-referrer"/>` : ""}
        <text class="rs-name" x="${cx + FACE + 6}" y="${y}" dominant-baseline="central" data-full="${esc(m.player.name)}" data-room="${width - cx - FACE - 44}">${esc(m.player.name)}</text>
        <text class="ro-end" x="${width - 4}" y="${y}" dominant-baseline="central" text-anchor="end" style="fill:${m.color}">${end.value.toFixed(1)}</text>
      </g>`;
    }).join("");
    return `<g class="ro-layer">${typed}<g class="ro-lines">${lines}</g>${columns}<g class="ro-team">${cones}${players}${labels}</g></g>`;
  }

  // Adds the later seasons to the spread drawn in `el`; stage() moves between the steps (null: back to the spread).
  function attach(el, slide, base, data, width, height, {color}) {
    const plan = layout(base, slide, data, width, height);
    const svg = el.querySelector("svg");
    svg.insertAdjacentHTML("beforeend", markup(plan, data, width, height, {color}));
    // This season's dots belong to the spread: mark when each of them leaves.
    svg.querySelectorAll('.rs-col[data-col="overall"] .rs-dot').forEach((dot) => {
      const order = plan.leaves.get(dot.dataset.id);
      dot.classList.add(order === undefined ? "ro-swap" : "ro-drop");
      if (order !== undefined) dot.dataset.leaves = order;
    });
    // Removed a few players a frame, by their own style: changing thousands of marks at once, or any class (the app's
    // style rules make that costly), stalls the browser.
    const leaving = Array.from({length: plan.leaves.size}, () => []);
    svg.querySelectorAll("[data-leaves]").forEach((node) => leaving[Number(node.dataset.leaves)].push(node));
    let removed = 0, sweeping = 0;
    const removeTo = (count) => {
      for (; removed < count; removed += 1) leaving[removed].forEach((node) => { node.style.opacity = "0"; });
      for (; removed > count; removed -= 1) leaving[removed - 1].forEach((node) => { node.style.opacity = ""; });
    };
    const sweep = (target, animate) => {
      cancelAnimationFrame?.(sweeping);
      if (!animate || typeof requestAnimationFrame !== "function") return removeTo(target);
      const from = removed, ms = target > from ? REMOVE_MS : RESTORE_MS;
      let began = 0;
      const tick = (now) => {
        began ||= now;
        const t = Math.min(1, (now - began) / ms);
        removeTo(Math.round(from + (target - from) * t));
        if (t < 1) sweeping = requestAnimationFrame(tick);
      };
      sweeping = requestAnimationFrame(tick);
    };
    // Pointing at a name or a line picks that player out.
    const pick = (id) => el.querySelectorAll("[data-ro]").forEach((node) => {
      node.classList.toggle("is-picked", node.dataset.ro === id);
      node.classList.toggle("is-faded", Boolean(id) && node.dataset.ro !== id);
    });
    el.querySelectorAll(".ro-label, .ro-player").forEach((node) => {
      node.addEventListener("pointerenter", () => pick(node.dataset.ro));
      node.addEventListener("pointerleave", () => pick(""));
      node.addEventListener("focus", () => pick(node.dataset.ro));
      node.addEventListener("blur", () => pick(""));
    });

    // The ranges are drawn frame by frame: not every browser can animate a path's shape from CSS.
    const shapes = new Map([...el.querySelectorAll(".ro-cone")].map((node) => [node.dataset.ro, node]));
    const shares = plan.mine.map(() => 0);
    let frame = 0;
    const openCones = (target, animate) => {
      cancelAnimationFrame?.(frame);
      const set = (i, share) => { shares[i] = share; shapes.get(plan.mine[i].id)?.setAttribute("d", cone(plan.mine[i], share)); };
      if (!animate || typeof requestAnimationFrame !== "function") return plan.mine.forEach((_, i) => set(i, target));
      const from = [...shares];
      let began = 0;
      const tick = (now) => {
        began ||= now;
        let moving = false;
        plan.mine.forEach((_, i) => {
          const t = Math.min(1, Math.max(0, (now - began - (target ? i * CONE_NEXT : 0)) / (target ? CONE_MS : 350)));
          if (t < 1) moving = true;
          set(i, from[i] + (target - from[i]) * (1 - (1 - t) ** 3));
        });
        if (moving) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };

    let pending = 0;
    function stage(name, {animate = true} = {}) {
      cancelAnimationFrame?.(pending);
      const reached = STAGES.indexOf(name);
      const apply = () => {
        el.classList.toggle("no-motion", !animate);
        STAGES.forEach((key, i) => el.classList.toggle(`is-${key}`, i <= reached));
        sweep(reached >= STAGES.indexOf("team") ? leaving.length : 0, animate);
        openCones(name === "ranges" ? 1 : 0, animate);
      };
      // Two frames: what was just added has to be on screen once before it can move from there.
      if (animate && typeof requestAnimationFrame === "function") pending = requestAnimationFrame(() => { pending = requestAnimationFrame(apply); });
      else apply();
    }
    return {plan, stage, destroy() { [frame, pending, sweeping].forEach((id) => cancelAnimationFrame?.(id)); }};
  }

  globalThis.RatingOutlook = Object.freeze({layout, cone, markup, attach, STAGES});
})();
