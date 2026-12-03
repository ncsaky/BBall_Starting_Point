# TALK-ACTIONS-1203: contract-talk moves in the bottom-right action area

Progress: 6/6 - done, in review (uncommitted)

Objective: while a contract talk (extension, rookie-scale extension, free-agent or re-signing talk) or a rookie option
decision is the open page, its moves stand in the bottom-right action area, in place of the sim buttons; the sim
buttons come back when the page closes or the user leaves it. Trade builder is out of scope.

## What the action area shows

- Before talks: Wait for his call, Final offer, Make an offer, and (main, far right) Ask what he wants.
- Offer entry, any later stage (Your turn, counter, rival interest, warning): Send offer (main; "Send final offer" after
  a final-offer opening); beside it Take his $X x N (only when he has a counter), Leave it on the table (free agents with
  an offer out), Make it final, Step away. At most five, usually three or four.
- Waiting for his answer: Step away only. Standing free-agent bid: Withdraw (and Step away).
- On hold: Reopen talks (greyed "Reopen on <date>" until the date).
- Signed, over, signed elsewhere: no moves, sim buttons stay. (Over: "what would bring him back" rows stay in the page.)
- Offer / Cap / Analysis (and Paid / Other for free agents) tabs: the same moves stay, so you can read the cap sheet and
  press Send or Take his. Send uses the draft from the Offer tab.
- Rookie option page: Keep him (main), Decline, Compare.
- Each move: hover title = its consequences ("He may counter", "No counter. May end talks"); the main one also has the first
  consequence as one tiny line under its name.

## What left the "Your move" column

The opening-choices list with its consequence dots, the Send/Reopen/Wait buttons, and the Take/Leave/Final/Step-away row,
Withdraw (status header), and on the option page Keep/Decline/Compare. Inputs (salary, years, promises, minutes, path,
route), "How it lands", the blocked-reason line, the tab pills and the GM note stay. Rebalance: with no form left
(opening choices, option page) the column narrows to 320px and the GM note moves up under the heading; on hold (nothing
left) the column goes and the talk widens.

## How it works

- New `src/nba_gm_data/gui/talk-dock.js`: finds the visible talk page, takes the action area's contents out (kept to put
  back), draws that page's `data-dock` buttons there, and presses the page's own (now hidden) button when one is pressed,
  so there is one set of handlers. A MutationObserver re-syncs on page changes, redraws of the board, and disabled changes.
- Pages mark moves with `data-dock="main|more"` (+ `data-dock-hint`, `data-dock-sub`). The page copies are hidden by
  `.is-docked` CSS only while docked; with no action area they stay visible (fallback).
- Enter in the salary box presses Send.
- sound.js ignores the hidden copy's click (no double click sound).

## Resume state

All done; changes uncommitted. Files: talk-dock.js (new), contract-talks.js/.css, option-page.js, sound.js, index.html
(`?v=talk-dock-5`, new script tag), tests/talk_dock.test.cjs (new, 13 tests). Browser tests: 613/613 pass
(`node --test tests/*.cjs`). Screenshots: output/talk-actions/*.jpg.

## Trade builder later

See the report: it needs its own dock provider for a full-screen dialog (footer is covered), the builder's multi-step
state (pick team / assets / review / send, counter, confirm with promise-break warning) mapped to the same
main/more moves, and a way to keep the sim buttons unreachable while the dialog is open.
