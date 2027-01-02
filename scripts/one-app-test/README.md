# The one coaches app, test copy

LYBS Team with Home, Schedule, Game day, My team and More in the older LYBS
Select look (`css/one-app.css`, `js/one-app.js`, `js/game-day.js`). Everything
is switched on by `SCHEDULE_CONFIG.oneApp`, which the live `schedule.html`
does not set, and it loads none of these files.

    node scripts/one-app-test/build.mjs OUT_DIR    # the folder to publish as a private page
    node tests/game-day.test.js

Every team, kid, coach, score and song in `season.json` and `tunes.js` is made
up. Keep it that way: this repo is public.

Before any of it goes live:

- `database.rules.json` needs rules for `gameDay/`, `gameDayLive/` and `leagueResults/`
  (coach of that team or board writes; signed-in coaches read).
- `sw.js` needs the three new files in its list, and `schedule.html` the tags, the fonts and `data-look="select"`.
- Standings read `leagueResults/`; LYBS Select's come from the MAC League mirror (`js/standings.js`). Pick one.
- A song that is a link (Spotify, YouTube) can't play inside the page; files and the league library can.

The pictures behind the location cards are stills of the 3D parks: put one big
still a park in a folder, name them in `scripts/field-parks.json`, then run
`python3 scripts/field-parks.py FOLDER`. A field with none gets plain grass.
