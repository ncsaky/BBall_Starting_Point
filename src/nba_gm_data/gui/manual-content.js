/* manual-content.js: the words of the in-game manual (manual.js draws them). Every entry says what THIS game does, taken
   from the rules in the engine (cap_rules, cap_ledger, offseason_decisions, offer_sheets, contract_ai, waivers,
   release_planning, two_way, trade_tax, pick_rules, draft, contract_talks, reputation). Where the game simplifies a real
   NBA rule, the entry describes the game's version.

   Figures and dates are never typed here: they are tokens that manual.js fills from the game (manual_figures.py):
     {$salary_cap}   a money figure in $M for the season the save is in (names are in manual_figures.py "cap_millions")
     {d:trade_deadline}  the next occurrence of a date (names in "dates")
     {n:qo_standard_percent}  a plain number (names in "rates")
   A link to another entry is [[id]] or [[id|words]]. A {reuse: "id"} item shows the one-line explanation that
   exception-help.js already holds, so the two never drift apart. Skipped on purpose: the Tax Payout Share (being
   removed from view). */
(function () {
  "use strict";
  const GROUPS = [
    {id: "contracts", title: "Contracts and free agency"},
    {id: "cap", title: "The cap, tax and aprons"},
    {id: "trades", title: "Trades"},
    {id: "draft", title: "The draft"},
    {id: "game", title: "How this game works"},
  ];

  const ENTRIES = [
    // ---- Contracts and free agency ----------------------------------------------------------------------------
    {id: "qualifying-offer", group: "contracts", term: "Qualifying offer", aka: ["QO", "restricted"],
      text: [
        "A one-year offer a team sends its own young free agent by {d:decisions_deadline}. It makes him a [[restricted-free-agency|restricted free agent]], so you keep the right to keep him.",
        "The amount is {n:qo_standard_percent}% of his last salary or his minimum plus {$qo_minimum_plus_millions}, whichever is more. A first-round pick coming off his rookie deal gets his fourth-year salary plus {n:qo_rookie_percent_first}% (No. 1 pick) up to {n:qo_rookie_percent_last}% (No. 30).",
        "He can sign it (one year, then he is unrestricted), negotiate a longer deal, or wait: an unsigned player takes it on {d:qualifying_offers_expire}. You can pull the offer back until {d:qualifying_offer_withdrawal} and still keep his [[bird-rights]]. While it stands it counts toward your [[apron|apron]] payroll.",
        "Only players coming off a rookie deal or their first few seasons can be made restricted. If you declined his [[rookie-option|rookie-scale option]], you can't.",
      ], related: ["restricted-free-agency", "offer-sheet", "bird-rights", "free-agency-dates"]},
    {id: "restricted-free-agency", group: "contracts", term: "Restricted free agency", aka: ["RFA", "match"],
      text: [
        "A restricted free agent is a player whose team sent him a [[qualifying-offer]]. Other teams cannot sign him to an ordinary contract, but they can sign him to an [[offer-sheet]].",
        "His own team decides by the end of the next day: match, and he stays on exactly those terms, or pass, and he joins the other team.",
      ], related: ["qualifying-offer", "offer-sheet", "unrestricted-free-agency"]},
    {id: "offer-sheet", group: "contracts", term: "Offer sheet", aka: ["match", "arenas"],
      text: [
        "A signed contract offer from another team to a [[restricted-free-agency|restricted free agent]]. It runs two to four seasons (at least three if his team also made the maximum qualifying offer), with raises of up to 5% of the first year.",
        "The bidder pays with cap room, an [[exceptions|exception]] or a [[minimum-contract]], never [[bird-rights]]; its money is held until the sheet is settled. Sheets can be signed from {d:league_year}.",
        "If his team matches, it signs him on the sheet's terms and cannot trade him for a year. If it passes, the bidder signs him.",
        "A player with one or two years in the league cannot get a big first year: it is capped at the full mid-level, {$non_taxpayer_mle}.",
      ], related: ["restricted-free-agency", "qualifying-offer", "non-taxpayer-mle"]},
    {id: "unrestricted-free-agency", group: "contracts", term: "Unrestricted free agency", aka: ["UFA", "free agent"],
      text: [
        "A free agent any team can sign. Talks with other teams' free agents open {d:market_opens}, and the new league year starts {d:league_year}.",
        "Your own free agent can still be re-signed over the cap with [[bird-rights]] while you hold his [[cap-hold]].",
      ], related: ["free-agency-dates", "bird-rights", "cap-hold"]},
    {id: "free-agency-dates", group: "contracts", term: "Offseason dates", aka: ["calendar", "deadline", "moratorium", "league year"],
      text: [
        "Options and qualifying offers are decided by {d:decisions_deadline}. Talks with other teams' free agents open {d:market_opens}; the new league year starts {d:league_year}.",
        "You can pull a [[qualifying-offer]] until {d:qualifying_offer_withdrawal} and keep the player's rights. An unsigned restricted free agent takes it on {d:qualifying_offers_expire}.",
        "Rosters must be set, and rookie-scale extensions signed, by {d:roster_deadline}, the day before opening night. Extensions open {d:extensions_open}.",
      ], related: ["qualifying-offer", "extension", "rookie-option"]},
    {id: "rookie-scale", group: "contracts", term: "Rookie scale", aka: ["rookie contract", "draft pick salary"],
      text: [
        {reuse: "rookie_scale"},
        "In this game a No. 1 pick starts at {$rookie_first_pick} and each later first-round pick starts a little lower, down to {$rookie_last_first_round}; every year adds {n:rookie_raise_percent}%. First-round deals run four years, with the last two as [[rookie-option|team options]]. Second-round picks sign two-year deals starting near {$rookie_second_round_start}, with no options.",
      ], related: ["rookie-option", "extension", "draft-lottery"]},
    {id: "rookie-option", group: "contracts", term: "Rookie-scale option", aka: ["team option", "third year", "fourth year"],
      text: [
        {reuse: "rookie_option"},
        "The decision is due {d:rookie_option_deadline}. If you decline, he becomes a free agent when that deal ends and you cannot extend him or make him restricted.",
      ], related: ["rookie-scale", "extension", "team-option", "qualifying-offer"]},
    {id: "team-option", group: "contracts", term: "Team option", aka: ["option"],
      text: [
        {reuse: "team_option"},
        "Options on veterans are decided by {d:decisions_deadline}.",
      ], related: ["player-option", "rookie-option"]},
    {id: "player-option", group: "contracts", term: "Player option", aka: ["opt out", "early termination", "option"],
      text: [
        "The last season of his deal is his to keep or give up. If he opts out he becomes a free agent, and you can re-sign him with [[bird-rights]]. A decision is due by {d:decisions_deadline}.",
        "An early termination option works the same way for a veteran who wants to end his deal a year early.",
      ], related: ["team-option", "bird-rights"]},
    {id: "extension", group: "contracts", term: "Contract extension", aka: ["extend", "re-sign early"],
      text: [
        "Adds seasons to a deal before it ends. A veteran's total may reach five seasons including the current one; the first year can be up to {n:extension_first_year_percent}% of the greater of his last salary and the league's average salary, with raises of up to {n:extension_raise_percent}%. Deals of one or two seasons cannot be extended.",
        "A first-round pick can extend in the summer before the last year of his rookie deal, until {d:roster_deadline}, for up to five new seasons.",
        "Extensions open {d:extensions_open}. A player who thinks you cannot pay his market price may wait for free agency. In [[contract-talks]] he names a price and you answer.",
      ], related: ["contract-talks", "rookie-scale", "bird-rights"]},
    {id: "contract-talks", group: "contracts", term: "Contract talks", aka: ["negotiation", "patience", "counter"],
      text: [
        "You offer, he answers. The range you see always contains his number, so its top always signs him. Asking what he wants tightens the range; a refusal becomes its bottom.",
        "His patience runs from Patient to Open, Cooling and Short; every miss costs some and a lowball costs a lot. A counter stands for a week.",
        "A promise (a minutes floor, no trade this season, a [[player-option]]) adds to what your offer is worth to him, and the game holds you to it. See [[leverage]].",
      ], related: ["leverage", "extension", "no-trade-clause"]},
    {id: "bird-rights", group: "contracts", term: "Bird rights", aka: ["Early Bird", "Non-Bird", "re-sign over the cap"],
      text: [
        {reuse: "bird"},
        "Full Bird: three seasons with your team. Any salary up to his maximum, up to five years, 8% raises. Early Bird: two seasons. At most the greater of 175% of his old salary or 105% of the average salary, up to four years. Non-Bird: one season or less. Up to 120% of his old salary, four years, 5% raises.",
        "Raises are a share of the first year, not compounded: $30M at 8% is $30M, $32.4M, $34.8M. Other teams offer at most four years with 5% raises.",
      ], related: ["cap-hold", "cap-room", "hard-cap", "recently-signed"]},
    {id: "cap-hold", group: "contracts", term: "Cap hold", aka: ["hold", "renounce"],
      text: [
        "While you keep a free agent's rights, a placeholder for him counts against your cap: 190% of his old salary if he earned less than the league average, 150% if more (300% and 250% coming off a first-round rookie deal), 130% with Early Bird rights, 120% with Non-Bird. Never above his maximum or below his minimum.",
        "Holds count from the day the offseason opens until opening night. Renounce a hold and he leaves your books, but you lose his [[bird-rights]]. Unsigned first-round picks also carry a hold.",
        "An empty roster spot below 12 players costs a rookie minimum from {d:league_year} until opening night.",
      ], related: ["bird-rights", "salary-cap", "cap-room"]},
    {id: "cap-room", group: "contracts", term: "Cap room", aka: ["space", "under the cap"],
      text: [
        {reuse: "cap_room"},
        "Cap room is the [[salary-cap]] minus your cap payroll: contracts, [[waived-salary]], [[cap-hold|holds]] and empty-roster charges.",
      ], related: ["salary-cap", "cap-hold", "room-mle"]},
    {id: "exceptions", group: "contracts", term: "Exceptions", aka: ["mid-level", "MLE", "ways to pay"],
      text: [
        "Ways to sign a player when you are over the cap. Each is a yearly budget that can be split between players: the [[non-taxpayer-mle|full mid-level]] ({$non_taxpayer_mle}), the [[taxpayer-mle|taxpayer mid-level]] ({$taxpayer_mle}), the [[room-mle|room mid-level]] ({$room_mle}) and the [[bi-annual]] ({$bi_annual}). Re-signing your own player uses [[bird-rights]]; a [[minimum-contract]] is always allowed.",
        "Using the full mid-level or the bi-annual [[hard-cap|hard-caps]] you at the first apron for the season; the taxpayer mid-level, at the second.",
      ], related: ["non-taxpayer-mle", "taxpayer-mle", "room-mle", "bi-annual", "hard-cap"]},
    {id: "non-taxpayer-mle", group: "contracts", term: "Full mid-level exception", aka: ["non-taxpayer MLE", "MLE"],
      text: [{reuse: "non_taxpayer_mle"}, "Worth {$non_taxpayer_mle} this season."],
      related: ["exceptions", "taxpayer-mle", "hard-cap"]},
    {id: "taxpayer-mle", group: "contracts", term: "Taxpayer mid-level exception", aka: ["taxpayer MLE"],
      text: [{reuse: "taxpayer_mle"}, "Worth {$taxpayer_mle} this season."],
      related: ["exceptions", "non-taxpayer-mle", "hard-cap"]},
    {id: "room-mle", group: "contracts", term: "Room mid-level exception", aka: ["room MLE"],
      text: [{reuse: "room_mle"}, "Worth {$room_mle} this season."],
      related: ["exceptions", "cap-room"]},
    {id: "bi-annual", group: "contracts", term: "Bi-annual exception", aka: ["BAE"],
      text: [{reuse: "bi_annual"}, "Worth {$bi_annual} this season."],
      related: ["exceptions", "hard-cap"]},
    {id: "minimum-contract", group: "contracts", term: "Minimum contract", aka: ["minimum", "vet min"],
      text: [
        {reuse: "minimum"},
        "The league minimum depends on years in the league: {$minimum_rookie} for a rookie up to {$minimum_ten_years} for a player with ten or more years. A one-year minimum for a player with three or more years counts against your cap at the two-year minimum; the league pays the rest.",
      ], related: ["two-way-contract", "exceptions"]},
    {id: "two-way-contract", group: "contracts", term: "Two-way contract", aka: ["two way", "G League"],
      text: [
        "A deal for a young player (under four years in the league) who splits his time between your team and its G League team. Each team has three two-way places, outside the 15 standard roster spots. Pay is half the rookie minimum ({$two_way_salary}) and does not count against the cap, tax or aprons.",
        "He can play 50 NBA games a season. Convert him to a standard deal before your last game if you want him in the playoffs. The last day to sign one is March 4.",
      ], related: ["minimum-contract"]},
    {id: "guaranteed-salary", group: "contracts", term: "Guaranteed salary", aka: ["guarantee", "non-guaranteed", "protected"],
      text: [
        "Each season of a contract is either guaranteed or not. Waive a player and you still owe the guaranteed money (it becomes [[waived-salary]]); a non-guaranteed season costs nothing more. Some deals become fully guaranteed on a set date.",
        "A first-round rookie's first two years are guaranteed; years three and four are [[rookie-option|options]]. Where the game does not know whether a year is guaranteed, it counts it as owed.",
      ], related: ["waiving", "waived-salary", "buyout"]},
    {id: "waiving", group: "contracts", term: "Waiving a player", aka: ["release", "cut", "waivers"],
      text: [
        "You release him onto waivers for two days. Any team may claim him and takes over his contract. If nobody does, he becomes a free agent and his guaranteed salary stays on your books as [[waived-salary]].",
        "You can [[stretch|stretch]] that salary or arrange a [[buyout]].",
      ], related: ["waived-salary", "buyout", "stretch", "guaranteed-salary"]},
    {id: "waived-salary", group: "cap", term: "Waived salary", aka: ["dead money", "dead cap", "released salary"],
      text: [
        "Guaranteed salary you still owe to players you waived. It counts against your cap payroll and your tax payroll every season it runs, even though he no longer plays for you.",
        "A waived player who has since been claimed by another team stops costing you.",
      ], related: ["waiving", "stretch", "buyout", "luxury-tax"]},
    {id: "buyout", group: "contracts", term: "Buyout", aka: ["buy out"],
      text: [
        "In this game a buyout is a release in which the player gives back 10% of his unearned guaranteed salary, if no team claims him. The other 90% stays on your books as [[waived-salary]]. When the game does not know whether salary is guaranteed, nothing is given back.",
        "This is the game's simplified version: real buyouts are negotiated one by one.",
      ], related: ["waiving", "waived-salary", "stretch"]},
    {id: "stretch", group: "contracts", term: "Stretching a contract", aka: ["stretch provision", "stretch"],
      text: [
        "After a waived player clears waivers you may spread his remaining salary over twice the seasons left plus one. Example: $20M owed over two seasons becomes $4M a year for five. The total you pay does not change; each year's cap hit is smaller.",
        "It must be done before September 1 of the deal's last season. A team's waived salary in any one season cannot go above 15% of the cap, and you cannot bring the player back until his original deal would have ended.",
      ], related: ["waiving", "waived-salary", "buyout"]},
    {id: "recently-signed", group: "contracts", term: "Newly signed players", aka: ["trade restriction", "can't be traded"],
      text: [
        "A free agent you sign cannot be traded until the later of three months after he signs and December 15. If you re-sign your own player with Full or Early Bird rights, he gets a raise of more than 20% and it leaves you over the cap, he waits until January 15.",
        "A player whose offer sheet his team matched cannot be traded for a year.",
      ], related: ["bird-rights", "offer-sheet", "no-trade-clause"]},

    // ---- The cap, tax and aprons -----------------------------------------------------------------------------
    {id: "salary-cap", group: "cap", term: "Salary cap", aka: ["cap", "max contract", "maximum salary"],
      text: [
        "The cap is {$salary_cap} for {season}. Your cap payroll is your contracts, [[waived-salary]], [[cap-hold|cap holds]] and any empty-roster charges. Under the cap, you have [[cap-room]].",
        "A new contract's first year can be at most 25% of the cap ({$max_salary_young}) for a player with up to six years in the league, 30% ({$max_salary_mid}) with seven to nine, and 35% ({$max_salary_old}) with ten or more, or 105% of his old salary if that is higher.",
        "In this game the cap grows 6.7% a year (the league's projection for 2027-28). The team minimum payroll (the salary floor) is {$salary_floor}.",
      ], related: ["cap-room", "luxury-tax", "apron", "cap-hold"]},
    {id: "luxury-tax", group: "cap", term: "Luxury tax", aka: ["tax line", "taxpayer", "repeater"],
      text: [
        "The tax line is {$tax_line} for {season}. Tax payroll is your contracts plus [[waived-salary]], with no cap holds, and it is measured at the end of the regular season.",
        "You pay {n:tax_first_bracket} dollars of tax for each dollar over the line in the first bracket (each bracket is about {$tax_bracket} wide), then more per dollar in each higher bracket. A team taxed in three of the last four seasons is a repeater and pays about a dollar more per bracket.",
        "Over the line, trades also need [[salary-match|matching salaries]].",
      ], related: ["apron", "salary-match", "salary-cap"]},
    {id: "apron", group: "cap", term: "Aprons", aka: ["first apron", "second apron"],
      text: [
        "Two lines above the tax line: the first apron at {$first_apron} and the second at {$second_apron} for {season}. Apron payroll is your tax payroll plus any outstanding [[qualifying-offer|qualifying offers]].",
        "In this game the lines matter through the [[hard-cap]]: some ways of adding salary stop you from passing an apron for the rest of the season, and the second apron is also the hard cap for trades.",
      ], related: ["hard-cap", "luxury-tax", "exceptions"]},
    {id: "hard-cap", group: "cap", term: "Hard cap", aka: ["apron limit", "triggered"],
      text: [
        "A line your payroll cannot pass for the rest of the season. Using the full mid-level or the bi-annual hard-caps you at the first apron ({$first_apron}); using the taxpayer mid-level hard-caps you at the second apron ({$second_apron}). The second apron is also the limit for trades.",
        "Re-signing your own player with [[bird-rights]] never sets a hard cap, but it cannot take you past one you already have.",
      ], related: ["apron", "exceptions", "bird-rights"]},

    // ---- Trades ----------------------------------------------------------------------------------------------
    {id: "salary-match", group: "trades", term: "Salary matching", aka: ["matching", "125%"],
      text: [
        {reuse: "salary_match"},
        "This is the game's simplified version: it only checks teams that would end up over the tax line, and does not apply the stricter real-league limits for teams over the aprons. A deal that leaves a team over its hard cap is also refused.",
      ], related: ["luxury-tax", "hard-cap", "recently-signed"]},
    {id: "pick-protection", group: "trades", term: "Pick protection", aka: ["protected pick", "top-10 protected", "conditions", "fallback"],
      text: [
        "A protected pick only changes hands if it lands outside a range the trade names. A top-8 protected first goes to its new owner only if it is 9th or later; if it lands 1st to 8th, the original team keeps it and the trade names what is owed instead (a fallback pick).",
        "New trades cannot protect a first-round pick through 12, 13, 14 or 15: protect through 11 or earlier, or 16 or later. Second-round picks are not affected.",
      ], related: ["pick-swap", "draft-lottery", "pick-wording"]},
    {id: "pick-swap", group: "trades", term: "Pick swap", aka: ["swap rights", "swap"],
      text: [
        "A swap gives a team the better of two picks in the same year, its own and another team's, once the order is set. The other team keeps whichever is left.",
      ], related: ["pick-protection", "pick-wording"]},
    {id: "pick-wording", group: "trades", term: "Reading pick conditions", aka: ["best of", "worst of", "brackets", "nested"],
      text: [
        "Each line says what one team ends up with. \"Best of POR, MIL\" is whichever of those two picks comes earlier in the draft; \"worst of\" is the later one.",
        "Anything in brackets is settled first, and the line then uses its result. Example: \"MIL: best of MIA, [worst of POR, MIL]\" means first find which of the POR and MIL picks is later, then give MIL the better of that one and the MIA pick.",
      ], related: ["pick-swap", "pick-protection"]},
    {id: "no-trade-clause", group: "trades", term: "No-trade promise", aka: ["no-trade clause", "NTC", "untouchable"],
      text: [
        "The game has no no-trade clause written into a contract. Instead, in [[contract-talks]] you can promise a player \"no trade this season\". The promise runs until June 30, adds to what your offer is worth to him, and the trade room refuses any deal that moves him.",
        "A broken promise strains your relationship with his agency, and the agency can cut off talks with your team.",
      ], related: ["contract-talks", "recently-signed", "trade-deadline"]},
    {id: "trade-deadline", group: "trades", term: "Trade deadline", aka: ["deadline"],
      text: [
        "The last day to trade in a season is {d:trade_deadline}. The game pauses that day so you get a last look. After it, trades are closed for the rest of the regular season.",
      ], related: ["salary-match", "no-trade-clause"]},

    // ---- The draft -------------------------------------------------------------------------------------------
    {id: "draft-lottery", group: "draft", term: "Draft lottery", aka: ["lottery", "3-2-1", "odds"],
      text: [
        "The lottery is held {d:lottery}, and the draft is {d:draft_round_one} (first round) and the next day (second round). Thirty picks a round.",
        "Through the 2026 draft, the 14 teams that miss the playoffs enter a weighted draw for the top four picks. From the 2027 draft on, the game uses the league's \"3-2-1\" lottery: 16 teams, every pick drawn, with worse teams holding more chances. The three worst records pick no lower than 12th, and a team's own pick cannot be No. 1 two drafts running or in the top five three drafts running.",
      ], related: ["rookie-scale", "pick-protection"]},

    // ---- How this game works ---------------------------------------------------------------------------------
    {id: "overall", group: "game", term: "Overall rating", aka: ["ovr", "rating", "overall"],
      text: [
        "One number that sums up a player so you can compare. The ratings behind it are shown on his page, and those are what the game plays with. Skills, physical tools, tendencies (what he chooses to do) and how the coach uses him are separate layers, because two players with the same overall can play very differently.",
      ], related: ["fit", "minutes"]},
    {id: "team-window", group: "game", term: "Team window", aka: ["peak window", "rebuilding", "contender", "timeline"],
      text: [
        "Where a team is in its title chances: Peak window (a serious contender now), Entering peak window (getting there), Exiting peak window (fading) or Rebuilding (not soon).",
        "The game projects each team's strength over the next few seasons: how players grow or decline with age, whose contracts end, and what draft picks will become. AI front offices buy or sell by their window.",
      ], related: ["fit", "gm-reputation"]},
    {id: "fit", group: "game", term: "Fit", aka: ["lineup fit", "spacing", "timeline fit"],
      text: [
        "Basketball fit is how a lineup works as a group, beyond adding up five players. Shooters add less when there is already a fifth one, and each non-shooter past two on the floor costs points at both ends. It does not look at age.",
        "Timeline fit is separate: whether a player's age and contract match when the team expects to win. See [[team-window]].",
      ], related: ["team-window", "overall", "chemistry"]},
    {id: "morale", group: "game", term: "Morale", aka: ["happiness", "mood"],
      text: [
        "How a player feels about his situation. His role counts most: minutes compared with what a player of his level expects. Winning, trades and the promises you keep or break also move it.",
      ], related: ["chemistry", "contract-talks", "minutes"]},
    {id: "chemistry", group: "game", term: "Chemistry", aka: ["teammates", "feud", "locker room"],
      text: [
        "How well a team knows each other. Trades and roster turnover lower it, big ones most. It comes back as the team plays together.",
      ], related: ["morale", "fit"]},
    {id: "minutes", group: "game", term: "Minutes", aka: ["playing time", "rotation", "targets"],
      text: [
        "You set rough minutes for your team. The coach decides the actual minutes game by game and during a game: foul trouble, fatigue, hot or cold hands, blowouts and matchups all move them around your targets.",
      ], related: ["morale", "overall"]},
    {id: "leverage", group: "game", term: "Leverage", aka: ["bargaining power", "pull"],
      text: [
        "How strong a player's hand is in talks. It depends on his likely suitors next summer, trade interest, how easily he can be replaced, his age and any injury. It moves his price up or down.",
        "Separate from this is your team's pull on him (how attractive it is to play for). A team players want to join can sign him for less.",
      ], related: ["contract-talks", "extension"]},
    {id: "gm-reputation", group: "game", term: "General manager reputation", aka: ["reputation", "GM", "job offers"],
      text: [
        "A number from 0 to 100, with 50 the league middle, kept the same way for every general manager including you. You start near the middle as unproven.",
        "It grows with wins above expectations across your career, playoff series won and titles, and shrinks if you were fired after seasons well short. It decides how attractive you are when a job opens and how good and how soon your offers come.",
      ], related: ["team-window"]},
  ];

  globalThis.ManualContent = Object.freeze({groups: GROUPS, entries: ENTRIES});
})();
