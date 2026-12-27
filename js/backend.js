/* ============================================================
   Backend access -- single source of truth for every Firebase
   Realtime Database path this app touches, plus a MOCK MODE that
   lets the whole app run against an in-memory/localStorage store
   when no real Firebase project is wired up yet.

   This fixes the thing found while auditing ASL Bengals' app
   (the pattern this one is modeled on): that app has its RTDB URL
   as a literal string copy-pasted into 9+ files, and ~24 flat,
   unprefixed top-level paths with no per-team segment. Here, every
   path goes through teamPath()/sharedPath() below, and every path
   is namespaced under teams/{teamId}/... or shared/..., so one
   Firebase project can hold every LYBS team instead of needing a
   separate project per team.

   Real mode talks to Firebase's plain REST endpoints (same as the
   ASL Bengals app) rather than the full Firebase JS SDK, to stay a
   no-build-step static site.

   IMPORTANT: mock mode enforces none of database.rules.json -- every
   dbGet/dbPut below silently succeeds against localStorage regardless
   of what the rules say, so a missing or wrong rule for a new
   teamPath()/sharedPath() key is invisible until real Firebase is
   wired up (this already happened once: six features' worth of new
   paths shipped with no matching .write rule, discovered only by
   diffing this file's call sites against database.rules.json by
   hand). Adding a new key here means adding a matching rule there in
   the SAME change, not as a follow-up.

   Exposes:
     window.FIREBASE_DB_URL     -- set this to your real RTDB URL
       (e.g. 'https://lybs-ballclub-default-rtdb.firebaseio.com')
       to go live. Leave it as 'MOCK' (the default below) to run
       entirely against local mock data -- no Firebase project
       needed yet.
     window.teamPath(teamId, key)   -> 'teams/{teamId}/{key}'
     window.sharedPath(key)         -> 'shared/{key}'
     window.coachPrivatePath(teamId, key) -> 'coachPrivate/{teamId}/{key}' --
       for data that must stay coach-only to READ, not just to write (so
       far: Coach's Notes). teams/{teamId} itself grants .read to coach
       AND player gate emails, and Firebase RTDB rules cascade downward
       only -- a .read rule nested under teams/{teamId} can never be MORE
       restrictive than that ancestor grant, only less. A path that needs
       real read privacy has to live outside the teams/ tree entirely,
       with its own top-level rule -- see database.rules.json's
       "coachPrivate" entry.
     window.accessPath(teamId, uid)       -> 'access/{teamId}/{uid}' --
       "coach" | "parent", keyed by the signed-in Google account's stable
       uid rather than teams/{teamId} itself, so a real per-person grant
       (js/access-control.js) can coexist with the shared code-gate
       accounts above without the two models needing to agree on shape.
     window.boardMemberPath(uid)          -> 'boardMembers/{uid}' -- true
       for a board-wide grant, same uid-keyed idea, not scoped to any team.
     window.personPath(uid)               -> 'people/{uid}' -- {name, email},
       written once at first Google sign-in so an access-list UI has a
       name to show instead of a raw uid.
     window.invitePath(emailKey, teamIdOrBoard)       -> 'invites/{emailKey}/{teamIdOrBoard}'
     window.inviteByTeamPath(teamIdOrBoard, emailKey) -> 'invitesByTeam/{teamIdOrBoard}/{emailKey}'
       Same pending-invite record, stored at both paths (RTDB has no
       reverse-index query, same reason coachPrivate above is its own
       top-level tree) -- by-email so a freshly-signed-in person can look
       up "what's pending for me," by-team so a coach/board panel can look
       up "what's pending for my team." emailKey is the invitee's email,
       lowercased and with '.' replaced by ',' (RTDB keys can't contain
       '.') -- see js/access-control.js's emailKey().
     window.publicSchedulePath(teamId, key)   -> 'publicSchedule/{teamId}/{key}' --
       key is 'games' or 'practices'. A deliberately scrubbed mirror of
       teams/{teamId}/schedule|practices, written alongside the real save
       (js/schedule.js, js/practices.js) with player-identifying fields
       (RSVPs, driving, pitch counts, game ball, notes) projected out --
       this is .read:true in database.rules.json, the one genuinely public
       path in the whole app, so nothing with a name in it can live here.
       Two separate sub-keys, not one combined node, because dbPut is a
       whole-value PUT at the exact path given -- sharing one node would
       mean a game save silently wiping out the practices mirror.
     window.leagueEventsPath()                -> 'leagueEvents' -- org-wide,
       not nested under teams/{teamId}, board-write/public-read (js/league-
       events.js). Same cascading-rule reasoning as coachPrivate/access
       above, just inverted: this needs to be LESS restrictive than
       teams/{teamId}, so it has to live outside that tree too.
     window.dbGet(path, explicitToken?)        -- async, resolves to the
       JSON value at that path (or null).
     window.dbCreate(path, value)              -- async, writes it only if
       nothing is there: true when written, false when it was taken.
     window.dbPut(path, value, explicitToken?) -- async, writes the whole
       value at that path (RTDB semantics: PUT replaces).
       explicitToken (both, optional) -- authenticate as this specific
       ID token instead of letting window.getFirebaseIdToken() pick a
       session itself. See js/access-control.js's redeemInvites()/enter()
       for the one real use: a brand-new Google sign-in's own first
       invite/grant reads, before window.__activeAuthMode is set.
     window.dbUpdate({path: value, ...}) -- async, writes several paths
       in one atomic multi-location update (RTDB's PATCH-at-root
       semantics) instead of several separate dbPut calls that could
       leave one written and the others not if the connection drops
       in between -- use this instead of multiple dbPuts whenever two
       or more paths need to land together or not at all (e.g. an
       invite written at both invites/{emailKey}/{teamId} and
       invitesByTeam/{teamId}/{emailKey}).
   ============================================================ */
