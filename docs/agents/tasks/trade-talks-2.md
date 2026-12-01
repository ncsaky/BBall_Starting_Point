# Trade talks, part 2 (TRADE-TALKS-2)

Progress: 7/7 - done, in review

Branch `claude/trade-talks-2-e094e6` (own worktree). Started by the coordinator chat; don't merge, the coordinator
reviews. Part 1 (merged): `docs/agents/tasks/trade-talks.md`.

## What the user asked for (2026-12-01, overnight questions item 8)
1. "Not available" is a choice: **to this team** (today: 60 days) or **to anyone**. League-wide means almost no
   offers, unless a team really wants him and is very willing to pay a premium.
2. Asking for more stays tied to patience, but spamming the button must not win every trade. Opposing GMs don't
   simply give more.
3. Pressing costs the user's standing among GMs, and standing affects future trades (fewer calls, shorter patience,
   a slightly tougher price).
4. Three-team deals and "take salary for picks" offers become full conversations.
5. AI teams hold a conversation when they shop a player ("we're listening on X; we want Y back").

## Design
Rules kept: the AI never shows a package its own unchanged check refuses (two-team: its acceptance check; three-team:
the rule the deal was made under). Standing only ever makes the AI tougher on the user. LeBron untouched. AI-vs-AI
trading reads nothing new.

**1. Not available, two ways.** "To this team": as part 1 (60 days, that team). "To anyone": until the summer (July 1),
every team; other teams' waiting talks about him close. Such a player reaches your inbox only from a team that
**really wants him** (he fits one of its two most important trade targets), and then with a **deliberate premium**:
its best normal package plus its own picks, cheapest first, until it pays at least 15% of his market value past its
own price (at least 8 points) and at most 40%. This is the one place the AI pays past its own check, by design (the
coordinator allowed it for this). Checked every two weeks per off-the-market player and at most once a market day
(one trade-finder run); an offer the normal search finds for him is screened the same way. The offer opens with "We
know he's off the market. We'd pay a premium to change your mind." and is final. The off-the-market list shows at the
top of the trade offers window, each with a "Put back" button. (Changed during the build: first designed as a filter
on the AI's own acceptable packages; on the real league those never came out ahead for the user, so it would never
fire.)

**2. Asking for more.** Comfort = the office's patience count (1 to 4, part 1), minus standing. Within comfort each
ask either moves one step toward its best or, now and then, holds ("We like where we are"): savvy offices hold more
(5% to 40% a step; seeded on the talk, no game dice). Holding still uses the ask. Once its last offer is out, more
asks are **pressing**: no more value ever comes, each press costs standing, and the GM may end the talks (40%, 75%,
then certain; impatient offices sooner).

