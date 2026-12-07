/* team-rating.js: the ONE display mapping for a team's headline ratings (overall, offense, defense, depth).
   The engine's team rating (team_identity_report, save.py) sits between about 45 and 75. Teams are read like players
   (user, 2026-12-04): the best team in the league in the mid 90s, and the rest scaled down from there. A straight,
   order-preserving line through two points of the opening 2026-27 league: its average team (57) shows 78 and its best
   (66.2) shows 95. A better engine rating is always a higher shown rating and the ranks never change. No upper cap, so
   a team better than any at the opening still reads higher than one that is not.
   Every screen that prints a team's overall, offense, defense or depth calls TeamRating.format() or .display(); no screen
   draws its own version (AGENTS.md rule 4). */
(() => {
  const RAW_LOW = 57, RAW_HIGH = 66.2, SHOWN_LOW = 78, SHOWN_HIGH = 95;
  const HEADLINE = new Set(["overall", "offense", "defense", "depth"]);

  function display(raw) {
    const value = Number(raw);
    if (raw === null || raw === undefined || raw === "" || !Number.isFinite(value)) return NaN;
    const shown = SHOWN_LOW + ((value - RAW_LOW) * (SHOWN_HIGH - SHOWN_LOW)) / (RAW_HIGH - RAW_LOW);
    return Math.max(1, shown);
  }

  // The text for a table cell or tile: "—" when there is no rating.
  function format(raw, digits = 0) {
    const shown = display(raw);
    return Number.isFinite(shown) ? shown.toFixed(digits) : "—";
  }

  // A change between two raw ratings, in shown points.
  function span(rawChange) {
    return (Number(rawChange) || 0) * (SHOWN_HIGH - SHOWN_LOW) / (RAW_HIGH - RAW_LOW);
  }

  globalThis.TeamRating = Object.freeze({display, format, span, isHeadline: (key) => HEADLINE.has(key), RAW_LOW, RAW_HIGH, SHOWN_LOW, SHOWN_HIGH});
})();
