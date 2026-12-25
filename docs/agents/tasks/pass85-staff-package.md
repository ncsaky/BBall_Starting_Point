# Pass 8.5: a head coach brings his people

Progress: 0/4 - not started

Owner: the coaching session, after the simple Pass 8.4. The user's idea: hire the coaching staff as one package, with one
optional coordinator swap. Today you hire three jobs from three lists, and nothing ties them together. After this pass,
choosing a head coach means choosing a staff, and that can make a lower-rated coach the better hire.

## Step A: the package (server code, then stop and report)

1. Every head coach on the market has an offensive and a defensive coordinator of their own: real entries already on the
   coordinator market, chosen once by a fixed seed. No extra people, no changed ratings. One coordinator belongs to at most
   one head coach. With too few coordinators, lower-ranked coaches come alone, and the card says so.
2. Do not simply match the best with the best. Mix them: a similar level on average, wide spread, so some good coaches bring
   a weak assistant and some modest ones bring a strong one.
3. While that head coach is available, those coordinators show "Comes with <coach>" on the coordinator market. You can still
   hire one alone (a choice, not a block); that head coach then has an empty seat.
4. One hire, one total price, one answer. For each coordinator seat: take theirs, or keep yours. At most one swap, so at
   least one of theirs comes. Hiring only the head coach stays possible, as now.
5. Reuse the present budget test, contracts and season limits for each job; do not write a second set. All three hires
   happen, or none do. A coordinator you already changed this season blocks only that seat, with the reason.
6. No discount and no chemistry bonus: the games have none, so the card must not hint at one.
7. Computer teams: no change. Prove it with a test (same seed, same staff moves).

Report: over 200 new leagues and on the 2035 copy, how often the package with the best total effect is NOT the
highest-graded head coach's; the range of total prices against staff budgets; how many packages a typical team can afford;
and what choosing the best package is worth in points a game, from the game's own coaching formulas. Do not simulate seasons.
Then stop. If the best package is nearly always the highest-graded coach's, say so before building the screen.

## Step B: the screen (only after the coordinator's answer)

The candidate's card gets one "Their staff" section: two rows, coordinator, grade, what they are best at, price, and "Take" /
"Keep <yours>" switches, then one total against your budget. The Hire button says who is coming. No new window, no
paragraph of explanation. Use "they", never "he", for a coach. Check 1280x720 and 1440x900 on the preview server.

## Open question that affects this

The user has not yet decided whether opening-market coordinators (up to about 75) should stay so far above employed ones
(about 60). Do not change it. Report Step A as things are now, and once with the opening list capped at about 66.

Overnight rules and boundaries: as in `pass84-coach-interview.md`, including no commit. Stay out of the draft, playoff and
minutes code. Save as `output/pass85-final.patch` on top of the simple Pass 8.4.
