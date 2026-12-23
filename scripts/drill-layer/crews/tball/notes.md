# T-Ball crew notes (Dec 23, 2026)

Content only. Nothing in the app or the lybs-ballclub repo was touched.

## Files
- `baseball.json` (27 drills), `softball.json` (27 drills): same core keys as `drill-layer/src/drill_sources.json`
  (id, verdict, source_name, source_url, source_says, title, setup, run, diagram with field/items/arrows).
  Extra keys the integrator can use or drop: `sport`, `level` ("tball"), `skills` (Dashboard skill ids),
  `minutes`, `equipment`, `at_home` (true = send-home drill), `cues` (short coaching words).
- `quiz-baseball.json`, `quiz-softball.json`: 9 questions each, same shape as `QUIZ` in guide_quiz.py ({q, c, a}).
- `booklet-baseball.md`, `booklet-softball.md`: family booklets, a few printed pages each.
- `build.py`: rebuilds the four JSON files. Diagram coordinates use the drill layer's diamond (home 50,88; 1st 72,66; 2nd 50,44; 3rd 28,66).

## Skill coverage (drills per skill)
- Baseball: f_clean_field 5, f_throw_target 6, h_contact 3, b_run_through 5, catch 4, positions 3, x_coachable 4, x_teammate 4, f_fly_ball 1, b_read_ball 1.
- Softball: f_clean_field 4, f_throw_target 6, h_contact 4, b_run_through 5, catch 5, positions 3, x_coachable 2, x_teammate 7, f_fly_ball 3.
- `catch` and `positions` are not Dashboard skill ids. They map to the Dashboard benchmarks `catch-two-hand` and `position-basics-tball`. The integrator can map or drop them.
- At-home drills: baseball 5, softball 4.

## New ids vs existing ones
All ids start `tbb_` (baseball) or `tbs_` (softball), so none clash with drill_sources.json. A few repeat sources the drill layer already has
(hit the bucket, left/center/right, run the bases, knee ground ball, alligator hands, tee swing path, my own fly ball). Merge or dedupe as you like.

## Sources actually read today
- Little League University Tee Ball drill pages and Tee Ball Program weeks 1, 2, 3, 4, 6 (the plans say "baseballs or softballs", so they serve both sports).
- Softball New Brunswick U9 drill bank (sites.google.com/softballnb.ca). The page doesn't print its publisher; it sits on the softballnb.ca domain with a softballnb.ca contact.
- USA Softball Divisional Focuses (6U and 8U), MOJO Sports "Introducing the Ground Ball", TeamSnap "My Own Fly Ball",
  Little League Backyard Tips (alligator hands, knee ground ball, same side toss, throwing accuracy, tee swing path).
- LYBS Coed T-Ball program page (season, times, format, first graders to Softball Farm).

## Couldn't source / left out
- No softball-only T-Ball curriculum from USA Softball or Little League with drill steps. USA Softball's fundamentals pages are video only (no text to read),
  and Little League's softball Tee Ball division page has no drills. Softball specifics come from Softball NB, USA Softball focuses and MOJO.
- No ball size claims anywhere: none of the pages read give a T-Ball ball size.
- Little League's "Throwing With Younger Athletes" (Heather Tarr) page body didn't load, so it isn't used.
- LYBS T-Ball is ONE coed division. The softball set is for kids headed to softball and for coaches who want softball words
  (pinkies/thumbs, triangle, squish the bug, orange base). Show it under softball, not as a separate division.
- Naming: the LYBS T-Ball page calls the next softball level "Softball Farm (8U)"; `data/league-info.json` calls it "Softball 8U Rookies". Booklet uses "Softball Farm (8U)". Check with the league.
- Winter T-Ball clinic dates in the booklets (Jan 23, Feb 28 at Turkey Hill Elementary) come from `data/lybs-dates.json` (read from the league site Dec 5), not re-read today.
- Numbers Dodgeball (softball) uses soft foam balls only. Keep that in the equipment line.
