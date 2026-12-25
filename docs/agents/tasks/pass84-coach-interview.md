# Pass 8.4: a short interview that changes who you hire

Progress: 0/4 - not started

Owner: the coaching session, after Pass 8.3. Design by the coordinator while the user slept: keep it small and easy to
change. The user's direction: "one short interview path"; one required roster question and up to two follow-ups; let
"incomplete information shape the hire"; no fake answers and no random bad advice.

## The idea

Every candidate already answers the required question for free: "How would he play my roster?" (Pass 8.1). What the player
cannot see is how good a first-time head coach really is (Pass 8.3 shows ranges). So the interview lets the player choose
**which two things to find out** about each candidate. You never learn everything before you hire.

## What the player does

On a head coach candidate's card: **Interview**, with "2 questions left". Pick from four, each with one line on what it tells you:

| Question | What the answer gives |
|---|---|
| "How do you run a rotation?" | The exact rating for rotation management |
| "A starter is unhappy. What do you do?" | The exact rating for the locker room |
| "It's Game 5. What do you change?" | The exact rating for the scheme |
| "<Your best player> is out a month. Who plays?" | Their minutes plan without your best player, against your current coach's |

- For an experienced coach the three ratings are already known, so only the injury question shows. Say nothing about the others.
- A revealed rating replaces its range on every screen, and the grade range narrows to fit what is now known. It must still
  contain the truth and must not give away the rest.
- The answer is one or two short sentences built from the real rating or the real plan, with the number beside it. Three
  tones (strong, ordinary, weak) are enough. Nothing the engine does not back up. Neutral wording ("the coach", "they").
- Answers stay for that candidate while they are on the market, and after you hire them. Two questions each, no reset by
  reopening, undoing or reloading.
- Quick path: hiring without an interview stays exactly as easy as now. Never a required step, never a pop-up.
- Computer teams keep judging by the middle of the range. Finding more out is the player's reward for looking.

## Order

1. Check in one paragraph that this holds together with the code as it is. If a part does not, say so and build the rest.
2. Server side with tests: two-question limit, answers saved, ranges narrow and still hold the truth, no exact values in the
   payload until asked, game results unchanged.
3. The card. Reuse the comparison window for the injury question. No new page. Check 1280x720 and 1440x900.
4. Twenty seeds: with the two best questions, how often does the player pick the truly best first-timer among the four,
   against picking by the middle of the range? If two questions hardly help or nearly always settle it, say so.

Overnight rules, boundaries and report format: as in `pass83-coach-market.md`.
