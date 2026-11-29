# CONTRACT-TALKS: negotiating extensions and free-agent deals

Progress: 6/7 - the user approved the mock-up's look (2026-11-29); next is the engine design behind it, then the parked price bugs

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
- Sections 2 to 5 below are the first draft. Where they differ from this list (visible dots for offers left, one-sitting talks), this list wins.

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

## 2. Proposal

Nothing in this section exists yet.

### 2.1 What you see and what stays hidden

| | Today | Proposed |
|---|---|---|
| His asking price | Shown | Shown (unchanged). It is his opening position. |
| **His number** (the least he signs for) | Shown exactly | Hidden |
| **Expected range** | None | Shown: a band on the salary slider that **always contains his number**. Narrower for your own players, wider for outside free agents. |
| **Offers he will answer** | Unlimited | Shown as 2 to 4 dots. Patient players have more; a free agent with several suitors has fewer. |
| Live "Will He Sign?" | Exact yes or no | Replaced by where your offer sits: below his range, low in it, high in it, or at the top. |

His number is not at a fixed place in the range. It can be anywhere between a fifth and four fifths of the way up, so the middle of the band is not the answer.

### 2.2 What happens when you make an offer

1. **At or above his number: he signs.** You pay what you offered. You never learn how much lower he would have gone.
2. **Inside the range but under his number: he counters.** He names a salary between his last position and his number. The closer your offer was, the further he comes down. It costs one dot.
3. **Below the range: he does not counter.** It costs two dots.
4. **No dots left: talks end.**

Three promises that keep it fair:
- **The top of the range always signs him**, if the deal is legal.
- **His counter stays good until talks end.** You can accept it at any point.
- **He never raises a counter**, and nothing happens that the dots did not warn you about.

The range tightens as you go, honestly: an offer he refused becomes its new bottom, and his counter becomes its new top.

**The choice each round.** Offer high and you close quickly but may overpay without ever knowing. Offer low and you may land a bargain, or you spend a dot for a small concession. On the last dot the choice is plain: take his counter, or make one more offer and lose the talks if it falls short.

### 2.3 Worked example

Zubac asks $19.9M. The page shows a range of $16.4M to $19.6M and three dots.

- You offer $17.0M. He counters at $19.5M. Two dots left. Range now $17.0M to $19.5M.
- You offer $17.8M. That was closer, so he comes down further, to $19.0M. One dot left. Range now $17.8M to $19.0M.
- Now you either take $19.0M, or offer once more. If your offer reaches his number (which was $18.1M), you sign for less than his counter. If not, talks end.

(Numbers follow the starting values in 2.7.)

Today the same page says "Signs with you from $16.7M" and you click the button.

### 2.4 When talks end without a deal

| Situation | What happens | When you can talk again |
|---|---|---|
| Extension, during the season or summer | "Talks are off." | After 30 days (the same pause trade talks use), with his number up 3%. On his deadline day one last round is always open. |
| Extension, talks fail a second time in one window | "He will wait for free agency." | Not this season. He reaches your re-signing window next June. |
| Your own free agent in the June window | He tests the market. You keep his Bird rights. | When the market opens, against rival bids. |
| Open-market free agent | Your last offer can stay on the table overnight (2.5). | The next day. Two failed talks with one player in a summer and he stops listening to you. |

### 2.5 Free agents on the open market

His number here is today's price from the existing rule (today's bar and the best rival bid). The math does not change; it is hidden and shown as a range.

Two changes specific to the market:
- **Rival bids show the team, salary and years, and a mood** (weighing bids, ready to sign). The interest scores and the day's bar are no longer printed, because with them you could work out his number.
- **An offer he has not accepted can stay on the table overnight.** It then competes with rival bids at the end of the day under the same rule they do, and holds your cap room until it is settled or you withdraw it. Because his bar drops every day, an offer refused today can win tomorrow, unless a rival gets there first. The text-mode game already works this way.

When no salary wins him today (a rival leads, or it is too early), the page says so in words, as it does now.

### 2.6 What stays exact

- Cap rules, payment routes, Bird rights, hard-cap and tax tables, the luxury-tax bill.
- What a contract shape is worth to him (a player option, an extra year, no guarantee). These are how you sweeten an offer without adding salary, so they need to be readable.
- A player who asks for about the minimum salary signs for it with no talks. Fifteen camp signings should not each become a three-round haggle.

### 2.7 Starting values, to be tuned

| Setting | Starting value |
|---|---|
| His number, extensions and the June window | 86% to 100% of his ask, moved by your team's context (role, record, loyalty) instead of the fixed swing. Never below the pay-cut bar (decision 2). |
| His number, open market | Today's rule, unchanged |
| Range width | 16% of his ask for your players, 22% for outside free agents |
| Dots | 2 to 4, mostly 3 |
| His concession per counter | 12% to 40% of the remaining gap, larger for closer offers |

A paper sketch of this rule over 40,000 made-up talks (`scripts/research/contract_talks_sketch.py`):

| Way of bargaining | Pays, share of his ask | Talks collapse |
|---|---|---|
| Pay his ask at once | 100% | Never |
| Offer the top of the range | 98% | Never |
| Haggle, then take his counter | 95-96% | Never |
| Haggle, then gamble the last dot | 93% on the deals made | About 1 in 6 |
| Gamble low on the last dot | 93% on the deals made | About 1 in 4 |
| Lowball every time | No deal | Always |

