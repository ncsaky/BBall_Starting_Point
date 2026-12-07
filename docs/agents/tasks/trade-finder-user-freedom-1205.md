# Top-tier players in trades: the user is free, computer teams hold on (TRADE-USER-FREEDOM-1205)

Progress: 7/7 - merged 2026-12-06 (user: "Yes, when clean"; full suite clean: see "Checks")

## User direction (their words, lightly tidied)

**2026-12-05.** "As the user you can trade anyone you want, and amazing assets should get amazing assets. What we want
to avoid is AI teams accepting giving away amazing assets too often, or for below asking price, or for no reason. If
the user wants to use trade finder on a premium asset they should be allowed to." Teams should not want to give away
Curry-like assets they build around or that are franchise icons. Other teams may still try something big if there is
any chance it goes through, but rarely. A computer team gives one up only for a serious reason, most typically: he is
ageing, the team has no route to contention for several years, and he asks for a trade because of it.

**2026-12-06 (notes on the first report).**
- Three firsts and two role players for Wembanyama: "SAS should still reject this."
- Mobley for Towns "maybe reasonable"; for Anthony Davis "not as reasonable but possible".
- The consensus top seven or eight players (not Amen Thompson, probably not Brunson) "almost never get traded ...
  they don't want to just sell their franchise cornerstone because you'll give them 4 firsts, especially when that
  player will be good for all 4 of those years". Giannis left only once he was older and the team had been bad for
  years; Dončić was a shock and the general manager was fired within the year.
- Cooper Flagg "cannot possibly be valued this low. He's a franchise cornerstone. A young one."
- "I hate seeing the word 'never' from you ... it's a lot more fun for the engine to say 'well almost no way, but
  with maybe just the right random roll and some conditional stars aligned'." Offers for an icon should be "rare,
  extremely circumstantial, and serious in terms of asset payment".
- "Do some IRL research to see if sources agree more with you or me."

## Real-league research (2026-12-06): the sources agree with the user

- The biggest pick hauls bought players **below** the top tier: Paul George (five firsts, two swaps and
  Gilgeous-Alexander), Gobert (four firsts and a swap), Mikal Bridges (five firsts), Desmond Bane (four firsts and a
  swap), Mitchell (three firsts, two swaps, three players; New York's five-first offer was not enough for Utah),
  Durant to Phoenix (Bridges, Cam Johnson, four firsts and a swap, after he asked out).
- No top-eight player in his prime has been sold for picks. Dončić (2025, no request) went for a star, a young player
  and one first, was widely panned, and Dallas fired its general manager nine months later.
- ESPN's Brian Windhorst reported that the league's mood is against giving up four first-round picks for anybody,
  and The Ringer found that the average first-round pick swap returns only second-round value. On Wembanyama being
  made available, Bleacher Report: "there's just no way that happens".
- Bill Simmons's February 2026 trade-value list has Wembanyama first.

Sources: ESPN, "Analyzing 14 blockbuster NBA trades since 2013" (espn.com/nba/story/_/id/47551613); ESPN, "How an
abundance of picks shapes future blockbusters" (id/39423002); The Ringer on pick swaps (theringer.com, 2022-10-12);
Bleacher Report, "Every NBA team's most untouchable trade asset" (articles/25424226); CBS Sports on the Bane trade;
NBC Sports and ESPN on Dallas firing Nico Harrison; The Ringer's trade-value page (theringer.com/nba-ranked/trade-value).

What it means for this engine: the first report's claim (teams should be able to pay three firsts for Edwards) was
wrong. The engine's real flaw is the opposite one: it would **sell** Edwards for three firsts.

## What the engine does now (uncommitted, UI playtest worktree)

1. **The user may shop anyone.** The "won't discuss him" rule no longer applies to the user's own players
   (`transactions.effectively_untouchable`).
2. **Offers for the user's star must meet a star's price** (`transactions.user_star_price_issue`,
   `trade_star_offers.star_price_issue`), and the finder builds star-sized packages
   (`trade_star_offers.star_price_packages`): a comparable player plus salary filler; the buyer's best young player
   plus firsts; a pile of firsts. A player 34 or older does not pay for a star under 30.
3. **Franchise cornerstones** (`trade_stars.is_cornerstone`): the ten best players on court who are under 34 and not
   a contract or injury risk, plus players 22 or younger with top-of-the-draft potential (84 or better). In a fresh
   save: Gilgeous-Alexander, Jokić, Wembanyama, Dončić, Cunningham, Antetokounmpo, Edwards, Holmgren, Haliburton,
   Tatum; and Flagg, Boozer, Dybantsa, Peterson, Caleb Wilson, Wagler.
   - A computer team does not trade one who has not asked out. Picks alone do not buy him.
   - **The rare exception, in place of "never"** (`team_planning.owner_listens`): each season a seeded roll (the save,
     the season, the team, the player) decides whether that owner would hear an offer. The chance is 0.5% a season;
     three times that if he is 28 or older on a team with no route back (window rebuilding or middle), three times if
     he is 32 or older, three times if he is publicly unhappy; never above 15%. LeBron stays 0 (rule 11).
   - In that season only a **historic offer** works (`trade_stars._star_issue`): a comparable star priced near him,
     a top young player with two firsts, or five firsts. The refusal text tells the user which case he is in ("the
     team is not trading him" or "it takes a comparable star, ...").
   - One who has asked out goes for the ordinary star price.
   - The user's own cornerstone is held to the same historic price in the finder, so lowball offers are not shown.
4. **Franchise icons** (the older rule: long-tenured faces of the team, Curry at 38) use the same listening roll, and
   then need a large overpay (30% of his value to the team, at least 30 points) carrying two firsts or a real
   replacement (`trade_stars.historic_icon_offer`, in `transactions.evaluate_trade_for_team`).
5. **Calls about the user's franchise-level player are rare** (`trade_user_offers`): only an urgent buyer high on him
   calls, whatever the user's window, and the call must meet the price above.
6. **Ageing icons can ask out for the typical serious reason** (`league_moods.stage_cap`): past his prime, team at
   35% or worse with no route back. The news states the motive ("At 34, he wants a real chance at a title before he
   retires, and the team is years away."). His request lifts his protection (`team_planning.franchise_icon_source`
   now sees mood-ladder requests; before, an icon who asked out still could not be traded).
7. **The user's stars are priced by their real role** (`save.apply_save_rotation_projection`,
   `transactions.trade_value_role_minutes`). The user's untouched team has a flat default rotation (stars at about
   26 minutes), and the price formula discounts anyone under 28 minutes, so the user's stars were 12 to 17 points
   too cheap: Flagg 75.8 on the user's Dallas against 89.4 on computer Dallas (now 89.0); Wembanyama 83.7 (now 95.4).
