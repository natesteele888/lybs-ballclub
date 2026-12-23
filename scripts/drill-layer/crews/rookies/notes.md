# Rookies crew notes (baseball + softball), Dec 23

## Files
- `baseball.json`: 16 new Rookies baseball drills. `softball.json`: 24 new Rookies (8U) softball drills.
  Same shape as `drill-layer/src/drill_sources.json` (id, verdict, source_name, source_url, source_says,
  title, setup, run, diagram with field/items/arrows), plus the fields `content.py`'s `D()` uses:
  sport, skills, levels (`['rookies']`), headStart, atHome, minutes, group, equipment, points, game,
  byLevel (`{'rookies': ...}`), tags ('at home', 'head start', 'pitching').
- Diagram item key is `t`, as the app's `diagramSvg()` reads it. 38 of 40 drills have diagrams
  (`rk_b_zone_wall` and `rk_b_shadow_block` are null on purpose).
- `booklet-baseball.md`, `booklet-softball.md`: 5 short pages each (welcome, rules, pitching, at-home
  off-season and in-season, effort and development + Ready for Minors).
- `quiz-baseball.json`, `quiz-softball.json`: 12 questions each, same `{q, c, a}` shape as `QUIZ`.
- `_research/`: raw worker output and the brief. `_build/assemble.py` rebuilds the two drill files
  from `_research` (normalizes diagram keys, neutral pronouns).

## Integration notes
- ids: baseball `rk_b_*`, softball `rk_s_*`. No collisions with existing ids.
- Baseball: the app already has Rookies baseball drills for every skill; these add to them (pitching
  now has 5 new + 4 existing). Every Rookies work skill has 2+ drills counting both.
- Softball: every Rookies work skill has 2+ new softball drills except head-start skills (1 each, which
  is what `build()` asks for). The approach skills (x_attendance, x_coachable, x_teammate) use the
  existing sport-neutral PCA drills (x1_first_five, x2_one_point, x2_teach_back, x3_rail,
  x3_pick_me_up, ev_huddle) and the warm-up/catch/huddle `ev_` drills.
- Pitching progressions (the director's top ask), in order:
  - Baseball: rk_b_target_catch, rk_b_oneknee, rk_b_powerpos, rk_b_shortpen, rk_b_strike_target.
  - Softball: rk_s_wrist_snap, rk_s_brush, rk_s_kdrill, rk_s_knee, rk_s_full_target, rk_s_play_game.
- At-home sets: baseball rk_b_oneknee, rk_b_strike_target, rk_b_bunt, rk_b_zone_wall, rk_b_shadow_block;
  softball rk_s_wrist_snap, rk_s_knee, rk_s_barehand_catch, rk_s_hold_shirt, rk_s_f_cone_rolls,
  rk_s_f_throw_everydays, rk_s_a_look_in.
- Rules used (MAC Rookies, data/rules-seed.json): coach pitch then kid pitch at midpoint; 1 inning,
  25-30 pitches; 42 ft baseball / 35 ft softball; no walks; up to 2 bases on a hit; no stealing; leave
  after the pitch crosses; feet-first slides; bunting taught; softball helmet face masks and P/1B/3B
  fielder masks; 11-inch optic yellow ball. Pitch Smart 7-8 limits quoted in rk_b_shortpen.

## Sourcing caveats (all pages were opened and read by the research workers via WebFetch)
- Signs: no reputable published signs drill found for either sport at this age. rk_b_stop_go comes from
  a Little League tee ball baserunning station; rk_s_a_look_in is built from a Coaches Insider softball
  signs article (weaker than a published drill).
- Softball New Brunswick drill bank (sites.google.com/softballnb.ca) doesn't name its publisher on the
  page; credited by domain. Used for 5 softball drills.
- NFCA Run & Gun is from an NFCA practice plan PDF hosted on SportsEngine, not nfca.org.
- rk_s_barehand_catch: DICK'S Pro Tips page by Pam Newton (Junior National Team coach), a retailer site.
- Softball Canada plans target older kids; those drills are marked "adjust" and shrunk for 6-8.
- Cues written by us, not the source: rk_b_shadow_block points; rk_s_bunt_line points.
- Not usable: USA Softball drill pages (video only), Little League softball pitching/bunting videos,
  the Ripken baserunning PDF, a few TeamSnap pages that wouldn't load.
- No walk-through pitching drill for softball: only a video source exists.
- Double base: rk_s_b_crash and the softball booklet mention the orange half "if the field has a
  double base"; confirm whether LYBS softball fields use one.
- No real player data anywhere in these files.
