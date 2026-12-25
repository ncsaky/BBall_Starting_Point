/* Sorting the staff list on Home, and the sideways strip on a coach's card (look: card-look.css). */
(function () {
  if (!globalThis.document?.addEventListener) return;
  // The rows are moved, not redrawn, so whatever is wired to them stays wired.
  function sortStaff(button) {
    const key = button.dataset.hstaffSort, block = button.closest(".front-block"), list = block?.querySelector(".hstaff-cells");
    if (!list) return;
    const prior = state.homeStaffSort || {key: "role", direction: "asc"};
    const direction = prior.key === key ? (prior.direction === "asc" ? "desc" : "asc") : (key === "grade" || key === "contract" ? "desc" : "asc");
    state.homeStaffSort = {key, direction};
    const sign = direction === "desc" ? -1 : 1;
    const of = (item) => item.firstElementChild?.dataset || {};
    [...list.children].sort((a, b) => sign * (key === "name" ? String(of(a).name).localeCompare(String(of(b).name)) : Number(of(a)[key]) - Number(of(b)[key]))
      || Number(of(a).role) - Number(of(b).role)).forEach((item) => list.append(item));
    block.querySelectorAll("[data-hstaff-sort]").forEach((head) => {
      const on = head === button;
      head.setAttribute("aria-pressed", String(on));
      head.querySelector("i")?.remove();
      if (on) head.insertAdjacentHTML("beforeend", `<i class="season-prospect-sort-arrow" aria-hidden="true">${direction === "desc" ? "▼" : "▲"}</i>`);
    });
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-hstaff-sort]");
    if (button) sortStaff(button);
  });
  // An ordinary mouse wheel moves the strip sideways, unless the panel under it still has its own way to go.
  document.addEventListener("wheel", (event) => {
    const strip = event.target.closest?.(".coach-profile-card.is-strip .coach-strip");
    if (!strip || Math.abs(event.deltaX) > Math.abs(event.deltaY) || strip.scrollWidth <= strip.clientWidth) return;
    const before = strip.scrollLeft;
    strip.scrollLeft += event.deltaY;
    if (strip.scrollLeft !== before) event.preventDefault();
  }, {passive: false});
})();
