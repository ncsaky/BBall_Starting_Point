# CONTRACT-TALKS: negotiating extensions and free-agent deals

Progress: 4/5 on free-agent talks - engine and screen built and committed on the branch; waiting for the user's go-ahead to merge. Extensions are complete and merged.

**TL;DR**
- Today the game tells you the exact salary a player signs for, has a button that fills it in, and forgets every offer he refuses. There is nothing to negotiate.
- Proposal: show a salary **range** that always contains his real number, give him a visible number of **offers he will answer**, and let him **counter**. His counter stays good until talks end, so there is always a safe exit; pushing past it is the gamble.
- Along the way I found a bigger hole than the one you reported: your extension price is 10-22% below his asking price for every player and skips the "no pay cut" rule AI teams obey. Tyrese Haliburton (paid $55.7M) extends with you for $25.7M. This needs your decision whether or not the new talks are built.

Status: **design for review. No game code changed.** Branch `claude/contract-negotiation-design-1a4707`.

## Direction from the user (2026-11-28, after reading the first draft)

- **Feel first.** The user wants negotiating to be engaging; the price bugs in 1.7 are parked for later and must not be forgotten.
- **Agreed:** promises as part of an offer (role, minutes, no-trade); talks that run over several days; an assistant GM range before talks; several ways to open (ask the agent, make an offer, final offer, wait); patience shown as a mood scale with no visible count of offers; four endings (signs happy, signs grudging, talks pushed back, talks over until something major changes); other teams and league events moving leverage during talks.
- **Morale:** the user wants talks linked to player and team morale. My proposal, not yet confirmed by the user: his mood stays inside the talks and turns into lasting morale at the ending, not on every click. A quick check found morale is tracked and shown but not read by the game simulation, so "affects performance" is a separate engine decision.
- **Agencies:** a temporary version with four made-up agencies assigned to players at random (Apex Sports Group, Marquee Management, Banner Basketball, Cornerstone Sports). Real agency data is a later task.
- **This pass:** front end only, sample data, no engine or server wiring. The user will judge it from screenshots. Files: new `gui/contract-talks.js`, `gui/contract-talks.css`, `tests/contract_talks.test.cjs`, two lines in `gui/index.html`, one guarded hook in `gui/app.js`. It shows only with `?talksdemo=1`. Screenshots: `output/contract-talks/screenshots/`. Preview server: `talks-preview` (port 8781) in `.claude/launch.json`.
- **Mock-up state (2026-11-28):** ten states built and shot at 1440x900 (before, asked, waiting, counter, rival, warning, signed happy, signed grudging, on hold, over), plus the Cap tab and a hover shot. Built by a Sonnet worker from the coordinator's spec, two review rounds. Browser tests 491: 490 pass, 1 skipped, 0 fail. The data shape a later pass wires to the server is documented at the top of `gui/contract-talks.js`. Known gaps: comparable deals show placeholder names; the coordinator reviewed stills only, not the animations in motion; no window size other than 1440x900 was checked.
- **User's notes on the first mock-up (2026-11-29), being built as round 3:** keep the message thread, the priority bars, the leverage bar and the signing screen. Change: the two look-alike meters (relationship becomes a labelled word; the scale is titled "His patience"); no dollar figures for rival teams, only interest levels; the opening choices become real buttons with their explanation beside them; a status block that says whose turn it is and what each side has on the table; promises the user controls (no-trade this season, player option, a minutes promise the user sets; no fixed "30+ minutes", no "starting role"); the four-year payroll chart on the signed screen; "what would bring him back" as rows the user can act on; the range graphic replaced by a chart of what he would sign for at each contract length.
- **Round 3 built (2026-11-29):** all eight notes applied; the signed screen uses the game's own payroll chart function (`salaryHorizonChart`, called from the new file, `app.js` unchanged). Browser tests 491: 490 pass, 1 skipped, 0 fail. Rough spots: on the signed screen the morale bars are squeezed beside the payroll chart; the animation stills are from round 1; only 1440x900 checked.
- **New mechanic idea from the user (2026-11-29), for the engine design later:** his price depends on the contract length. A player might take one year only for a lot of money; some lengths he will not take at all; one length he prefers. The mock-up shows this as a range per length. Today's engine has a preferred length and a value factor for shape, not a separate price per length.
- **Open question for the user:** "Starting role" was dropped as hard to define. The game does let the user set the starting five, so "in the starting five" could be a promise the game can check. Not decided.
- The first draft's proposal (visible dots for offers left, talks in one sitting) was replaced on 2026-11-29 by part 2 below. The first draft is in git history (commit 3a095686).

