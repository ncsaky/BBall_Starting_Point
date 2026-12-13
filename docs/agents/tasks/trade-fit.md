# Trade Builder salary matching

Progress: 4/4 - done, ready for review (Codex built it; Claude Code finished the checks and polish on 2026-12-13)

Give feedback at the point of choosing a contract. Keep the deal and GM decisions separate. No changes to negotiation, trade rules, gameplay or saves.

## What it does

On the Pick assets step of a two-team deal, the bar beside "The deal" shows each side's outgoing salary and whether salaries fit on both sides, using the transaction check's own dollar amounts (`trade_payroll.py`, sent with each team's assets). When they don't:
- The line says what to do: "MIA must send $16.0M more" (guaranteed money, after the 125% + $5M rule). The full reason ("Takes back $17.5M too much", "over the hard cap") stays in the tooltip and on The deal page.
- A green "$" on a portrait marks a player who would make the deal fit on his own, on either list.
- If no single player works, the line says "Takes two players". The "2" marker appears only when four or fewer players could be half of a pair (otherwise it marked nearly every row). Hovering or tabbing onto any player previews the deal with him in it, and lists his pair partners.

## Checks (2026-12-13, Claude Code, copied Miami save on a spare port)

- Daniels for nothing: "MIA must send $16.0M more · Takes two players". Add Portis: "$1.5M more", "$" on the 10 teammates who complete it.
- Portis + Gardner for Daniels: "Salaries fit"; asking Atlanta returned **legal** from the engine (Atlanta declined on value).
- Jović for Daniels: "MIA · $0.1M over the hard cap"; the engine returned **illegal** for the same reason.
- Adebayo for Daniels: "ATL must send $10.8M more", "$" on 8 Atlanta players.
- Keyboard: tabbing onto a checkbox shows the same preview. Fits at 1440 and 1280 wide.
- Tests: `tests/trade_fit.test.cjs` (7), all 874 browser tests, `tests.test_trade_payroll`, `tests.test_trade_negotiation`.

## Resume state

Done. Not run: the full Python suite. Three-team deals keep the old count line (by design).
