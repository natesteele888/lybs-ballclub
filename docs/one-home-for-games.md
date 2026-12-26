# One home for games

A game is added, moved, postponed, cancelled or taken off in LYBS Team
(`schedule.html`), and nowhere else. LYBS Select (`index.html`) shows it from
there and keeps only what is that team's own.

| What | Where it lives |
| --- | --- |
| A game on a league field | `fieldSched/slots/{field}/{date}/{HHMM}` with `kind: 'game'` |
| A game anywhere else (no field booked) | `fieldSched/away/{team}/{game id}` |
| Pitch counts, scores, notes, recap, game ball | the team's record in `teams/{team}/schedule`, with `sg` = the game's id |
| Going or Not going, rides, seats | `teams/{team}/rsvp`, `rides`, `drivers`, under the game's id |
| A lineup | `teams/{team}/lineups`, with `game` = the game's id |

- **The id** stays with a game when it moves. A game booked before games had
  ids goes by its first field, date and time (`f-{field}_{date}_{time}`, the key
  its answers were always saved under), and that is written on it when it moves.
- **The copy.** The team's record also carries the date, time, place and
  opponent. It is rewritten from LYBS Team whenever anyone on the team opens
  LYBS Select (`js/schedule.js`, `catchUp`), and is what a phone with no signal,
  the field screens and the public page read. So the public page is as fresh as
  the last time anyone on the team opened the app.
- **Typed games** (from before) have no `sg`. They show until they match a game
  on the same day against the same team, or until a coach says which one it is.
- **Practices** can still be typed into LYBS Select (a gym, a cage, a field the
  league doesn't book) or booked on a field in LYBS Team. One that is in both
  shows once, as the field booking, with LYBS Select's notes and Going answers.
  The rules for matching are at the top of `js/practices.js`. When the booking is
  taken off, the typed one reads as cancelled until a coach says it's still on or
  deletes it. No database rules change.

## The database rules this needs

Not live, and not in `database.rules.json` yet. They only add: nothing that
saves today stops saving, so **they go live before the app does**. Until then a
new game still books (without its id), and moving, postponing or adding an away
game says it didn't save.

Inside `fieldSched/slots/$fieldId/$date/$time`, beside `swap`:

```json slots
{
  "id": { ".validate": "newData.isString() && newData.val().matches(/^[A-Za-z0-9_-]{1,80}$/) && newData.parent().child('kind').val() == 'game'" },
  "st": { ".validate": "newData.isString() && newData.val().matches(/^(postponed|cancelled)$/) && newData.parent().child('kind').val() == 'game'" }
}
```

Inside `fieldSched`, beside `nights` (`.read` is whatever `slots` has that day;
the list of teams is the ones in `js/team-registry.js`, which have team codes):

```json fieldSched
{
  "away": {
    "$teamId": {
      ".read": "auth != null && auth.provider != 'anonymous'",
      "$gameId": {
        ".write": "auth != null && (data.exists() || newData.exists()) && (root.child('boardMembers').child(auth.uid).val() == true || (auth.token.email == ('coach-' + $teamId + '-gate@lybsballclub.internal') && $teamId.matches(/^(select|majors-black|majors-blue|minors-black|minors-blue|rookies-black|rookies-blue|rookies-white)$/)) || root.child('access').child($teamId).child(auth.uid).val() == 'coach')",
        ".validate": "$gameId.matches(/^[A-Za-z0-9_-]{1,80}$/) && newData.hasChildren(['date', 't', 'opp', 'ha', 'at'])",
        "date": { ".validate": "newData.isString() && newData.val().matches(/^20[0-9][0-9]-[01][0-9]-[0-3][0-9]$/)" },
        "t": { ".validate": "newData.isString() && newData.val().matches(/^([01][0-9]|2[0-3])[0-5][0-9]$/)" },
        "opp": { ".validate": "newData.isString() && newData.val().length <= 60" },
        "place": { ".validate": "newData.isString() && newData.val().length <= 100" },
        "ha": { ".validate": "newData.isString() && newData.val().matches(/^(home|away)$/)" },
        "note": { ".validate": "newData.isString() && newData.val().length <= 120" },
        "st": { ".validate": "newData.isString() && newData.val().matches(/^(postponed|cancelled)$/)" },
        "at": { ".validate": "newData.isNumber()" },
        "by": { ".validate": "newData.isString() && newData.val().length <= 60" },
        "$other": { ".validate": false }
      }
    }
  }
}
```

`tests/one-home-rules.test.js` tries these on the page's own writes with a small
stand-in for the database's rule checker. Run them on the Firebase emulator too
before they go live.