**3. Standing among GMs.** A number per GM (0 = neutral) plus one league-wide. Costs: each press past comfort -4 with
that GM and -1 league-wide; the GM walking out -2 more; walking away after asking for more -1. A completed trade with
a GM +2 (up to +6). Dents fade by half every 120 days. Stage 2 saves keep it on the general-manager records (the GM's
own record, the user's record for the league-wide part), so a new GM starts fresh; today's engine keeps it in the
trade-market ledger by team. Effects of combined standing S (GM + league): fewer calls (an offer reaches the inbox with
chance 1 + S/30, at least 30%; seeded on the offer), shorter patience (one ask fewer from -6, two from -15), a tougher
price (from -8 its best package is held back; in the trade window it wants 2 more points of value, 4 from -15).
Shown on League > Executives: a "With you" column and a line for your league-wide standing.

**4. Three-team and salary-for-picks talks.** Opener ("NYK needs a team to take Smith's contract; it would pay in
picks" / "NYK and BOS have a three-team deal that needs you"), then the terms. Asking for more adds the paying team's
cheapest second-round pick, checked under the deal's own rule; if it refuses, that's its best. Same comfort, pressing
and standing as two-team talks. Accepting runs the normal multi-team path (re-checked on today's rosters).

**5. Shopping talks.** When an AI team starts shopping a player worth shopping, it calls you (at most one new call a
market day, the most valuable first, standing permitting): "IND is taking offers on Pascal Siakam. We want young
players and picks back." What it wants back comes from its reasons to sell and its plan. The price ladder is its
packages for you, but only ones that beat the best rival bid (the market's own rule); if nothing on your roster works,
it says so. Ends when the shopping ends.

## Report (2026-12-01)

**TL;DR.** Trade talks part 2 is built on branch `claude/trade-talks-2-e094e6`: "not available" now asks *to this team
or to any team*; asking for more can hold, and pressing after a final offer never gets more, costs your standing
with GMs and can end the talks; poor standing means fewer calls, shorter patience and a slightly tougher price;
three-team and salary-for-picks offers and AI teams shopping a player are now conversations too.

**What changed for the player.**
- **"Not available" asks to whom:** "NOP only" (as before, 60 days) or "Any team" (off the market until the summer).
  Off the market, a player only draws a call from a team for which he fits one of its two biggest needs, and that team
  must overpay on purpose: "We know Jamal Murray is off the market. We'd pay a premium to change your mind." The trade
  offers window lists your off-the-market players with a "Put back" button.
- **Asking for more is no longer a free button.** Within a front office's comfort (its patience, 1 to 4 asks) each ask
  either brings the next step toward its best or a "We like where we are" (savvy offices hold more often: 5% to 40%).
  After its last offer the button becomes **"Press for more"** (amber outline; hover says what it risks): it never
  brings anything more, costs standing, and the GM may walk out ("We've told you that's our best. IND is moving on."):
  40% on the first press, 75% on the second, certain on the third, sooner for impatient offices.
- **Your standing among GMs.** Each press costs 4 with that GM and 1 with every GM; a walk-out 2 more; walking away
  after asking for more 1. A completed trade mends 2 (up to +6). Dents fade by half every 120 days. Effects (that GM's
  standing plus the league-wide part): from -6 one fewer ask, from -15 two fewer; from -8 it keeps its best package back
  and in the trade window it wants 2 more points of value (4 from -15); and it calls less (1 + standing/30 of its
  offers reach you, at least 30%). League > Executives shows a "With you" column (Good, Cool, Strained, Poor; each word
  starts where an effect does) and "Among GMs" on your own row.
- **Three-team and salary-for-picks offers are conversations:** "IND and MIN are putting together a three-team deal
  that needs you. Interested?" Then the terms; asking for more adds the paying team's cheapest second-round pick if the
  deal's own rule still accepts it, else "That's as far as we go."
- **A team shopping a player calls you:** "IND is taking offers on Pascal Siakam. We want young players and picks
  back." with a "Taking offers · decides Feb 3" chip; its prices only beat the best rival bid.
- The live sim notice says "IND is taking offers on Pascal Siakam" for those calls.

**The premium, worked example** (Denver test league, Jan 25, 2027). Jamal Murray's market value is 76.5, so the
premium must be 11.5 to 30.6 points past the buyer's own price. New Orleans' best normal package (Dejounte Murray,
Herbert Jones and a 2027 first-round pick swap) sits right at its price (-0.1) and is about even for Denver (-3.1 in
the engine's view of Denver's side). The premium version adds New Orleans' cheapest pick that lands in the range, a
2033 second-round pick: that costs New Orleans 22.7 points past its price (a team at its limit feels even a far-off
second-round pick at about 23 points) and puts Denver's side at +12.6. On this save New Orleans does not have Murray among its two
biggest needs, so in play it would not call; San Antonio does (Murray), and Indiana, Detroit, Philadelphia and San
Antonio do for Cameron Johnson, but none of those has a package the trade finder accepts on this date. So off the
market really means almost no calls, as asked.

**What did not change.** The AI's valuations and acceptance rules: every package in a talk is one its own unchanged
check accepts (three-team: the rule the deal was made under), except the deliberate premium above. Standing only makes
the AI tougher on you. AI-vs-AI trading reads nothing new (no AI code reads your inbox or the standing), and no game
dice are used (holds and walk-outs are fixed numbers from the talk's id). LeBron's exception is untouched.

**Where standing lives.** Stage 2 saves: on the general-manager records (`general_managers.py`): the GM's own record
holds his standing with you, so a new GM in that job starts fresh; your own record holds the league-wide part. Today's
engine has no GM records, so it lives in the trade-market ledger by team; it works the same, but the Executives page
(Stage 2 only) is the only place it shows.

**Checked in the game** on a copied Denver league (screenshots `output/trade-talks-2/shots/`): 01 the inbox (a buy
talk, a shopping call, a three-team talk, the off-the-market strip), 02 the "Not available to: NOP only / Any team"
choice, 03 three-team terms, 04 its final offer with "Press for more", 05 Indiana walking out after three presses, 06
and 07 New Orleans' premium offer for Murray, 08 after accepting it (the trade went through), 09 and 10 League >
Executives with "With you" (Indiana Poor, Boston Cool) after switching the copy to Stage 2. Real three-team offers to
the user are rare (none in five market searches on this save; the salary-for-picks kind needs a near-miss deal), so the
three-team talk was checked with a made-up deal on real rosters. On this save Indiana found nothing on Denver's roster
for Siakam ($48.9M salary), so that call ended with "Nothing on your roster works for us on Pascal Siakam."

**Tests.** `tests/test_trade_talks_2.py` (23: standing in both stores, its effects, pressing, holds, walk-outs, the
ladder's held-back best and rival-bid floor, league-wide memory and its premium, premium calls, three-team steps and
their rule, shopping calls, the trade window's tougher price), `tests/test_trade_talks.py` updated (asking after a
final offer is now pressing), `tests/trade_talks.test.cjs` (8). All browser tests pass (556, one skipped as usual in a
worktree). Quick suite (Azure, two workers): 3,003 tests, no failures, one error: a test's stand-in for the offer
queue did not accept the new optional argument; fixed (`tests/test_trade_counters.py`), that test passes. The full
suite has not been run.

**Speed** (Azure, the Denver test league from Jan 25; the sim stops at the trade deadline, Feb 5, so 11 market days
including deadline week; processor seconds, three runs back to back in one job). New pieces switched off: 95.1 s; on:
81.5 s; on with Murray off the market league-wide: 80.1 s (the first run is slower from warm-up, so read these as "no
measurable change"). Stopwatch on the new pieces: under 0.01 s in total for the 11 days (8 shopping checks, 6 call
checks), plus 2.4 s for the one premium check, which runs only when a player is off the market league-wide, at most
every two weeks per player. In those 11 days, 5 teams that started shopping a player called Denver (one a day at
most; deadline week is busy).

**Follow-ups.** Real salary-for-picks offers reach the user rarely; if the user wants more of them, that is the trade
search, not talks. The home page's "offers waiting" count can lag after answering talks until the next refresh (seen
in part 1 too).

## Resume state
- 2026-12-01: built, committed on the branch (b426ff90 and later), GUI checked. Quick suite and the month speed check
  ran on Azure (`output/trade-talks-2/speedrun/month_speed.py`, moved there after the run; results in `result.json`, logs in `output/trade-talks-2/`). Test
  league `output/trade-talks-2/saves/den_talks.json`; GUI copy `output/trade-talks-2/gui_saves/` (now Stage 2);
  scripts in `output/trade-talks-2/`. Local launch entry `talks2-preview` (port 8782) in `.claude/launch.json`, marked
  assume-unchanged, not committed.
