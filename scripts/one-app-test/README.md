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

The rules for it are in this branch's `database.rules.json`, tried in the
Firebase emulator (`tests/family-songs-rules.emulator.mjs`) and not live. Merging
to main puts them live by itself if the repo's Firebase secrets are ever set
(`.github/workflows/database-rules.yml`), so don't merge without a yes.

- A family is tied to a kid by that team's coach, after they ask. Only that
  kid's songs open: no roster, other songs, contact details or bookings.
- An ask marked `for: 'songs'` can't be turned into `access/{team}/{uid}` by
  LYBS Select's own Let in, which opens the whole team.
- Only an access admin makes a coach. Until these are live, a coach can also
  do it, by letting in somebody who asked to join their team as a coach.

Still with no rules: `gameDay`, `gameDayLive`, `leagueResults` (simple scoring).

The 360 video on Home's Game today card: name it as "video" in
`scripts/field-parks.json`, put its three files (`NAME.mp4`, `NAME-small.mp4`,
`NAME-first-frame.jpg`) in a folder, and give `scripts/field-parks.py` that
folder too. Git leaves the videos out, so run that first in a fresh copy of the
repo; without them the card keeps the still.

Walk-ups: one tap says the name, then plays the song (`js/announcer.js`, whose
header says where each sound goes). The reading voice is the phone's own and
doesn't work in headless Chromium or in some apps' built-in browser windows, so
test it by ear on a real phone: Game day, Speaker, Test speaker.
