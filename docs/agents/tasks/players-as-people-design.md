# Players as people: design

Progress: 5/5 - design done and answered; slice 1 built 2026-11-30 (see `players-as-people-build.md`)

Owner: Claude (side session started by the coordinator, 2026-11-30). Board row PLAYERS-AS-PEOPLE. Nothing here is built.

## In three lines

- Your players speak up when something is wrong: their role, their contract, where the team is going, the coach, or a teammate. Usually it starts as a private word and climbs to a public complaint and then a trade request; a player with a big ego can skip straight to asking out, and may even sit out games.
- You answer in a short conversation, like contract talks. You can make a promise (minutes, a starting spot, an extension talk by a date, help by the deadline, a trade by a date). The game marks it, checks it, and makes breaking it cost something.
- How you treat players builds a league-wide name as a place to play. Free agents, your own players at re-signing time and agents all read it. Morale never touches ratings; the only way it reaches games is a difficult player refusing to play. The whole thing has an off switch, on by default.

## What the user asked for

- Board "Next up" item 7 (2026-11-29): "The user's own players can ask out, complain about their role and react to broken promises. Morale works through re-signing, trade demands and free agents' interest, never through ratings."
- Standing rules that shape it: choices with consequences, never hard blocks; loyal stars stay unless the game states a motive; people, stakes and memory over new controls; no control the user must manage every week; less text on screen.

## What the game already has

**Morale numbers for every player** (`save["player_morale"]`, set up in `save.initial_player_morale`): overall mood, role satisfaction, confidence in the team, contract satisfaction, each 0 to 100. What moves them today:

| Event | What moves | Size |
|---|---|---|
| Each game | mood and team confidence by the result and margin; role up a hair at 18+ minutes, down a hair at 8 or fewer | small: a full season at 8 minutes costs a bench player only about 2 points of role satisfaction |
| A trade | role moves toward the new minutes; the traded player's mood dips; a departing star dents his old teammates' confidence (`trade_morale.py`) | 1 to 5 points |
| Contract talks endings | contract satisfaction and mood up for a happy signing, down for grudging, on hold or talks over (`contract_talks.py`) | 3 to 12 points |
| Broken promises | see below | 4 to 8 points |
| Press conferences | team morale only, not individual players | a few points |

**What reads morale today:** only contract talks. A player's contract and role satisfaction set how patient he starts in talks, and a "fuse" left by a grudging signing or a broken minutes promise shortens his patience next time. Nothing else reads it: not the game engine, not AI re-signing, not free agents, not trade demands. (`trade_morale.py` says so too: "Morale is stored and shown; the game engine does not read it.")

**Promises** (`contract_talks.py`), made only inside contract talks:

- *Minutes, at least N a game.* Checked monthly on minutes actually played, with a two-minute allowance; months he was hurt or played fewer than four games do not count. One miss: a note from his agent and a small hit to role satisfaction. Two misses running: broken. His contract and role satisfaction drop, his agency moves a step toward Strained, and a fuse is left for next time.
- *No trade this season.* Not a block (user, 2026-11-29). He carries an amber mark, the trade room warns you, and trading him anyway breaks it: team morale down 8, every teammate's confidence down 4, the same agency's other clients on your roster lose contract satisfaction, and that agency cuts off talks with your team through the end of the next season. A news item says so.
- *Agencies:* four made-up agencies with a relationship to each team (New, Good, Strained, cut off).

**Trade demands**, AI teams only (`save.ai_extension_refusal_outlook`): when an AI team's extension talks with a core player over 24 fail while the team is at .400 or worse, a news item says a trade demand surfaced and he goes on a "trade pressure" list that makes his team shop him (`transactions.py` adds to his trade-block score). An AI team passing on an aging player's extension does the same. Two gaps: the list is never cleared once he is happy or re-signed, and **the user's own players never ask out**.

