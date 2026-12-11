# Prospect playstyles and "Plays like"

Progress: 6/6 - done, committed on claude/prospect-comps-bb8bd2 (not pushed or merged)

## Summary

Draft prospects now get the same 2K-style playstyle label NBA players got tonight, twice: what his game is today
and what it is likely to be at 26 ("Slasher → 2-Way 3-Level Post Scorer at 26"). His card also has a **Plays like**
strip: the three NBA players in their prime closest to that projected game in size, skill and playstyle, with
headshots and labels; a click opens that player's card. Isaiah Hill, a shot-blocking 7-footer, plays like Dereck
Lively II, Evan Mobley and Walker Kessler; Cayden Daughtry, a 6'0" scoring point guard, like Immanuel Quickley,
Tyrese Maxey and Jalen Green.

Where it shows:
- **Prospect card**: today's label and the arrow to his peak label head the banner; "Plays like" sits under the
  scouting report on the first page.
- **Home's Upcoming Prospects cells** (Roster screen): his peak label as a line under position, age and school;
  hover shows both labels.
- **Draft boards** (the draft-night board and the wide board): a "Style" column, sortable, the peak label wrapping to
  a second line rather than being cut.
- **Draft night**: the pick announcement's line reads "PG · age 19 · Slashing Offensive Engine".

