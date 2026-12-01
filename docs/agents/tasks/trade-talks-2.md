# Trade talks, part 2 (TRADE-TALKS-2)

Progress: 5/7 - checking on a real league (premium example, three-team and shopping talks)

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
every team. A league-wide off-the-market player reaches your inbox only when a team **really wants him** (he fits its
top trade target) **and** its best package gives you a **clear premium**: your side of the deal (the engine's view of
your team) comes out ahead by at least 20% of his trade value, and at least 10 points. The premium is a filter on the
AI's own acceptable packages, not a loosening: the AI pays it only because he is worth that much more to it. Such an
offer opens with "We know he's off the market. Here's what we'd pay." at its best price, final. Checked at most once a
market day (one trade-finder run, about 2 s). The off-the-market list shows at the top of the trade offers window,
each with a "Put back" button.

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
market day, standing permitting): "WAS is taking offers on Kuzma. We want young players and picks back." The price
ladder is its packages for you, but only ones that beat the best rival bid (the market's own rule). Ends when the
shopping ends.

## Resume state
- 2026-12-01: design written. Next: engine (trade_standing.py, trade_talks.py), hooks, GUI, tests.
