# Basketball GM · coordinator handoff · December 22, 2026

You are the lead for product decisions, sequencing, code review and integration. The user has moved coordination to Claude to conserve Codex usage. Use separate Claude Code sessions for scoped builds and test runs. Reserve Codex for short independent opinions when the user asks. The user makes design and release decisions.

## First conversation

1. Read AGENTS.md and the active rows of docs/agents/BOARD.md. Skim docs/agents/STATUS.md for orientation. Verify the current Git state. This handoff is a snapshot.
2. A Sonnet 5.6 session is already investigating coaching attributes, staff overlap, rotation differences and interviews. Its assignment is **investigation only**. Get its findings before assigning more coaching work. Do not duplicate its research.
3. Read output/pass80-coach/docs/agents/tasks/pass80-coach.md in the main checkout. The preview is isolated and awaiting user playtesting. A fresh worktree will not contain it.
4. Combine the findings and player feedback into one small playable next step. Give a recommendation, identify the main trade-off and write the worker prompt. Reading this document authorizes no merge, push, save edits or new build.

## Protect the current work

- Local production checkout observed at 94649fee. Passes through 7.2 and the sign-and-trade retry rule were reported merged to main and codex/immersive-franchise-journey. The last reported full run passed 4,633 Python tests and 170 browser test files. That result excludes the coaching prototype.
- Preserve unrelated changes in .claude/launch.json, docs/agents/BOARD.md, docs/agents/tasks/input-impact-1215.md and scripts/research/input_impact_1215.py. Use the board to avoid conflicts. Ask before committing or merging. Run the full suite on final code before integration.
- **Do not clean output/pass80-coach.** It is a separate local clone on codex/pass80-coach, based on 94649fee. Its implementation and tests are uncommitted, including new untracked files. A branch merge or plain git diff alone would miss work. Review git status inside the clone. Transfer reviewed changes including new files, reconcile the board manually and exclude all save data, logs and generated outputs.
- Use disposable saves, isolated preview ports and the project's two-heavy-job limit. Avoid live games and saves. Default playtest is a fresh Random Team. Request a particular copy only when a rare event, known setup or long-term question warrants it.

### Coaching preview

Port 8825 was offline at handoff. To restart on request, check the port is free and run from the main checkout in a separate terminal.

```sh
cd output/pass80-coach
PYTHONPATH="$PWD/src" ../../.venv/bin/python -m nba_gm_data.app_server --root "$PWD" --save-dir "$PWD/output/previews" --port 8825
```

At http://localhost:8825/ load Coach_WAS for the unaccepted suggestion. Trial_WAS already has a stagger applied. Your Team → Coach’s plan compares Healthy with the automatic full-strength plan. The Coaching checkbox shows each difference in place. Existing Fit controls can undo a stagger.

Washington's Haliburton and Jakučionis played together in 11 of the last 15 games. Team scoring was 115.7 points per 48 with at least one on, 104.8 with both sitting. They sat together 6.8 minutes per game. This is descriptive, subject to pace, other lineups and opponents. Approving changes a pairing preference and preserves minute targets. The coach's unrestricted plan gives Jakučionis zero. Investigate whether that disagreement makes basketball sense before selling the plan as evidence of a candidate's judgment.

This prototype covers one suggestion. It has no new coach personalities, automatic delegation, hiring or performance boosts. A quiet notice appears on Your Team. Frequency is per browser, save and team. Only when asked, at most every 15, 8 (default) or 3 games. No sim stops. The prior check passed 24 focused Python tests and 1,183 Node tests. Browser review used a narrow window. Full Python, wide layouts and season-long advice quality remain unchecked.

## What the player cares about

**Make a quick decision possible and a deep investigation rewarding.** Give excellent evidence while preserving uncertainty over outcomes. Ask before hiding existing information. Keep rules, legality, finances and completed results precise. Separate estimates from observed results. Never claim a gameplay bonus the engine does not produce.

