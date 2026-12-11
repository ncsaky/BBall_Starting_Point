# Team page (UI note 14)

Progress: 5/5 - done, waiting for review

**Summary (plain language).** Click any team in Today's standings card and a team page opens. It is one screen that
doesn't scroll (checked at 1667×926). It shows: the team's general manager in place of "Your job" (years in the job,
his record with the team, reputation, how he feels about dealing with you, the team's window and strength rank); the
standings card; the starting five and depth chart with every view checkbox (read-only minutes; click a player to open
his card, Back returns to the page); the staff with grades; "Core and roles" (long-term core, core for now, rising,
useful, replaceable, the tiers the AI uses); a Draft picks button; their trading block; and their wants, each with the
players and picks of yours that fit. Escape or Close shuts it. A team in the page's own standings opens that team.

**How.** Server: new `team_page` action (`team_page_payload` in `app_actions.py`), built on the save's shared read
context, so a team after the first takes well under a second. Client: new `team-page.js` / `team-page.css`; the page
sits inside the app container with Home's own layout classes so Home's styles (depth chart, standings) apply unchanged.
Small edits: `home-depth.js` (a `setForeign` switch: other team's rows and morale, no minutes rule, roster moves,
payroll or seasons-ahead buttons), `home-front.js` (standings rows are buttons; `standings` exported),
`app-dashboard-blocks.js` (`openDraftPicksModal(team)`), `index.html` (tags).

**Tests.** `tests/test_team_page.py`, `tests/team_page.test.cjs`; all browser tests pass.
Not done: Morale/Outlook lines use the same data as for your team; no change to the two-way rows (other session).
