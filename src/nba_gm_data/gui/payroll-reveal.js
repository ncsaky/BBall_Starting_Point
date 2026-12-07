/* The Team profile payroll chart (season-slideshow.js): the bars fill from the bottom, one contract after another,
   then a face and name pop up on each of the biggest contracts and a line follows it from year to year. The names
   sit on top of the first season's bar, so the chart keeps its place. */
(() => {
  const FILL_START = 300, FILL_MS = 1300, NEXT_MS = 220, YEAR_MS = 180;
  const COUNT = 5, FACE = 11, LABEL_GAP = 25, TAG = 24, TAG_PAD = 8;
  const esc = (text) => String(text ?? "").replace(/[&<>"]/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));

  // When each block starts and how long it takes, at one speed for every bar: the tallest takes FILL_MS.
  function fillTimes(stacks) {
    const tallest = Math.max(1, ...stacks.map((heights) => heights.reduce((sum, h) => sum + h, 0)));
    return stacks.map((heights) => {
      let below = 0;
      return heights.map((h) => {
        const time = {delay: Math.round(FILL_START + FILL_MS * below / tallest), duration: Math.max(1, Math.round(FILL_MS * h / tallest))};
        below += h;
        return time;
      });
    });
  }

  // The biggest contracts of the first season; "Other payroll" is not a person.
  const biggest = (blocks, count = COUNT) => blocks.filter((b) => b.id !== "other" && b.id !== "waived")
    .sort((a, b) => b.height - a.height).slice(0, count);

  // Labels keep their block's height where they can and never overlap; kept in top-to-bottom order.
  function spread(blocks, gap, top, bottom) {
    const labels = [...blocks].sort((a, b) => a.y - b.y).map((block) => ({block, y: block.y}));
    labels.forEach((label, i) => { label.y = Math.max(label.y, i ? labels[i - 1].y + gap : top); });
    for (let i = labels.length - 1; i >= 0; i -= 1) {
      labels[i].y = Math.min(labels[i].y, i === labels.length - 1 ? bottom : labels[i + 1].y - gap);
    }
    return labels;
  }

  // Who a block belongs to: a player on the roster, or waived money that still carries his name.
  function whoIs(id, horizon) {
    if (!id.startsWith("waived:")) {
      return {id, name: (horizon.rows || []).find((r) => String(r.id || r.player_id) === id)?.name || ""};
    }
    const pid = id.slice("waived:".length);
    const item = Object.values(horizon.cap_by_year || {}).flatMap((cap) => cap?.waived_items || [])
      .find((i) => String(i.player_id || i.name) === pid);
    return {id: pid, name: item?.name || ""};
  }

  // Layout position inside `root`, ignoring the transforms the animations apply.
  function boxIn(node, root) {
    let x = 0, y = 0;
    for (let at = node; at && at !== root; at = at.offsetParent) {
      x += at.offsetLeft; y += at.offsetTop;
      if (at.offsetParent && at.offsetParent !== root) { x += at.offsetParent.clientLeft; y += at.offsetParent.clientTop; }
    }
    return {x, y, w: node.offsetWidth, h: node.offsetHeight};
  }

  function columnsIn(el) {
    return [...el.querySelectorAll(".salary-horizon-year")].map((year) => [...year.querySelectorAll(".salary-segment")].map((node) => {
      const box = boxIn(node, el);
      return {node, id: node.dataset.playerId, ...box, height: box.h, middle: box.y + box.h / 2};
    }));
  }

  // The lines and names; `marked` lists the blocks to outline (the outline is on the block itself, so it cannot sit
  // a pixel or two off it).
  function svg(columns, horizon, width, height) {
    const marked = [];
    const first = columns[0] || [];
    const picked = biggest(first);
    const labels = spread(picked.map((b) => ({...b, y: b.middle})), LABEL_GAP, TAG / 2, height - TAG / 2);
    const start = FILL_START + FILL_MS;
    // Largest first: it pops out first.
    const order = picked.map((b) => b.id);
    const at = (ms) => `style="animation-delay:${ms}ms"`;
    const parts = labels.map((label, i) => {
      const block = label.block;
      const who = whoIs(block.id, horizon);
      if (!who.name) return null;
      const delay = start + order.indexOf(block.id) * NEXT_MS;
      const run = [{...block, y: block.middle - block.h / 2}];
      for (const column of columns.slice(1)) {
        const next = column.find((b) => b.id === block.id);
        if (!next) break;
        run.push(next);
      }
      const links = run.slice(1).map((b, year) => {
        const prev = run[year];
        return `<path class="pr-link" pathLength="1" ${at(delay + 350 + year * YEAR_MS)} d="M${prev.x + prev.w} ${prev.middle} L${b.x} ${b.middle}"/>`;
      }).join("");
      run.forEach((b, year) => marked.push({node: b.node, delay: delay + (year ? 350 + year * YEAR_MS : 0)}));
      const clip = `pr-face-${i}`;
      // A tag centred on his block; fitName() then sizes it to the name.
      const middle = block.x + block.w / 2;
      const tag = `<g class="pr-label" ${at(delay + 200)} data-middle="${middle}" data-edge="${block.x + block.w + 4}">
          <rect class="pr-tag" x="${block.x}" y="${label.y - TAG / 2}" width="${block.w}" height="${TAG}" rx="${TAG / 2}"/>
          <g class="pr-tag-body">
            <clipPath id="${clip}"><circle cx="${block.x + FACE + 1}" cy="${label.y}" r="${FACE}"/></clipPath>
            <circle class="pr-face-back" cx="${block.x + FACE + 1}" cy="${label.y}" r="${FACE}"/>
            <image data-player="${esc(who.id)}" x="${block.x + 1 - FACE * 0.3}" y="${label.y - FACE}" width="${FACE * 2.6}" height="${FACE * 2}" preserveAspectRatio="xMidYMax slice" clip-path="url(#${clip})" referrerpolicy="no-referrer"/>
            <text class="pr-name" x="${block.x + FACE * 2 + 6}" y="${label.y}" dominant-baseline="central" data-full="${esc(who.name)}" data-room="104">${esc(who.name)}</text>
          </g>
        </g>`;
      return {links, tag};
    }).filter(Boolean);
    // Every line first, then the tags, so a line never crosses a name.
    return {marked, markup: `<svg class="pr-layer" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">${parts.map((p) => p.links).join("")}${parts.map((p) => p.tag).join("")}</svg>`};
  }

  // A name too long for its room: "Giannis Antetokounmpo" -> "G. Antetokounmpo" -> "Antetokounmpo".
  function fitNames(root) {
    for (const text of root.querySelectorAll(".pr-name")) {
      if (typeof text.getComputedTextLength !== "function" || text.getComputedTextLength() <= Number(text.dataset.room)) continue;
      const [first, ...rest] = String(text.dataset.full || "").split(" ");
      if (!rest.length) continue;
      text.textContent = `${first[0]}. ${rest.join(" ")}`;
      if (text.getComputedTextLength() > Number(text.dataset.room)) text.textContent = rest.join(" ");
    }
  }

  // Each tag is as wide as its face and name, centred on its block. A longer one grows to the left, into the margin,
  // so it never covers the next season.
  function centreTags(root) {
    for (const tag of root.querySelectorAll(".pr-label")) {
      const text = tag.querySelector("text");
      if (typeof text.getComputedTextLength !== "function") continue;
      const wide = FACE * 2 + 6 + text.getComputedTextLength() + TAG_PAD;
      const rect = tag.querySelector(".pr-tag");
      const left = Math.min(Number(tag.dataset.middle) + wide / 2, Number(tag.dataset.edge)) - wide;
      tag.querySelector(".pr-tag-body").setAttribute("transform", `translate(${(left - Number(rect.getAttribute("x"))).toFixed(1)} 0)`);
      rect.setAttribute("x", left.toFixed(1));
      rect.setAttribute("width", wide.toFixed(1));
    }
  }

  // `faces` resolves to {player id: photo}: the stored slide carries names only.
  function mount(el, horizon, {animate = true, faces = null} = {}) {
    let drawn = "", photos = {};
    const showFaces = () => el.querySelectorAll(".pr-label image").forEach((image) => {
      const url = photos[image.dataset.player];
      if (url) image.setAttribute("href", url);
    });
    const fill = () => {
      const stacks = columnsIn(el);
      fillTimes(stacks.map((column) => column.map((b) => b.height))).forEach((column, c) => column.forEach((time, i) => {
        const style = stacks[c][i].node.style;
        style.animationDelay = `${time.delay}ms`;
        style.animationDuration = `${time.duration}ms`;
      }));
    };
    const draw = () => {
      const width = el.clientWidth, height = el.clientHeight;
      if (!width || !height || drawn === `${width}x${height}`) return;
      // Only the first drawing moves: a resized window just redraws.
      const moving = animate && !drawn;
      drawn = `${width}x${height}`;
      el.querySelector(".pr-layer")?.remove();
      if (moving) fill();
      el.classList.toggle("is-animated", moving);
      const drawing = svg(columnsIn(el), horizon, width, height);
      el.insertAdjacentHTML("beforeend", drawing.markup);
      el.querySelectorAll(".salary-segment.pr-on").forEach((node) => node.classList.remove("pr-on"));
      drawing.marked.forEach(({node, delay}) => { node.classList.add("pr-on"); node.style.setProperty("--pr-delay", `${delay}ms`); });
      fitNames(el);
      centreTags(el);
      showFaces();
    };
    draw();
    faces?.then((found) => { photos = found || {}; showFaces(); });
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(draw) : null;
    observer?.observe(el);
    return {destroy() { observer?.disconnect(); }};
  }

  globalThis.PayrollReveal = Object.freeze({mount, fillTimes, biggest, spread, whoIs});
})();
