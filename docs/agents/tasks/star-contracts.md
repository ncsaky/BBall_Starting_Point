# STAR-CONTRACTS: stars sign for $10M+ less than real stars

Progress: 10/10 - done; middle-class fix committed (section 8)

Owner: Claude (side session, worktree `heuristic-bardeen-f97104`, branch `claude/modest-zhukovsky-9e9df3`). Not pushed,
not merged; the coordinator reviews and merges with the user's go-ahead.

## TL;DR
- **Measured:** in the user's career and in a fresh two-season run, the top 20 players' veteran extensions started at a
  median 74% of the most the rules allowed: **$17M a season short**, where real players of that standing sign for the
  max. The next 20 started at 57%, also **$17M under** what real players of their standing get. Rookie-scale
  extensions were $5-13M short; players ranked 41-60 were $0-7M short. The user's "$10M" was low for the top 40.
- **Fixed:** the top 20 players and All-NBA-level players now get the max with full raises (with the 30% rookie max,
  the 35% supermax and the 105%-of-last-salary rule where they apply). Players ranked 21 to 60 get at least what real
  players of their rank got (90% of their max at rank 21, falling to 50% at rank 60). Below that, nothing changes.
  Checking it in full seasons found three more problems, now fixed: a team that couldn't fit the new price let its
  star go for a $4M deal (it now steps down, never under his old price), AI extensions were priced two cap years too
  early, and an injury rule took Dončić and Wembanyama off the max.
- **Result** (a fresh two-season run, same seed as the "before" run): top-60 veteran extensions now land within
  $0.2M of what real players of the same standing got (they were $7-19M short); the top 40's free-agent and June
  re-signing deals are at their max (Jokić, Giannis, Dončić and Brunson at 35%). Edwards $64.0M (35%), Barnes $56.8M,
  Maxey $54.9M, Tatum $66.2M, Banchero $58.5M. The salary curve sits inside the real 2022-2026 range. **One side
  effect:** more of the money goes to the top, so the middle of the free-agent market is squeezed (14 top-120 players
  signed for under 6% of the cap against 6 before).
- **Middle-class fix (section 8):** a team that can't reach a regular's price now offers the most it legally can (its
  full mid-level, all its room) down to half his price. Ranked 41-120 free agents: deals under 6% of the cap 62% -> 50%
  (real 30%), the median deal 3.6% -> 7.1% of the cap (real 9.2%); Pippen $3.5M -> $17.1M, White $5.4M -> $16.1M. The
  rest is an older problem: by the start of free agency only 4-6 AI teams can legally add a $12M player.

## The user's note (2026-12-10)
"AI GMs and Players sign for less than I think they are worth IRL on the top end. Players (stars are who i am thinking
about) seem to sign for $10M+ less than they would IRL. IRL franchise cornerstones sign usually for the max extension.
Scottie Barnes extending for less than 50M is egregious. Maxey at $44M? Way too low. Jaylen Brown below 40M? Lamelo
below 50$? Anthony Edwards below the Max?" Follow-up (via the coordinator): the $10M was a ten-second guess; measure
how low the top players' extensions really are, and let that decide how big the fix is.

## 1. How low the deals were (the measurement)

