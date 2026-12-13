# Editing the rotation

Progress: 4/4 - ready for review

A substitution now starts from the team on screen. In a copy of a Brooklyn career, giving Day’Ron Sharpe 14 minutes used to change 13 players. Now Bukky Oboye gives him those 14 and everyone else stays put.

## What to try

On Home → Your team → Minutes, move a reserve slider, let go and drag it back. The brief comparison shows the minutes moving on this edit. Signed numbers and the coloured stretch on each slider compare the draft with the saved plan. Auto minutes shows that Set minutes will switch it off. Returning to the saved plan or discarding restores the switch.

The slider prefers an unlocked reserve at the same position. When taking time away, it protects a starter’s first 26 minutes until the ordinary options run out. When filling time it normally stops at 28 for bench players and 36 for starters, allowing a higher coach projection up to 38. Those are preferences for sharing an edit. The game still accepts targets up to 48 and keeps its proportional fallback if locked players hold all the minutes. Actual playing time, lineup decisions, simulation, ratings and save format are unchanged.

## Resume state

Ready for coordinator review. The existing chart and slider code carry the change. No separate screen. Today currently shows stories, so test on Your team. Leave the earlier Scout edits in the shared files intact.

- 865 JavaScript tests passed, including seven new tests covering the live event handlers, undo, locks, injuries, incomplete plans and 5–16 player rosters. The 21 focused Python tests for minutes plans, starter changes and rules passed. Neither the quick nor full Python suite was run.
- Five Set minutes requests on copies of Brooklyn, Miami, Milwaukee and Washington careers returned and reloaded all plan minutes exactly, 240 per team. At 34 minutes Sharpe replaced Patrick Ngongba II as a starter. Miami's Conwell took 12 from Smith. Milwaukee had 18 unassigned minutes and needed no cuts. Probes are in output/rotation-feel.
- The work server refused the browser connection and the browser blocked the local file preview. Verified the markup and slider events in Node. The popover and numbers still need visual review at normal window sizes.