## Build state (2026-11-29)

- **Built for extensions:** `contract_talks.py` (engine), actions `contract_talks_room`, `contract_talks_act`, `contract_promises`; the Contract talks tab replaces the Contract Extension tab for extension-eligible players of the user's team (`?talksdemo=1` still shows the sample-data demo).
- **Checked by the coordinator:** engine tests 32 pass; existing extension and AI-extension tests pass; browser tests 498 run, 497 pass, 1 skipped; a Josh Hart extension played on the real screen (ask, offer, counter, signed; contract and morale written); real day advances with talks open (the window closing ends talks cleanly).
- **Not yet confirmed in a live run:** an answer that arrives a day or more after the offer (new saves start on the extension deadline day, when he answers at once; unit tests cover it); a broken no-trade promise on a real save through the trade room.
- **Promise mark and trade warning (built 2026-11-29):** an amber mark after the name on the roster, trade lists and his page; a warning line in the trade room that does not block; a confirm line; a message after. A promise was broken in the preview game (Hart to Brooklyn) and another Banner Basketball client then showed Relationship: Broken. Browser tests 503 run, 502 pass, 1 skipped.
- **Merged into main on 2026-11-29.**
- **Carried over from the old tab (2026-11-29):** the picker is Offer | Cap | Analysis. Cap is the old full cap table for the offer in the builder; Analysis is the old panel (Ability, Contracts, Succession, If He Leaves), both drawn by the game's existing extension functions across the centre and right columns. The room action sends their data as `panels`, without the old price fields.
- **Still to do:** no comparable-deal dots (the server sends none yet); a player who waits for free agency still shows a range chart; accepting an incoming AI offer or a Finder deal that breaks a promise was not played (the Builder path was); June re-signing and open-market talks; short talks for small deals; tuning against AI prices. ("Every team is Strong" was checked and is accurate for Hart and McBride.)

## Free-agent talks: build state (2026-11-29)