Everything follows the scouting fog: labels and comparisons come from what your scouts have read of him (the same
estimate the card's ratings page uses), so they can change as scouting improves, and they stay hidden below 20%
scouted, like his ratings.

## How it works (`src/nba_gm_data/prospect_comps.py`)

- **Today**: a prospect is rated the way a signed rookie is (`prospect_cards._scouted_view`, then
  `ratings_model.estimate_prospect`): the 94 inputs the engine would give him if he signed now, from your scouts'
  read. The label is `player_archetype.classify` on those inputs, the same function NBA players' labels use.
- **At his peak**: the game's own development forecast (`development_outlook`, the Player Development graph's
  middle line and the AI's development upside): the season's monthly development function, healthy, at his projected
  minutes, routed through the 94 inputs, run from the summer he is drafted to age 26 (at least three seasons). The
  development curve has almost run out by then (`health.INPUTS_AGE_FACTOR`). Quarterly steps, as the AI's upside uses.
- **Plays like**: `player_similarity`'s size, skill and playstyle blocks and weights, against league players aged 23
  to 32. Production is left out (a prospect has none). Young players are left out because their own numbers are not
  their peak yet (before that rule, half the comps were last year's rookies); old ones because their bodies have aged.
  Ties go by player id.
- **Speed**: results are kept per scouting read (a few hundred entries), so a class costs about 1.5 s the first time
  in a month (when scouting reports move) and nothing after. The league's comparison table is built once per save
  revision and shared with the career page's closest players (`app_actions.similarity_table`), only when a prospect
  card is opened.

Payloads: `prospect_card` adds `archetype`, `archetype_peak` (label, words, age) and `plays_like`; every draft board
entry (`enrich_draft_board_scouting`: Home's snapshot, the draft room, phase pages) adds `style` {now, peak, peak_age}.

## Top 10 of the 2028 class (test save: Washington, Dec 3, 2027)

| # | Prospect | Today | At 26 | Plays like |
|---|---|---|---|---|
| 1 | DeMarcus Henry, SF 6'7" | Slasher | 2-Way 3-Level Post Scorer | Jaylen Brown, Brandon Miller, Cedric Coward |
| 2 | Joaquim Boumtje Boumtje, SF/PF 7'2" | Slasher | Shot-Erasing 3PT Slasher | Peyton Watson, Kelly Oubre Jr., Cedric Coward |
| 3 | AJ Williams, SF 6'7" | Slasher | 2-Way Slashing 3-Level Scorer | Jaylen Brown, Andrew Wiggins, Cam Whitmore |
| 4 | Cayden Daughtry, PG 6'0" | 3PT Playmaker | Slashing Offensive Engine | Immanuel Quickley, Tyrese Maxey, Jalen Green |
| 5 | Beckham Black, PG 6'3" | Slashing Playmaker | 3PT Playmaker | Immanuel Quickley, Tyrese Haliburton, Tyrese Maxey |
| 6 | Isaiah Hill, C 7'0" | Rim Runner | 2-Way Rim Runner | Dereck Lively II, Evan Mobley, Walker Kessler |
| 7 | Zion Green, PF 6'9" | Slasher | Shot-Erasing Shot-Creating Slasher | Cedric Coward, Andrew Wiggins, Brandon Miller |
| 8 | Viktor Akinyemi, SF/SG 6'8" | Spot-Up Shooter | High-Flying 3-Level Scorer | Brandon Miller, Aaron Nesmith, Andrew Wiggins |
| 9 | Darius Wabbington, C 6'11" | Rim Runner | 2-Way Power Finisher | Dereck Lively II, Evan Mobley, Walker Kessler |
| 10 | Colben Landrew, SG 6'6" | Mid-Range Shooter | Mid-Range Shooter | TyTy Washington Jr., Brandon Boston, Jaden Ivey |

Basketball check: the scouts' words match (Henry "versatile forward, three-level scoring, passing, rebounding";
Daughtry "shooting off the dribble, fast-pace playmaking, small for a guard"; Hill "shot blocking, above-the-rim
finishing"). Bigs get bigs, small guards get small scoring guards, two-way wings get two-way wings. The weakest:
Cedric Coward turns up for three wings (his profile sits in the middle of the wing group), and Colben Landrew, who
has no standout skill yet, keeps the plain "Mid-Range Shooter" and gets bench guards as comps, which is honest for
a player the scouts see as a project. On the opening-day league, the 2027 class reads sensibly too (Tyran Stokes →
Siakam, Jaylen Brown, Jalen Johnson; Motiejus Krivas → Kessler, Broome, Wagner); Patrick Ngongba II drawing Giannis
as a "2-Way Power Finisher" is the loosest.

Open question for the user: labels move a lot between ages 19 and 21 in the forecast (a 19-year-old's skills grow
fast), so the peak label is a projection, not a promise. The hover says so ("from your scouts' read and the game's
development forecast").

## Files

- Engine: `prospect_comps.py` (new); `player_similarity.profile_from_features` (small refactor);
  `app_actions.py` (`similarity_table`, `similar_player_rows`, `prospect_style_payload`; the closest-players action
  now uses the first two).
- GUI: `prospect-comps.js` and `.css` (new); one-line hooks in `player-banner.js` (the peak after today's label),
  `app-player-card.js` (the strip), `app-helpers.js` (the row field and its sort), `app-season-cards.js` (the column
  and the Home cells' line), `app-draft-offseason.js` (the column and the pick line); cache tags in `index.html`.

## Tests

- `tests/test_prospect_comps.py`: peak age; nearest profile wins and production is ignored; only prime-age players can
  be named; ties by id; no scouting read, no label; the 2027 class's top 10 all get both labels and three comps;
  centers' comps are bigs and point guards' are guards; the same read gives the same answer.
- `tests/prospect_comps.test.cjs`: banner markup, "Plays like" strip, list cell, Home line, draft-night lookup, hooks.
- Run: those two, `test_player_similarity`, `test_player_banner_payload`, `test_prospect_identifiers`,
  `test_prospect_rating_parity`, `test_real_prospects`, `test_dashboard_metrics`, and all browser tests. The full
  suite has not been run.

## Not checked

The draft-night board and pick announcement were checked as markup and drawn from this class's data, but not on a
real draft night (no test save sits at the draft). The board gains a 150 px column; on a narrow window it may need to
scroll sideways.

## Resume state

Done. Test save copy and launch entry removed.

## Follow-up 2026-12-11: spreading the comparisons out

**What was wrong.** Measured on a copy of the user's save (2028 class, 60 scouted prospects): Trey Jemison III was
the "plays like" name for 14 prospects (first pick for 11), Jonas Aidoo 7, Rienk Mast 6. Cedric Coward was never
above 4, so he was the visible repeat among wings, not the worst one. Cause: not Coward and not one input dominating.
The league simply has few prime-age (23-32) rim-running centers, and this class has a dozen, so they all land on the
same two or three veterans. Wings and guards repeat less for the same reason, in smaller doses.

**Fix.** The comparisons are now handed out across the whole class at once (`class_plays_like` in
`prospect_comps.py`): the closest prospect-and-veteran pairs are settled first, and a veteran can be named for at
most 3 prospects in a class; anyone who loses a slot gets the next-closest veteran. Same size/skill/style distance
as before, so positions still match. The class table is built once per save revision (`app_actions.class_comps`,
about 1.4 s the first time because it reads every prospect's cached profile) and only when a prospect card is
opened. If the class cannot be built the card falls back to the old per-prospect list.

**Result (same class).** No veteran is named more than 3 times (before: 14). Average likeness gap 15.5 → 15.7
points, worst 23.4 (unchanged), so a few comps are slightly looser, none are a different position group.

| Prospect | Before | After |
|---|---|---|
| Cayden Daughtry, PG 6'0" | Quickley, Maxey, Jalen Green | Quickley, Maxey, Haliburton |
| Darius Wabbington, C 6'11" | Lively, Mobley, Kessler | Lively, Mobley, Krivas |
| Colben Landrew, SG 6'6" | TyTy Washington, Boston, Clifford | TyTy Washington, Clifford, Ivey |
| Lewis Uvwo, C 6'11" | Broome, Lively, Kessler | Broome, Lively, Mobley |
| Latrell Allmond, C 6'8" | Jemison, Keita, Mast | Keita, Mast, Castleton |
| Luigi Suigo, C 7'3" | Jemison, Udeh, Aidoo | Udeh, Aidoo, Malik Williams |
| Xavier Young, C 6'10" | Kessler, Broome, Keita | Kessler, Broome, Sabonis |
| Enzo Schroeder Valencia, SG/SF 6'4" | Jalen Green, Quickley, TyTy Washington | Jalen Green, Maxey, Herro |
| Reese Alston, PG 6'2" | TyTy Washington, Jalen Green, Cole Anthony | TyTy Washington, Jalen Green, Malik Monk |
| Caleb Ourigou, C 6'11" | Wiseman, Mast, Jemison | Wiseman, Jake Stephens, Castleton |

Judgment: all ten still read as the same kind of player (centers get centers, guards get guards). The top of the
class (Henry, Boumtje, Williams) is unchanged, Coward is still a comparison for three wings but no more. The
weakest swap is Xavier Young getting Sabonis, a passing center for a shot-blocking one.

Files: `prospect_comps.py` (`class_plays_like`, `CLASS_CAP`), `app_actions.py` (`class_comps`, card passes team/year),
`tests/test_prospect_comps.py` (cap, closest-keeps-slot, repeatable, real class). Browser tests unaffected.