(function () {
  // Flip this to your real Firebase Realtime Database URL once the
  // project exists (see README.md "Go live" section). Until then,
  // every dbGet/dbPut below is served from a local mock store so
  // the whole app can be built and clicked through today.
  window.FIREBASE_DB_URL = window.FIREBASE_DB_URL || 'MOCK';

  function isMock() {
    return !window.FIREBASE_DB_URL || window.FIREBASE_DB_URL === 'MOCK';
  }

  window.teamPath = function (teamId, key) {
    return `teams/${teamId}/${key}`;
  };
  window.sharedPath = function (key) {
    return `shared/${key}`;
  };
  window.coachPrivatePath = function (teamId, key) {
    return `coachPrivate/${teamId}/${key}`;
  };
  // uid is optional -- omit it to get the whole team's {uid: role} map
  // (js/team-access.js's "who has access" list), rather than one entry.
  window.accessPath = function (teamId, uid) {
    return uid ? `access/${teamId}/${uid}` : `access/${teamId}`;
  };
  window.boardMemberPath = function (uid) {
    return `boardMembers/${uid}`;
  };
  window.personPath = function (uid) {
    return `people/${uid}`;
  };
  // One team this person is on, noted by their own app when they sign in.
  // The database rules can look up one team's access but can't search every
  // team, so this tells them where to look. It grants nothing by itself: the
  // rules still check access/{thatTeam}/{uid} each time, so a made-up or
  // out-of-date note opens nothing.
  window.homeTeamPath = function (uid) {
    return `homeTeam/${uid}`;
  };
  // true once it's saved, false when the rules don't know homeTeam yet (or
  // said no). Throws only when there's no signal.
  window.noteHomeTeam = async function (uid, teamId, token) {
    try { await window.dbPut(window.homeTeamPath(uid), teamId, token, { quiet: true }); return true; }
    catch (e) { if (refused(e)) return false; throw e; }
  };
  // Access admins (Nathan, Dec 17): the short list of board emails that can
  // see people's emails and change who has access. Keyed like invites (dots
  // to commas). Only an admin can add or remove one, never their own; the
  // first one goes in from the Firebase console (access.html says how).
  window.accessAdminPath = function (emailKey) {
    return emailKey ? `accessAdmins/${emailKey}` : 'accessAdmins';
  };
  window.accessEmailKey = function (email) {
    return String(email || '').trim().toLowerCase().replace(/\./g, ',');
  };
  // true only for a signed-in account whose email is on that list.
  window.isAccessAdmin = async function (email, token) {
    if (!email) return false;
    try { return (await window.dbGet(window.accessAdminPath(window.accessEmailKey(email)), token)) === true; }
    catch (e) { return false; }
  };
  window.invitePath = function (emailKey, teamIdOrBoard) {
    return `invites/${emailKey}/${teamIdOrBoard}`;
  };
  // emailKey is optional -- omit it to get the whole team's pending-invite
  // map (js/team-access.js's "pending invites" list), rather than one entry.
  window.inviteByTeamPath = function (teamIdOrBoard, emailKey) {
    return emailKey ? `invitesByTeam/${teamIdOrBoard}/${emailKey}` : `invitesByTeam/${teamIdOrBoard}`;
  };
  window.publicSchedulePath = function (teamId, key) {
    return `publicSchedule/${teamId}/${key}`;
  };
  window.leagueEventsPath = function () {
    return 'leagueEvents';
  };
  // Field Time (js/field-schedule.js): org-wide like leagueEvents, because a
  // field is shared by several teams. Its rules are database.rules.json's
  // "fieldSched" entry, proved by tests/field-schedule-rules.emulator.mjs.
  window.fieldSchedPath = function (key) {
    return `fieldSched/${key}`;
  };

  // ---- Mock store -------------------------------------------------------
  // Backed by localStorage under one namespaced key so a page reload
  // during local development doesn't lose anything you typed in.
  const MOCK_KEY = 'lybsBallclubMockDb';
  function loadMockDb() {
    try { return JSON.parse(localStorage.getItem(MOCK_KEY) || '{}'); }
    catch (e) { return {}; }
  }
  function saveMockDb(db) {
    try { localStorage.setItem(MOCK_KEY, JSON.stringify(db)); } catch (e) {}
  }
  function getAtPath(db, path) {
    const parts = path.split('/').filter(Boolean);
    let cur = db;
    for (const p of parts) {
      if (cur == null) return null;
      cur = cur[p];
    }
    return cur === undefined ? null : cur;
  }
  function setAtPath(db, path, value) {
    const parts = path.split('/').filter(Boolean);
    let cur = db;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (typeof cur[p] !== 'object' || cur[p] === null) cur[p] = {};
      cur = cur[p];
    }
    const lastKey = parts[parts.length - 1];
    // Real RTDB deletes the node when you PUT null, so Object.keys() on the
    // parent no longer lists it -- matters for anything keyed by a dynamic
    // id (e.g. access/{teamId}/{uid}, invites/{emailKey}/{teamId}), where
    // the deleted key being merely set to null, not removed, would leave it
    // showing up in a parent-level read/list forever.
    if (value === null || value === undefined) delete cur[lastKey];
    else cur[lastKey] = value;
  }

  // ---- Real mode ----------------------------------------------------------
  function restUrl(path) {
    return `${window.FIREBASE_DB_URL}/${path}.json`;
  }

  // One bar of signal can leave a call waiting for minutes with the button
  // stuck on "Saving…". After this long it counts as no signal, the same
  // TypeError fetch() gives when the network fails. A write that timed out may
  // still land, so callers look before they say it didn't (js/field-schedule.js).
  const WAIT_MS = 20000;
  async function dbFetch(url, init) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), window.DB_WAIT_MS || WAIT_MS) : null;
    try {
      const res = await fetch(url, ctl ? Object.assign({ signal: ctl.signal }, init) : init);
      if (init || !res.ok) return res;
      const data = await res.json(); // the answer itself can stall too
      return { ok: true, status: res.status, json: async () => data };
    } catch (e) {
      if (ctl && ctl.signal.aborted) throw new TypeError('No answer in time');
      throw e;
    } finally { if (timer) clearTimeout(timer); }
  }

  // Both below surface a network/HTTP failure with window.showToast (see
  // js/util.js) before rethrowing -- a tap on a dead sideline connection
  // used to just silently do nothing (withBusyButton's own `finally`
  // still clears the busy state regardless of outcome, so that alone
  // reads identically to success). Rethrowing keeps every try/catch a
  // caller already has working exactly as before; this only adds the
  // one thing nothing was doing, telling the person it didn't work.
  // explicitToken (optional, both below) -- see cloud-auth.js's
  // firebaseAuthed() for why a caller would pass one instead of letting
  // window.getFirebaseIdToken() pick a session itself.
  // ---- Last-seen copies for no signal ----
  // Every successful team/league read is kept on this phone so the Schedule,
  // Roster and Standings still open at a field with no signal. Coach-only
  // notes and sign-in/access records are deliberately not saved. Cleared on
  // sign-out (clearOfflineCopies, called from cloud-auth.js's signOutOfGate).
  const COPY_PREFIX = 'lybsOfflineCopy:';
  const COPY_MAX_CHARS = 200000;
  let copyToastAt = 0, readToastAt = 0, readToast = '';
  function copyAllowed(path) { return /^(teams|shared|publicSchedule)\//.test(path); }
  function saveCopy(path, value) {
    if (!copyAllowed(path)) return;
    try {
      // A path that's empty online (null) stays empty offline, not an error.
      const json = JSON.stringify(value === undefined ? null : value);
      if (json.length <= COPY_MAX_CHARS) { localStorage.setItem(COPY_PREFIX + path, json); localStorage.setItem(`${COPY_PREFIX}at:${path}`, String(Date.now())); }
    } catch (e) {} // storage full or blocked: just go without a copy
  }
  function readCopy(path) {
    if (!copyAllowed(path)) return undefined;
    try {
      const json = localStorage.getItem(COPY_PREFIX + path);
      return json === null ? undefined : JSON.parse(json);
    } catch (e) { return undefined; }
  }
  // When the last read of a path was answered by the copy on this phone, the
  // time that copy was saved (1 if not known); 0 when it came from the database.
  const fromCopy = {};
  window.dbCopyFrom = path => fromCopy[path] || 0;
  window.clearOfflineCopies = function () {
    try {
      Object.keys(localStorage).filter(k => k.startsWith(COPY_PREFIX)).forEach(k => localStorage.removeItem(k));
    } catch (e) {}
  };

  // ---- Two phones, one list (js/list-sync.js) ----
  // What this phone last saw at each shared list, so a save can tell its own
  // changes from another coach's.
  const seen = {};
  function noteSeen(path, value) {
    if (window.ListSync && window.ListSync.SHARED_LIST.test(path)) seen[path] = JSON.stringify(value === undefined ? null : value);
  }
  // Bring in whatever others saved since, right before writing. `value` is
  // the caller's own array or object, updated in place so the screen has it too.
  async function mergeLatest(path, value, explicitToken) {
    if (!window.ListSync || !window.ListSync.SHARED_LIST.test(path) || !value || typeof value !== 'object') return;
    const res = await dbFetch(await window.firebaseAuthed(restUrl(path), explicitToken));
    if (!res.ok) return; // can't read it: save as asked, the rules decide
    const theirs = await res.json(), base = seen[path] === undefined ? null : JSON.parse(seen[path]);
    if (window.ListSync.eq(theirs, base)) return;
    window.ListSync.applyInto(value, window.ListSync.merge(base, value, theirs));
  }

  // A refused read or write (401/403: no access, or the rules said no) is
  // not a lost connection, and saying so sends people hunting for signal.
  // err.status is the HTTP status, for callers that need to tell them apart.
  // window.onDbDenied, when a page sets it, hears about each refusal (the
  // Coaches app uses it to notice that someone's access changed).
  function httpError(what, status) {
    const e = new Error(`${what} failed: HTTP ${status}`);
    e.status = status;
    return e;
  }
  const refused = e => !!e && (e.status === 401 || e.status === 403);
  function tellDenied(path) { try { if (typeof window.onDbDenied === 'function') window.onDbDenied(path); } catch (x) {} }

  // Something the league's alert script tells phones about was just saved, so
  // note the time at alertPulse (the database's own clock). The script looks
  // there every minute and reads the rest only when it moved, which keeps it
  // inside the free limits (apps-script/practice-intake/Alerts.js). A note
  // that doesn't land costs nothing: the script looks by itself every ten
  // minutes. It never holds up a save or shows a message.
  const PULSE = /^(fieldSched\/(log|inbox)\/|teamFeed\/[^/]+\/posts\/|joinRequests\/|schedPush\/[^/]+\/[^/]+\/test$)/;
  function pulse(updates, token) {
    if (!Object.keys(updates).some(k => updates[k] !== null && PULSE.test(k))) return;
    (async () => dbFetch(await window.firebaseAuthed(restUrl('alertPulse'), token), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{".sv":"timestamp"}' }))().catch(() => {});
  }

  // o.quiet: no pop-up message; the caller handles the error itself.
  window.dbGet = async function (path, explicitToken, o) {
    if (isMock()) {
      const db = loadMockDb();
      return getAtPath(db, path);
    }
    try {
      const url = await window.firebaseAuthed(restUrl(path), explicitToken);
      const res = await dbFetch(url);
      if (!res.ok) throw httpError(`dbGet ${path}`, res.status);
      const data = await res.json();
      saveCopy(path, data);
      delete fromCopy[path];
      noteSeen(path, data);
      return data === undefined ? null : data;
    } catch (e) {
      // fetch() rejects with a TypeError only when the network failed, and
      // an expired Google token that can't refresh with no signal rejects
      // with this Firebase code. A refused or broken read (HTTP error) must
      // never fall back to a copy.
      const noNetwork = e instanceof TypeError || (e && e.code === 'auth/network-request-failed');
      const copy = noNetwork ? readCopy(path) : undefined;
      if (copy !== undefined) {
        try { fromCopy[path] = Number(localStorage.getItem(`${COPY_PREFIX}at:${path}`)) || 1; } catch (x) { fromCopy[path] = 1; }
        if (Date.now() - copyToastAt > 30000) {
          copyToastAt = Date.now();
          window.showToast('No signal -- showing the last saved copy.');
        }
        noteSeen(path, copy);
        return copy;
      }
      if (!(o && o.quiet)) {
        e.told = true;
        // One page load reads several things at once: say it once, not per read.
        const why = refused(e) ? "You don't have access to part of this page." : "Couldn't load the latest data -- check your connection.";
        if (why !== readToast || Date.now() - readToastAt > 5000) { readToast = why; readToastAt = Date.now(); window.showToast(why); }
        if (refused(e)) tellDenied(path);
      }
      throw e;
    }
  };

  window.dbPut = async function (path, value, explicitToken, o) {
    if (isMock()) {
      const db = loadMockDb();
      setAtPath(db, path, value);
      saveMockDb(db);
      return value;
    }
    try {
      await mergeLatest(path, value, explicitToken);
      const url = await window.firebaseAuthed(restUrl(path), explicitToken);
      const res = await dbFetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      });
      if (!res.ok) throw httpError(`dbPut ${path}`, res.status);
      saveCopy(path, value);
      noteSeen(path, value);
      pulse({ [path]: value }, explicitToken);
      return value;
    } catch (e) {
      if (o && o.quiet) throw e;
      e.told = true;
      window.showToast(refused(e) ? "That didn't save. Someone may have changed it first, or your access changed." : "Couldn't save -- check your connection and try again.");
      if (refused(e)) tellDenied(e.path || '');
      throw e;
    }
  };

  // RTDB's own multi-location update: a PATCH to the database root whose
  // body keys are full paths, applied atomically -- either every path
  // lands or none do, unlike calling dbPut once per path (see this file's
  // header comment for why that matters).
  // explicitToken: same as dbGet/dbPut's own param of the same name -- see
  // js/cloud-auth.js's firebaseAuthed() header for the one real use
  // (access-control.js's redeemInvites(), a brand-new Google sign-in's
  // own first reads/writes, before window.__activeAuthMode is set).
  // o.check: one of the paths in `updates`, new and readable (a log line, the
  // booking itself). When the answer gets lost on a weak signal, it's looked
  // up to learn whether the save landed, so nobody hears "couldn't save" about
  // a booking they have. When that can't be read either, they hear it may have.
  const MAYBE = window.DB_MAYBE = 'The signal dropped before we heard back. It may have saved, so check the schedule once you have signal.';
  async function landed(check, value, token) {
    try {
      // Straight from the database: dbGet could answer from this phone's copy, and
      // would mark a list as seen that the screen doesn't have yet.
      const res = await dbFetch(await window.firebaseAuthed(restUrl(check), token));
      if (!res.ok) return null;
      const got = await res.json();
      if (value && !Array.isArray(value) && value.at) return !!got && got.at === value.at; // (an array has its own at())
      return window.ListSync ? window.ListSync.eq(got, value) : JSON.stringify(got) === JSON.stringify(value);
    } catch (e) { return null; }
  }
  window.dbUpdate = async function (updates, explicitToken, o) {
    const saved = () => { Object.keys(updates).forEach(path => { saveCopy(path, updates[path]); noteSeen(path, updates[path]); }); pulse(updates, explicitToken); return updates; };
    if (isMock()) {
      const db = loadMockDb();
      Object.keys(updates).forEach(path => setAtPath(db, path, updates[path]));
      saveMockDb(db);
      return updates;
    }
    try {
      const url = await window.firebaseAuthed(restUrl(''), explicitToken);
      const res = await dbFetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      if (!res.ok) throw httpError('dbUpdate', res.status);
      return saved();
    } catch (e) {
      let unsure = false;
      if (o && o.check && e instanceof TypeError) {
        const there = await landed(o.check, updates[o.check], explicitToken);
        if (there) return saved();
        unsure = e.unsure = there === null;
      }
      if (o && o.quiet) throw e;
      e.told = true;
      window.showToast(refused(e) ? "That didn't save. Someone may have changed it first, or your access changed." : unsure ? MAYBE : "Couldn't save -- check your connection and try again.");
      if (refused(e)) tellDenied(e.path || '');
      throw e;
    }
  };

  // For a screen that changes its own copy first and then saves: if the save
  // fails, put that copy back to what is really in the database, so the
  // screen never shows something that didn't save.
  window.dbPutOrUndo = async function (path, value) {
    try { return await window.dbPut(path, value); }
    catch (e) {
      if (window.ListSync && value && typeof value === 'object') window.ListSync.applyInto(value, seen[path] === undefined ? null : JSON.parse(seen[path]));
      throw e;
    }
  };

  // One shared list plus the public copies made from it, all or nothing:
  // others' changes come in first (see mergeLatest), then mirrorOf(list)
  // builds the copies from the list as it will be saved.
  window.dbPutList = async function (path, list, mirrorOf, o) {
    if (!isMock()) {
      try { await mergeLatest(path, list); }
      catch (e) { if (!(o && o.quiet)) window.showToast("Couldn't save -- check your connection and try again."); throw e; }
    }
    await window.dbUpdate(Object.assign({ [path]: list }, mirrorOf ? mirrorOf(list) : {}), undefined, Object.assign({ check: path }, o));
    return list;
  };

  // Writes a record only if nothing is there yet, checked by the database
  // itself (a conditional write: If-Match with the "nothing here" tag). The
  // rules already hold coaches to that; the board can write over anything,
  // so two people booking one time at the same moment needs this.
  // Resolves true when written, false when something was already there.
  window.dbCreate = async function (path, value) {
    if (isMock()) {
      if (getAtPath(loadMockDb(), path) != null) return false;
      await window.dbUpdate({ [path]: value });
      return true;
    }
    const url = await window.firebaseAuthed(restUrl(path));
    const res = await dbFetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'if-match': 'null_etag' }, body: JSON.stringify(value) });
    if (res.status === 412) return false;
    if (!res.ok) throw httpError(`dbCreate ${path}`, res.status);
    return true;
  };

  window.__isMockBackend = isMock;
})();
