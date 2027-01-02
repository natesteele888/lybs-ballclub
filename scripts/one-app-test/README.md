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

Players and songs: a tap on a player edits them (`js/one-app.js` playerSheet).
Families sign in with Google and see only their own kid (`js/family-songs.js`,
flag `SCHEDULE_CONFIG.familySongs`). Views in the bar: "A new family" starts at
the sign-in, "A family, signed in" is already let in.

Rules this needs before it can be live (none of it is in database.rules.json):

- `teamFamilies/{team}/{uid}/kids/{pid}` `{player, num}`, written by that team's
  coach, read by that one family and the coach. The family must not be able to
  write it: it decides which kid they can ask for.
- `familySongs/{team}/{uid}`: the family reads its own and adds new asks only
  (`st` pending, `pid` one of its `teamFamilies` kids); the coach reads and answers.
- `songFiles/{team}/{file}`: a let-in family may add one, size capped, and read none.
- Never `access/{team}/{uid} = 'parent'` for these families. Today that opens the
  whole `teams/{team}` node (every kid's name, and lineups) and the bookings and
  requests in `fieldSched`. LYBS Select's own family sign-in still does.

The 360 video on Home's game card: put `{file}-360.mp4` beside the still (twice
as wide as tall, no sound) and run `scripts/field-parks.py` again.

Walk-ups: one tap says the name, then plays the song (`js/announcer.js`, whose
header says where each sound goes). The reading voice is the phone's own and
doesn't work in headless Chromium or in some apps' built-in browser windows, so
test it by ear on a real phone: Game day, Speaker, Test speaker.
