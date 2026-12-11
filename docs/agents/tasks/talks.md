# Contract talks: UI notes 3, 4 and 5 (Dec 11 batch)

Progress: 7/7 - done, committed on the branch for review

**In plain words.** Noah Penda's talks said "You can't afford his number" though he would have signed. The page
compared the top of each asking range with the most his first season may pay, and every range's top was a little
over it. Now a length counts as out of reach only when even your best legal offer is under the bottom of his range.
When a player really is out of reach, the page says which rule stops you. In "Your move" the buttons now sit above
the payroll chart, and the chart is taller.

## Note 3: "Why can't I afford his number?"

- **The rule involved:** payroll and the hard cap had nothing to do with it. The rule is the extension first-year
  limit. Penda earns $2.5M, so his extension's first season may pay at most 140% of the league's average salary:
  $22.44M (seasons 2029-30 on; the 2028-29 team option season stays as it is). His hard-cap room in those seasons was
  $158M and more.
- **The bug:** his ranges were 1 year $22.6-25.5M, 2 years $21.4-24.2M, 3 years $20.1-22.9M. All three tops passed
  $22.44M, so the page called every length unaffordable and turned off the opening buttons. But his hidden number for
  two and three years was under the limit: the engine accepts $22.44M × 2 or × 3 (checked on the Oct 3 backup).
- **Fix** (`gui/contract-talks.js`): a length is out of reach only when the most its first season may pay, times what
  that shape is worth to him (a player option when the talks offer one; for free agents, any salary path), is under
  the bottom of his range. For Penda only the one-year length is marked now.
- **Naming the rule:** when every length is out of reach the heading reads "He wants more than you can pay". Under
  it, a line from the server names the limit: "The rules let an extension's first season pay at most $X: 140% of the
  league's average salary" (or of his current salary, or his maximum), or "Your room under the hard cap lets his first
  season pay at most $X". Code: `contract_ai.extension_first_year_rule`, `contract_talks.limit_note`, and the talks
  field `limitNote`.
- Unchanged: his asking numbers and how he answers offers (no change to outcomes or random draws).

## Note 4: buttons above the payroll

The button area (`.ct-dock-slot`) now comes before the payroll chart in "Your move". With the offer form open, the
buttons follow the form. With no form, they sit right under the heading.

## Note 5: the squashed chart

The talks chart was already the same size as the player page's (300px tall, bars about 240px). So the change is
to make it taller on the talks page only:
- under the offer form: 380px, bars about 326px (that column scrolls anyway);
- with no form: it fills the rest of the column, at least 300px (about 350px at the user's 1667×926 window, no
  scrolling).

## Tests

- `tests/contract_talks.test.cjs`: Penda's case stays affordable and only the one-year length is marked; a true
  out-of-reach case names the rule and disables opening.
- `tests/test_talks_limit_note.py` (new): rule wording and the note.
- `tests/ui_notes_1210d_talks.test.cjs`: the chart height check is updated to the new layout.
- Ran: all 103 browser test files pass; `test_contract_talks`, `test_contract_talks_free_agents`,
  `test_extension_builder_payload`, `test_star_contracts`, `test_contract_history`, `test_talks_limit_note` pass.
  The full suite has not been run.

Screenshots (1667×926) in `output/ui-workbench/talks-shots/`: `penda-opening-before-layout-change.png` (the fix, old layout), `penda-offer.png` and `penda-offer-scrolled.png` (offer form), `champ-before.png` (no form) and `champ-offer-scrolled.png`.
