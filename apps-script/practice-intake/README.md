# The league Sheet: booking, and running the whole schedule by hand

The board asked (Dec 8, 2026) for coaches to be able to book practice
times however they're comfortable: the Practice Schedule page
(`schedule.html`) on a phone or a computer, a row in a Google Sheet, or a
plain email. This script handles the Sheet and the email. All four ways
land in the same schedule and go through the same checks, because
`Shared.js` is the page's own booking code (`js/field-schedule.js` and
`js/schedule-intake.js`).

It runs in info@'s own script, "LYBS schedule helper". A change here goes
live only when someone pastes it there, on Nathan's yes.

## What coaches do

- **Spreadsheet:** add a row to the "Book or cancel" tab: team, what
  (Practice, Game, Cancel, Can't do, Can do; blank is a practice), a
  weekday ("Tuesdays") or a date ("4/10"), start time, minutes, who they're
  playing, an optional note. Within ten minutes the Status column says what
  was booked, and what wasn't and why, with the open times that day. A row
  that didn't go in is tried again when it's fixed. Changing or deleting a
  row that did go in moves nothing: add a Cancel row. Cancelling a whole
  season of Tuesdays waits for a "yes" in Status.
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
  join. `Alerts.js` looks every minute and puts several changes
  into one alert. On an iPhone, alerts only work after the page is added
  to the Home Screen (Share > Add to Home Screen).

Email from an address that isn't on the Coaches tab gets no reply. The
script labels it "Practice schedule/For the coordinator" for a person to
read.

## Tabs

| Tab | Columns |
| --- | --- |
| Start here | What each tab is for, when the script last checked, and what needs fixing |
| Book or cancel | Your team, What, Day or date, Start time, Minutes, Playing, Note, Status, Done at |
| Teams | Team, Division, Field, Take off?, Status |
| Fields | Field, On?, season and game dates, limits, Status |
| Field times | Field, Days, Start, End, For, Take off?, Status |
| Closed days | Field, Day or date, From, Until, Why, Take off?, Status |
| Coaches | Team, Coach name, Email, Email me messages (Yes or No). A row whose Team is "Softball coordinator" gets coaches' notes to the coordinator by email. |
| Schedule | The whole season on every field, rewritten every ten minutes; for reading only (the league's hard copy) |

### By hand, without the app (`Tabs.js`)

Nathan, Dec 30, 2026: there has to be a manual bypass, so everything can run
off Google Scripts and the Sheet, and feed the app. Teams, Fields, Field times
and Closed days hold what the app's field settings screen holds, both ways,
every ten minutes. They work only while the script property `SHEET_SETUP` is
`on`; the first run fills them from the app and changes nothing there.

- **Who wins:** a change on one side goes to the other. Changed on both sides
  between two runs, the Sheet wins, and Status says what the app had.
- **A slip can't wipe anything:** deleting or blanking rows, clearing a tab or
  deleting it changes nothing; the rows come back. Things come off only with a
  Yes under "Take off?", and clearing the Yes puts them back whole. A team or a
  time with something booked can't come off or move. A name, date or time that
  can't be read is left alone, and Status says why.
- **A yes first:** closing nights that have bookings (the teams get a message)
  and switching off a field that has some wait for a "yes" typed in Status.
- **Sign-ins:** none come from the Sheet. A team added here gets a new id that
  no sign-in goes with; the admin lets its coaches in on the Access page. It
  isn't joined to a team in LYBS Select either.
- **Only in the app:** sign-ins and access, games away from league fields,
  marking a game postponed (here: cancel it, book the new date), swaps between
  coaches, first pick for a division, GameChanger and website files, Crossbar
  names, field photos, everything on the Coaching tab.
- **Who can type:** `setUpTabs` locks every tab but Book or cancel to info@.
  To let someone else run the schedule: Data > Protect sheets and ranges.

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
   Add `Code.js`, `Tabs.js`, `Shared.js` and `Alerts.js` from this folder (as
   `Code.gs`, `Tabs.gs`, `Shared.gs` and `Alerts.gs`), and replace `appsscript.json`
   (Project Settings > Show "appsscript.json").
3. Project Settings > Script properties:
   - `SHEET_ID`: the Sheet's id, the long string between `/d/` and
     `/edit` in its address.
   - `FIREBASE_DB_URL`: the league database address (the same value as
     `FIREBASE_DB_URL` in `index.html`).
   - `SHEET_SETUP`: `on` to run the schedule's setup from the Sheet too.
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
   timer and the every-minute alerts timer. Run `setUpTabs` once for the rest
   of the tabs and their locks. Then run `run` once by hand and read the
   execution log.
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
node tests/sheet-setup.test.js
```

The tests run this script against stand-ins for Sheets, Gmail and the
database, with made-up teams.