8. **Real draft picks keep their pick's price floor** (`transactions.drafted_rookie_value_floor`). The floor read a
   field only the in-game draft writes, so the real 2023-26 classes had none: AJ Dybantsa (first pick of 2026, out
   at the start) was priced 43.5, Kingston Flemings (No. 8) 33.9, Khaman Maluach 26.4, Zaccharie Risacher 33.3. They
   now get the floor and nothing more (Dybantsa 88.0, Flemings 77.7, Maluach 64.6, Risacher 68.1); 74 players move,
   all up. In-game draftees are unchanged. **This changes computer-team trades** (young picks are no longer
   throw-ins).

## Checks

- Tests: `tests/test_star_returns.py` (cornerstone tests; the fixture adds ten better players so its stars are plain
  stars), `tests/test_team_fit.py` (listening roll), `tests/test_real_draftee_floor.py` (new),
  `tests/test_league_moods.py`, `tests/test_trade_user_offers.py`, `tests/test_foundation.py`. The three-team toy
  league in `tests/test_multi_team_trades.py` switches the cornerstone rule off (`no_cornerstones`): its two best
  players are the best of 39.
- Quick suite (2026-12-06, all changes in): 3,365 tests, 0 failures; 190 slow tests left out, so that run is not the full suite.
- Full suite (2026-12-06, Azure 16 GB machine, one worker, this worktree with the UI session's uncommitted work also in it): 3,555 tests, 0 failures, 0 errors, 75 skipped, about 2 hours. A first run was killed for memory on a small machine and counted nothing.
- Probes on fresh saves (user owns the star, finder): Wembanyama 0 offers, Edwards 0, Flagg 0, Brunson 0, Mobley 5
  (Towns, or Anthony Davis with a young player), Curry at 38: 6 (Paul George packages). Minnesota as a computer team
  refuses three firsts and two role players for Edwards; Washington refuses picks for Dybantsa.
- Season runs (hands-off New York, seed 20261126, Stage 2, on Azure; saves in `output/tuf1206/`; compare with the
  scratch `season_compare.py`; trades from opening night to the next October):

  | Run | In-season trades | Summer trades | Franchise players traded |
  |---|---|---|---|
  | Baseline (`output/cc1205/soft`, 2026-12-05 code) | 22 | 25 | 0 |
  | Cornerstone and icon rules (`after`) | 22 (the same deals) | 27 | 0 |
  | Plus the draft-pick floor (`floor`) | 22 (different deals) | 24 | 0 |
  | Cornerstone rules, three seasons (`three`) | 22, 19, 26 | 27, 33, 25 | 0 in three seasons |

  The rules do not thin the market. With the floor, young picks become currency (Milwaukee sent Tyler Herro to
  Dallas for Risacher, Morez Johnson and Naji Marshall; Trey Murphy brought back a first instead of Kornet, Tobias
  Harris and seconds). One seed each, so read these as "nothing broke", not as tuned rates. The `after` run's final
  copy dropped its connection; its phase saves arrived, and `runs/tuf1206-after` is still on the `canada` worker.

## Open (for the user)

- **The value scale is too flat, and first-round picks are priced too high.** Measured on a fresh save: the best
  player 113.6, fifth 94.8, tenth 85.6, thirtieth 79.4, sixtieth 71.9; a typical first-round pick 61.5, the best
  98.3 (above Wembanyama). Three firsts (about 185) beat Edwards (about 84), which is why the engine would have sold
  him, and why no computer team ever pays a star's price: the user's cornerstones draw no offers at all. The rules
  above stop the bad sales; they do not make teams want stars the way real teams do. Fixing the scale (stars worth
  far more than depth, picks worth less) changes the whole computer trade market and both scorecards: its own task.
- Brunson-level stars (not cornerstones) still go for three firsts and filler, the rule approved on 2026-11-27. The
  recent real prices are four or five firsts.
- The user's untouched team starts with a flat rotation (stars at about 26 minutes). Only the trade price was fixed
  here; whether the coach should start from last season's minutes is a gameplay question.
- Nothing in the news says an owner is listening this season; the user finds out by asking (the refusal text
  differs). A rumour line would make the rare window visible.
- The finder says nothing when it comes back empty for a franchise player (GUI files belong to the UI task).
- `claude/untouchable-finder` (other worktree, uncommitted) is superseded: it blocked the user's own Curry.

## Resume state

Merged 2026-12-06 on the user's approval, after the full suite came back clean. Only this task's files were committed;
the UI session's uncommitted work stays in the worktree. The follow-up (a steeper value scale, picks priced lower) is
its own task: `docs/agents/tasks/trade-value-scale.md` once that session writes it.