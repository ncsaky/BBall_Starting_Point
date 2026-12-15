# Contract talks: what the engine really does (audit for OFFER-PROTO-1215, December 15)

**TL;DR**
- Asking his price never changes the figure he signs at. It costs 4 patience points. It also lowers his first counter by about $0.3M and raises the "not serious" line by about $0.9M. Lower openers don't anchor him: they draw a *higher* counter, and anything under the shown range costs 30 patience points and gets no counter.
- "What he cares about" barely moves deals. Money, winning and market weights change nothing in extensions or the open market. Only security (price of short deals), role and loyalty (what promises are worth) and patience matter. The agency's "style" label is a hash of the player's id, not his priorities.
- Wallace, Kessler and Joksimovic wait on money: the legal first-season ceiling is under 90% of their next-summer value. All three salary paths sign end to end, and rival "strength" moves day to day because the bar falls, never because a rival raised its bid.

Method: read-only probes on copy-on-write clones of the pristine September 1 and July 1, 2034 saves. Every move ran in memory, and nothing was written. Paired runs used fresh talks with the same seed. Line numbers are in `src/nba_gm_data/`.

## 1. Ask first versus offer first, and anchoring

**Mechanism.**
- His number (the hidden acceptance figure) is fixed when talks are created: his ask × team pull (88–104%) × leverage (±6%) × length (`contract_talks.py:650`).
- An answer signs when the offer's worth reaches that number, or a standing counter if that is lower (`decide`, `:822`).
- `_ask` (`:1072`) costs 4 patience points (`:1092`). It shrinks the range by a third around his number (`:1095`) and reveals his top 2–3 priorities. It never touches the number.
- A refused offer below the range bottom is a lowball (`:831`): 30 patience points, or 34.5 with Apex, and no counter. Otherwise he counters from the range top (or his standing counter) toward his number (`:836-842`). The concession share is 12% plus 28% × "closeness" ±6% jitter. Closeness is how far the offer sits from the range bottom toward his number. So **a lower offer gets a smaller concession, which means a higher counter.**
- Later counters start from the previous counter and never rise (`:840-843`).
- A league event can move his number while talks run: trade interest (+), an injury (−), or a comparable signing (±) (`_move_number` `:1590`, `_league_events` `:1608`).
- A final offer may sign up to 3% under his number when he is impatient or has weak leverage (extensions only, `final_discount` `:807`).

**Jakučionis, extension, 2 years.** His number is $29.20M. The range before contact is $26.5–30.6M. After asking, it is $27.4–30.1M, and his stated ask is $30.1M.

| Opener → then +$1M → +$2M | No ask: his counters | Ask first: his counters |
|---|---|---|
| $26.8M | 30.3 → 30.0 → 29.7 (patience ends "Cooling") | **lowball, no counter** → 29.9 → 29.7 (ends "Short") |
| $27.9M | 30.2 → 29.8 → signs at 29.9 | 29.9 → 29.7 → signs at 29.9 |
| $28.6M | 30.1 → signs at 29.6 | 29.8 → signs at 29.6 |

Openers with no ask, first counter: $5.0M, $12.9M, $22M, $25M and $26M are all "not serious" (30 patience points, no counter); $26.7M → 30.3; $27.0M → 30.3; $28.2M → 30.1; $28.9M → 30.0. A fixed second offer of $28.2M then draws 30.0 after the $26.7M opener, 29.9 after $27.0M, and 30.1 after a $25M lowball (with patience "Cooling" instead of "Open").

**Tatum, July 1 (market day 2), fresh talks, 1 year.** His number is $13.4M. $12.9M draws 14.6 with no ask and 14.3 after asking; $13.1M draws 14.5 and 14.2. Every sequence signs at $13.4M or more; $2M, $5M and $12.4M are lowballs. On the market a counter is good for today only (`:850`), and each morning the range is rebuilt around the new market number (`contract_talks_fa.refresh_market`), keeping the ask's tightening. In the real July 1 save Washington already asked on June 30, so "Ask his price" is no longer available for Tatum.

**Verdict.**
- Asking buys a slightly lower first counter (about 1%, about $0.3M) and a clearer target. It costs 4 patience points and a higher lowball line.
- Typing first gives no price edge. There is no anchoring benefit: a low opener raises his counter and costs more patience, and a token bid can never be the best play.