- **Built:** engine (`contract_talks_fa.py`, kinds in `contract_talks.py`, hooks in `play.py` and `app_actions.py`, action `contract_talks_quote`) and screen (the Contract talks tab replaces the signing page for your own free agents in June and unrestricted free agents on the market; picker Offer | Paid | Cap | Other; "How you pay", salary path and guarantee in the builder; leave on the table and withdraw; rivals as interest levels in the tab, the room's table and its rival list).
- **Checked:** browser tests 512 run, 511 pass, 1 skipped; core Python set plus the talks and free-agency modules pass; a market day with no user talks is unchanged. Played on a copy of the Boston save: Garza re-signed in June through talks; Gray's standing bid won on market day 3 (engine run); a standing bid placed and shown in the browser.
- **Not seen in play:** an outside free agent's standing bid winning or losing (Boston can only pay outsiders the minimum in the test save); "He signed with X" and "He will test the market" were drawn from test data, not reached.
- **Known gaps:** a talks view takes about 1.6 to 2.7 s on a large save (the old room about 1 s); the first view after loading about 9 s; day-one market prices are 120-125% of ask so most lengths read "Not today"; June's "tests the market" ending is never visible because the market opens in the same step; restricted free agents and near-minimum players keep the old signing page (which still shows an exact price).

## Objective and boundaries

Design a negotiation for contract extensions and free-agent offers that has uncertainty and meaningful choices, stays understandable and fair, and does not upset AI teams or the scorecards. This file is the whole deliverable. Building starts only after the user approves the decisions in section 5.

Files this task touches: this file, `docs/agents/BOARD.md` (one row), `scripts/research/contract_talks_sketch.py` (a paper sketch of the proposed rule; it imports no game code).

## Resume state

- Traced: extension and free-agent decision rules, every screen that shows a price, AI team paths.
- Measured on copied saves (Indiana, New York, Philadelphia, Washington preseason; Boston re-signing window): section 1.5.
- Not measured: open-market prices. My test save would not leave the re-signing window in a hands-off run, so section 1.3 is read from the code only.
- Next: the user's answers to section 5, then slice 1 of section 4.

---

## 1. How it works today (established)

Everything in this section is the game as it is now, read from the code and checked where noted.

### 1.1 Extensions for your players

- **His asking price** is the contract model's market salary for him.
- **His price from you** is a fixed share of that ask: between 78% and 90%, set by a per-player swing that never changes. Team fit is meant to move it, but it is never filled in for extension candidates, so everyone gets the neutral value.
- He signs the moment your first-season salary reaches that price. One dollar under and he refuses. The answer is the same every time.
- A refused offer leaves no trace. You can offer again at once, as often as you like. The refusal message states the exact salary he needs.
- Limits that do exist: $1.8M minimum, every season under the hard cap, the league's first-year limit, no deal past his planned retirement. Contract shape (rising or flat salary, an option, no guarantee) changes what the offer is worth to him by a stated percentage.

### 1.2 Your own free agents in the June re-signing window

- No rival may bid. He signs when his interest in your offer reaches a fixed bar.
- Interest is salary against his ask (most of it), contract length against the length he prefers, and your team's context: his projected role, team record, position need, market, and loyalty to his own team.
- For his own team the context is usually good enough that the bar is met at **90% of his ask**, which is a hard floor. Both Boston players I checked sat there (a sample of two).

### 1.3 Free agents on the open market

- Same interest formula. The bar starts high and falls every day (for a starter: 88, 80, 72, 62, 48 over five days). His ask rises 4% a day with three or more bids and falls 3-10% a day with fewer.
- Your offer is judged **on the spot**: it must reach today's bar and beat the best rival bid. If it does, he signs immediately. Rival bids are settled at the end of each day.
- Refused offers have no effect and no limit. (The text-mode game limits you to three offers on day one and six on day two and keeps your offer in the market overnight. The windowed game does neither.)

### 1.4 What the screens show you before you offer

| Screen | What it reveals |
|---|---|
| Extension page | Market ask. "Signs with you from $X" (exact). A "His price" button that sets your offer to $X. A live "Will He Sign?" answer with "You are $Y short" and a meter where 100% signs. |
| Free-agent offer builder | The same four things, with the exact price for each contract length and for a non-guaranteed deal. |
| Free-agent table | His ask and its daily change. A "Fits our room" filter that uses the exact price. |
| Rival bids list | Each rival's salary and years, its interest score, and the bar he needs today. |
| After a refusal | "He needs $X." |
| Offer sheets for restricted free agents | "He wants at least $X a year now." |

The exact numbers are also sent to the browser in the page data (for example the exact price for every contract length), so hiding them means changing what the server sends, not only what is drawn.

### 1.5 Measured

Extensions, all 19 eligible players on four teams:

| | Share of his asking price |
|---|---|
| Lowest | 78% |
| Middle | 84% |
| Highest | 90% |

Examples (per season): Towns asks $33.8M, signs for $26.5M. Haliburton asks $32.0M, signs for $25.7M. Siakam asks $29.1M, signs for $26.2M. Zubac asks $19.9M, signs for $16.7M.

### 1.6 What AI teams do

- **Extensions:** the team opens below its limit and raises its offer over up to three rounds. The player accepts on a weighted score (money, role, winning, security, loyalty, market, fit). Then a rule you are not subject to applies: **he will not extend for a pay cut**. Under 31 the new deal must average at least 95% of his current salary; from 31 on, 80%. If that bar is more than 1.45 times the model's price, he waits for free agency.
- **Free-agent bids:** each team bids blind, between 90% and about 114% of his ask on day one (a little higher each later day), and waits for the end of the day. It never sees his price.
- **Restricted free agents:** the team steps its offer down until the owner will pay; he takes what reaches his number.

Applying that pay-cut rule to the same 19 players (my calculation of the rule, not a simulated AI negotiation):

| Player | Paid now | You pay today | An AI team would pay |
|---|---|---|---|
| Haliburton | $55.7M | $25.7M | No extension; he waits for free agency |
| Towns | $61.0M | $26.5M | No extension; he waits |
| Siakam | $52.3M | $26.2M | At least $41.8M |
| Nembhard | $21.0M | $11.1M | At least $19.9M |
| Zubac | $21.8M | $16.7M | At least $20.7M |
| Players on small deals (Bona, McBride, Huff) | $2.5-4.0M | 80-86% of ask | The pay-cut rule does not bind; the price comes from the team's own offer rounds (not measured) |

### 1.7 Three separate problems

1. **Full disclosure.** The exact price, a button for it and a live verdict. This is the one you reported.
2. **No memory.** Even with the price hidden, unlimited free retries would let you find it by trial.
3. **A lower price for you than for AI teams.** A fixed 10-22% discount and no pay-cut rule. This is a balance hole on its own. Hiding the price would not fix it.

A related known issue sits underneath: the contract model prices stars too low (the board already lists "stars signing for about $16M in free agency"). That is a separate task. This design does not depend on it and does not hide it.

---

## 2. The talks engine (design, 2026-11-29)

Nothing in this part exists yet. It is the rule set behind the approved mock-up. The user asked for it to be designed and then built by sub-agents without a second review round, so section 2.12 lists the choices I made on their behalf. Any of them can be reversed.

### 2.1 The one idea

**Every dollar you squeeze costs goodwill.** He has a number he will sign for. You can find it by haggling, but haggling wears his patience, takes days in which the league can move against you, and decides whether he signs happy or grudging. Paying a little over his number, or closing quickly, buys a happy player and a warmer agency. Squeezing to the last dollar buys a cheaper contract and a shorter fuse next time.

### 2.2 What is hidden and what is shown

| Hidden (kept on the server) | Shown |
|---|---|
| **His number** for each contract length | The assistant GM's **range** for each length. It always contains his number. |
| **His patience**, 0 to 100 | One of five words: Patient, Open, Cooling, Short, Done |
| What each promise is worth to him | "How it lands": Below his range, Low, Fair, Strong. Worked out from the range only. |
| His full list of priorities | The priorities you have learned so far; the rest show "?" |

Nothing shown is invented. The range, the patience word and every league event in the thread come from the engine's real values and real league events.

### 2.3 His number

One rule for all three kinds of talks, so the user no longer gets a different price from AI teams.

- **Start:** his asking price (the contract model's market salary, as today).
- **Your team's pull** moves it between 88% and 104% of the ask: his role and minutes with you, your record, how long he has been with you, whether you are contending or rebuilding. This is the same team-context score free agents already use. It replaces the fixed per-player swing that gave every extension a 10-22% discount (bug 3 in 1.7).
- **Leverage** moves it up to 6% either way (2.7).
- **No pay cut** (extensions only): never below 95% of his current salary if he is under 31, 80% from 31 on. If that bar is more than 1.45 times his asking price he will not extend and waits for free agency, exactly as with AI teams today (the second half of bug 3).
- **Open-market free agents** keep today's price rule (today's bar and the best rival bid); it is only hidden behind the range.

**By contract length** (the user's idea). His number is set for the length he prefers and changes for others:
- Shorter than he prefers: he wants more per season, by 2% to 8% for each missing year. The size follows how much he values security.
- Longer than he prefers: a veteran (30 or older) gives a small discount for the extra security, up to 2% a year. A young player who is still improving wants more, about 3% a year, because a long deal locks him below what he expects to be worth.
- Past his planned retirement: "Not interested". Over his legal maximum: the length is closed and says so.

### 2.4 The range you see

- A band around his number for each length, 16% of his ask wide for your own players and 22% for outside free agents. His number sits anywhere from a fifth to four fifths of the way up, so the middle is not the answer.
- It tightens when you learn something: asking what he wants removes a third of it, an offer he refuses becomes its new bottom, and his counter becomes its new top.
- A good relationship with his agency narrows it by a quarter; a strained one widens it by a quarter.
- **The top of the range always signs him** if the deal is legal. If a league event changes his number, the range moves on screen first.

### 2.5 Opening

| Opening | What it does | What it costs |
|---|---|---|
| Ask what he wants | Shows two or three of his priorities and the length he prefers; tightens the range by a third | A little patience. An agency that plays hard ("Top dollar") tells you less. |
| Make an offer | Starts the exchange | Nothing by itself |
| Final offer | He can only say yes or no. A player with little patience or weak leverage accepts up to 3% under his number. | A no ends the talks: on hold if the offer was in his range, over if it was below it. |
| Wait for his call | When his leverage is weak or falling (no suitors, an injury, his deadline close), he may call first, and he opens lower. | Each week of silence costs a little of his contract satisfaction, more for a player who values loyalty or role. At his deadline he is gone. |

### 2.6 The exchange

One offer is live at a time. His answer comes the same day or up to three days later, depending on his agency and his patience. On his deadline day he answers at once.

| Your offer | His answer | Patience |
|---|---|---|
| At or above his number | He signs | — |
| In his range, under his number | He counters. The closer you were, the further he comes down (12% to 40% of the remaining gap). | Drops with the size of the gap: about 10 points for a near miss, 25 or more for a wide one |
| Below his range | "That's not serious." No counter. | Drops 30 |
| A promise he values | Counts toward the offer's worth, and shows you a priority you had not learned | — |

Rules that keep it fair:
- **His counter stays good until the date shown on it** (seven days), even if his leverage improves in the meantime. After that he may reprice.
- **He never raises a counter** while it stands.
- **One warning before he walks.** He says he is Short before talks can end, except after a final offer, which you chose.
- When patience reaches Done, talks end: on hold if you were bargaining in his range, over if you lowballed.

### 2.7 Leverage and the league

Leverage is the bar on the screen and it is not decoration: it is the summary of what pushes his number and patience.

- **His side:** teams likely to want him next summer (the engine's existing team-fit ranking, shown as Strong, Some or Watching, never as money); teams that have asked about him in the trade market; a hot month.
- **Your side:** how good his replacement on your roster is; his age; an injury; a cold month; a market that has dried up.
- **During talks** the daily update can add a line to the thread and move the bar, his number and the range: a comparable player signs, a suitor spends its room elsewhere, a team asks about him, he gets hurt, your team goes on a run. Each line is a real event in the save. If nothing happened, nothing is shown.

For open-market free agents, rival bids are real bids. The offer builder shows the team and its interest level; the exact rival salary is no longer printed (see 2.12, choice 6).

### 2.8 Promises

| Promise | Worth to him | How the game holds you to it |
|---|---|---|
| Minutes: "at least N a game" | Up to 6% of his number, by how much he values role and how far N is above what the coach would give him anyway. Promising what he would get regardless is worth almost nothing. | Checked each month on the minutes he actually played, with a two-minute allowance; months he was hurt do not count. One miss: his agent says so and his role satisfaction drops. Two in a row: the promise is broken. |
| No-trade this season | Up to 4%, by how much he values security and loyalty | **Not a block** (user, 2026-11-29: "let the user make the choice"). He carries a mark, and the trade room warns you when he is picked as an asset. Trading him anyway breaks the promise: the locker room's morale drops, every teammate's confidence in the team drops, and the relationship with his agency is broken until the end of the following season (its other clients start talks colder and tell you nothing when asked). AI teams may still offer for him; the offer carries the same warning. |
| Player option on the last season | The value the game already gives a player option | Written into the contract, as today |

When you set a minutes promise, the page shows the coach's current projection for him, because the coach, not you, decides playing time game to game. A broken promise costs his contract and role satisfaction, moves the agency one step toward Strained, and starts his next talks at lower patience.

"In the starting five" could be added later: the game lets you set the starters, so it can be checked. It is left out for now at the user's request.

### 2.9 Endings and morale

| Ending | When | What changes |
|---|---|---|
| **Signs happy** | No lowball during talks, and either you paid 2% or more over his number or his patience was still Open or better | Contract satisfaction up strongly, overall morale up a little; team morale up a little if he is one of your top five in minutes; agency one step warmer |
| **Signs grudging** | He signed, but at his floor after long haggling, or after a lowball | Contract satisfaction down a little; his next talks start with less patience; agency unchanged |
| **On hold** | Patience ran out while you bargained in his range, or a final offer in his range was refused | Talks reopen in 30 days, or on his deadline day if that comes first, with his number up 3%; contract satisfaction down a little |
| **Over** | Patience ran out on a lowball, a final offer below his range was refused, or talks went on hold twice | Contract satisfaction down sharply; agency one step toward Strained. An extension candidate goes to free agency next summer (you keep his Bird rights). A free agent will not sign with you this summer. |

**What reopens talks that are over** (the rows on the screen, each checkable):
- A bigger role: his minutes over the last month are at least four above what they were when talks ended.
- A deeper run: your team wins a playoff round it had not won when talks ended.
- A clear overpay: an offer at least 15% over the top of his last range is always heard.
- His market collapses: he calls you.

**What morale does.** Today the game tracks morale (overall, role, team confidence, contract satisfaction) and shows it, but nothing reads it: not the game simulation, not player decisions. In this design it starts to matter inside the front office only: his contract and role satisfaction set his starting patience and nudge his number in later talks, and team morale is part of your team's pull. It does **not** change how anyone plays. Making morale affect games is an engine change with its own evidence question and both scorecards at stake, so it is left as a separate decision.

### 2.10 Agencies (temporary)

Four made-up agencies, assigned to each player by a fixed rule from his id so he always has the same one: Apex Sports Group (top dollar), Marquee Management (big markets), Banner Basketball (winning first), Cornerstone Sports (security).

- **Style** changes manner, not the player: how fast they answer, how much they tell you when asked, how quickly patience wears. Top-dollar agencies answer slowly and tell you less; security-minded ones concede faster for extra years.
- **Relationship** with each agency (New, Good, Strained) is stored per team and shared by all its clients. It moves on endings and broken promises, and it changes the width of the range and his starting patience.
- Real agencies and client lists are a later data task.

### 2.11 How much talking each player gets

- **Full talks:** a player whose ask is $8M or more, or who is in your top eight in minutes.
- **Short talks:** everyone else above the minimum. One offer, and he answers yes or with a single take-it-or-leave-it number.
- **No talks:** a player who asks for about the minimum signs for it in one click.
- A "have the assistant GM handle it, up to $X" button is planned for a later slice.

### 2.12 Choices I made for the user (reversible)

1. A happy signing needs a margin or a quick close (2.9). This is the central trade-off.
2. ~~The no-trade promise is a hard block.~~ Reversed by the user on 2026-11-29: it can be broken, with a warning first and real consequences after (2.8).
3. The minutes promise is judged on minutes actually played, with the coach's projection shown when you make it.
4. Morale affects later talks, not game results.
5. His counter expires after seven days and league events can reprice him.
6. In the free-agent room, rival bids will show the team and an interest level, not the exact salary. This changes an existing screen and is not built in the first pass.
7. The parked price bugs are fixed inside the new rule (2.3): no fixed discount, and the pay-cut bar applies to you.
8. AI teams keep their current rules (3.1).

### 2.14 Free agents: the June window and the open market (design, 2026-11-29)

The same screen and the same rules as extensions (range, patience, openings, counters, promises, endings), with the differences below. The user asked for this to be built; the choices marked "my choice" are mine and reversible.

**Who gets talks.** Your own free agents in the June re-signing window, and unrestricted free agents on the open market. These keep the current signing page for now (my choice): a player who asks for about his minimum salary (one click is enough), another team's restricted free agent (offer sheets have their own rules), and two-way, camp and sign-and-trade deals.

**The June window (only you may talk to him).**
- One-on-one, like an extension. His asking price is his free-agent market ask.
- His number: the ask moved by your team's pull (88% to 104%) and his leverage (up to 6% either way). There is no pay-cut bar: he is a free agent and the market sets his price. Today every one of your free agents signs at 90% of his ask; that fixed floor goes.
- Leverage reads the teams likely to bid when the market opens.
- Answers come the same day or the next. The window is short, and on its last day he answers at once.
- **If talks end without a deal, or the window closes, he tests the market.** You keep his Bird rights and can bid there. A lowball in June carries over: he starts the market with less patience for you.

**The open market (rivals are bidding).**
- His number today is the price the game already uses for the market: what your offer must reach to clear today's bar and beat the best rival bid. The math is unchanged; it is hidden behind the range. The bar drops each day, so his number and the range move each morning.
- An offer at or above his number **signs on the spot**, as today.
- An offer in his range but under his number gets a counter, good for today only.
- **You can leave an offer on the table overnight.** It becomes a live bid, holds your cap room, and is settled at the end of the day by the same rule as rival bids. Because his bar drops daily, an offer refused today can win tonight or tomorrow, unless a rival gets there first. You can withdraw it.
- When no salary would win him today (a rival leads by too much, or it is too early), the screen says "Not today" with the reason; you can still leave an offer standing.
- **Rivals are shown as a team and an interest level, never a salary** (the user's note on the mock-up). Each new rival bid is a line in the thread ("Miami has made an offer"). The free-agent room's table and its Rival bids tab change the same way.
- **He can sign elsewhere.** The thread says so and talks end: "He signed with Miami."
- Patience: reaching Done ends talks with you for the summer. Reopening rows: a clear overpay (15% over the top of his last range) is always heard; if his market dries up (no rival bids and his ask has fallen a tenth) he calls you.
- How you pay (cap room, an exception, Bird rights) is chosen in the offer builder as today, and every offer is checked against the same cap rules.

**Promises** are the same three. Minutes and no-trade count toward what the offer is worth to him.

**Endings and morale** are the same, plus "signed elsewhere". A player who joins you happy starts with higher contract satisfaction; the agency relationship moves as with extensions.

**AI teams** bid exactly as they do now. A standing offer from you is one more live bid in the market, which the market rules already allow for (the text-mode game has always worked this way).

### 2.13 Paper check

`scripts/research/contract_talks_sketch2.py` runs these rules over 30,000 made-up talks. It is not game code and the values are starting points.

| Way of bargaining | Pays over his number | Happy | Grudging | On hold |
|---|---|---|---|---|
| Top of the range at once | 5.4% | 98% | 0% | 1% |
| Ask, then offer high in the range | 2.0% | 85% | 11% | 4% |
| Ask, haggle, take his counter once he is Cooling | 2.4% | 77% | 17% | 5% |
| Squeeze until he is Short, then take his counter | 1.1% | 48% | 41% | 11% |
| Squeeze and never take his counter | 1.0% | 43% | 34% | 23% |
| Lowball | no deal | — | — | talks over every time |

So squeezing saves about four points of salary against paying the top of the range, and costs a happy player half the time and the deal one time in five. Asking first is the efficient middle.

---

## 3. Effects

### 3.1 AI teams

AI teams keep their current rules in this build. Player-against-AI-team results, extension counts, payrolls and the random-number streams do not change, so neither scorecard can move. The user's price moves toward theirs: the same pay-cut bar, and the same team-context score instead of a fixed discount. A later slice measures the user's results against AI prices for the same players and decides whether AI teams should run the same talks.

### 3.2 Balance

- Your extensions cost more: from 78-90% of the ask to roughly 93-104%, depending on how you bargain and how your team pulls him.
- Stars on large contracts can no longer be extended at half pay; with the pay-cut bar some wait for free agency, as they do on AI teams.
- You can lose a player through your own bargaining.
- Promises cost flexibility: trading a player you promised not to trade is allowed but costs locker-room morale and the agency.

### 3.3 Project rules

- **What you see matches what the engine uses:** tests check that the range contains his number, that the top of the range signs, that a standing counter signs, and that the patience word matches the hidden value.
- **Speed:** the daily update touches only open talks (a handful). No cost to a simulated month worth measuring; the build confirms it.
- **Determinism:** his number, patience, answer delays and concessions come from the save's seed, the player, the team and the talks' opening date. No shared random stream is used.
- **Old saves:** talks start empty; nothing is migrated.

### 3.4 Known limits

- Reloading a save replays the same hidden values.
- Morale has no effect on games.
- The old extension and offer actions stay on the server for now, for the text-mode game and for tests; the windowed game stops using them for extensions.

---

## 4. Build plan

Built by sub-agents, reviewed by the coordinator, in this order. One writer per set of files; no more than two heavy jobs on the laptop.

| Slice | What | Files | Model |
|---|---|---|---|
| 1. Engine | The rules of part 2 for **extensions**: his number by length, range, patience, openings, exchange, promises' worth, endings, the talks record in the save. Two app actions: `contract_talks_room` (returns the data object documented at the top of `gui/contract-talks.js`) and `contract_talks_act` (open, offer, take his counter, final offer, step away). Daily update: answers due, counters expiring, league events, on-hold reopening. No-trade block in trade legality. Monthly minutes check. Morale and agency changes at endings. | New `contract_talks.py`; small hooks in `app_actions.py` (two actions and their dispatch), `save.py` (daily update, where expiring trade offers are handled), `transactions.py` (trade legality); new `tests/test_contract_talks.py` | Opus, high effort |
| 2. Screen | Replace the mock-up's sample handlers with the two actions; show the tab for extension-eligible players without the demo flag and stop showing the old Contract Extension tab there; to-do row and assistant GM line when an answer arrives; keep `?talksdemo=1` working for screenshots | `gui/contract-talks.js`, `.css`, the guarded hook in `gui/app.js`, `tests/contract_talks.test.cjs` | Sonnet, medium effort |
| 3. Review | Coordinator: read the diffs, run focused Python tests and the browser tests, play an extension through in the preview game, confirm a month of simulation is unchanged in speed and AI results | — | Coordinator |
| Later | Your own free agents in June; open-market free agents (standing overnight offers, vague rival bids); short talks and the assistant GM handling small deals; tuning against AI prices; real agencies; text-mode game | | |

Not in this build: any change to AI teams, to the free-agent room, or to how morale affects games.

Codex has uncommitted edits to the extension page's functions. Slice 2 does not edit those functions; it only changes which tab is shown.
