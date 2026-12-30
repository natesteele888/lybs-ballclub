# Scheduler demo
LYBS Team's own pages on a made-up mid-season spring, for showing the board. It has a bar to switch between a board member, a Majors coach and a Minors coach, and between the app and a picture of the league spreadsheet.
- `make-season.mjs` makes `season.json` (invented teams and coaches, checked for clashes).
- `demo.js`, `demo.css`: the bar, the phone layout and the spreadsheet. `desk.js`: the computer view, a big month then week for one team, and every field for the board. `gate.html`: the Google sign-in.
- `build.mjs` packs it. The packed demo is locked with a new key on every build; only logins listed in the database under `schedDemo/` can read the key.
- `publish.sh` puts it up at its own address (preview channel `schedule-demo`, 30 days). The live site isn't touched. Never write a login in this repo.
- To take it down: `firebase hosting:channel:delete schedule-demo`, and remove `schedDemo` from the database.
The demo keeps its schedule in the visitor's own browser; "Start over" resets it.
