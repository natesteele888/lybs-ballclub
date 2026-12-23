# Drill layer (LYBS Coaching)

`coaching.html` is the standalone coaching app: drills by level, practice plans
built from them, a coach guide, kid quizzes and a printable family booklet per
division. It reads `data/drill-layer.json`, which these two files build:

- `content.py`: skills and tiers (copied word for word from the LYBS Dashboard's
  starter standard in lybs-reporting/skills.js), level rules, drills, season plans.
- `guide_quiz.py`: coach guide, kid quizzes, booklet picks.

Run `python3 scripts/drill-layer/content.py` after an edit. It refuses to write the
file if any skill a level works on has fewer than 2 drills at that level.

No player data belongs here. Plans and the run log stay on the coach's phone.
