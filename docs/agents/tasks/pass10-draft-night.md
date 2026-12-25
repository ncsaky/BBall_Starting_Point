# Pass 10: your pick on draft night

Progress: 0/5 - not started

Owner: the playoffs session, after Pass 9.1. Release plan item 3, first part. Draft night today is watching picks go by and
choosing a name. Computer teams already trade picks with each other, but the code skips the user both ways, so nothing ever
happens to the user's pick. The goal: when you are on the clock, keeping the pick is a decision.

Read first: `play.py` (`maybe_run_ai_draft_trades_before_pick_state`, `ai_draft_trade_options`, `draft_trade_offer_assets`),
`app_actions.py` (`draft_room_payload`, `clean_draft_order_item`), `gui/app-draft-offseason.js`, `draft_scouting.py`,
`draft-boards.md`, `docs/UI_STYLE_GUIDE.md`.
`q2-draft-falling-prospects.md` is history: it describes the draft before it was rebuilt. Trust the code.

1. **Stop hidden ratings leaving the server.** `current_selection` is the raw pending record: the prospect's full class
   record (true potential, ceiling, current ability, hidden upside) and the pick the computer team plans to make.
   Finished picks also carry the full record. Send only what the screen uses, with the same public numbers as the board.
   Add a test that walks the whole answer (full and slim) and fails on any hidden field or on an upcoming pick's name.
2. **Offers for your pick.** When you are on the clock, show up to three real trade-down offers beside the board. Reuse the
   computer teams' own trade-up logic with the user as the seller: same legality, same limits on what they pay, and only
   deals they would accept. Each offer: team, the pick you would drop to, what you get. One button opens it in the normal
   trade screen, one accepts it. No offers is a normal answer; say so in a few words. Do not name who they want.
   Load offers after the board shows, so the board never waits for them.
3. **Move up.** When a computer team is on the clock, one "Trade for this pick" button opens the normal trade screen with
   that pick already in it. After a trade, the room must show the new owner of the pick and carry on from there.
4. **Fallers you can still take.** On the board, mark an available prospect who is four or more picks past the league's
   rank, with how far he has dropped. Give a reason only when the engine has one (injury, scouts who differ). Never invent one.
5. **Finish Draft says what it does.** It also makes your remaining picks for you, without saying so. When you still have
   picks, the button must say that.

Rules:
- A team that gets a pick in a trade with the user must choose for itself, from its own board, and the picks after it must
  react. The pick planned for the old owner must not carry over. Test both directions: moving down and moving up.
- If the user ignores every offer, the draft must come out exactly as today with the same seed. Prove it with a test.
- Offers use their own seeded random numbers, and asking again gives the same offers. A trade the user makes does not use
  up the computer teams' own trade allowance.
- Never change prospect ratings, pick values or trade standards to get more offers. Report how often offers come instead:
  over at least five drafts, by pick range (1-10, 11-20, 21-30, second round).
- No new page. It must fit at 1280x720 and 1440x900. Few words; the board stays the main thing.
- Time the draft room and one simmed pick before and after. Report both.

Overnight rules and boundaries: as in `pass9-playoff-home.md`, including no commit. The coaching session owns the staff and
coach files. Save Pass 9.1 as its own patch first, then this one on top as `output/pass10-final.patch`.

Report in under 250 words: how often offers come, whether the leak was real when you looked at the actual answer, times
before and after, tests run, and where to look. Then stop.