**Free agents' interest** (`play.free_agency_offer_context_score`): role (projected minutes), fit, winning, a "market" score that is a fixed random number per team and player, security (years), position need, loyalty to his old team (drafted, years there, franchise icon, a winner; `franchise_ties.py`) and a title chase for ringless veterans. It does not read morale, or anything about how a team treats its players.

**Franchise ties** (`franchise_ties.py`): icons and loyal players, and stated motives when they leave (title chase, much more money, bigger role, poor fit, rebuilding, no offer). This is the model for how a request must always state its reason.

**What each player cares about** already exists: contract priorities per player (money, role, winning, security, loyalty, market, patience; `contract_ai.build_player_contract_preferences`), shown in contract talks. A player whose first priority is winning should grumble about direction; one whose first priority is role, about minutes.

**Coaches** have a "player buy-in" rating (from the head coach's locker-room and communication traits) that the user sees on the coach card.

**Owner, job and reputation design** (`owner-job-reputation-design.md`, not built): owner favourites among the players; a reputation for every general manager; when you are fired, your promises stay behind and your successor is not bound by them. The two designs share pieces (below).

## What is missing

1. Your players never speak. No complaint, no request, no ask-out.
2. Morale has almost no consequences outside contract talks.
3. Role satisfaction follows raw minutes, not what a player expects for his level. A tenth man at 10 minutes and a starter benched to 10 minutes feel the same, and both drift too slowly to matter.
4. You can only make promises inside contract talks.
5. Nothing remembers how a team treats players, so a team that breaks promises looks the same to free agents as one that keeps them.
6. A player has no temperament: nothing says whether he speaks up early or suffers in silence.
7. A help text in the game says results are "shaped by lineup fit, morale, fatigue...". The engine does not read morale. That line is wrong today and stays wrong under this design (product rule: what the user sees must match what the engine uses), so it should be corrected.

## How often real players speak up (the reference)

- **Star trade requests are rare.** Bill Simmons's "21st-century trade request standings" (June 2023) lists about 16 requests by the very top players in about 23 years: Harden three times, Irving twice, Kobe, Shaq, Garnett, Durant, Leonard, Paul, Howard, Butler and others once. Most of the best players never asked (LeBron, Duncan, Curry, Nowitzki, Jokić). That is under one a year for superstars.
- **Counting All-Star-level players, it is about two or three a year.** 2023: Lillard (July) and Harden (June, after opting in; he then called his team president "a liar"). 2025: Butler (January; suspended three times by Miami before the deadline trade). Not every unhappy star asks: Fox turned down Sacramento's extension in 2024 and was traded before he could ask; Antetokounmpo was "open-minded" about leaving in 2025 but never asked that summer.
- **A request is not a ticket out.** Requests by Kareem (1974), Kobe (2007), Pierce and Durant (2022) went unfulfilled for months or for good.
- **Role and minutes complaints are common and mostly small.** Reported every season on several teams: Kuminga "losing faith" in his coach over erratic minutes, P.J. Tucker after losing his rotation spot, Austin Rivers and Eric Gordon in Houston, Josh Hart disagreeing with his coach about his role and then saying he was not unhappy. Agents calling the front office about a client's opportunities is routine. Most never become a request.
- **Why players want out**, in the cases above: role and minutes first, then team direction (a losing or rebuilding team in a player's prime), money (an extension refused or a contract he has outplayed), and the coach or front office.

Game targets drawn from this (judgment; tuned in slice 2 with hands-off runs):

| League-wide, per season | Target |
|---|---|
| Public trade requests by stars (top 20 or so players) | 0 to 2 |
| Public trade requests, any player | 3 to 6 |
| Public complaints about role or minutes | 8 to 15 |
| Public feuds between teammates | 1 to 3 |
| A player refusing to play (sit-out or holdout) | 0 to 1 |
| Private grumbles (agent calls the team) | many; only the user's team ever sees them |

Sit-outs are real but rare: Ben Simmons held out of Philadelphia's camp in 2021 and was fined game by game; Butler was suspended three times in one month in 2025 after walking out of a shootaround and missing a team flight. Teammate fights are rarer still in public, and they linger: Draymond Green punched Jordan Poole at practice in 2022, was fined, not suspended, and said in 2025 the two had never smoothed it over.

For your own team in a normal season: two to five private grumbles, zero to two public complaints, and a trade request from one of your best players about once in eight to ten seasons, unless you cause one (losing in his prime, breaking promises, benching him).

Sources: [Fadeaway World on Simmons's list](https://fadeawayworld.net/bill-simmons-shares-interesting-list-of-players-who-have-demanded-trades-over-the-last-two-decades), [CBS Sports on unfulfilled requests](https://www.cbssports.com/nba/news/a-history-of-unfulfilled-nba-trade-requests-from-kareem-to-hakeem-to-pippen-to-pierce-to-kobe), [NBA.com on Lillard](https://www.nba.com/news/blazers-damian-lillard-requests-trade), [SI on Harden and the 76ers](https://www.si.com/nba/2023/07/25/sixers-blazers-james-harden-talks-damian-lillard-trade-drama), [CBS Sports on Butler's suspension](https://www.cbssports.com/nba/news/jimmy-butler-trade-request-heat-suspend-star-forward-for-seven-games-will-listen-to-offers/), [Bleacher Report on Fox and the Kings](https://bleacherreport.com/articles/10153688-kings-gm-there-was-no-pathway-to-deaaron-fox-contract-extension-before-trade), [CBS Sports on Antetokounmpo](https://www.cbssports.com/nba/news/giannis-antetokounmpo-trade-rumors-bucks-star-open-minded-about-exploring-trade-options), [CBS Sports on Kuminga](https://www.cbssports.com/nba/news/warriors-jonathan-kuminga-reportedly-losing-faith-in-steve-kerr-and-hes-not-the-only-unhappy-young-player/), [RealGM on the Rockets' role players](https://basketball.realgm.com/wiretap/260204/Eric-Gordon-Danuel-House-Austin-Rivers-Reportedly-Express-Frustration-With-Roles), [Hoops Rumors on Hart](https://hoopsrumors.com/2023/11/atlantic-notes-hart-reed-dick-barrett-thomas-smith.html), [Bleacher Report on agents calling the Lakers](https://bleacherreport.com/articles/10103949-lakers-rumors-agents-call-front-office-about-players-not-getting-right-opportunities), [6abc on the Simmons holdout](https://6abc.com/post/everything-we-know-and-dont-know-about-ben-simmons-the-philadelph/11010282/), [NBC Sports on the Simmons fines](https://nbcsports.com/nba/news/report-76ers-have-fined-ben-simmons-more-than-19m-and-counting), [Yahoo on Butler's third suspension](https://au.sports.yahoo.com/heat-suspend-jimmy-butler-indefinitely-again-amid-trade-demand-after-walking-out-of-shootaround-210437438.html), [CBS Sports on Green and Poole](https://www.cbssports.com/nba/news/draymond-green-fined-not-suspended-for-punching-jordan-poole-at-practice-will-rejoin-warriors-on-thursday/), [Bleacher Report on Green looking back](https://bleacherreport.com/articles/25216095-warriors-draymond-green-reflects-punching-jordan-poole-i-f-ked).

## The design

### 1. What a player can be unhappy about

Four concerns, each tied to one of the morale numbers that already exist. No new morale numbers.

| Concern | Morale number | What drives it |
|---|---|---|
| **Role** | role satisfaction | Minutes and starting spot **against what his level earns on this team**, not raw minutes. A tenth man at 10 minutes is fine; a starter-level player at 10 is not. Sustained, not one game. |
| **Contract** | contract satisfaction | Outplaying his contract by a clear margin, an extension refused or lowballed, talks over (exists), a broken promise (exists). |
| **Direction** | confidence in the team | Losing, his best teammate traded away (exists), the team selling while he is in his prime, a veteran on a rebuild. |
| **The coach** | overall mood | Low "player buy-in" on the coach, combined with a falling role. Only a head coach, and only when the role concern is also present (user: yes). |
| **A teammate** | overall mood and team chemistry | Friction between two players, built from what happens in games (section 3a). |

Which concern he voices first comes from his existing priorities: winning-first players speak about direction, role-first about minutes, money-first about contract. Loyalty-first players and franchise icons have a higher bar for everything (front-office realism rule: loyal stars stay unless there is a stated motive).

### 2. Personality

Two hidden traits per player. Neither changes his ratings or how he plays.

- **Voice: patient, ordinary, outspoken.** How long a concern must last before he says something, and how fast he climbs the ladder.
- **Ego: professional, ordinary, difficult.** How he behaves once unhappy. A professional plays on and keeps it in-house. A difficult player can skip warnings, go public, feud with teammates and, at the top, refuse to play.

Where they come from (user 2026-11-30):

- **Hand-set for the players who matter:** every star and each team's top two or three players, about 60 to 90 in all, from a small research pass on public reputation (known trade requests, holdouts, public spats, "pro's pro" reputations), with a source line for each. These players show a one-line public reputation on their page ("forced his way out twice", "never complained about a role"), so a surprise from a known hothead is fair warning.
- **Made up for everyone else**, from a fixed hash, stable for the career. Lesser players "usually know their place": they lean patient and professional and rarely climb past a grumble. Young players on rookie deals lean patient too.
- Made-up traits show themselves over time: after a player's first complaint or feud, his page shows what you have learned, the way the read on other general managers sharpens with dealings.

### 3. The ladder

Each step is announced, and none is skipped. The checks run once a month (first sim day of the month), at the trade deadline approach and once in the offseason after the playoffs, so they are cheap and never fire mid-game.

| Stage | Who knows | What you see |
|---|---|---|
| **Content** | | nothing |
| **Restless** | you | an inbox item: his agent (or he) wants a word. One line and a face; opens the conversation. |
| **Unhappy** (public complaint) | the league | a news item ("Kuminga wants a bigger role"), his mood word on the roster turns amber |
| **Wants out** (trade request) | you first, then the league | first a private request with a date ("by the deadline" or "by the draft"); if you neither move him nor talk him down by then, it goes public |

Rules that keep it fair:

- **Usually one step at a time.** Most players are Restless, and you get the chance to answer, before they go public.
- **Difficult players can skip steps** (user 2026-11-30: "players can be dicks with egos sometimes... keeps a GM on his toes"). When a big trigger lands (benched or moved out of the starting five, an extension refused or lowballed, his best teammate traded away, a losing season in his prime, a teammate feud boiling over), a difficult player can go straight to Unhappy or Wants out, even in public. It is never out of nowhere: there is always a trigger and the news states it. Hand-set hotheads carry their reputation on their page, so the risk is visible before you sign or trade for one.
- **No dice for the user's players.** Morale numbers and personality decide when he climbs; the same situation gives the same result. (Exact numbers are tuning, set in slice 2: for example, a concern under 42 for a month makes him Restless, still under 40 a month after he was Restless and unanswered makes him Unhappy.)
- **Stated reasons.** Every step says why, in his words, from the concern that drives it.
- **Cooling off.** A kept promise, a fixed role or a winning streak brings him back down a stage, and a calm month is enough to go from Restless to Content.
- **Not in the playoffs.** Nothing new opens between the start of the playoffs and the end of his team's run, except the offseason check.
- **A cap on noise:** at most two new conversations a month on your team. The rest wait.

### 3a. Teammates (user 2026-11-30: "include it, this would be fun")

The game keeps a friction number only for pairs of teammates who have reason to rub, built from what actually happens in games, with each player's personality setting how much it builds:

| Builds friction | How the game sees it |
|---|---|
| Taking minutes from each other | same position group; one's minutes rose as the other's fell over the last few weeks |
| Fighting for shots | both high-usage; one's share of the shots rising while the other's falls |
| A poor fit | both play and both run a poor plus-minus in the same games, game after game (the Stage 2 box score records each player's plus-minus) |
| Losing big games | a playoff elimination or a close loss in an important game, where one played well and the other badly: the one who played well blames the other |
| Personality | two difficult players together rub much faster; a professional rarely starts one, and rarely answers back |

Winning together, time, and a fixed role for both bring it down.

Steps, like the ladder: **tension** (private: an inbox item, "Johnson and Reid aren't getting along") -> **public feud** (news, the team's chemistry number drops, teammates' confidence slides) -> **one wants the other gone**, or asks out himself. Difficult players can skip ahead, as above.

Your answers in the conversation: settle their roles (a minutes or starting-spot promise to one), back one of them (the other's mood drops), let it ride, or trade one. A feud ends when one leaves or when friction has stayed low for a month or two; the news says so.

Team chemistry is stored and shown as today. Like morale, it does not change how the team plays; that stays a separate engine decision.

### 4. The conversation

The same room as contract talks: the message thread, his face, his agency, a few short lines. No new screen style. It opens from the inbox item, and a Restless or Unhappy player's mood word on the roster opens it too.

He says what is wrong in one line ("He has played 11 minutes a game this month. He expected to start.") and you have three to four answers. Each answer is a stance or a promise.

| His concern | Your answers |
|---|---|
| Role | **Promise minutes** (the existing minutes promise) · **Promise a starting spot** (new; the game can check it, because you set the starting five) · **"Earn it"** (no promise) |
| Contract | **Open talks now** (goes to contract talks) · **Promise to talk by a date** (for example "next summer") · **"Not now"** |
| Direction | **Promise help by the deadline** (kept if you add a player above a level the screen states) · **"We're rebuilding"** (honest; he may move on to asking out, and you may offer to trade him to a contender) |
| Coach | **Back the coach** · **"We'll review it"** (kept if the coach is gone or his role is fixed by season's end) |
| Teammate | **Settle their roles** (a promise to one) · **Back one of them** · **Let it ride** · trade one |
| Trade request | **Agree to move him** (promise a trade by his date) · **Talk him down** (only while private; needs a promise from the rows above) · **"You're under contract"** |
| Sitting out | **Suspend him** (as Miami did with Butler: the locker room steadies, his agency moves toward Strained) · **Let him sit** · trade him |

"Earn it" and "not now" are always allowed. They cost a little mood, and are fair when the concern is weak (a bench player who simply is not good enough). The conversation says whether his complaint looks fair from his level, using the same plain words as the contract talks, so the user can judge.

**Refusing a trade request** is allowed. What follows depends on his ego (user 2026-11-30):

- **Professional:** plays on and keeps quiet. He stays Wants out and will not extend with you.
- **Ordinary:** plays on and sulks in public. As above, plus his teammates' confidence slides a little each month while it lasts.
- **Difficult:** may refuse to play: misses games, walks out, skips a flight. While he is "toxic", team morale and teammates' confidence fall each week, and his trade value drops further.

Sitting out is about **availability, not ability**: he is simply not in the lineup for those games, like an injury, and when he plays he plays at his full ratings. You see it coming: only difficult players do it, only after a refused request or a long Wants-out stretch, and the news says so the first time.

**Moving a player who asked out:** AI teams know he wants out, so offers come in a little below his normal value, as in real life (user: yes). A toxic player costs more on top. This is trade value, not a rating.

### 5. Promises

All promises go into the existing promise list in the save, with the same amber mark after his name, the same warning in the trade room or the minutes screen, and a monthly check. Four new kinds join the two that exist:

| Promise | Checked | Broken when |
|---|---|---|
| Minutes (exists) | monthly | two missed months running |
| No trade this season (exists) | at a trade | he is traded |
| Starting spot (new) | monthly, games he was healthy for | he started under two-thirds of them two months running |
| Extension talks by a date (new) | on the date | talks were not opened by then |
| Help by the deadline (new) | at the trade deadline | no player above the stated level arrived |
| Trade him by a date (new) | on the date | he is still on the team, unless he took it back |

**What breaking a promise costs**, in three rings:

1. **Him:** the concern's morale number drops hard (as broken promises do today), he goes straight up one stage, and he will not believe the same kind of promise again this season.
2. **The locker room:** teammates' confidence drops, as the broken no-trade promise already does. Smaller for minor promises.
3. **The league:** his agency moves toward Strained (exists), and your team's name as a place to play drops (section 6).

**Keeping a promise** brings the player down a stage and gives a small rise to your name as a place to play. Nothing is ever blocked; the consequences are real and stated.

### 6. A name as a place to play

One number per team, all 30, shown as a word (for example "Players' choice", "Good", "Neutral", "Wary", "Avoided") on the team page and in the free-agent room. Free agents and agents read it.

What moves it:

| Moves it | How |
|---|---|
| Promises kept and broken | each promise, sized by how big it was and how good the player |
| How players leave | stars who ask out push it down; players who sign happy or re-sign push it up |
| Winning and development | a winner and a team whose young players grow push it up slowly |
| Trading a player right after extending him | down (the "they will move you the next day" reputation) |

What it does:

- **Free agents' interest.** It replaces most of today's random "market" score for each team in the free-agent team score, at about the size of the loyalty bonus (roughly 5% of his asking salary at the extremes). A franchise with a bad name pays a little more to get the same player.
- **Re-signing.** Your own players' starting patience in contract talks, together with their own mood (exists).
- **Agencies.** A team with a bad name starts new agencies' relationships a step lower.

**Team or general manager?** The owner design gives every general manager a reputation as a dealmaker, which follows him. This is different: how a place treats its players. Decided (user 2026-11-30): the team keeps its name as a place to play (a culture outlasts one general manager, and the owner design already says your promises stay behind when you leave), while agencies remember *you* (your broken promises follow you to a new job through the agency relationships).

### 7. How it feeds the rest of the game

- **Re-signing:** an Unhappy or Wants-out player will not extend with you; his loyalty points toward your team in free agency shrink or vanish. A happy player gives you a small hometown discount (his range in talks shifts down a little). AI teams' re-signing reads the same moods.
- **Trade demands:** the ladder above, for your team; the lighter version below, for AI teams.
- **Free agents' interest:** through the name as a place to play.
- **Never ratings.** Nothing here changes a skill, a physical tool, a tendency or how a player plays. A player who asked out plays exactly as well. The one way this reaches games is a difficult player sitting out, which removes him from the lineup and nothing more. (Making morale or chemistry change how players play would be a separate engine decision with both scorecards at stake, as the contract-talks design already says.)

### 8. AI teams' players: lighter and mostly invisible

- The same morale numbers, concerns, personalities and teammate friction, with the same monthly checks, so the league runs on one set of rules.
- No conversations. The AI front office answers by rule: a role complaint makes his coach plan a few more minutes or puts him on the trade block; a trade request or a feud puts one player on the existing trade-pressure list, which makes his team shop him; a sit-out gets him suspended and shopped harder. When he is happy again or traded, he comes off the list (fixing today's list that never clears).
- New ways onto that list besides failed extensions: a star in his prime on a losing team, a benched veteran, a player whose team keeps selling.
- Only public stages make the news, and only for players fans would know: about the league-wide targets in the reference table, never a flood.
- Franchise icons almost never ask out, and when one does, the news gives his motive. LeBron James is never on the trade-pressure list (product rule 11).

### 9. With the owner design

- **Owner favourites:** a favourite who asks out and is then traded does not cost your job meter, because he asked. The trade room says so.
- **Fired:** your promises stay with the team; your successor is not bound by them, so the players reset a stage.
- **Reputation:** your general-manager reputation and the team's name as a place to play are separate numbers, for separate questions.

### 10. What it looks like

- One mood word per player on the roster and his page (Happy, Fine, Restless, Unhappy, Wants out), coloured the way contract talks shows patience. The morale numbers stay where they are.
- Inbox items with a face and one line. News only at public stages.
- Promise marks as today.
- No new controls you must touch every week: if you never open a conversation, players climb the ladder and the consequences happen, but nothing stops.

### 11. The off switch

Settings > Game, and on the new-save screen: **Players speak up, On or Off**, on by default (user 2026-11-30). Off means your players never open conversations or ask out, and no new promise kinds appear. Morale is still tracked and contract-talk promises still work. AI teams' players still complain and ask out, because that is part of the league (the same pattern as the owner switch).

## Speed

Monthly checks over about 450 players, and friction only for pairs that share minutes, shots or blame, all from numbers already in the save or the box score: well under a second a month. No new simulation.

## Build order

Tune on Stage 2's minutes and box scores (user 2026-11-29: Stage 2 only); the friction checks read Stage 2's per-player plus-minus.

1. **Groundwork and personality.** Role satisfaction measured against what his level earns, not raw minutes; voice and ego for every player; the research pass hand-setting them for stars and each team's top two or three (about 60 to 90 players, with sources); correct the help text that says morale shapes results; clear the trade-pressure list when a player is happy or traded. No screens beyond the reputation line on a player's page.
2. **The ladder for your team, read-only.** Mood words, inbox items, news at public stages, the off switch. No answers yet beyond "noted". Tune the frequencies against the reference table with a multi-season hands-off run on the Azure workers.
3. **Conversations and promises.** The contract-talks room for concerns, the four new promise kinds, checks and break costs.
4. **Trade requests and sit-outs for your team.** Agree, talk down, refuse; difficult players skipping steps and refusing to play; suspending him; the price AI teams pay for a player who asked out or turned toxic.
5. **Teammates.** Friction from minutes, shots, poor fits and big losses; tension, feuds and their answers.
6. **A name as a place to play** for all 30 teams, into free agents' interest, re-signing and agencies.
7. **AI teams' players.** New ways onto the trade-pressure list, the AI front office's answers (including suspensions), league news.

Slices 4 to 7 change what AI teams do or who plays and need the full test suite, the trade and free-agency checks, and (for sit-outs) a look at both scorecards, since a missing player changes results.

## Choices (answered 2026-11-30)

1. **Trade requests without a warning:** yes, from players with big egos, after a stated trigger. "Not fun to deal with but realistic, and keeps a GM on his toes." (user, changed from the recommendation)
2. **Who talks to you:** the agent about money, the player about role, direction, the coach and teammates. (user: as recommended)
3. **Coach complaints:** yes, alongside a role complaint. (user: as recommended)
4. **Teammate clashes:** included, built from personality and what happens in games: taking minutes from each other, poor fits, bad results in big games. (user, changed from the recommendation)
5. **Personality:** made up for most players; hand-set from a small research pass for stars and each team's top two or three. Lesser players usually know their place. (user)
6. **A player who asked out fetches less in trades:** yes, a little. (user: as recommended)
7. **Refusing a trade request:** depends on his personality; a difficult player can sit out games. His toxicity lowers his trade value and his team's and teammates' morale. (user, changed from the recommendation)
8. **Starting-spot promise:** yes, now. (user: as recommended)
9. **After you are fired:** your promise record follows you through agents; the team keeps its own name as a place to play. (user: as recommended)
10. **Default for new saves:** On. (user: as recommended)

## Resume state

- 2026-11-30: code read (morale, promises, trade demands, free agents' interest, franchise ties), real-life reference gathered, design written. The user answered all ten choices the same day (surprise requests from big egos, teammate friction from game events, hand-set personalities for each team's top players, sit-outs for difficult players); the design now includes them. Slice 1 built the same day on the user's go-ahead; build notes in `players-as-people-build.md`.