## 2. What the player cares about

**Weights.** Every player has eight priorities: money, role, winning, security, loyalty, market, patience and fit (`contract_ai.build_player_contract_preferences` `:214`). Each is a fixed base moved by role tier, age (24 and under, 33 and over) and salary (over $30M), plus a −6..+6 shift from a hash of the player id with only **13 distinct patterns** league-wide. They are rebuilt every time the context is built, never stored, so they drift as a player ages or changes tier (at 33: winning +13, security −8).

**What enters a decision.**

| Priority | Effect (extensions) |
|---|---|
| security | Price per season of a deal shorter than he wants: +3.4% to +6.6% per missing season across the league (`length_factor` `:577`). Also part of what a no-trade promise is worth (1.4–3.7%). |
| role | What a minutes promise above the coach's projection is worth (2.0–5.9%, `promise_worth` `:757`) |
| loyalty | Part of what a no-trade promise is worth |
| patience | Starting patience, −7 to +6 points |
| money, winning, market, fit | **No effect** on his number in extension talks |

In the open market the team score uses fixed weights for everyone: role 0.28, fit 0.22, winning 0.2, market 0.12, security 0.1 (`play.py:6107`). A player who "values winning" weighs your record exactly like everyone else. Money and winning only change *when he complains* (`player_people.concern_lines`, `PRIORITY_LINE` 3 points sooner for his top concern).

**Spread (September 1, 555 rostered players).** Standard deviations are 4–7 points per priority; 91 distinct profiles, the largest identical group 29 players. A clearly dominant priority (first leads second by 5+ points): 49% of real players, 39% of generated; by 10+: 11% and 8%; tied for first: 20% and 12%. First priority among real players: money 138, winning 88, security 11 (role never). Among generated: role 109, money 88, security 86, winning 35. Loyalty and market are never first.

**Years versus money.** Jakučionis prefers 2 years (security 58, age 28): his number is 30.60 for 1 year, 29.20 for 2, 29.49 for 3, 29.78 for 4. Four years at $29.9M signs at once; one year at the same $29.9M is refused with a $31.6M counter. So one season at up to $30.5M is refused while two seasons at $29.3M signs. On the market Tatum prefers 2 years: $13.4M for 1 year against $11.6M for 2 (+15.5%), from the market's years term (`play.py:9892`), which is the same for every player. There is **no money-first behaviour to test**: the money weight never makes a one-season premium win. Only age reverses the length effect (26 and under, each extra season costs +3%; 30 and over, slightly cheaper).

**What the UI already reveals.**
- **Asking** reveals his top 3 of the six (Apex reveals only 2). Ties are broken alphabetically: Tatum's "money second" is a three-way tie at 56, and Jakučionis's money/role tie is 63/63.
- **A minutes promise** reveals role, if it is worth more than 0.5%.
- **A no-trade promise** reveals security or loyalty, whichever is higher. This happens almost always, because the smallest no-trade worth is 1.4%.
- `public_talks` then sends the **exact value/100** for each revealed priority (`:2021`).
- **Agency style** ("Top dollar / Big markets / Winning first / Security") is `agency_for(player_id)`, a hash. It changes answer speed, how much the agent tells you, how fast patience wears and a years concession. It does not reflect his priorities. The current tooltip "… security first" implies otherwise.

**Honest reveal events.**
- His counter line "The promise helps" (promise worth over 1%) shows the promise mattered.
- The counter per length shows his length preference.
- A private or public complaint is a fact about a concern ("wants a bigger role"), not proof it ranks first.

## 3. Extension refusal reasons (September 1, 2034)

