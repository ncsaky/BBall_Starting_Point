/* team-rating.js: the ONE display mapping for a team's headline ratings (overall, offense, defense, depth).
   The engine's team rating (team_identity_report, save.py) sits between about 45 and 75, and a whole league lands inside
   roughly 50-65, which reads as "everyone is average" (user, 2026-12-01). Players are read on a 25-99 scale, so teams are
   too: a straight, order-preserving stretch of the engine's 45-75 onto 25-99. A better engine rating is always a higher
   shown rating and the ranks never change; only the spacing is wider (every raw point is about 2.5 shown points).
   Nothing is clipped inside 25-99; a team beyond the ends shows its stretched value down to 1 or up to 99.
   Every screen that prints a team's overall, offense, defense or depth calls TeamRating.format() or .display(); no screen
   draws its own version (AGENTS.md rule 4). */
(() => {
  const RAW_LOW = 45, RAW_HIGH = 75, SHOWN_LOW = 25, SHOWN_HIGH = 99;
  const HEADLINE = new Set(["overall", "offense", "defense", "depth"]);

  function display(raw) {
    const value = Number(raw);
    if (raw === null || raw === undefined || raw === "" || !Number.isFinite(value)) return NaN;
    const shown = SHOWN_LOW + ((value - RAW_LOW) * (SHOWN_HIGH - SHOWN_LOW)) / (RAW_HIGH - RAW_LOW);
    return Math.max(1, Math.min(SHOWN_HIGH, shown));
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
