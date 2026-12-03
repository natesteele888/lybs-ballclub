# LYBS Ballclub

A team app for LYBS baseball/softball teams, modeled on the [ASL Bengals](https://natesteele888.github.io/ASL-Bengals/dev2/) app's pattern (static PWA, Firebase Realtime Database, shared-code login) but built multi-tenant from the start so one deployment can serve every team -- starting with **Select (Lunenburg A / Majors-A)**.

No build step: open `index.html` (or run a static server) and it runs. Runs entirely on **mock data in your browser's localStorage** until you wire up a real Firebase project -- see "Go live" below.

## What's here

- **Schedule / Practices / Roster** -- CRUD tabs, coach-editable, read-only for everyone else.
- **GameChanger widget** -- paste the Scoreboard Widget snippet from `web.gc.com -> Tools -> Create Scoreboard Widget`; it renders in a sandboxed iframe. Display-only -- GameChanger has no API, so this is never a data source for the calendar or anything else.
- **Age eligibility embed** -- `age-eligibility.html` is a standalone page (not part of the app shell, no sign-in) that ports the League Ages tab's chart/calculator so it can be dropped into an external site via a plain `<iframe>` -- live today on `lunenburgybs.com`'s Find My Division page. See **[AGE-ELIGIBILITY.md](AGE-ELIGIBILITY.md)** for what it does, the data/governance nuances (Babe Ruth vs. MAC League, the divisions deliberately left out), the current embed snippet, and the yearly upkeep it needs.
- **MAC League standings** -- mirrored from `macleague.org` by `scripts/scrape-standings.mjs`, run on a schedule (`.github/workflows/standings.yml`), never fetched live from the browser. See that script's header comment for why.
- **Team Page** -- tap any team's logo/name and see their current standing, full schedule, roster, and coaching staff contact, all mirrored from that team's own public `macleague.org` page (`scripts/scrape-team-details.mjs`, `.github/workflows/team-details.yml`, once a day) instead of linking out to go read it there. See [Privacy](#privacy) for what this does and doesn't mirror.
- **Rules search & save** -- MAC League's full set of rulebooks (`data/rules-seed.json`, pulled from `macleague.org/coaching-resources/...`, last refreshed for the 2026 season -- see that file's `season`/`fetchedAt` fields): Rookies, Minors, Majors, Juniors & Seniors each have their own rules (they genuinely differ), plus General, Playoff, Operating Guidelines and All-Stars Information that apply more broadly. Searchable, filterable by division (a division's rules + General show together, since the league's own rules are written that way), with a per-device "pin for quick reference." Rules get amended mid-season -- several entries carry the league's own "(Updated .../changed on ...)" notes -- so re-pull this each offseason at minimum.
- **My Calendar** -- downloads an `.ics` file combining every team this device has logged into. Built from our own Schedule/Practices data and the team's Field Time bookings, not synced from GameChanger (no feed exists to sync from).
- **History** -- past-season archive (currently Spring/Summer 2026): schedule/scores pulled from each team's public GameChanger page. Deliberately scores/records only, no rosters or coaching staff -- GameChanger gates rosters behind login anyway, and a public repo's git history is no place for even a first-name-plus-last-initial list of kids from a season nobody's actively managing. See `data/season-archive.json`'s own `note` field.
- **Club badges** -- Standings, History, and the live Schedule tab fuzzy-match opponent names against MAC League's 11 towns (`data/mac-league-clubs.json`, `js/club-logos.js`) and show that town's badge. Hotlinked straight to `macleague.org`'s own hosted images (`crossbar.s3.amazonaws.com`) -- never downloaded or re-hosted here, same display purpose the league's own site already uses them for.
- **Walk-up song requests** -- every player's row on the Roster has a **Request walk-up song** button. A family picks a song from the league library, uploads one, or pastes a link, and sets where it starts with a preview. It lands as Waiting on coach; coaches see the queue at the top of the Roster (and get an alert on any phone that turned alerts on), approve in one tap or decline with a note, and the family hears back either way. Only an approved song becomes the player's song, the old one stays until then, and a coach can set a song directly with the same button. Walk-Up (`natesteele888/apps`, `walkup/`) reads the approved songs. Board members keep the **League song library** from the same card. Everything sits behind team sign-in in the Realtime Database (`js/song-requests.js` header has the paths); no song or name ever goes in this repo. Needs the deploy in Go live step 11.
- **Sponsored by** -- the Home tab's team card shows the season's sponsor the board lined up with this team, name and logo, read live from the LYBS Sponsors app with the team's own sign-in (`js/team-sponsor.js`). Nothing else about sponsors appears anywhere in this app, and no sponsor name or logo is stored here or in this repo.
- **Result cards** -- every completed game (all of History, plus any played game on the live Schedule tab) renders as a big two-logo result card -- our crest and the opponent's badge, huge score numbers, a colored W/L/T pill (`js/game-card.js`). Games without a score yet stay in the compact list row.

## Design

Palette in `css/styles.css` is sampled directly from the real crest (`/Volumes/AutoNuvo_1/LYBS Assets/PNG/LYBS_Primary_Logo.png`), not eyeballed:

| Token | Hex | Where it came from |
|---|---|---|
| `--lybs-blue` | `#2E52E8` | Knight's cape / wordmark highlight |
| `--lybs-blue-deep` | `#1A2CBD` | Cape shadow |
| `--lybs-navy` | `#090D32` | Used as the app's base background and the PWA icon fill |
| `--lybs-silver` / `--lybs-steel` | `#B4BBBF` / `#7E8284` | Knight's armor |

Fonts: **Anton** for headlines (team name, card titles), **Oswald** for nav/labels/buttons (condensed, uppercase, athletic), **Inter** for body copy -- loaded from Google Fonts via a `<link rel="stylesheet">` in `index.html`'s `<head>` (with preconnects to `fonts.googleapis.com`/`fonts.gstatic.com`), not a `css/styles.css` `@import`.

Logo assets live in `assets/images/`, generated from the source files in `/Volumes/AutoNuvo_1/LYBS Assets/PNG/` (both are outside this repo -- that folder is the source-of-truth art, this repo only has the resized/optimized exports):
- `lybs-primary.png` -- full crest, login hero
- `lybs-icon.png` -- shield/helmet mark, identity screen + PWA icon source
- `lybs-wordmark.png` -- horizontal lockup, top nav bar
- `icon-192.png` / `icon-512.png` / `favicon-*.png` -- the icon mark composited onto a solid navy square (a transparent PNG looks broken as a home-screen icon)

If the league's brand ever changes (new crest, different team joins with its own mark), regenerate these with Pillow rather than hand-exporting -- same crop/resize/composite steps work for any source logo.

## Local development

Nothing to install. `window.FIREBASE_DB_URL` defaults to `'MOCK'` in `js/backend.js`, which routes every read/write through a localStorage-backed mock database instead of a real one -- the whole app is clickable today with no Firebase project.

Login codes are never written in this repo. Use a team's code from the board, or set new ones for a team with `node scripts/set-team-codes.mjs <teamId>` (asks for the codes, writes only their hashes into `js/team-registry.js`).

Serve the folder with any static server, e.g.:

```bash
python3 -m http.server 8080
```

## Go live

Status as of 2026-10-03 -- project `lybs-ballclub` exists under the owner's Google account (the same one as `lybs-dashboard`), the Web app is registered, and its API key is already wired into `index.html`.

1. ~~Create a Firebase project and register a Web app~~ -- **done** (`console.firebase.google.com/project/lybs-ballclub`).
2. **Create the Realtime Database instance** -- the one step that genuinely needs a console click (the CLI's non-interactive mode can't answer the "choose a location" prompt, and doing this by extracting a token and hand-rolling the API call isn't a safe shortcut to take, so this is a manual step): go to the project's **Build -> Realtime Database -> Create Database**, pick a US location (e.g. `us-central1`), start in **locked mode** (our rules file governs access either way). Note whatever URL it gives you -- it's usually `https://lybs-ballclub-default-rtdb.firebaseio.com`, but confirm it matches.
3. Uncomment and set `window.FIREBASE_DB_URL` in `index.html` (right above `js/backend.js`) to that URL.
4. **Deploy the security rules** already written in `database.rules.json` (gate-account-per-`{teamId,role}` model, matching `js/cloud-auth.js`):
   ```bash
   npx firebase-tools@15.32.1 deploy --only database --project lybs-ballclub --account <your Google account>
   ```
5. **Enable the Email/Password sign-in provider** -- Console -> Build -> Authentication -> Sign-in method -> Email/Password -> Enable. This is what `cloud-auth.js`'s gate accounts (`signUp`/`signInWithPassword` against Identity Toolkit) actually run on; without it every login attempt fails.
5b. **Enable the Google sign-in provider** -- Console -> Build -> Authentication -> Sign-in method -> Google -> Enable. Also add `natesteele888.github.io` under Authentication -> Settings -> Authorized domains (Firebase auto-adds `*.firebaseapp.com`/`*.web.app`, not a custom GitHub Pages domain). This is what `js/google-auth.js`'s `signInWithPopup`/`signInWithRedirect` actually run on.
5c. **Enable the Anonymous sign-in provider** -- Console -> Build -> Authentication -> Sign-in method -> Anonymous -> Enable. A separate toggle from both of the above. `js/public-view.js`'s no-sign-in standings/schedule/league-info view relies on `cloud-auth.js`'s existing anonymous-sign-in fallback; without this enabled, every request it makes fails at the sign-in step itself, before any rule is even evaluated.
5d. **Make yourself (and every other) board member** -- there's no way to do this from inside the app at all, first one or any after: the only invite UI that exists (`js/team-access.js`, under a team's own Team Access tab) is team-scoped and always grants `role: 'parent'`, never a board invite -- `js/access-control.js`'s `redeemInvites()` has a `board` branch ready for one, but nothing anywhere writes `invites/{emailKey}/board`, so it never fires. Sign in with Google through the app once to create a Firebase uid (find it under Authentication -> Users), then go to Realtime Database -> Data and manually add `boardMembers/{that-uid} = true`. Repeat per person -- not a one-time step.
6. **Generate real access codes** (don't ship the dev placeholders in `js/team-registry.js` to real players/parents). For each team:
   ```bash
   node -e "console.log(require('crypto').createHash('sha256').update('YOUR_REAL_CODE').digest('hex'))"
   ```
   Add the resulting hash to `js/team-registry.js`'s `codeHashes` map, mapped to `{teamId, role}`. Give out the plaintext code to players/parents (player role) or coaches (coach role) -- never commit the plaintext code anywhere.
   The published hash only checks the code on the login screen. The gate account's Firebase password is derived from the typed code with a separate salt (`js/cloud-auth.js` `gatePassword`), so a hash copied from GitHub can't sign in. If you change a code for a team whose gate account already exists, run `node scripts/rotate-gate-passwords.mjs --apply` afterwards (instructions at the top of that file); every device using that code has to type it once more.
7. **Add a second team** (Majors B, Minors, ...): pick two new codes, hash them (step 6), add their entries to `codeHashes` and a bootstrap `teams.{teamId}` entry in `js/team-registry.js`. Nothing else changes -- every module reads the active team through `window.TeamConfig`.
8. **Standings job**: add `FIREBASE_DB_URL` and `FIREBASE_DB_SECRET` (Firebase console -> Project settings -> Service accounts -> Database secrets) as GitHub repo secrets, then enable the `standings.yml` workflow (or trigger it manually once to seed the first mirror). Same secrets also drive `team-details.yml` (Team Page's schedule/roster/coach mirror) -- nothing extra to add, just enable that workflow too.
8b. **Pull a team's real roster from the league dashboard** once a season's draft is final there: set `LYBS_APPS_SCRIPT_URL`/`LYBS_REVIEW_KEY` (the same Apps Script endpoint and review key Post Review already uses -- no sibling checkout of `lybs-reporting` needed, this goes over that repo's own Apps Script bridge, not a local file read) and run `node scripts/sync-roster-from-dashboard.mjs 2026 Majors "Majors (A)" select`. A human still has to run "Publish team rosters" from `lybs-reporting`'s `publish_data.html` first. Review `data/dashboard-roster-import.json`, then re-run with `FIREBASE_DB_URL`/`FIREBASE_DB_SECRET` also set to push it live -- this **replaces** that team's roster, so check the staged file first.
8b-2. **Every team at once**: after "Publish team rosters", run the **Pull rosters from the Dashboard** workflow (Actions tab -> Run workflow). Leave "Change Ballclub" off first to see each team's count, then run it again with it on to merge. Needs `LYBS_APPS_SCRIPT_URL` and `LYBS_REVIEW_KEY` added as repo secrets next to the Firebase pair. Each Ballclub team is found by its teamId, which lybs-reporting's `team_id_map.json` links to that season's drafted team -- add a row per team there after each draft. Same thing from a laptop: `node scripts/sync-roster-from-dashboard.mjs --all [--apply] [--replace]`.
8c. **Pull a team's parent contacts** the same way, once rosters are in: set the same `LYBS_APPS_SCRIPT_URL`/`LYBS_REVIEW_KEY`, run `node scripts/sync-contacts-from-dashboard.mjs 2026 Majors "Select" select`, review `data/dashboard-contacts-import.json`, then re-run with `FIREBASE_DB_URL`/`FIREBASE_DB_SECRET` set -- this **merges** emails onto the existing roster by matching name, it doesn't replace anything.
9. ~~Deploy to GitHub Pages~~ -- **done**, live at `natesteele888.github.io/lybs-ballclub`.
10. **GameChanger widget**: once Select's GameChanger team page exists, a coach goes to `web.gc.com -> Tools -> Create Scoreboard Widget`, copies the snippet, and pastes it into the GameChanger tab (visible once signed in as a coach).

11. **Walk-up song requests** (one time, from a computer signed in to the Firebase account, Blaze plan): make the Web Push key pair and save both halves as secrets, then deploy the functions. The rules go live on their own when `database.rules.json` changes on main (see Field tablets below); the last command also deploys them by hand.
   ```bash
   npx web-push@3.6.7 generate-vapid-keys --json
   npx firebase-tools@15.32.1 functions:secrets:set WEBPUSH_PUBLIC_KEY --project lybs-ballclub    # paste publicKey
   npx firebase-tools@15.32.1 functions:secrets:set WEBPUSH_PRIVATE_KEY --project lybs-ballclub   # paste privateKey
   npx firebase-tools@15.32.1 deploy --only database,functions --project lybs-ballclub
   ```
   Until the rules are deployed, sending a request fails with "Couldn't send that just now". Until the functions are deployed, requests still work, there are just no alerts.

## Field tablets (walk-up kiosk)

A tablet at the field can run walk-up music for any Lunenburg team that doesn't bring its own, using Field mode in Walk-Up (`natesteele888/apps`, `walkup/field.html`).

- **Letting a tablet in:** the tablet shows a 6-letter code. A board member opens **Data Admin > Field tablets**, checks the code matches, and taps **Let in**. Remove takes it back out.
- **What it can see:** read only, for every team: roster, lineups, schedule, GameChanger id and schedule mirror, and walk-up songs. It can't change anything and can't see coach notes, contacts or access records (`database.rules.json`, checked by `tests/field-kiosk-rules.test.js`).
- **Walk-up songs:** the tablet plays each player's approved song request (`teams/{teamId}/walkupSongs/{playerId}`, written when a coach approves one, see `js/song-requests.js`), from its own song library by title, at the approved start time.
- **Rules go live by themselves:** `.github/workflows/database-rules.yml` pushes `database.rules.json` to the database when it changes on main, after the test passes, and keeps the rules that were live before as a downloadable artifact. If the live rules match no version of the file in this repo's history (someone edited them in the Firebase console), it stops and changes nothing; copy the edit into the file, or run it by hand with **overwrite** ticked.

## The family side

Families get the team in the Coaches app instead of hunting across GameChanger, the MAC League site and a group text.

- **Joining:** a coach opens **Team Access**, makes a 6-letter team code and sends it to families. A family signs in with Google, types the code (and their player's first name, so the coach knows who they are), and waits. The coach, or the board, taps **Let in** or **Not now** with a reason. The code alone gets nobody in: the database only lets that team's own coach or the board turn a waiting request into access (`js/family-join.js`, `joinCodes`/`joinRequests` in `database.rules.json`). The old shared team code and email invites still work as before.
- **Up Next:** a family's landing page. Alerts at the top, then the next game or practice and what's coming up (Schedule, Practices and Field Time bookings in one list) as simple cards like the Schedule list: what, when and where, with one badge (your answer, or for a coach who still needs a ride). Tapping a card opens it in place: a thin photo of the field, the details, **Directions** (to the league field's exact spot when `data/league-info.json` lists it), then Going / Not going / Need a Ride and the ride list. The family Schedule uses the same cards. Games and practices look different at a glance: a game has a gold stripe and date tile, says GAME and home or away, and shows the opponent; a practice is blue and says PRACTICE. The Month view uses the same colors: a game day is tinted gold with "vs"/"@" and the opponent in the cell, a practice shows a blue Practice bar, with a key under the grid (`js/calendar-view.js`). Then a **League rules** button for families, the team's MAC League standings, and the newest feed post (`js/up-next.js`). Coaches get **Tell the team** here; the board gets **League alert**, to every team or only one field or division. Coaches can only alert their own team.
- **Going / Not going / Need a Ride:** three labeled buttons under each card's text, and a count. Each answer is its own record (`teams/{teamId}/rsvp/{event}/{name}`, `js/rsvp.js`), so two families answering at once don't overwrite each other, and Field Time bookings get answers too. No names are written on the cards; tapping the count opens who's going, who needs a ride and who's out. Need a ride counts as going and shows as a badge, for the coach at a glance.
- **Rides:** in that list, another family on the team taps **I can drive** next to a player who needs a ride, and the player's family taps **Yes, thanks** (or No thanks). The card then shows **Ride set**, and the coach sees it too (`teams/{teamId}/rides/{event}/{name}`, only that team's families can read it).
- **Seats:** a family that's Going can say it's driving with 1, 2, 3 or 4+ open seats (`teams/{teamId}/drivers/{event}/{name}`). Every ride offered or set takes a seat, the seats count down, and a driver with none left shows **Full**. The list in an opened card shows each driver, who's riding with them and their open seats. Your open seats show only while you are driving; until then there is one **I can drive** button. Taking back your only ride when you only had the 1 seat an offer gives also stops you driving. Answering Not going takes your seats and rides back. This replaces the old away-game Carpool, so a game's or practice's own page uses the same buttons and list; older Carpool seats still show.
- **Field photos:** the board adds one photo per field in **Field Time > Settings** (a photo of the field itself, nobody in it). It shows as a thin banner across the top when one of that field's games or practices is opened; a field with no photo opens without one. The photo is shrunk on the phone and saved in the database under `fieldSched/photos`, readable only when signed in (`js/field-photos.js`).
- **Schedule for families:** one list of everything for the team, games and practices with the field, a **Practices on/off** switch, and Month and Week views. Field Time blocks show as they stand after any accepted swap, and one on a night the league closed shows as **Field closed**. Families don't get the separate Practices or Field Time tabs; coaches keep both as they were.
- **What families see:** Up Next, Schedule, Roster (no pitching), Equipment, Team Feed, Standings and Seeding. Snack Duty, Sign-ups, Awards, Stats, History, Fall Schedule, League, Situations, My Calendar and Resources are hidden for families (`FAMILY_OFF_TABS` in `index.html`); the code stays, and coaches and the board see everything as before.
- **Equipment:** each family signs in with its own Google account and keeps its player's gear, with photos, and edits only its own. The team's coaches and the board see every family's list, with a search ("black glove") to find whose it is. Lists and photos live outside `teams/` (`teamGear/`, `teamGearPhotos/`) so other families can't read them, and photos never go in this repo (`js/family-gear.js`).
- **Team Feed:** photos and shout-outs. A coach's post goes straight up. A family's post waits for the coach's OK and nobody else on the team can see it until then (`js/team-feed.js`, `teamFeed/` rules). Photos are shrunk on the phone first and kept behind team sign-in, never in this repo. Once a post is up (a coach's own, or a family's after the OK), everyone on the team with phone alerts on gets "new photo/post on the team feed" with who posted, never the words or the photo; whoever posted gets nothing (`onFeedPosted` in `functions/index.js`).
- **Phone alerts:** turned on or off with the bell in the top bar, next to the name (per team, per phone). They buzz for a coach's or the board's alert (cancelled, weather, change, team news), a game in the next two weeks cancelled, postponed or moved, a practice removed or moved, and a Field Time block dropped within a week. Coaches also get one when a family asks to join or posts something waiting for an OK. The notification is branded: the Knight helmet as the status-bar badge (`assets/images/badge-96.png`, white on clear, which is what Android needs) and the full-color crest as the big icon (`sw.js`). The words say the team, the event and the time, never anything about a player (`functions/family-alerts.js`). On iPhone, alerts work once the app is on the Home Screen. **Sending needs Cloud Functions, which need the Firebase Blaze plan** (Go live step 11 has the push key setup). Until then every alert still shows at the top of Up Next for two days; phones just don't buzz.
- **GameChanger stays the stats hub.** It has no public API and doesn't share schedules, so games and practices live here and GameChanger stats come in by the coach's CSV export (Stats tab). Nothing flows back into GameChanger on its own.
- **Tests:** `node tests/family.test.js`; the rules with `tests/family-rules.emulator.mjs` (same setup as the Field Time rules check).

## Privacy

Carries forward the same discipline as the `lybs-reporting` dashboard for **our own roster**: name/number/position only -- no DOB, contact info, or address, ever.

**Opponent teams are a different, narrower rule, by explicit instruction**: whatever a team has chosen to publish on their own public `macleague.org` team page -- schedule, roster, coach name/role, and phone/email when they've listed one -- gets mirrored into the app (`scripts/scrape-team-details.mjs` → `shared/macLeagueTeamDetails`, rendered by `js/team-page.js`) instead of linking out to go read it there. A coach who hasn't published a phone or email for themselves just shows name and role here, never a guess or a stored value they didn't choose to make public. This is already public on their own page; mirroring it is a convenience, not new disclosure.

## Not built yet

- **Practice Catalog nav entry** -- the drill library itself is no longer thin: all 49 drills (T-Ball/Rookies/Minors/Majors, each tiered foundational/standard/advanced) carry equipment/setup steps/coaching points, 40 of the 49 have a field-position diagram, and Practice Plan's own "Generate a season plan" builds a full multi-week plan from this content in one pass (foundational-to-advanced pacing, specialized/team-coordinated categories held back until later in the season -- see `js/practice-plan.js`'s `CATEGORY_STAGE`). Still reached only by directly calling `switchTab('catalog')`, though -- deliberately left out of `index.html`'s `NAV_CATEGORIES` (the Resources entry still only lists `['rules', 'calendar']`). What's left is the integration, not the content: surface the tab in the nav, and decide whether a board admin-edit UI is worth building or whether re-running the same authoring pass that built this content is enough when it needs updating. See `data/practice-catalog-seed.json`/`data/skill-benchmarks-seed.json` for sourcing and citations.
- **Cross-platform communication sync** (Facebook/website/GameChanger) -- `lybs-reporting` already has a manual-approval photo/caption pipeline for the league's Facebook page; a single team would want a lighter version of that, not a new system.
