# Accounts walk-throughs

Drives the real `schedule.html` and `access.html` in a browser against Firebase
emulators on this computer, with the real `database.rules.json`. Made-up people
only. Everything except this computer is blocked, so nothing reaches the live
project and no alert or email goes out.

1. `/tmp/emu`: `npm i firebase-tools@13 playwright-core @sparticuz/chromium`. `/tmp/sdk`: `npm i firebase@11.2.0`.
2. Start the `database` (9000) and `auth` (9099) emulators with project `demo-ballclub`.
3. `PORT=8101 NS=ns-admin node walk-admin.cjs`, and the same for `signin`, `net`, `race` and `tabs`, each with its own PORT and NS so they can run side by side.

They print what each person sees; read it, they don't pass or fail on their own.