**Mechanism.** The ceiling (legal first-season limit, `contract_ai.extension_first_year_limit` `:2073`) is his maximum salary. For a veteran without a designated max it is also capped at **140% of the greater of his last contract salary and the league average salary** (8% of the start season's cap). The page names the rule with `first_year_rule`.

He waits when the ceiling is under 90% of a market figure (`:2354-2357`):
- **His next-summer open-market price**, for top-60 or star-priced players.
- **His free-agent opening ask**, for players ranked past 60. This figure is *not* in the payload: `extension_market_millions` is a different, higher number for them.

The hard-cap room did not bind for any of the five: `max_aav_by_path` equals the ceiling on every path.

| Player | Ceiling (rule) | Waiting-rule figure → 90% | Result | Window | New deal starts |
|---|---|---|---|---|---|
| Cason Wallace (30, rank 27) | $40.89M (140% of his $29.21M) | $73.7M market → 66.3 | waits on money | open to Jun 16, 2035; then his June re-signing window (deal ends 2034-35) | 2035-36 |
| Walker Kessler (33, rank 63) | $34.16M (140% of his $24.4M) | $49.2M free-agent ask (payload says 67.8) → 44.3 | waits on money | same as Wallace | 2035-36 |
| Stefan Joksimovic (26, rank 97) | $35.34M (140% of league average) | $45.8M free-agent ask (payload says 64.8) → 41.2 | waits on money | **closes Oct 20, 2034** (more than one season left). Reopens **Jul 6, 2035 to Jun 16, 2036**. A free agent in summer **2036**, not 2035 | 2036-37 |
| Kasparas Jakučionis (28, rank 150) | $33.12M (140% of league average) | $25.9M free-agent ask → 23.3 | **open** | open to Jun 16, 2035 | 2035-36 |
| Collin Murray-Boyles (29, rank 24) | $104.26M (140% of his $74.47M) | $96.0M market → 86.4 | **also open** (not in the brief) | closes Oct 20, 2034 | 2036-37 |

Ten other rows are legally ineligible, each with a plain `eligibility_reason`. Examples: "A contract of one or two seasons can't be extended…" (Tatum, Haliburton). "First-round picks can extend only in the summer before the last year…" (Wallace-Rhodes). Hugo González is both ineligible and `waits_for_free_agency`: show ineligible.

**Fields that tell the cases apart.**
- **Waiting on money:** room row `eligible: true` + `waits_for_free_agency: true`; talks `waitsForFreeAgency: true`, headline "He will wait for free agency", and `limitNote` naming the ceiling and its rule.
- **Asking out** (`player_people.asked_to_leave`, in the talks facts): the same `waitsForFreeAgency: true`, but `waits_text` = ASKED_OUT_TEXT and the headline "He will not sign with you". The room row has no asked-out flag, so today the headline text is the only signal.
- **Different window:** `extension_window_closed_for_player` makes the row ineligible with "His extension window closed on {date}: … he can extend again next July…". June 17 to July 6 is the moratorium (`legal` false). `extension_deadline` and `start_season` are on every row.
- **Legally ineligible:** `eligible: false`, with `eligibility_status` (a code) and `eligibility_reason` (words).

Actionable on September 1: **2** (Jakučionis, Murray-Boyles). Waiting on money: 3.

## 4. Salary paths for extensions

Jakučionis, 3 years, about $90M total. His 3-year number is $29.49M (flat-equivalent). Each path was signed through the talks route: `act` → extension agreement → `apply_extension_agreement(write=False)` → `complete_signing`.

| Path | First year | Stored seasons 2035-36 / 36-37 / 37-38 | Worth to him | Legal |
|---|---|---|---|---|
| Rising (+8%) | $27.8M | 27.8 / 30.02 / 32.25 | 29.92 | yes, max 33.12 |
| Flat | $30.0M | 30.0 / 30.0 / 30.0 | 30.00 | yes |
| Declining (−8%) | $32.6M | 32.6 / 29.99 / 27.38 | 30.11 | yes |

All three signed "happy". The contract stores `salary_path`, start 2035-36 and the exact schedule. The talks summary rows round to $0.1M (30.0 against 30.02).

**How he values them.** The player discounts later money 7% a season, the same for everyone (`contract_terms.value_factor`).
- At the **same total**, front-loaded is worth a little more: declining +0.4%, rising −0.3%.
- At the **same first-year salary**, rising is worth 7.6% more over 3 years.

**Before enabling the paths, check these** (none blocks it):
- The shown range, stated ask and counters are on `defaultPath` (flat for Jakučionis, rising for star-priced players such as Wallace). The screen must convert them with `termsFactors`, or show them on the default path.
- Each path has its own legal maximum (`maxAavByPath`). Cap room can bind a rising deal's later seasons.
- Never say "same total, same to him", and never tie a path to his priorities.

## 5. Free-agent rivals and standing bids (July 1, 2034)

**What moves a rival's shown strength.**
- `rival_rows` (`contract_talks_fa.py:107`) shows 3 when the bid's interest is at or over **today's bar**, 2 within 12 points of it, and 1 otherwise.
- The bar falls on a fixed schedule set by his minutes (`play.free_agency_accept_threshold` `:7275`). For Tatum it runs 92 / 78 / 62 / 46 / 35.
- Tatum's three June 30 bids never changed: NYK $10.9M×2 (interest 79.4), IND $11.3M×2 (71.9), PHI $9.2M×2 (55.1). Yet they show as:

| Market day | NYK | IND | PHI |
|---|---|---|---|
| Day 1 | 1 | 1 | 1 |
| Day 2 | 3 | 2 | 1 |
| Day 3 | 3 | 3 | 2 |
| Day 4 on | 3 | 3 | 3 |

- **AI teams never revise a bid.** A team keeps one active bid per player (`play.py:5683`), and no code changes its salary. A bid's interest moves only when a friend joins the bidding team (`refresh_friend_pull` `:6137`).
- What actually changes day to day:
  - New bids each morning (the thread's "X has made an offer").
  - Bids that disappear: cap-blocked or withdrawn because he may retire before the deal ends.
  - The falling bar.

**A refused offer versus a standing bid.**
- A talks offer that draws a counter or a lowball never enters the market. The counter lapses tonight, and tomorrow's range is rebuilt. Only the patience loss and the lowball count stay.
- `leave_on_table` (`place_bid`) creates a real market bid. It is reserved in the cap ledger, settled every night with the AI bids, and persists until something below happens to it.

**Simulated nights** (same calls as `advance_free_agency_day`, minus trades and the save write):
- Tatum, no Washington bid: NYK signs him tonight.
- Tatum, Washington's 2-year $11.3M standing bid: our interest of 78.2 clears the 78 bar but loses to NYK's 79.4. Our bid becomes "rejected"; the talks say "He signed with New York."
- Cam Spencer, 2-year $12.3M standing bid, an offer the talks had called **"That's not serious"** (lowball, 30 patience points): night 1 it stood with no line in the thread, and NYK, CLE and LAL bid lower-interest offers the next morning. Night 2 it **won**, at the day-3 bar of 62. He signed "grudging" because of the earlier lowball (contract satisfaction −4, fuse +10). Neemias Queta (1-year $12.1M) went the same way.
- A standing bid counts as a bid when his ask moves overnight: −3% instead of −10% with no bids (`play.py:7478`).

**Is "warming to our offer" observable?** A standing bid's interest is fixed when placed. "Warming" is only the bar falling toward it, and the range is already rebuilt lower each morning. It can be shown honestly on the same 1–3 scale as rivals, against today's bar, or as a plain line: "His price comes down each day he is unsigned; your offer is judged again tonight." A level-3 own bid means he takes it tonight unless someone beats it. That is exactly what level 3 already says about rivals.

## 6. Comparables

**What the peers are.** `extension_analysis_payload` peers (`extension_analysis.py:174-193`), and the coordinator's new `comparable_contracts` (same rules, wider rating span), are **signed salaries only**: no ask and no hidden number.
- Each is the mean of the contract's remaining seasons, scaled by cap growth to the new deal's start season.
- The filters:
  - Position group, and *current* age within 3 years.
  - *Current* OVR within 4 points (the new function: within 8, with the nearest 4 marked).
  - Drafted 5+ seasons ago. This excludes rookie-scale players, and the 44 of 555 rostered players with no `draft_year`.
  - Contract signed in the current season or one of the 3 before it.
  - Remaining seasons are those from the current contract season on.
  - Deals under $3M (cap-adjusted) are dropped.

**Problems found.**
1. **Old and new money are mixed.** An extended player's `seasons` list holds his old contract's remaining years and the extension's, while `signed_season` is the extension's.
   - Adan Diggs: 37.3, 39.9, then **47.9**, 51.7, 55.5.
   - Reed Sheppard: 27.3, then **35.3**, 38.2, 41.0.
   - Their "annual salary" blends the two.
2. The mean of a rising deal sits above its first year, so a first-year offer plotted against it looks cheaper than it is.
3. Ages are today's, not at signing.
4. Thin samples occur: Wallace-Rhodes had one peer.
5. Separately, the talks' own `brief.comparables` (`contract_talks.py:480`) and its comparable-signing wire lines (`:1637`) are **filtered to 75–133% of his hidden ask**, so the list itself leaks his price band.

**Free agents.** The same list works for a free agent. `extension_analysis_payload(active, player, season, start, years)` returned 6 peers for Tatum (median $19.6M against his $11.0M ask). Its succession and replacement lists, though, wrongly gather other free agents, because his team is None. Use `comparable_contracts` (the new `contract_comparables` action). Pass the **contract season**: on July 1 the save's `meta.season` is still 2033-34, while the contract season is 2034-35. The action uses `save_active_contract_season`, which is correct.

## What the UI may say

**May say (true, specific, leaks nothing hidden):**
- "Asking costs some of his patience. His agent will name what he wants and the length he prefers." Show the cost as a step on the five-word patience scale, not as a number.
- "He signs only at or above his price. A lower first offer does not lower it, and an offer far under his value ends with 'not serious' and costs much more patience."
- The legal ceiling with its rule: "An extension's first season can pay at most $33.1M (140% of the league's average salary)."
- For the three who wait: "The most an extension may pay him is well below what he can get next summer, so he waits for free agency. Ceiling $40.9M (140% of his current salary)." Name the date of the next window:
  - Joksimovic: "Window closes Oct 20. It opens again Jul 6, 2035. A new deal would start in 2036-37. His contract runs through 2035-36."
  - Wallace and Kessler: "Window open until Jun 16, 2035. After that, the June re-signing window."
- Asked out (headline "He will not sign with you") and ineligible (its `eligibility_reason`), shown as their own reasons, never merged with money.
- Actionable extensions counted separately: on September 1, two (Jakučionis, Murray-Boyles).
- Salary path rows showing first year, each raise or cut, and the total. "He counts money sooner as worth a little more" is true for every player.
- Rivals: "New York has made an offer" (only on the day a new bid appears). Strength on the 1–3 scale, explained as "how close that offer is to what he needs today". "His price comes down each day he is unsigned."
- Your standing bid: "Your offer stands and is judged tonight with the others." After a lost night: "He signed with New York." After a quiet night: "Your offer still stands."
- Revealed priorities **as words, in rank order** ("winning first, then the money"), only after asking or after a promise that moved him. Flag ties ("money, role and security about equally").
- Comparables: names, team, age, years left, role, and "mean of remaining salary at the 2035-36 cap, signed 2033-34". Add "current ratings, not signing-day ratings". Show "few comparable deals" when there are fewer than 3.

**Must not say or show:**
- His number, `extension_price_millions`, `extension_market_millions`, `market_ask_millions` or `projected_aav_millions` for an extension. These ride along in `panels.candidate` (`EXTENSION_PRICE_FIELDS` strips only five), and his number = price × 0.88–1.04 × ±6% × length.
- The waiting rule's market figure, or "he is $X short".
- The range, the "lands" verdict (`lastOffer.lands`), "The top of the range will sign him", or any band, dot or prefilled salary from the range, if the screen is meant to hide the acceptance band. The range always contains his number, so it *is* the band.
- Exact priority values or bars (`priorities[].value` is the hidden weight / 100).
- That the agency's style is his priority ("Security first"). It is a hash of his id.
- That money, winning or market priorities change what he accepts ("he values winning, so your record matters more"). They don't.
- "X raised its offer", "X improved its bid", or that a rival is "warming". AI bids never change; only the bar moves.
- That a "not serious" answer means the same offer can never win. As a standing bid it can win days later.
- That a lower opener or typing first earns a better price.
- That same total means same value across paths, or that he prefers a path for personal reasons.
- Talks `brief.comparables`, or wire comparables, as "comparable contracts". They are filtered by his hidden ask.
- That Joksimovic leaves next summer, or that a future cap crossing proves a player can't be kept.

## Engine candidates (noted only, not changed)

- A structured refusal field (`money` / `asked_out` / `window` / `ineligible`) on talks and room rows. Today asked-out is only distinguishable by the headline text.
- Strip `extension_price_millions`, `extension_market_millions`, `market_ask_millions` and `projected_aav_millions` from `contract_talks_panels`.
- Comparables: use only the new deal's seasons (drop pre-extension years).
- Talks comparables: don't select by the hidden ask.
- The lowball verdict on the market contradicts the falling bar: the "not serious" offer later signed.
- Agency style text versus real priorities.
- Alphabetical tie-break in the ask reply.
- Priorities are rebuilt, not stored, so "learned" values can drift.
