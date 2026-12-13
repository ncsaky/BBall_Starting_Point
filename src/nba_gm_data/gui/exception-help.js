/* exception-help.js: one plain sentence for every way a contract or trade is paid for (user, 2026-12-01: say which
   exception is being used and what it allows). Free agency, contract talks, the cap sheet and the trade room all read
   this, so the words are the same everywhere. The rules are the engine's (cap_ledger.py ROUTES, EXCEPTION_MAX_YEARS and
   ROUTE_HARD_CAP; transactions.salary_matching_issue); nothing here changes a rule. */
(function () {
  "use strict";
  const HELP = {
    bird: ["Bird rights", "Re-sign your own player over the cap. It never adds a hard cap, but you can't go past one you already have."],
    cap_room: ["Cap room", "Sign him with space under the salary cap: his whole first-year salary has to fit. Using it gives up the full mid-level and the bi-annual for the season."],
    minimum: ["Minimum contract", "The league minimum, up to two years. Allowed over the cap, and it never adds a hard cap."],
    room_mle: ["Room mid-level", "A smaller exception for a team that has used its cap room: up to three years, and it can be split between players. No hard cap."],
    non_taxpayer_mle: ["Full mid-level", "A yearly budget for signing players over the cap: up to four years, and it can be split between players. Using it hard-caps you at the first apron for the season."],
    taxpayer_mle: ["Taxpayer mid-level", "The smaller mid-level for a team over the tax line: up to two years. Using it hard-caps you at the second apron for the season."],
    bi_annual: ["Bi-annual exception", "A small yearly budget: up to two years, and not two seasons in a row. Using it hard-caps you at the first apron for the season."],
    rookie_scale: ["Rookie scale", "A draft pick's salary is set by his pick number, so there is nothing to negotiate. Option years and an extension in his last year come later."],
    rookie_option: ["Rookie-scale option", "A draft pick's contract has option years you decide on: keep him for one more season at the set salary, or let his deal end."],
    team_option: ["Team option", "The last season of his deal is yours to keep or decline by the deadline. Decline and he becomes a free agent now."],
    salary_match: ["Salary matching", "Over the tax line after a trade, a team can take back at most 125% of the guaranteed salary it sends out plus $5M (incoming salary under $7.5M is always fine). Under the tax line there is no matching."],
  };
  const get = (id) => { const row = HELP[String(id || "")]; return row ? {id: String(id), name: row[0], what: row[1]} : null; };
  const title = (id) => { const row = get(id); return row ? `${row.name}: ${row.what}` : ""; };
  // The trade room's version, with this deal's own numbers.
  function salaryMatch(flow) {
    const base = HELP.salary_match[1];
    if (!flow || flow.after == null || flow.tax == null) return base;
    const money = (v) => `$${Number(v).toFixed(1)}M`;
    if (flow.after <= flow.tax) return `Under the tax line after the deal (${money(flow.after)} of ${money(flow.tax)}), so no salary matching is needed.`;
    if (flow.credit != null && flow.credit < flow.out) return `Only ${money(flow.credit)} of the ${money(flow.out)} going out is guaranteed. This team can take back ${money(flow.limit)} above the tax line.`;
    if (flow.limit === 7.5) return "This team can take back up to $7.5M above the tax line under the matching rule.";
    if (flow.out != null && flow.limit != null) return `Over the tax line after the deal, so this team can take back at most ${money(flow.limit)}: 125% of the ${money(flow.out)} it sends, plus $5M.${flow.incoming != null ? ` It takes back ${money(flow.incoming)}.` : ""}`;
    return base;
  }
  // The exceptions a sentence names, so a note can explain each term it uses (UI notes Dec 10, evening: "what the full
  // mid-level and the bi-annual mean are not clear").
  const NAMES = [["non_taxpayer_mle", /\bfull (and taxpayer )?mid-level/i], ["taxpayer_mle", /\btaxpayer mid-level/i], ["room_mle", /\broom mid-level/i], ["bi_annual", /\bbi-annual/i]];
  const named = (text, skip = []) => NAMES.filter(([id, pattern]) => !skip.includes(id) && pattern.test(String(text || ""))).map(([id]) => get(id));
  globalThis.ExceptionHelp = Object.freeze({get, title, named, salaryMatch, ids: Object.keys(HELP)});
})();
