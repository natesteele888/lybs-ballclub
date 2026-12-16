# Practice requests by spreadsheet and email

The board asked (Dec 8, 2026) for coaches to be able to book practice
times however they're comfortable: the Practice Schedule page
(`schedule.html`) on a phone or a computer, a row in a Google Sheet, or a
plain email. This script handles the Sheet and the email. All four ways
land in the same schedule and go through the same checks, because
`Shared.js` is the page's own booking code (`js/field-schedule.js` and
`js/schedule-intake.js`).

Nothing here is running yet. It goes live only on Nathan's yes.

## What coaches do

- **Spreadsheet:** add a row to the "Request a practice" tab: team, a
  weekday ("Tuesdays") or a date ("4/10"), start time, minutes, an
  optional note. Within ten minutes the Status column says what was
  booked, and what wasn't and why, with the open times that day.
- **Email:** write to the practice address in plain words: "Tuesdays at
  5:30 for 90 minutes", "Saturday 4/10 at 9am", "can't do Fridays",
  "cancel 4/10". The reply lists what was booked, cancelled or not booked.
  An email that starts with "Note:" goes to every coach on the field, and
  one that starts with "Coordinator:" goes to the coordinator.
- **Messages by email:** a coach with "Yes" under "Email me messages" on
  the Coaches tab gets an email when another coach or the league sends
  their team a note.

- **Phone alerts:** anyone on a team who turns on "Phone alerts" under
  My team on the Team Schedule page gets a phone alert when their team's
  schedule changes or the coach posts an update. Coaches also get one for
  a swap request or note from another coach and when someone asks to
  join. `Alerts.js` looks every five minutes and puts several changes
  into one alert. On an iPhone, alerts only work after the page is added
  to the Home Screen (Share > Add to Home Screen).

Email from an address that isn't on the Coaches tab gets no reply. The
script labels it "Practice schedule/For the coordinator" for a person to
read.

## Tabs

| Tab | Columns |
| --- | --- |
| Request a practice | Your team, Day or date, Start time, Minutes, Note, Status, Done at |
| Coaches | Team, Coach name, Email, Email me messages (Yes or No). A row whose Team is "Softball coordinator" gets coaches' notes to the coordinator by email. |
| One tab per field (the open-times grid, `Grid.js`) | A row per day, a column per start time. Green Open cells have a dropdown of the field's teams; picking one books it within seconds through the app's own checks. Booked times show the team; games show in navy. The app's changes show within a minute (every-minute timer). Anything else typed in is put back, with a note to change or cancel in the app. |
| Schedule | The whole season on every field, rewritten every ten minutes; for reading only (the league's hard copy) |

Coaches' names and email addresses live only in the Sheet. Never copy
them into this repository, which is public.

## Going live (only after Nathan says yes)

1. Signed in as the league account (info@), make a new Google Sheet, for
   example "LYBS Practice Schedule". Share it only with the coaches who
   will use it (edit access), so only they can add rows.
2. Still as info@, make a separate script at script.google.com (New
   project), named for example "LYBS schedule helper". **Don't** use
   Extensions > Apps Script inside the Sheet: anyone who can edit a Sheet
   can change the script inside it, and this script runs with info@'s
   mail and the league database. Never share this script with anyone.
   Add `Code.js`, `Shared.js`, `Alerts.js` and `Grid.js` from this folder (as
   `Code.gs`, `Shared.gs`, `Alerts.gs` and `Grid.gs`), and replace `appsscript.json`
   (Project Settings > Show "appsscript.json").
3. Project Settings > Script properties:
   - `SHEET_ID`: the Sheet's id, the long string between `/d/` and
     `/edit` in its address.
   - `FIREBASE_DB_URL`: the league database address (the same value as
     `FIREBASE_DB_URL` in `index.html`).
   - `PRACTICE_ADDRESS`: the address coaches email. A separate alias of
     info@ (for example a "practice@" address) is best. If it's info@
     itself, the script only reads mail with "practice" in the subject.
   - `SCHEDULE_LINK`: the Team Schedule page, on a league link (not a
     personal one).
4. In the Firebase console for the league project, give info@ only the
   access it needs (Project settings > Users and permissions > Add
   member, with the roles "Firebase Realtime Database Admin" and
   "Firebase Cloud Messaging Admin", not Owner or Editor). The script
   writes as the league, so it checks every request with the page's own
   rules before saving. info@ should have 2-Step Verification on, since
   this script can do whatever info@ can.
5. Run `setUp` once from the script's editor and allow the permissions it asks
   for. That makes the tabs, the two Gmail labels, the ten-minute
   timer and the five-minute alerts timer. Then run `run` once by hand and read the execution log.
6. Fill in the Coaches tab.
7. On `schedule.html`, set `SCHEDULE_CONFIG.email` to the practice address
   and `SCHEDULE_CONFIG.sheetUrl` to the Sheet's link, so the sign-in
   screen tells coaches about these ways in.
8. Phone alerts: in the Firebase console, Project settings > Cloud
   Messaging > Web Push certificates, generate a key pair. Put that key,
   the project's sender id and the web app's app id in
   `SCHEDULE_CONFIG.push` on `schedule.html`. Until they're filled in, the
   page says alerts are coming soon. The database rules in
   `database.rules.json` (the `schedPush` block) must be deployed too.

To pause it, alerts included, run `stopIt`.

## Changing it

`Shared.js` is built, not written by hand. After changing
`js/field-schedule.js` or `js/schedule-intake.js`:

```
node scripts/build-practice-intake.cjs
node tests/practice-intake.test.js
```

The test runs this script against stand-ins for Sheets, Gmail and the
database, with made-up teams.