- Protect horizontal navigation, stable left sidebar and footer, sim shortcuts, stacked checkboxes that keep players in place, Healthy / Next Game / saved plans, minute transfers and morale feedback. Preserve heat maps, rating distributions, archetypes, four-year outlook and payroll charts, and especially the team identity sentences that change with injuries.
- Preserve contract comparables and the draggable salary point, waiting for a call, Bird rights versus extension ceilings, private trade checks, integrated conversations, Pocket, Send elsewhere, pick reshuffling, alternative offers and the distinction between acceptable and legal. Private experiments should never hurt relationships.
- The user plays quickly, often a series at a time, and cares about difficult roster decisions. Washington stayed engaging for years. Long-term stability is a strength. A typical decision was keeping Wallace for free agency, extending Jakučionis and trading Kessler for cheaper depth and a pick. Build around those decisions.
- Visually favor basketball data, clear type, hierarchy and compact controls. Avoid piles of pills, generic dashboard styling, repeated prose and cramped charts. Check 1280×720 and 1440×900. The fit constellation's organization is approved. Its styling is not the broader visual reference. A substantial visual redesign is expected before release.

## Coaching direction

- One short interview path. A suggested starting point is one required roster-specific question and up to two follow-ups. Preview the candidate's actual preferred rotation in familiar minutes controls. Let credible differences and incomplete information shape the hire. Test whether someone would choose a lower-rated coach.
- The head coach runs day-to-day basketball within the user's explicit instructions. Preserve locks, intentional zeroes and injury plans. Surface disagreement, allow an override and keep fast simulation viable. Show one observation, a few relevant numbers, the proposed change and its cost. Coaches can misinterpret real evidence. Avoid random bad advice.
- The coach diagnoses basketball problems. The assistant GM finds acquisitions. The development lead owns training. A good one could unlock a broad focus such as shooting. Never expose individual attribute training. Scouts can flag overlooked prospects. Explore a single coaching-staff hire with visible coordinator strengths and meaningful budget allocation. Avoid uncontrollable staff losses or collectible badges.
- Exceptional coaching fits may be outlined in blue if justified by actual mechanics. No quota. Try giving team identity more prominence without shrinking the roster. Keep decision history for later consideration. Defer broader tactical controls until playtesting supports them.

## Remaining work before release

Recommended order, subject to the user's playtest. Keep these on the release plan.

1. **Coaching and staff.** Establish meaningful differences between candidates, staff retention decisions and visible effects during play. Make delegation trustworthy. Test frequency and discoverability on a fresh team.
2. **Playoffs on Home.** Keep the bracket, rivalry text, Last Game, calendar, injuries, minutes and horizontal access. Allow next-game preparation while awaiting an opponent. Compare projected fives. Explain surprises using a returning star, a breakout or a deadline acquisition. The bracket already tells the series results. Optional coach adjustments for one game or a series must expire cleanly. Preserve series simulation and configurable stops. Check highlight flicker.
3. **Draft, scouting, owner and locker room.** Make falling players, conflicting scouting opinions, trading up or down and marketing a pick actionable. Improve the draft summary. Make owner expectations, job security and GM relationships responsive. Check that morale consequences are noticeable without forcing conversations. Pass 7 already added trade reactions, promises, grievance options, better newcomer minutes and consistent displayed mood.
4. **Financial clarity and polish.** Explain tax, payouts, apron restrictions and hard caps through the actual in-game consequences. Let the user explore retaining two players together. Check first-click loss on Propose after a refresh. Verify the older-player salary floor before tuning. Pass 7.1 fixed stale summer pricing. Pass 7.2 added competitive sign-and-trades and two player refusals per destination per market day.
5. **Design and release testing.** Improve hierarchy throughout, especially staff, team pages, tables and transitions. Preserve existing successful interactions. Run fresh teams, long careers, unusual roster states and regression checks before release.

**Engine boundary.** The passing-turnover correction shipped. Two pick-and-roll prototypes remain research only. Accuracy, speed and validation trade-offs did not justify adoption. Do not restart that research without a specific decision. A fit map can offer clearly identified scouting estimates. Preserve all-player connections, multi-player comparisons and draggable nodes. Separate estimates from simulated effects.

## Keep coordination inexpensive

Use Sonnet for routine investigations, implementation and tests. Reserve an Opus review for a difficult decision, design comparison or high-risk change. Judge by accepted work, rework and allowance used. Avoid maximum effort by default. Keep logs in task files. Ask workers for the decision, evidence, unresolved risk, test status and preview location in under 250 words. Update the board and a short checkpoint after each pass so a fresh coordinator can resume without the transcript.