**How it was measured.** Every new deal signed by a top-60 player (ranked by the game's on-court value in that save),
in two places: the user's own career (Washington, read from a copy of the save at 2027-10-01) and a fresh hands-off
two-season run (`output/star-contracts/before`, seed 20261126, the code before this change). For each deal:
- **First season**: his salary in the deal's first season and its share of that season's cap.
- **Most the rules allowed**: his max by years in the league (25/30/35% of the cap), the 30% rookie max or 35%
  supermax when he qualified (All-NBA, MVP or Defensive Player of the Year in the last season or two of the last
  three, and for the supermax seven to nine years in the league with the team that drafted him), or 105% of his last
  salary if higher; for a veteran extension also the rule that the first season may be at most 140% of his last salary.
- **Real player of his standing**: what real players of the same standing signed for in 2023-2026 (real deals in
  `data/research/contract_structure_evidence.json`), as a share of their own max so a 25% rookie max and a 35% veteran
  max compare. Standing uses the same yardstick for real and game players: the game's on-court value, with each real
  player ranked in a fresh 2026 save. The real pattern:

| Real players (2023-2026 deals) | Share of their own max | At the max |
|---|---|---|
| All-NBA level when they signed | median 100% | 12 of 17 (Gilgeous-Alexander, Tatum, Brown, Giannis, Mitchell, Embiid, LeBron, Curry...) |
| Ranks 1-20, no recent award | median 100% | 10 of 10 (Davis, Adebayo, Mitchell, Edwards, LaMelo, Haliburton, Holmgren, Cunningham, Mobley, Maxey) |
| Ranks 21-40 | median 82% | 3 of 11 (Murray, Wagner, Barnes; Sengun 22% of the cap, Amen Thompson 21%, Jalen Johnson 19%) |
| Ranks 41-60 | median 61% | 6 of 21 (Butler, Fox, Siakam, Jackson Jr., Banchero; Bane and Reaves 24%) |

**The gaps, by kind of deal** (the user's career and the run together; "short" is the median, in dollars of the
deal's first season and in points of the cap):

| Deal | Ranks | Deals | First season as a share of the most allowed | Short of the most allowed | Short of a real player of his standing |
|---|---|---|---|---|---|
| Veteran extension | 1-20 | 16 | 74% | $17.3M (9.3 pts) | $17.3M (9.3 pts) |
| Veteran extension | 21-40 | 15 | 57% | $23.5M (12.8 pts) | $17.0M (9.3 pts) |
| Veteran extension | 41-60 | 13 | 50% | $27.4M (15.0 pts) | $6.8M (3.7 pts) |
| Rookie-scale extension | 1-20 | 2 | 75% | $12.9M (7.0 pts) | $12.9M (7.0 pts) |
| Rookie-scale extension | 21-40 | 9 | 71% | $12.9M (7.3 pts) | $5.1M (2.9 pts) |
| Rookie-scale extension | 41-60 | 6 | 60% | $16.9M (9.9 pts) | $0.1M (0.1 pts) |
| Free agency (incl. June re-signings) | 1-20 | 4 | 93% | $4.6M (2.6 pts) | $4.6M (2.6 pts) |
| Free agency (incl. June re-signings) | 21-40 | 3 | 55% | $24.1M (13.6 pts) | $14.8M (8.4 pts) |
| Free agency (incl. June re-signings) | 41-60 | 4 | 43% | $35.2M (19.9 pts) | $12.5M (7.1 pts) |

Few top-60 players reach free agency (11 deals, most of them re-signing with their own team in June): stars extend
first, in the game as in real life, so extensions are where most of the gap is. Free agency was already close at the
very top (Jokić re-signed at his max twice) but not below it (Giannis re-signed at 21% of the cap, $24M under his
max; Towns at 18%). The user's examples, from their own career (summer 2027):

| Player (rank) | First season | Most the rules allowed | Short of that | Real player of his standing | Short of that |
|---|---|---|---|---|---|
| Anthony Edwards (20) | $51.5M (28%) | $58.5M (32%) | $6.9M | $54.9M (30%) | $3.3M |
| LaMelo Ball (13) | $44.0M (24%) | $54.9M (30%) | $10.9M | $54.9M (30%) | $10.9M |
| Tyrese Maxey (19), All-NBA level | $44.0M (24%) | $64.0M (35%, supermax) | $20.0M | $64.0M (35%) | $20.0M |
| Scottie Barnes (29) | $34.7M (18%) | $56.8M (30%) | $22.1M | $46.8M (25%) | $12.1M |
| Jaylen Brown (17) | $34.3M (19%) | $68.2M (37%) | $33.9M | $64.0M (35%) | $29.7M |

Every deal is listed in section 6.

## 2. Why

- **Extensions were priced as flat deals, then cut twice.** An extension's price was his open-market price less 5%
  for signing early, treated as the salary of a deal with no raises. When the AI team wrote the deal with yearly raises
  it lowered the first season to keep the same total. A star worth his max started about 15% under it; Edwards'
  price was 95% of his max before raises.
- **No designated maximums.** The game had no 30% rookie max or 35% supermax, so a Maxey or a Cunningham could never
  reach what real All-NBA players of his age get.
- **The next tier's market is lower than the real one.** The contract model prices the players ranked 21-60 from
  their ratings-based tier; most land at 15-20% of the cap where real players of that standing get 20-30%. Brown,
  Adebayo, Towns and Booker were priced as "high-end starters" (about 18% of the cap).
- **Star free-agent bids could go over the max** (no limits on a star's asking price), and the money check then
  refused them.

Found while checking the first version of the fix in a two-season run (section 4):
- **AI extensions were priced for the wrong season.** The AI pass priced an extension for the season after the signing
  date, but the deal starts after his current contract ends; with two years left that is two seasons of cap growth
  (7%) lost, so Barnes, Cunningham and Sengun all started at exactly $53.0M, the max of two cap years earlier. The
  user's own extension screen already used the right season.
- **The injury rule took stars off the max.** The first version left players with a "major" injury risk on the
  ordinary price. A season of ordinary knocks raised Dončić's risk past that line, and his extension fell back to the
  old price ($53.2M, 29% of the cap); Wembanyama and Embiid were over it too.
- **A team that couldn't fit the new price let its player go.** In June, his own team re-signs a player only if his
  price fits its cap and payroll plan. At the higher prices Brunson's, Towns' and Zubac's teams let them go; no team
  had cap room, and they signed for $4-6M on one-year deals (before the change they re-signed for $28-48M).

## 3. What changed

Sized by the measured gaps (the user's ratings are untouched; only prices change):
- **The top 20 and All-NBA-level players get the max** (`max_contracts.py`): a star by the contract model's tier, by
  a recent All-NBA, MVP or Defensive Player of the Year vote, or as one of the league's 20 best by on-court value,
  33 or younger and without an extreme injury risk (real teams pay injury-prone stars the max: Embiid's supermax,
  Klay Thompson's max after a torn ACL, the rookie maxes of Zion Williamson and Ja Morant). His price is the first season of a deal with full 8% raises, at his
  max (no early-signing discount at the max); stars a little under it are pulled up to it (from 80% of it, at it from
  90%).
- **The real maximum rules**: the 30% rookie max and the 35% supermax (award test, years in the league, with the team
  since his rookie deal), 105% of his last salary, and the supermax is free of the 140% rule (real supermax
  extensions rose more than 40% over the last salary: Jokić 2022, Brown 2023, Tatum 2024). The money check and Bird
  rights know the supermax.
- **Ranks 21-60 are paid at least what real players of their rank got**: a share of their max falling from 90% at rank
  21 to 50% at rank 60 (one straight line through the real medians: 80% for 21-40, 60% for 41-60), priced the way the
  free-agent market prices them (first season of a deal with raises). Players over 33 keep the ordinary formula, as
  do players ranked 61st and lower.
- **Free agency**: star and starter asking prices and bids stay between his minimum and maximum salary, and a player
  who asks for his max is offered his max.
- **Your own team's screens** use the same prices: the extension screen and contract talks offer a star's deal with
  raises by default, and a max player's number does not move with length.
- **Extensions are priced for the season they start** (the season after his current deal ends), for AI teams as on
  the user's screen.
- **A team that can't fit his full price steps down** (in June, and when it bids for its own free agent): it offers the
  most its cap and payroll plan allow, never under his ordinary price (the price before this change), and he takes it
  to stay rather than test a market with no cap room. At worst that is the old outcome.
- AI teams still decide: a team pays a max player his max or passes (if his max is more than about 11% over what
  that team thinks he is worth, he waits for free agency).

## 4. Before and after

**Prices on the same fresh 2026 save** (`scripts/star_contract_probe.py`; each player's next deal, starting the season
after his contract ends; first season and its share of the cap):

| Rank | Player | Age | Deal starts | His max | Before | After | Note |
|---|---|---|---|---|---|---|---|
| 1 | Victor Wembanyama | 22 | 2032-33 | $60.8M (30%) | $51.6M (25%) | $71.0M (35%) | 35% supermax |
| 2 | Nikola Jokić | 31 | 2028-29 | $61.8M (35%) | $52.4M (30%) | $63.1M (36%) | max |
| 3 | Shai Gilgeous-Alexander | 28 | 2031-32 | $68.6M (35%) | $58.2M (30%) | $70.0M (36%) | max |
| 4 | Luka Dončić | 27 | 2029-30 | $64.0M (35%) | $54.3M (30%) | $64.0M (35%) | max |
| 5 | Giannis Antetokounmpo | 31 | 2028-29 | $61.8M (35%) | $46.3M (26%) | $61.9M (35%) | max |
| 6 | Kawhi Leonard | 35 | 2029-30 | $64.0M (35%) | $46.6M (26%) | $46.6M (26%) | over 33: ordinary price |
| 7 | Cade Cunningham | 25 | 2030-31 | $56.8M (30%) | $48.2M (26%) | $66.2M (35%) | 35% supermax |
| 8 | Tyrese Haliburton | 26 | 2029-30 | $54.9M (30%) | $43.3M (24%) | $64.0M (35%) | 35% supermax |
| 9 | Jayson Tatum | 28 | 2030-31 | $66.3M (35%) | $34.6M (18%) | $66.2M (35%) | max |
| 10 | Chet Holmgren | 24 | 2031-32 | $58.8M (30%) | $47.7M (24%) | $68.6M (35%) | 35% supermax |
| 11 | Anthony Edwards | 25 | 2029-30 | $54.9M (30%) | $46.6M (26%) | $64.0M (35%) | 35% supermax |
| 12 | Donovan Mitchell | 30 | 2031-32 | $68.6M (35%) | $52.0M (26%) | $68.6M (35%) | max |
| 13 | Evan Mobley | 25 | 2030-31 | $56.8M (30%) | $45.0M (24%) | $56.8M (30%) | max |
| 14 | Karl-Anthony Towns | 30 | 2028-29 | $61.8M (35%) | $33.8M (19%) | $61.9M (35%) | max |
| 15 | Tyrese Maxey | 25 | 2029-30 | $54.9M (30%) | $44.4M (24%) | $64.0M (35%) | 35% supermax |
| 16 | Anthony Davis | 33 | 2028-29 | $61.8M (35%) | $31.5M (18%) | $61.9M (35%) | max |
| 17 | Jalen Brunson | 30 | 2029-30 | $64.0M (35%) | $45.0M (25%) | $60.7M (33%) | held by the 140% raise limit |
| 18 | Stephen Curry | 38 | 2029-30 | $64.0M (35%) | $38.3M (21%) | $38.3M (21%) | over 33: ordinary price |
| 19 | Bam Adebayo | 29 | 2029-30 | $64.0M (35%) | $33.2M (18%) | $64.0M (35%) | max |
| 20 | LaMelo Ball | 25 | 2029-30 | $54.9M (30%) | $40.4M (22%) | $54.9M (30%) | max |
| 21 | Scottie Barnes | 25 | 2030-31 | $56.8M (30%) | $44.4M (24%) | $56.8M (30%) | max |
| 22 | Jalen Duren | 22 | 2031-32 | $58.8M (30%) | $46.9M (24%) | $68.6M (35%) | 35% supermax |
| 23 | Jalen Johnson | 24 | 2030-31 | $56.8M (30%) | $37.5M (20%) (waits for free agency) | $66.2M (35%) | 35% supermax |
| 24 | Jalen Williams | 25 | 2031-32 | $58.8M (30%) | $45.5M (23%) | $58.8M (30%) | max |
| 25 | Kevin Durant | 38 | 2028-29 | $61.8M (35%) | $31.3M (18%) | $31.3M (18%) | over 33: ordinary price |
| 26 | Jaylen Brown | 29 | 2029-30 | $64.0M (35%) | $32.1M (18%) | $64.0M (35%) | max |
| 27 | Devin Booker | 29 | 2030-31 | $66.3M (35%) | $33.8M (18%) | $55.5M (29%) | rank floor |
| 28 | Derrick White | 32 | 2029-30 | $64.0M (35%) | $31.5M (17%) | $48.8M (27%) | held by the 140% raise limit |
| 29 | Deni Avdija | 25 | 2028-29 | $53.0M (30%) | $17.7M (10%) (waits for free agency) | $19.8M (11%) (waits for free agency) | held by the 140% raise limit |
| 30 | Jamal Murray | 29 | 2029-30 | $64.0M (35%) | $45.3M (25%) | $64.0M (35%) | max |
| 31 | OG Anunoby | 29 | 2029-30 | $64.0M (35%) | $30.4M (17%) | $51.0M (28%) | rank floor |
| 32 | LeBron James | 41 | 2028-29 | $61.8M (35%) | $17.7M (10%) (waits for free agency) | $17.7M (10%) (waits for free agency) | over 33: ordinary price |
| 33 | Joel Embiid | 32 | 2029-30 | $64.0M (35%) | $26.4M (14%) | $49.7M (27%) | rank floor |
| 34 | Alperen Sengun | 24 | 2030-31 | $56.8M (30%) | $30.0M (16%) | $43.5M (23%) | rank floor |
| 35 | Amen Thompson | 23 | 2032-33 | $60.8M (30%) | $34.7M (17%) | $46.0M (23%) | rank floor |
| 36 | Franz Wagner | 25 | 2030-31 | $56.8M (30%) | $30.1M (16%) | $42.4M (22%) | rank floor |
| 37 | Zach Edey | 24 | 2028-29 | $44.2M (25%) | $28.1M (16%) | $32.5M (18%) | rank floor |
| 38 | Donovan Clingan | 22 | 2028-29 | $44.2M (25%) | $30.8M (17%) | $34.5M (20%) | rank floor |
| 39 | Walker Kessler | 25 | 2030-31 | $56.8M (30%) | $29.1M (15%) | $40.6M (22%) | rank floor |
| 40 | Stephon Castle | 21 | 2028-29 | $44.2M (25%) | $29.9M (17%) | $33.5M (19%) | rank floor |
| 41 | Paolo Banchero | 23 | 2031-32 | $58.8M (30%) | $33.7M (17%) | $40.8M (21%) | rank floor |
| 42 | De'Aaron Fox | 28 | 2030-31 | $66.3M (35%) | $29.9M (16%) | $45.4M (24%) | rank floor |
| 43 | Dylan Harper | 20 | 2029-30 | $45.7M (25%) | $31.2M (17%) | $35.0M (19%) | rank floor |
| 44 | Day'Ron Sharpe | 24 | 2028-29 | $53.0M (30%) | $17.7M (10%) (waits for free agency) | $19.8M (11%) (waits for free agency) | held by the 140% raise limit |
| 45 | Pascal Siakam | 32 | 2028-29 | $61.8M (35%) | $26.8M (15%) | $40.4M (23%) | rank floor |
| 46 | Brandon Miller | 23 | 2027-28 | $42.7M (25%) | $25.8M (15%) | $28.9M (17%) | rank floor |
| 47 | Jimmy Butler III | 37 | 2027-28 | $59.8M (35%) | $29.3M (17%) | $29.3M (17%) | over 33: ordinary price |
| 48 | Ausar Thompson | 23 | 2032-33 | $60.8M (30%) | $34.1M (17%) | $38.2M (19%) | rank floor |
| 49 | Isaiah Hartenstein | 28 | 2029-30 | $64.0M (35%) | $21.5M (12%) | $37.6M (21%) | held by the 140% raise limit |
| 50 | Jarrett Allen | 28 | 2029-30 | $64.0M (35%) | $26.5M (14%) | $38.6M (21%) | rank floor |

Ranks 21-60 rise to their floor; players over 33 (Leonard, Curry, Durant, LeBron, Butler) keep the ordinary price.
Brunson and White are held by the 140% raise limit on a veteran extension (the same limit real teams face), so they
would reach more in free agency. Avdija and Sharpe, on small deals now, also hit that limit and wait for free agency,
as before.

**Two-season runs (before and after, same seed):**

Measured the same way as section 1 (ranks at the start of each summer; "short" is the median; a minus sign means
above the real figure). Before: `output/star-contracts/before` (old code). After: `output/star-contracts/final2` (this
version, except the option rule below).

| Deal | Ranks | Before: deals, share of most allowed, short of real standing | After: deals, share of most allowed, short of real standing |
|---|---|---|---|
| Veteran extension | 1-20 | 9, 74%, $18.7M | 8, 94%, $0.1M |
| Veteran extension | 21-40 | 9, 62%, $13.9M | 10, 96%, $0.2M |
| Veteran extension | 41-60 | 9, 50%, $6.8M | 9, 56%, -$0.2M |
| Rookie-scale extension | 1-20 | 2, 75%, $12.9M | 2, 100%, $0.0M |
| Rookie-scale extension | 21-40 | 5, 85%, -$1.1M | 5, 100%, -$7.8M |
| Rookie-scale extension | 41-60 | 3, 60%, $0.1M | 3, 68%, -$3.0M |
| Free agency and June re-signing | 1-20 | 3, 85%, $9.1M | 3, 100%, $0.0M |
| Free agency and June re-signing | 21-40 | 3, 55%, $14.8M | 3, 100%, $0.0M |
| Free agency and June re-signing | 41-60 | 4, 43%, $12.5M | 6, 19%, $20.9M |

- **The user's examples in the run** (first season, share of the cap, before then after): Edwards $54.7M (30%) then
  $64.0M (35%, supermax); Barnes $45.5M (24%) then $56.8M (30%); Maxey $44.6M (24%) then $54.9M (30%); Brown $35.0M
  (19%) then $51.6M (28%); Cunningham $48.4M (26%) then $56.8M (30%); Tatum $37.0M (20%) then $66.2M (35%); LaMelo
  (ranked 40th that summer) $31.4M (17%) then $35.1M (19%).
- **Rookie-scale players ranked 21-40 now get the full rookie max** (Castle, Clingan, Edgecombe, Murray-Boyles,
  Knueppel at 25-30%), about $8M above the real median for that band: the contract model rates them all-star-level
  young players. Small sample (five deals); left as is.
- **The salary curve** (every new deal's first season as a share of the cap; the 5th, 10th, 20th and 40th largest
  deals of the summer): before 25%, 21%, 17%, 13% (2027) and 24%, 20%, 16%, 12% (2028); after 30%, 28%, 18%, 13% and
  30%, 25%, 18%, 11%; real summers 2022-2026: 25-35%, 19-30%, 13-23%, 7-12%. Four deals a summer at 35% (real: 1-4).
- **League money** (end of the run, October 2028; before then after): median payroll 126% of the cap in both; teams
  with $10M of room 1 and 1; over the tax 25 and 22; over the first apron 8 and 12; over the second apron 6 and 7.
- **Trade values:** the ten most valuable players in trades are the same young stars on cheap deals in both runs
  (Wembanyama, Flagg, Gilgeous-Alexander, Harper, Murray-Boyles...); LeBron James' fixed value is untouched.

**The squeeze on the middle of the free-agent market.** With more of each payroll going to the top players, fewer
teams fit a mid-priced free agent under their payroll plan. Free-agent deals by the top 120 players (both summers): a
median 13.9% of the cap before, 9.4% after; 6 under 6% of the cap before, 14 after (Pippen, ranked 50th, $3.5M for one
year; Sharpe, 56th, $5.5M; White, 60th and 34, $5.4M). Real middle-class markets do tighten when stars take more,
but ranked-50 players don't sign for $3.5M. The step-down (section 3) protects a team's own star; it doesn't reach a
mid-tier player whose ask is already his ordinary price. The user asked for this to be fixed too: section 8.

**Player options (after the run).** In the run, Towns (All-NBA that season) left a $61M option because his new asking
price was his max, and New York could fit only his ordinary price: he re-signed for $27.1M. The opt-out rule was
fitted on the ordinary prices, so a player now weighs his option against his ordinary price
(`offseason_decisions.option_market`). On the run's June 2027 save: Towns keeps his $61M option; Jokić and Giannis
still opt out and re-sign at their max ($59.8M). Not re-run over two seasons.

## 5. Checks

- **Tests:** `scripts/run_tests_parallel.py --match "contract|free_agen|extension|trade|max_salary|star_fa|bird|re_sign|offseason"`
  before the option rule: 2,604 tests, all passed; with it, `--match "offseason|option|re_sign|free_agen|contract|
  extension"`: 2,459 tests, all passed (the full suite has not been run). New tests in `tests/test_star_contracts.py`
  (25): the max with raises, the 30% rookie max and the 35% supermax and their award and
  years tests, the supermax free of the 140% rule, the top 20 at the max, the 21-60 floor and its line, free-agent bids
  within the max, older stars and extreme injury risks on the ordinary price, and the step-down in June and in free
  agency (never under his ordinary price), and the option price. One existing test changed on purpose (`test_fitted_free_agent_salary`: a
  star's asking price now has limits).
- **Speed:** pricing all 450 players' extensions takes 0.09 processor seconds (0.05 before). The two-season runs took
  33.0 minutes against 32.9 before (same kind of Azure machine); a regular-season month took a median 62 seconds against
  68 on the run machines (the laptop is faster). No measurable change.
- **Ratings:** untouched. LeBron James' fixed trade value: unchanged (his price is the ordinary one: he is over 33).

**Not modelled (known simplifications):**
- Players over 33 keep the ordinary price. Real teams have paid older stars at or near the max (Curry's 2024 extension,
  LeBron's 2024 deal, Leonard's 2024 extension, Durant's 2025 extension at about 30% of the cap): a question for the
  user.
- The 30% rookie max is judged on finished seasons (a Rose-rule player who wins his award the season after signing
  gets the raise in real life; here he doesn't).
- The free-agent supermax is in the June re-signing and Bird rights only; the limit of two designated players per team
  is not modelled.
- `gui/index.html` changes only two cache tags, which may conflict with the coordinator's UI edits on merge.

## 6. Every measured deal (before the change)

**The user's career (Washington, deals to 2027-10-01):**

**Rookie-scale extensions**

| Player (rank) | Signed | First season | Most the rules allowed | Short of that | Real player of his standing | Short of that |
|---|---|---|---|---|---|---|
| Cason Wallace (39) | 2026-10 | $29.6M (17%) | $42.7M (25%) | $13.0M | $35.2M (21%) | $+5.5M |
| Brandon Miller (42) | 2026-10 | $25.7M (15%) | $42.7M (25%) | $17.0M | $25.9M (15%) | $+0.2M |
| Dereck Lively II (44) | 2026-10 | $20.4M (12%) | $42.7M (25%) | $22.3M | $25.9M (15%) | $+5.5M |
| Stephon Castle (32) | 2027-07 | $30.6M (17%) | $44.2M (25%) | $13.6M | $36.4M (21%) | $+5.8M |
| Donovan Clingan (35) | 2027-08 | $31.3M (18%) | $44.2M (25%) | $12.9M | $36.4M (21%) | $+5.1M |
| Zach Edey (37) | 2027-08 | $27.8M (16%) | $44.2M (25%) | $16.4M | $36.4M (21%) | $+8.6M |
| Kel'el Ware (43) | 2027-07 | $31.9M (18%) | $44.2M (25%) | $12.3M | $26.8M (15%) | $-5.1M |

**Veteran extensions**

| Player (rank) | Signed | First season | Most the rules allowed | Short of that | Real player of his standing | Short of that |
|---|---|---|---|---|---|---|
| Anthony Davis (23) | 2026-10 | $33.7M (19%) | $65.9M (37%) | $32.2M | $51.0M (29%) | $+17.3M |
| Luka Dončić (4) | 2027-08 | $49.1M (27%) | $64.0M (35%) | $15.0M | $64.0M (35%) | $+15.0M |
| Cade Cunningham (5) (All-NBA level) | 2027-08 | $48.4M (26%) | $64.3M (34%) | $15.9M | $64.3M (34%) | $+15.9M |
| Tyrese Haliburton (8) | 2027-08 | $35.3M (19%) | $58.5M (32%) | $23.2M | $54.9M (30%) | $+19.6M |
| LaMelo Ball (13) | 2027-08 | $44.0M (24%) | $54.9M (30%) | $10.9M | $54.9M (30%) | $+10.9M |
| Jaylen Brown (17) | 2027-08 | $34.3M (19%) | $68.2M (37%) | $33.9M | $64.0M (35%) | $+29.7M |
| Tyrese Maxey (19) (All-NBA level) | 2027-08 | $44.0M (24%) | $64.0M (35% supermax) | $20.0M | $64.0M (35%) | $+20.0M |
| Anthony Edwards (20) | 2027-08 | $51.5M (28%) | $58.5M (32%) | $6.9M | $54.9M (30%) | $+3.3M |
| Scottie Barnes (29) | 2027-08 | $34.7M (18%) | $56.8M (30%) | $22.1M | $46.8M (25%) | $+12.1M |
| Evan Mobley (30) (All-NBA level) | 2027-07 | $33.5M (18%) | $64.3M (34%) | $30.8M | $64.3M (34%) | $+30.8M |
| Bam Adebayo (33) | 2027-07 | $32.5M (18%) | $64.0M (35%) | $31.5M | $52.8M (29%) | $+20.2M |
| Jarrett Allen (38) | 2027-08 | $28.5M (16%) | $45.5M (25%) | $17.0M | $45.5M (25%) | $+17.0M |
| Alperen Sengun (40) (All-NBA level) | 2027-07 | $28.2M (15%) | $54.7M (29%) | $26.4M | $54.7M (29%) | $+26.4M |
| Franz Wagner (41) | 2027-07 | $29.9M (16%) | $56.8M (30%) | $26.9M | $34.4M (18%) | $+4.5M |
| Derrick White (45) | 2027-07 | $33.6M (18%) | $48.8M (27%) | $15.1M | $38.8M (21%) | $+5.2M |
| Joel Embiid (46) | 2027-07 | $31.3M (17%) | $70.8M (39%) | $39.5M | $38.8M (21%) | $+7.5M |
| Jamal Murray (57) (All-NBA level) | 2027-07 | $43.3M (24%) | $64.0M (35%) | $20.7M | $64.0M (35%) | $+20.7M |

**Free-agent deals**

| Player (rank) | Signed | First season | Most the rules allowed | Short of that | Real player of his standing | Short of that |
|---|---|---|---|---|---|---|
| Nikola Jokić (3) (All-NBA level) | 2027-06 | $59.8M (35%) | $59.8M (35%) | $-0.0M | $59.8M (35%) | $-0.0M |

**The fresh two-season run before the change (`output/star-contracts/before`):**

**Rookie-scale extensions**

| Player (rank) | Signed | First season | Most the rules allowed | Short of that | Real player of his standing | Short of that |
|---|---|---|---|---|---|---|
| Brandon Miller (46) | 2026-10 | $25.8M (15%) | $42.7M (25%) | $16.9M | $25.9M (15%) | $+0.1M |
| Cason Wallace (53) | 2026-10 | $29.8M (17%) | $42.7M (25%) | $12.9M | $25.9M (15%) | $-4.0M |
| Stephon Castle (23) (All-NBA level) | 2027-08 | $36.2M (20%) | $53.0M (30% rookie max) | $16.8M | $53.0M (30%) | $+16.8M |
| Donovan Clingan (28) | 2027-08 | $37.5M (21%) | $44.2M (25%) | $6.7M | $36.4M (21%) | $-1.1M |
| Dylan Harper (12) | 2028-07 | $37.4M (20%) | $45.7M (25%) | $8.3M | $45.7M (25%) | $+8.3M |
| Cooper Flagg (16) (All-NBA level) | 2028-08 | $37.4M (20%) | $54.9M (30% rookie max) | $17.4M | $54.9M (30%) | $+17.4M |
| Collin Murray-Boyles (24) | 2028-08 | $43.4M (24%) | $45.7M (25%) | $2.3M | $37.7M (21%) | $-5.7M |
| VJ Edgecombe (29) | 2028-07 | $38.3M (21%) | $45.7M (25%) | $7.4M | $37.7M (21%) | $-0.6M |
| Kon Knueppel (34) | 2028-08 | $45.7M (25%) | $45.7M (25%) | $0.0M | $37.7M (21%) | $-8.0M |
| Cedric Coward (50) | 2028-08 | $25.0M (14%) | $45.7M (25%) | $20.7M | $27.7M (15%) | $+2.7M |

**Veteran extensions**

| Player (rank) | Signed | First season | Most the rules allowed | Short of that | Real player of his standing | Short of that |
|---|---|---|---|---|---|---|
| Luka Dončić (4) | 2027-07 | $53.2M (29%) | $64.0M (35%) | $10.8M | $64.0M (35%) | $+10.8M |
| Tyrese Haliburton (6) (All-NBA level) | 2027-08 | $45.3M (25%) | $64.0M (35% supermax) | $18.7M | $64.0M (35%) | $+18.7M |
| Cade Cunningham (7) (All-NBA level) | 2027-08 | $48.4M (26%) | $64.3M (34%) | $15.9M | $64.3M (34%) | $+15.9M |
| Anthony Edwards (9) (All-NBA level) | 2027-07 | $54.7M (30%) | $64.0M (35% supermax) | $9.3M | $64.0M (35%) | $+9.3M |
| Scottie Barnes (19) | 2027-07 | $45.5M (24%) | $56.8M (30%) | $11.3M | $56.8M (30%) | $+11.3M |
| Tyrese Maxey (21) | 2027-08 | $44.6M (24%) | $54.9M (30%) | $10.3M | $45.2M (25%) | $+0.6M |
| Alperen Sengun (22) (All-NBA level) | 2027-08 | $38.8M (21%) | $54.7M (29%) | $15.8M | $54.7M (29%) | $+15.8M |
| Kevin Durant (25) (All-NBA level) | 2027-11 | $32.2M (18%) | $61.8M (35%) | $29.6M | $61.8M (35%) | $+29.6M |
| Evan Mobley (32) | 2027-08 | $33.4M (18%) | $64.3M (34%) | $30.9M | $46.8M (25%) | $+13.4M |
| Jaylen Brown (36) | 2027-07 | $35.0M (19%) | $68.2M (37%) | $33.2M | $52.8M (29%) | $+17.7M |
| Jarrett Allen (39) | 2027-08 | $28.1M (15%) | $45.5M (25%) | $17.3M | $45.5M (25%) | $+17.3M |
| LaMelo Ball (40) | 2027-07 | $31.4M (17%) | $54.9M (30%) | $23.5M | $45.2M (25%) | $+13.9M |
| Franz Wagner (43) | 2027-07 | $31.0M (16%) | $56.8M (30%) | $25.8M | $34.4M (18%) | $+3.5M |
| Joel Embiid (51) | 2027-08 | $28.6M (16%) | $70.8M (39%) | $42.2M | $38.8M (21%) | $+10.2M |
| OG Anunoby (53) | 2027-08 | $32.0M (17%) | $64.0M (35%) | $32.0M | $38.8M (21%) | $+6.8M |
| Lauri Markkanen (57) | 2027-08 | $25.9M (14%) | $64.0M (35%) | $38.1M | $38.8M (21%) | $+12.9M |
| Desmond Bane (59) | 2027-08 | $27.4M (15%) | $54.9M (30%) | $27.4M | $33.3M (18%) | $+5.8M |
| Shai Gilgeous-Alexander (2) (All-NBA level) | 2028-08 | $58.5M (30%) | $79.4M (41%) | $21.0M | $79.4M (41%) | $+21.0M |
| Jayson Tatum (7) | 2028-07 | $37.0M (20%) | $75.0M (40%) | $38.0M | $66.3M (35%) | $+29.2M |
| Paolo Banchero (17) (All-NBA level) | 2028-07 | $35.8M (18%) | $58.8M (30%) | $23.0M | $58.8M (30%) | $+23.0M |
| Jalen Williams (20) | 2028-08 | $38.4M (20%) | $58.8M (30%) | $20.4M | $58.8M (30%) | $+20.4M |
| Chet Holmgren (27) | 2028-07 | $37.5M (19%) | $58.8M (30%) | $21.3M | $48.5M (25%) | $+11.0M |
| Jalen Johnson (31) | 2028-08 | $37.6M (20%) | $42.0M (22%) | $4.4M | $42.0M (22%) | $+4.4M |
| Walker Kessler (41) | 2028-08 | $29.6M (16%) | $48.7M (26%) | $19.1M | $34.4M (18%) | $+4.9M |
| De'Aaron Fox (47) (All-NBA level) | 2028-07 | $32.2M (17%) | $66.3M (35%) | $34.1M | $66.3M (35%) | $+34.1M |
| Dyson Daniels (51) | 2028-08 | $30.8M (16%) | $35.0M (18%) | $4.2M | $34.4M (18%) | $+3.6M |
| Jaren Jackson Jr. (57) | 2028-08 | $32.4M (17%) | $66.3M (35%) | $33.8M | $40.2M (21%) | $+7.7M |

**Free-agent deals**

| Player (rank) | Signed | First season | Most the rules allowed | Short of that | Real player of his standing | Short of that |
|---|---|---|---|---|---|---|
| Nikola Jokić (3) (All-NBA level) | 2027-06 | $59.8M (35%) | $59.8M (35%) | $-0.0M | $59.8M (35%) | $-0.0M |
| Giannis Antetokounmpo (5) | 2027-06 | $35.7M (21%) | $59.8M (35%) | $24.1M | $59.8M (35%) | $+24.1M |
| Day'Ron Sharpe (56) | 2027-07 | $27.7M (16%) | $42.7M (25%) | $15.0M | $25.9M (15%) | $-1.8M |
| Luka Dončić (4) | 2028-06 | $52.7M (30%) | $61.8M (35%) | $9.1M | $61.8M (35%) | $+9.1M |
| Jalen Brunson (25) (All-NBA level) | 2028-06 | $48.4M (27%) | $61.8M (35%) | $13.4M | $61.8M (35%) | $+13.4M |
| Karl-Anthony Towns (28) | 2028-06 | $31.6M (18%) | $61.8M (35%) | $30.2M | $51.0M (29%) | $+19.4M |
| Deni Avdija (37) | 2028-06 | $28.9M (16%) | $53.0M (30%) | $24.1M | $43.7M (25%) | $+14.8M |
| Ivica Zubac (48) (All-NBA level) | 2028-06 | $27.9M (16%) | $61.8M (35%) | $33.9M | $61.8M (35%) | $+33.9M |
| Anthony Davis (49) | 2028-06 | $24.5M (14%) | $61.8M (35%) | $37.3M | $37.5M (21%) | $+13.0M |
| Derrick White (60) | 2028-07 | $25.4M (14%) | $61.8M (35%) | $36.4M | $37.5M (21%) | $+12.1M |

## 7. Every measured deal in the final run (`output/star-contracts/final2`)

**Rookie-scale extensions**

| Player (rank) | Signed | First season | Most the rules allowed | Short of that | Real player of his standing | Short of that |
|---|---|---|---|---|---|---|
| Brandon Miller (46) | 2026-10 | $28.9M (17%) | $42.7M (25%) | $13.8M | $25.9M (15%) | $-3.0M |
| Cason Wallace (53) | 2026-10 | $33.2M (19%) | $42.7M (25%) | $9.5M | $25.9M (15%) | $-7.3M |
| Stephon Castle (23) (All-NBA level) | 2027-08 | $53.0M (30%) | $53.0M (30% rookie max) | $0.0M | $53.0M (30%) | $+0.0M |
| Donovan Clingan (28) | 2027-08 | $44.2M (25%) | $44.2M (25%) | $-0.0M | $36.4M (21%) | $-7.8M |
| Dylan Harper (12) | 2028-07 | $45.7M (25%) | $45.7M (25%) | $0.0M | $45.7M (25%) | $+0.0M |
| Cooper Flagg (16) (All-NBA level) | 2028-08 | $54.9M (30%) | $54.9M (30% rookie max) | $-0.0M | $54.9M (30%) | $-0.0M |
| Collin Murray-Boyles (24) | 2028-08 | $45.7M (25%) | $45.7M (25%) | $0.0M | $37.7M (21%) | $-8.0M |
| VJ Edgecombe (28) | 2028-07 | $45.2M (25%) | $45.7M (25%) | $0.5M | $37.7M (21%) | $-7.5M |
| Kon Knueppel (34) | 2028-08 | $45.7M (25%) | $45.7M (25%) | $0.0M | $37.7M (21%) | $-8.0M |
| Cedric Coward (49) | 2028-08 | $28.0M (15%) | $45.7M (25%) | $17.7M | $27.7M (15%) | $-0.3M |

**Veteran extensions**

| Player (rank) | Signed | First season | Most the rules allowed | Short of that | Real player of his standing | Short of that |
|---|---|---|---|---|---|---|
| Luka Dončić (4) | 2027-07 | $64.0M (35%) | $64.0M (35%) | $0.0M | $64.0M (35%) | $+0.0M |
| Cade Cunningham (7) (All-NBA level) | 2027-08 | $56.8M (30%) | $64.3M (34%) | $7.5M | $64.3M (34%) | $+7.5M |
| Anthony Edwards (9) (All-NBA level) | 2027-07 | $64.0M (35%) | $64.0M (35% supermax) | $0.0M | $64.0M (35%) | $+0.0M |
| Scottie Barnes (19) | 2027-07 | $56.8M (30%) | $56.8M (30%) | $-0.0M | $56.8M (30%) | $-0.0M |
| Tyrese Maxey (21) | 2027-08 | $54.9M (30%) | $54.9M (30%) | $-0.0M | $45.2M (25%) | $-9.6M |
| Alperen Sengun (22) (All-NBA level) | 2027-08 | $54.6M (29%) | $54.7M (29%) | $0.0M | $54.7M (29%) | $+0.0M |
| Derrick White (24) | 2027-10 | $48.4M (26%) | $48.8M (27%) | $0.4M | $48.8M (27%) | $+0.4M |
| Kevin Durant (25) (All-NBA level) | 2027-11 | $32.1M (18%) | $61.8M (35%) | $29.7M | $61.8M (35%) | $+29.7M |
| Evan Mobley (32) | 2027-08 | $45.3M (24%) | $64.3M (34%) | $19.0M | $46.8M (25%) | $+1.5M |
| Jaylen Brown (36) | 2027-07 | $51.6M (28%) | $68.2M (37%) | $16.6M | $52.8M (29%) | $+1.2M |
| Jarrett Allen (39) | 2027-08 | $45.5M (25%) | $45.5M (25%) | $0.0M | $45.5M (25%) | $+0.0M |
| LaMelo Ball (40) | 2027-07 | $35.1M (19%) | $54.9M (30%) | $19.7M | $45.2M (25%) | $+10.1M |
| Franz Wagner (43) | 2027-07 | $40.4M (21%) | $56.8M (30%) | $16.4M | $34.4M (18%) | $-6.0M |
| Joel Embiid (51) | 2027-08 | $39.0M (21%) | $70.8M (39%) | $31.7M | $38.8M (21%) | $-0.2M |
| OG Anunoby (53) | 2027-08 | $35.2M (19%) | $64.0M (35%) | $28.8M | $38.8M (21%) | $+3.6M |
| Lauri Markkanen (57) | 2027-08 | $26.9M (15%) | $64.0M (35%) | $37.1M | $38.8M (21%) | $+11.9M |
| Desmond Bane (59) | 2027-08 | $30.7M (17%) | $54.9M (30%) | $24.2M | $33.3M (18%) | $+2.6M |
| Shai Gilgeous-Alexander (2) (All-NBA level) | 2028-08 | $70.0M (36%) | $79.4M (41%) | $9.5M | $79.4M (41%) | $+9.5M |
| Jayson Tatum (7) | 2028-07 | $66.2M (35%) | $75.0M (40%) | $8.8M | $66.3M (35%) | $+0.0M |
| Paolo Banchero (17) (All-NBA level) | 2028-07 | $58.5M (30%) | $58.8M (30%) | $0.2M | $58.8M (30%) | $+0.2M |
| Jalen Williams (20) | 2028-08 | $48.7M (25%) | $58.8M (30%) | $10.1M | $58.8M (30%) | $+10.1M |
| Chet Holmgren (27) | 2028-07 | $54.5M (28%) | $58.8M (30%) | $4.2M | $48.5M (25%) | $-6.1M |
| Jalen Johnson (31) | 2028-08 | $42.0M (22%) | $42.0M (22%) | $0.0M | $42.0M (22%) | $+0.0M |
| Walker Kessler (42) | 2028-08 | $35.7M (19%) | $48.7M (26%) | $13.0M | $34.4M (18%) | $-1.3M |
| De'Aaron Fox (46) | 2028-07 | $42.0M (22%) | $66.3M (35%) | $24.3M | $40.2M (21%) | $-1.8M |
| Dyson Daniels (51) | 2028-08 | $35.0M (18%) | $35.0M (18%) | $0.0M | $34.4M (18%) | $-0.6M |
| Jaren Jackson Jr. (57) | 2028-08 | $35.0M (18%) | $66.3M (35%) | $31.3M | $40.2M (21%) | $+5.2M |

**Free-agent deals**

| Player (rank) | Signed | First season | Most the rules allowed | Short of that | Real player of his standing | Short of that |
|---|---|---|---|---|---|---|
| Nikola Jokić (3) (All-NBA level) | 2027-06 | $59.8M (35%) | $59.8M (35%) | $-0.0M | $59.8M (35%) | $-0.0M |
| Giannis Antetokounmpo (5) | 2027-06 | $59.8M (35%) | $59.8M (35%) | $-0.0M | $59.8M (35%) | $-0.0M |
| Karl-Anthony Towns (27) (All-NBA level) | 2027-06 | $27.1M (16%) | $59.8M (35%) | $32.7M | $59.8M (35%) | $+32.7M |
| Day'Ron Sharpe (56) | 2027-07 | $5.5M (3%) | $42.7M (25%) | $37.2M | $25.9M (15%) | $+20.4M |
| Luka Dončić (4) | 2028-06 | $61.8M (35%) | $61.8M (35%) | $0.0M | $61.8M (35%) | $+0.0M |
| Jalen Brunson (25) (All-NBA level) | 2028-06 | $61.8M (35%) | $61.8M (35%) | $0.0M | $61.8M (35%) | $+0.0M |
| Deni Avdija (37) (All-NBA level) | 2028-06 | $53.0M (30%) | $53.0M (30%) | $0.0M | $53.0M (30%) | $+0.0M |
| Ivica Zubac (47) (All-NBA level) | 2028-06 | $53.3M (30%) | $61.8M (35%) | $8.5M | $61.8M (35%) | $+8.5M |
| Anthony Davis (48) | 2028-07 | $16.1M (9%) | $65.9M (37%) | $49.8M | $37.5M (21%) | $+21.4M |
| Scotty Pippen Jr. (50) | 2028-07 | $3.5M (2%) | $53.0M (30%) | $49.5M | $32.1M (18%) | $+28.6M |
| Jaylin Williams (56) | 2028-07 | $29.4M (17%) | $44.2M (25%) | $14.8M | $26.8M (15%) | $-2.6M |
| Derrick White (60) | 2028-07 | $5.4M (3%) | $61.8M (35%) | $56.4M | $37.5M (21%) | $+32.1M |

## 8. The middle of the free-agent market (2026-12-11)

The user asked for the squeeze in section 4 to be fixed too.

**What real players got.** Real free-agent deals 2023-2026 (players ranked by the game's on-court value; ranks are
2026 standings, so older deals by players who improved since, such as Queta or Ajay Mitchell, read low):
- Ranks 41-120: 40 deals, a median 9.2% of the cap, 30% under 6% of the cap (2025-2026 only: 8.7%, 29%).
- Ranks 121-200: 52 deals, a median 6.6%, 48% under 6%.

**What the game did** (free-agent deals from June 30 on, both summers; deals by ranks 41-120):

| Run | Deals | Median share of the cap | Under 6% of the cap |
|---|---|---|---|
| Old code (`before`) | 13 | 9.4% | 3 (23%) |
| Star fix (`final2`) | 21 | 3.6% | 13 (62%) |

**Why: a trace of the 2028 market** (`final2`, replayed day by day from its June 30 save):
- These regulars opened asking $15-32M (8-18% of the cap). The asks are the old prices, except Pippen's (the rank-21-60
  floor raised it from $24.4M to $31.4M).
- A team bids only when its legal route (cap room, the mid-level exception, $16.1M that summer) reaches 80% of the
  price. So a regular asking more than about $20M got no bid in the market's first days, the teams spent their
  exceptions on cheaper players, and on the last day he took what was left: often about the minimum for one season
  (Pippen $3.5M, Okongwu $3.8M, Pritchard $3.8M, White $5.4M).
- Behind that, the league has few buyers. At the start of the 2028 market only 4 of 29 AI teams could legally add a
  $12M player within their owner's payroll plan (6 with the old code). 21 had no legal route (over or close to the
  first apron); the rest refused for the tax bill or their rebuild. 17 teams ended the market with their mid-level
  unspent, none able to use it without crossing the first apron.
- That shortage predates the star change. In both runs league payrolls rise from 121% of the cap at the start of the
  2026-27 season to 126% a year later, and teams over the tax line from 13 to 19-20. The star change adds about $6M
  per team at the start of free agency (2028: a median $200.7M against $206.6M).

**The fix: "the most we can pay" offers.** A team whose route can't reach a regular's price now offers the most the
route allows (the full mid-level, all its room) when that is at least half his price; it was 80%, which is kept for
bench players. Real teams make these offers all summer. A player asking for his max is not offered less this way.
(`play.FULL_ROUTE_SHARE`.) Replaying the 2028 market with it:
- Ranks 41-120: 7 of 15 deals under 6% of the cap (was 10 of 16); median 7.1% (was 4.1%); $206M to these players (was
  $182M). White $5.4M for one year became $16.1M for four; Dëmin $3.0M became $16.1M; Sharpe $10.0M became $12.6M;
  Alexander-Walker $3.9M became $10.0M.
- Ranks 121-250: $165M (was $183M): the money moved from bench players to regulars; the total is about the same.
- Still about the minimum: Pippen, Okongwu, Pritchard (no team had a route it could use).
- Tried and dropped: asks falling faster when every offer is far below them, and a floor at the full mid-level
  instead of half the price. Neither changed the result.

**Two-season run with the fix** (`output/star-contracts/final3`, same seed; free-agent deals from June 30 on, both
summers):

| Run | Ranks 41-120: deals, median share of the cap, under 6% | Ranks 121-250: deals, median, under 6% |
|---|---|---|
| Old code (`before`) | 13, 9.4%, 3 (23%) | 48, 3.4%, 36 (75%) |
| Star fix (`final2`) | 21, 3.6%, 13 (62%) | 45, 3.3%, 34 (76%) |
| With this fix (`final3`) | 16, 7.1%, 8 (50%) | 40, 3.5%, 30 (75%) |
| Real 2023-2026 | 9.2%, 30% | ranks 121-200: 6.6%, 48% |

- Now: Pippen $17.1M for four years (was $3.5M for one), White $16.1M for four, Dëmin $16.1M for four, Sharpe $15.5M
  for four. Still cheap: Jaylin Williams $5.6M, Paul Reed $4.5M, Ryan Dunn $5.8M, Okongwu $6.4M.
- Stars unchanged: every extension and every top-40 free-agent deal is the same as in `final2` (section 4's table holds).
- League money at the end: 23 teams over the tax (22 in `final2`, 25 with the old code); over the first apron 10 (12,
  8); median payroll 126% of the cap in all three.
- Speed: free agency took 9.4 minutes over the two summers (9.2 in `final2`); the run 34.2 minutes (33.0). A
  regular-season month took a median 77 seconds against 62 and 68 in the earlier runs; this change doesn't touch the
  regular season, so that is the run machine's variation.
- Tests: `--match "free_agen|contract|star_fa|bird|re_sign|offseason|roster"`: 2,505 tests, all passed (the full suite
  has not been run). New test in `tests/test_free_agency_bids.py`.
- Bench players (ranks 121-250) sign for less than real ones in all three runs: the same shortage of buyers.

**Not fixed: the league's lack of buyers.** Payrolls drift up about 5% of the cap a year and most teams end up over
the tax line or the first apron, so few can add a free agent. That is older than this task and touches trades and
re-signings as much as free agency: it needs its own investigation (where the drift comes from: June re-signing
prices, roster fills, trades that add salary, or teams that never shed it).

## Boundaries
Files: `contract_ai.py`, new `max_contracts.py`, `save.py` (AI extension pass, June star asks), `play.py` (free-agent
asks and bids), `app_actions.py` (extension room), `contract_talks.py`, `cap_ledger.py` (designated max in the money
check), `gui/contract-talks.js`, `gui/app-extensions.js`, `gui/index.html` (cache tags), `offseason_decisions.py` (the option price), tests, three scripts; for section 8
`play.py` (bid floor) and `tests/test_free_agency_bids.py`. No
rating changes. LeBron's trade exception untouched.

## Resume state
- Measurement: `scripts/star_contract_measure.py --save <save> [--ranks <save at the start of that summer>] --since
  --until` (reads the save's history database for older deals). Outputs in `output/star-contracts/measure_*.md|json`.
- Runs: `output/star-contracts/before` (old code), `after` (stars only), `final` (before the step-down, extension-season
  and injury fixes), `final2` (the star fix, before the option rule), `final3` (with the middle-class fix). Season tables: `scripts/star_contract_report.py --run <folder>`.
- Static price table: `scripts/star_contract_probe.py --save output/star-contracts/fresh_seed7.json --sort on_court`
  (the "before" column ran on an untouched copy of the code at the branch's starting commit).
