# Majors content crew notes (Dec 23 2026)

For the integration session (thread cmsg_01XzFwNEDY81FpRzLPMXaSh3XxszCk8KgM4gdPrAobJu4D).

## Files
- baseball.json, softball.json: {version, level, sport, division, rulesNote, [rules], drills[], unsourced[], read[]}.
  Each drill has the content.py D() fields (id, title, skills, levels, minutes, group, coaches, equipment,
  setup, run, points, game, byLevel, links, tags) plus sport, source {name,url,says}, diagram, checked
  (the shape apply_sources() produces). levels is ["majors"]; softball drills are the 12U level, so map
  "majors" to your 12U softball level id when you merge. ids: mjb_* baseball, mjs_* softball, no clash
  with drill_sources.json ids.
- tags "home" = at-home drills for parents (7 per sport). Booklet "send home" lists match them.
- quiz-baseball.json (15), quiz-softball.json (14): same {q,c,a} shape as guide_quiz.QUIZ.
- booklet-*.md: four short pages each (welcome + effort/development, rules, off-season, in-season).
- work/: raw crew output and BRIEF.md; safe to ignore.

## Counts
baseball: 49 drills, 7 at-home, 41 with diagrams, 61 pages read; per skill f_slow_roller 3, f_clean_field 6, f_throw_target 5, f_fly_ball 3, h_contact 4, h_strike_zone 2, h_two_strike 4, b_run_through 2, b_read_ball 3, b_secondary 5, p_strikes 5, c_blocks 4, a_signs 3, a_backup 3, a_count 6, x_attendance 2, x_coachable 4, x_teammate 3
softball: 47 drills, 7 at-home, 41 with diagrams, 89 pages read; per skill f_slow_roller 3, f_clean_field 7, f_throw_target 9, f_fly_ball 4, h_contact 4, h_strike_zone 2, h_two_strike 2, b_run_through 2, b_read_ball 3, b_secondary 3, p_strikes 5, c_blocks 4, a_signs 3, a_backup 2, a_count 3, x_attendance 2, x_coachable 4, x_teammate 3

Every drill's source URL is in that file's read[] list (pages opened with WebFetch). Core skills
(p_strikes, c_blocks) have 3+ drills in both sports; every Dashboard skill has 2+.

## Weak spots (also in each file's unsourced[])
- Baseball a_backup: no governing-body backup drill found; one drill (pitcher backups) uses
  Coaches Insider, a coaching-clinic media site. Swap it if the director wants.
- Baseball: two drills use BetterCoaches (Baseball Canada section) and one a Baseball Saskatchewan PDF:
  thinner than LL/ABCA/Human Kinetics.
- Softball: no written drill found for reading the rise/drop or for slap defense; bunt-coverage drills
  used instead. Two hitting drills adapt a baseball Human Kinetics station.
- Softball: Little League softball catching/hitting pages are video-only; two blocking drills use LL's
  baseball-written blocking pages (same technique). "Go on release" adapts LL's baseball secondary-lead
  backyard tip to the leave-on-release rule.
- USA Softball coaching pages moved to mlb.com/usa-softball as video; no USA Softball drill cited.
  USA Softball rulebook text cut off before Rules 6 and 8, so softball pitching limits and dropped
  third strike come from Little League Softball, not USA Softball.
- MAC League rules-seed.json has no 12U softball division; LYBS/MAC local softball rules not checked.
- Baseball leads: crew wrote "follow your league's lead rule"; I replaced it with MAC Majors' actual
  rule (majors-bat-18/23: leads any time the ball is live, no steal of first; majors-misc-1 no leads on
  a field without 70-ft paths).
