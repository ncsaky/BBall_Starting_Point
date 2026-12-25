# Pass 8.3: a coach market worth shopping in

Progress: 0/6 - not started

Owner: the coaching session. Goal, from the user: "make hiring and retaining a head coach a genuinely interesting
basketball decision". This pass covers their points 4 and 5: control real tendencies for roster and circumstances, and
check the gap between employed and available coaches, with credible first-time head coaches.

## What is wrong today (measured by the coordinator, Dec 23)

A Washington career copy in January 2035, grades before the cutoff:

| Job | Employed: best / middle / worst | At or past 99 | Available: five best | Available middle |
|---|---|---|---|---|
| Head coach | 117 / 85 / 42 | 7 of 30 | 124, 89, 88, 71, 68 | 58 |
| Offensive coordinator | 81 / 68 / 42 | 0 | 64, 64, 64, 63, 63 | 61 |
| Defensive coordinator | 88 / 69 / 42 | 0 | 66, 65, 65, 64, 64 | 60 |

- `staff.staff_grade` stretches every coach's distance from 60 by 1.75, then cuts at 99. Seven different coaches look the
  same. The project rule is: rescale, never clip.
- In a new league the best available head coach is a 76 and the middle one 55, while employed coaches sit around 81. Hiring
  is nearly always a step down, so there is no decision.
- One coordinator a year is promoted into the head coach pool (`staff_lifecycle.refill_staff_pool`). It works, but nothing
  tells the player he is a first-time head coach.

## Build, in this order

1. **Find why grades climb.** Compare head coaches' traits in a new league and in 2035. If wins or years push them up
   without limit, say so with numbers before changing anything.
2. **Grades that tell coaches apart.** No cutoff at 99 and no pile-up: spread the same traits over the scale so that the
   order never changes, the best are rare, and an average coach still sits where he does now. Traits and their effect on
   games must not change. Find everything that reads the grade (asking price, firing, keep-or-replace, computer hiring,
   market order, card spreads, `COORDINATOR_KEEP_GRADE`) and keep each one's meaning, moving its threshold if needed.
   Everywhere a grade is shown must agree.
3. **A believable market.** A new league should offer a few experienced coaches about as good as the lower half of those
   employed, a few first-time head coaches, and the rest clearly worse. Nobody available should match the best employed
   coaches unless a team really fired him. Later summers follow the same shape.
4. **First-time head coaches.** Marked as such in plain words, cheaper, on shorter deals, younger, with habits (star
   workload, depth, veterans or kids) drawn from the same spread measured on real coaches. Do not invent a hidden bonus.
5. **A reason to take the lower grade.** Check, on five rosters, how often a candidate with a grade 5 to 15 points lower
   gives a plan the player could sensibly prefer (from Pass 8.1's comparison), and at what saving. Report the number even
   if it is disappointing.

Computer teams hire from the same market. Check that they still fill every job, stay inside their staff budgets, and do
not all chase the same man. A one-summer check through the staff code is enough tonight; the season runs come later.

**Not in this pass:** the interview, hiring a staff as a package, coordinators' made-up neutral 60s, in-game habits, scouts.
Use neutral wording ("the coach", "they") for coaches in any new text.

## Checks

Focused tests for: order kept and nothing above 99 or tied at the top; starting coaches' game effects identical to before;
market shape over ten generated summers and three seeds; first-time coaches marked and priced as described; every team
staffed. Look at the market, the coach card and keep-or-replace at 1280x720 and 1440x900.

## Overnight rules (Dec 23)

The user is asleep and asked for steady progress without crashes.

- Two 10-season runs own both heavy-job slots until late morning. **Run no test suite, season sim or other job longer than
  about two minutes** until the coordinator gives you the slot. Focused test modules and browser tests are fine.
- One preview server at most. Close it and its browser tab when you are not using it. Check `memory_pressure` before
  starting one; if free memory is under 25%, wait.
- Keep new files under 300 MB. Stop if free disk falls below 6 GB. Delete only files you made yourself.
- Copied or fresh throwaway saves only (`python -m nba_gm_data.save_copy`). Never open `output/saves-work`,
  `output/saves-final` or `output/pass80-coach`.
- Do not commit, push or merge. Work only in your own worktree. Use the main checkout's `.venv` Python with `PYTHONPATH=src`.
- If a choice is the user's, build the option you recommend where it is easy to change, and write the question down.
  Do not wait for an answer.

## Report (under 250 words, plain language, then stop)

What the player will notice, the before/after table, what computer teams do differently, what is unproven, questions for
the user, preview address and save name. Keep detail and a Resume state in this file.
