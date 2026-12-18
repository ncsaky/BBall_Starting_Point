# Pass 7.2: sign-and-trade market integrity

Progress: 6/6 - review fixes done, merged

Branch `codex/pass7-2-sign-and-trade` (worktree `.claude/worktrees/pass72-sat`). Not touched:
contract prices, ratings, possession engine, live saves, servers.

## The problem
The player only had to get his stored asking price, the sending team only had to not be bidding and receive any pick
or player, and rival bids were thrown out on completion. Reproduced: $15M over three years beat a live $25M, four-year
bid.

## The rule now (`sign_and_trade.ai_answer`, used by the user's proposals, the screen's rows and `ai_pass`)
- Player: the same test as a direct offer from the new team (`play.user_offer_verdict`): today's bar, best rival bid,
  team context. So day one is hard, and a preferred team can win him for less.
- AI receiving team: rotation player it is pursuing, better than anyone it sends back, among its nine best, can't be
  signed outright, within 1.2x his ask, fits payroll and hard cap.
- AI sending team: not still bidding, not a restricted free agent, something comes back (cash only when the receiver
  has no second-round pick) and its value (players, picks, luxury tax, unwanted salary) is not below zero.
- Also: a signed offer sheet now blocks a sign-and-trade (legality).
- Screen: as receiver you set salary and years; as sender each row shows the most that team would pay (see below).

## Market check: one replayed 2027 summer (same start, same seed, hands-off user)
| | Computer sign-and-trades |
|---|---|
| Old code | 3 (Williams, LaRavia, Mitchell) |
| New rule | 1 (Williams, $10.8M instead of $9.8M) |
| New rule, sender allowed to lose 5 value points (not applied) | 2 (Williams, LaRavia) |

- LaRavia and Mitchell signed ordinary deals elsewhere ($6.4M and $8.0M).
- Refused by the sender: LaRavia -3.0 at best (a second-round pick is about 25 points), Mitchell -2.2.
- Real summers had 3-11. One summer is a small sample. Logs and outputs in `output/pass72/`.

## Washington's 2031 Wallace deal
It would not happen as made. It was June 30 (market day one): a 28+ minute player needs interest 88, and at his asking
price with four years the most any team can reach is 89, with a perfect fit and everything else; a usual team reaches
about 70-76. Since Pass 7.1 his 2031 price is also well above $25.4M (as-of probes: about $41M in 2029), so that offer
is too low on any day. Whether Oklahoma City would have taken Markkanen and Reed can't be rebuilt: no save from that
day exists.

## Two older screen bugs fixed on the way (they made the panel unusable or wrong)
- On a free agent's page, "Other ways" showed only its heading: the view was squeezed into a strip about 80px tall.
- Ticking "Add our next second-round pick" on that page did nothing, so the pick was never offered.

## Checks
Sign-and-trade scenarios 19/19; focused Python run 671 tests, no failures (15 skipped); browser tests no failures;
clicked through both sides of the screen on a throwaway copy, and ran one deal to completion through the server code.
The full suite on GitHub is run before each merge.

## Review round (after Codex's check)
- A refusal no longer says a rival bid's salary or length.
- "Check the rules" gives rules and money exactly, and only the assistant GM's guess on who would agree
  (`private_read`, the Trade Builder's words and hidden offset). The answer comes on proposing (`settle`).
- Trading your own free agent: each row is the team's own offer (the most it would pay, the players and pick it would
  send) with the same guess; he signs at the lowest step that wins him.
- Any change to salary, years, players or pick drops the last check on both screens; the confirmation names the assets.
- Decided by the user: a sending team never accepts a deal that leaves it worse off. Loyalty, manager personality or
  player relationships may justify exceptions later; no plain tolerance.
- Repeat proposals: settled by the two-tries rule below.

## Two tries a day (user, Dec 18)
- After the player turns down two proposals for one destination on one game date, he won't look at another until the
  date moves (`sign_and_trade.propose`, stored in the save as `sign_and_trade_refusals`). The first no says so.
- Free: checks, illegal proposals (including a salary outside the contract bounds) and a team's no. With a person on
  one side the teams answer before the player, so a team's no says nothing about him. Computer deals are unchanged.
- Other destinations count separately. On the last market day the warning says he may sign elsewhere first.