For comparison, today every extension is 78-90% with certainty. The sketch also shows a weakness to tune: the last-dot gamble saves only about 2% of his ask for a real chance of losing the talks. Slower concessions or a wider range would raise the stakes. These values are a first guess, not a result, and get set in slice 1 against real players.

---

## 3. Effects

### 3.1 AI negotiations

**Proposed for the first version: AI teams keep their current rules.** Player-against-AI-team outcomes stay exactly as they are, so extension counts, payrolls and taxpayers do not move, and no random-number stream changes.

Two things move toward one rule for everyone:
- Your extension price obeys the same pay-cut rule AI teams face (decision 2).
- Your standing free-agent offer is settled by the same end-of-day rule as AI bids (2.5).

Later, and only if the measurement in slice 5 shows a clear gap either way, AI teams could run the same talks with a simple bidding habit. That would change AI results and needs its own approval.

### 3.2 Game balance

- **Your payroll rises to something like an AI team's.** Extensions move from 78-90% of ask toward 93-98%. Today, extending all nine eligible Indiana players at the shown price saves $22.5M a season against their asks; most of that goes away.
- **Stars on large contracts can no longer be extended at half pay.** With the pay-cut rule, Haliburton and Towns wait for the re-signing window, where the top players ask a star price (the rule that has Jokic ask $61.8M). You keep Bird rights, so you can still pay him.
- **Losing a player becomes possible through your own choices.** Two failed extension talks send him to free agency.
- **Skill shows.** Careful bargaining lands a few percent above his number; today everyone lands exactly on it.

### 3.3 Project rules

- **What you see matches what the engine uses.** The range always contains the real number, the dots are the real count, and a counter is an offer he really signs. A test checks each of these. Nothing shown is invented; some precision is withheld. This reverses one thing the "honest extensions" pass did on purpose (it printed the exact price), so I want your explicit yes.
- **Scorecards.** AI rules do not change in slices 1-4, so the betting-odds test and the real-stat scorecard cannot move. Slice 5 confirms AI extensions and a simulated month are identical before and after.
- **Speed.** No cost while simulating. The pages do the same work as now.
- **Determinism.** His number and dots come from the save's seed, the player, the team and the window. No shared random stream is used.

### 3.4 Known limits

- His number is seeded, so reloading a save and replaying the talks shows the same answers. Someone who reloads can learn it.
- A player who does arithmetic on the size of his counters can narrow the range faster than the page shows. Small random variation in the concessions blunts this; it does not remove it.
- Offer sheets and staff hiring also print an exact price. Both are left as they are in this design.

---

## 4. Implementation plan (after approval)

**Before starting:** Codex has uncommitted work on the extension page in its playtest worktree (`gui/app.js` extension functions, `gui/extension-window.css`, `app_actions.py`, `tests/honest_extensions.test.cjs`). Slices 2-4 touch the same code. They start after that work is merged, or Codex's task hands those functions over.

| Slice | What | Files | Checks |
|---|---|---|---|
| 1. Talks engine | His number, range, dots, responses, the talks record kept in the save. No screen changes and no behaviour change yet. A tuning script runs bargaining styles over real players and prints the table from 2.7. | New `src/nba_gm_data/contract_talks.py`, new `tests/test_contract_talks.py`, `scripts/research/` | Range always contains his number; top of range signs; a counter never rises and always signs; lowball costs two dots; same seed gives the same talks |
| 2. Extensions | Submit goes through the talks. Pay-cut rule and context-based number. Page data drops the exact fields and gains range, dots, counter and history. Range band on the slider, a talks strip in place of "Will He Sign?". Text-mode room uses the same functions. | `app_actions.py` (extension room and submit), `play.py` (text-mode room), `gui/app.js` extension functions, `gui/extension-window.css`, extension tests | Updated payload and browser tests; play it in the preview game on a copied save |
| 3. June re-signing window | The same one-on-one talks for your own free agents; failed talks send him to the market. | `play.py` and `app_actions.py` offer functions, `gui/app.js` offer builder | Free-agency room tests |
| 4. Open market | Range in place of the exact price; rival bids without scores; talks per day; standing overnight offer that holds cap room; "Fits our room" filter on the range. | Same as slice 3, plus the end-of-day settlement in `play.py` | Free-agency bid tests; one summer played by hand |
| 5. Tune and compare | Run the bargaining styles against what AI teams pay for the same players over two hands-off seasons on the Azure pool. Confirm AI results are identical before and after. Set the values in 2.7. | Scripts, the constants in `contract_talks.py` | Full suite; browser tests |

Slices 1 and 5 are engine design work for the main model. Slices 2-4 are mostly screen work and can run on the cheaper model once slice 1 fixes the page data.

Slice 2 alone answers the complaint you raised and can ship before the rest.

## 5. Decisions for you

1. **The core mechanic:** range, dots and counters as in 2.1-2.4. *Recommended: yes.*
2. **Pay-cut rule for your extensions**, the same one AI teams face. Stars on big deals then wait for the re-signing window. *Recommended: yes, and fix this even if you reject everything else.*
3. **Your extension price moves from 78-90% of his ask to 86-100%**, driven by role, record and loyalty instead of a fixed per-player swing. *Recommended: yes.*
4. **Standing overnight offers in free agency** (2.5). *Recommended: yes, as slice 4.*
5. **AI teams keep their current rules for now**, with a measured comparison before any change. *Recommended: yes.*
6. **Should a lowball to your own player cost him a little morale?** *Recommended: not in the first version. Keep the consequences inside the talks until you have played it.*
7. **Withholding the exact price** reverses the "honest extensions" choice (3.3). *Needs your explicit yes.*
