# Drill layer (the Coaching tab of LYBS Team)

LYBS Team (`schedule.html`) has a Coaching tab (`js/coaching.js`, `css/coaching.css`):
drills by level for baseball and softball, each with a diagram and the source it came from,
practice plans built from them, a coach guide, home practice sheets for one player, kid quizzes
and a printable family booklet per division. Coaches switch sections on and off in More > Coaching.
The board and the development director post a weekly coaching focus (More > Coaching focus).

It reads `data/drill-layer.json`, built by `content.py` from:

- `content.py`: skills and tiers (word for word from the LYBS Dashboard's starter standard in
  lybs-reporting/skills.js), level rules for both sports, the first 64 drills, season plans.
- `drill_sources.json`: the published source each of those 64 drills was checked against.
- `guide_quiz.py`: coach guide, kid quizzes, booklet picks.
- `softball_rules.json`: softball's own rules (North Central Mass Softball, not MAC), laid over
  the drills, level rules and short booklet words last.
- `crews/<level>/`: the level crews' baseball and softball drills, quizzes and booklets
  (falls back to the project's coaching-content folder while they're still being written).

Run `python3 scripts/drill-layer/content.py` after an edit. It refuses to write the file if a
core or tier skill has fewer than 2 drills at a level, or a drill has no source.

No player data belongs here. Plans, home practice sheets and the run log stay on the coach's phone.
