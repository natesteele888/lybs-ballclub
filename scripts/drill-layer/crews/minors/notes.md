# Minors crew notes (Dec 23 2026)

## Files
- baseball.json, softball.json: level record (rules, core, coverage, season plan) + `drills` (full objects, drill-layer format after apply_sources: D fields + source{name,url,says} + diagram + checked) + `reuse` (ids already in drill-layer/src, with a Minors line) + `headStart` (u_leads, u_dropped_third) + `atHome`.
- quiz-*.json: 12 questions each, {q, c, a}. booklet-*.md: 6 short pages for families.
- Rebuild: `python3 -I build.py && python3 -I booklets.py`. Raw research: _research/*.json, format in _research/FORMAT.md.

## Ids
- mi_bb_* baseball only, mi_sb_* softball only, mi_both_* in both files (same drill; text swapped to the sport's distance; `sharedId` marks it). If the app keeps one drill list for both sports, dedupe mi_both_* and use `sport`.
- Reuse ids already exist in drill-layer/src: f1_alligator f1_ready_field f1_gate f2_charge_cone f2_beat_runner b1_through b1_hit_run b2_find_ball u_turn_first b2_coach_or_ball a1_look u_slide k_wall_tennis x1_first_five x1_preview x2_one_point x3_pick_me_up, plus head start u_leads u_dropped_third.

## Counts
- Baseball: 38 new drills (7 pitching, 5 catching, 2 battery at home), 17 tagged core. Every Minors skill has 2+ drills, pitching 9, catching 6.
- Softball: 40 new drills (7 windmill, 5 catching, 2 at home), 17 core. Same coverage.
- Season plan: 8 practices per sport, every one has a pitching block and a catching block.

## League rules applied (MAC Minors, from lybs-ballclub data/rules-seed.json)
- No leading: runners leave when the pitch crosses the plate (both sports at this level). "Lead line" drill = how far off the bag after the pitch crosses, not a lead.
- No dropped third strike, no infield fly: dropped third strike throws left out; u_dropped_third is head start only.
- Feet first slides only (headfirst into a forward base is an out).
- Baseball 46 ft, 75 a day, rest tiers match Pitch Smart ages 9 to 10 exactly. Pitch Smart also says not to catch on non pitching days.
- Softball 35 ft, 11 inch ball, 6 innings per spring week, face masks for P/1B/3B.

## Could not source (left out, not invented)
- Baseball: towel/sock drill, rocker/stride drill by that name, a framing drill, any published bullpen pitch total for this age (the 15 to 20 set is marked adjust).
- Softball: written half circle and walk through steps (Softball NB has them as video only; used its Position 1 to 4 drills instead), pop ups and framing for catchers (Little League pages are video only), a step by step fastball grip page, a USA Softball pitch limit page (arm care drill cites Little League's softball pitching rules + the league's stricter limits).
- Rise/drop ball hitting drill: only source needs a pitching machine, so none.
- No separate softball versions found for fielding, sliding or most hitting; those are `both`.

## Links
- Every source was read with WebFetch in this session by the research crew. Plain curl from this container is blocked by the proxy for littleleague.org, teamsnap.com and mlb.com, so link checks here returned nothing; they were reachable through WebFetch.
- A few source titles keep the page's own hyphen (e.g. "Four-Seam Toss").
- No player data anywhere.
