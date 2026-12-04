// Teammate ties: a small icon after a player's name when he has strong feelings toward a teammate on your team.
// Heart = patched things up; lightning bolt = bad blood (a tension, feud or "him or me"). The server sends only these
// (row.ties, your own team's players), and the popup names the other player and why. Different shapes and colours.
function playerTiesMarkup(ties) {
  if (!Array.isArray(ties) || !ties.length) return "";
  const kinds = ["bad", "good"].filter((kind) => ties.some((tie) => tie.kind === kind));
  return kinds.map((kind) => {
    const text = ties.filter((tie) => tie.kind === kind).map((tie) => tie.text).join(". ");
    const glyph = kind === "bad"
      ? '<path d="M13 2 5 13.5h6L10 22l9-12.5h-6z"/>'
      : '<path d="M12 20.5s-8-4.9-8-10.6A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 8 2.6c0 5.7-8 10.6-8 10.6z"/>';
    return `<span class="tie-mark is-${kind}" style="color:var(--gm-${kind})" tabindex="0" role="img" aria-label="${escapeAttr(text)}" data-tip="${escapeAttr(text)}"><svg viewBox="0 0 24 24" aria-hidden="true">${glyph}</svg></span>`;
  }).join("");
}
globalThis.playerTiesMarkup = playerTiesMarkup;
// The popup is one small box on the page itself (outside any scrolling table or moving card, so nothing clips or
// shifts it), placed above the mark on hover or keyboard focus.
let tiePopup = null;
function showTiePopup(event) {
  const mark = event.target?.closest?.(".tie-mark");
  if (!mark) return;
  if (!tiePopup) { tiePopup = document.createElement("div"); tiePopup.className = "tie-popup"; tiePopup.setAttribute("role", "tooltip"); document.body.appendChild(tiePopup); }
  tiePopup.textContent = mark.dataset.tip || "";
  tiePopup.hidden = false;
  const box = mark.getBoundingClientRect();
  const width = tiePopup.offsetWidth;
  const height = tiePopup.offsetHeight;
  tiePopup.style.left = `${Math.round(Math.min(Math.max(box.left + box.width / 2 - width / 2, 8), innerWidth - width - 8))}px`;
  tiePopup.style.top = `${Math.round(box.top - height - 6 < 8 ? box.bottom + 6 : box.top - height - 6)}px`;
}
function hideTiePopup(event) {
  if (tiePopup && event.target?.closest?.(".tie-mark")) tiePopup.hidden = true;
}
if (typeof document !== "undefined") {
  document.addEventListener("mouseover", showTiePopup);
  document.addEventListener("mouseout", hideTiePopup);
  document.addEventListener("focusin", showTiePopup);
  document.addEventListener("focusout", hideTiePopup);
}
