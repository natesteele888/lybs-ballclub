/* ============================================================
   List sync -- keeps two phones on the same team from wiping out each
   other's work. Loaded after js/backend.js.

   Most team data is one whole list saved at one path (the schedule,
   practices, roster, lineups...). A phone reads the list once and writes
   the whole thing back, so a coach whose app had been open since
   yesterday used to erase everything another coach had added since: a
   whole season run with pretend coaches (Dec 2026) lost logged pitch
   counts that way, which then showed a tired pitcher as free to pitch.

   Now, for the paths in SHARED_LIST, js/backend.js's dbPut asks this file
   to compare three copies before it saves:
     base    what this phone last saw in the database
     mine    what this phone wants to save
     theirs  what the database holds right now
   and saves mine plus whatever others changed since base. Things with an
   id are matched by id, so two coaches can each add a pitcher to the same
   game. If both changed the same field, the save being made now wins.
   Deleting something here deletes it, unless someone has logged pitches or
   a score on it since. Something someone else deleted stays
   gone too, unless this save changed it.

   window.ListSync.merge(base, mine, theirs) -> the merged value (pure)
   window.ListSync.applyInto(target, merged) -> makes the caller's own
     array or object match, keeping the same objects where it can
   window.ListSync.loader(cache, pathFor, clean) -> ensureLoaded(teamId):
     reads once, then again when the copy is over FRESH_MS old, so a phone
     left open all week still shows this morning's change. With no signal,
     or a slow one, it carries on with what it has.
   Tested by tests/list-sync.test.js.
   ============================================================ */
(function (root) {
  const FRESH_MS = 20000;
  const SLOW_MS = 2500;
  const SHARED_LIST = /^(teams\/[^/]+\/(schedule|practices|roster|lineups|depthChart|practicePlans|playDiagrams|signalSets|equipment|announcements|signups|playerBenchmarks|dutyRotation|pitcherDepth|drills\/[^/]+)|coachPrivate\/[^/]+\/notes|leagueEvents)$/;

  const isObj = v => v !== null && typeof v === 'object';
  // The database keeps no nulls, empty lists or empty objects, so compare
  // everything in that shape.
  function norm(v) {
    if (v === null || v === undefined) return undefined;
    if (!isObj(v)) return v;
    if (Array.isArray(v)) { const a = v.map(norm).filter(x => x !== undefined); return a.length ? a : undefined; }
    const o = {};
    Object.keys(v).sort().forEach(k => { const n = norm(v[k]); if (n !== undefined) o[k] = n; });
    return Object.keys(o).length ? o : undefined;
  }
  const eq = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
  const byId = a => Array.isArray(a) && a.every(x => isObj(x) && !Array.isArray(x) && x.id !== undefined && x.id !== null);

  function merge(base, mine, theirs) {
    base = norm(base); mine = norm(mine); theirs = norm(theirs);
    if (eq(mine, base)) return theirs;
    if (eq(theirs, base) || eq(mine, theirs)) return mine;
    const lists = [base, mine, theirs].filter(x => x !== undefined);
    if (lists.every(byId)) {
      const find = (list, id) => (list || []).find(x => x.id === id);
      const out = [];
      (mine || []).forEach(m => {
        const b = find(base, m.id), t = find(theirs, m.id);
        if (b && !t && eq(m, b)) return; // they removed it and I hadn't touched it
        out.push(t ? merge(b, m, t) : m);
      });
      // Added by someone else since I last looked: keep it, where they had it.
      (theirs || []).forEach((t, i) => {
        if (find(mine, t.id)) return;
        const b = find(base, t.id);
        // I removed it. But pitches or a score someone logged on it since stay:
        // a pitcher's rest days are counted from them.
        if (b && ['pitchCounts', 'ourScore', 'oppScore'].every(k => eq(t[k], b[k]) || norm(t[k]) === undefined)) return;
        out.splice(Math.min(i, out.length), 0, t);
      });
      return norm(out);
    }
    if (lists.every(x => isObj(x) && !Array.isArray(x))) {
      const o = {};
      new Set([].concat(...lists.map(Object.keys))).forEach(k => {
        const v = merge((base || {})[k], (mine || {})[k], (theirs || {})[k]);
        if (v !== undefined) o[k] = v;
      });
      return norm(o);
    }
    return mine;
  }

  function applyInto(target, merged) {
    if (Array.isArray(target)) {
      const next = (Array.isArray(merged) ? merged : []).map(m => {
        const same = isObj(m) && m.id !== undefined ? target.find(t => isObj(t) && t.id === m.id) : undefined;
        return same ? applyInto(same, m) : m;
      });
      target.splice(0, target.length, ...next);
      return target;
    }
    const m = isObj(merged) ? merged : {};
    // An emptied list stays an empty list, so a screen reading its length is safe.
    Object.keys(target).forEach(k => { if (m[k] === undefined && norm(target[k]) !== undefined) { if (Array.isArray(target[k])) target[k].length = 0; else delete target[k]; } });
    Object.keys(m).forEach(k => {
      if (eq(target[k], m[k])) return;
      if (isObj(target[k]) && isObj(m[k]) && Array.isArray(target[k]) === Array.isArray(m[k])) applyInto(target[k], m[k]);
      else target[k] = m[k];
    });
    return target;
  }

  function loader(cache, pathFor, clean) {
    const pending = {}, at = {}, missed = {};
    async function ensureLoaded(teamId) {
      const have = cache[teamId];
      const age = Date.now() - (at[teamId] || 0); // under 0: the phone's clock was set back
      if (have && age >= 0 && age < FRESH_MS) return have;
      if (!pending[teamId]) {
        pending[teamId] = (async () => {
          try {
            const data = await root.dbGet(pathFor(teamId));
            // Something was saved from this phone while the read was on its
            // way: that copy is newer than this answer.
            if (cache[teamId] === have) { cache[teamId] = clean(data); at[teamId] = Date.now(); }
            missed[teamId] = (root.dbCopyFrom && root.dbCopyFrom(pathFor(teamId))) || 0; // no signal: the copy on this phone
            return cache[teamId];
          } catch (e) { missed[teamId] = missed[teamId] || at[teamId] || 1; throw e; } finally { delete pending[teamId]; }
        })();
      }
      if (!have) return pending[teamId];
      const kept = () => cache[teamId];
      return Promise.race([pending[teamId].catch(kept), new Promise(r => setTimeout(r, SLOW_MS)).then(kept)]);
    }
    // When the last look didn't get through (no signal, or not back yet), the
    // time this copy is from; 0 when it's current. For anything where an old
    // copy could do harm, like who can pitch.
    ensureLoaded.oldSince = teamId => (!cache[teamId] ? 0 : missed[teamId] || (pending[teamId] && Date.now() - (at[teamId] || 0) > FRESH_MS ? at[teamId] || 1 : 0));
    return ensureLoaded;
  }
  // Each item's own list (a lineup's slots, a plan's blocks) back as [] when
  // the database dropped it for being empty: reading .length off nothing used
  // to break the whole tab for every coach, for good.
  function fillInner(list, key) { list.forEach(x => { x[key] = cleanList(x[key]); }); return list; }
  // Add one thing and save; take it back out if the save failed, so tapping
  // again doesn't add it twice.
  async function addAndSave(list, items, save, atStart) {
    const add = [].concat(items);
    if (atStart) list.unshift(...add); else list.push(...add);
    try { return await save(); }
    catch (e) { add.forEach(x => { const i = list.indexOf(x); if (i !== -1) list.splice(i, 1); }); throw e; }
  }
  // A list from the database: gaps (someone removed an entry by hand) out.
  const cleanList = d => (Array.isArray(d) ? d : isObj(d) ? Object.values(d) : []).filter(isObj);

  const api = { SHARED_LIST, FRESH_MS, merge, applyInto, loader, cleanList, fillInner, addAndSave, eq };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ListSync = api;
})(typeof window !== 'undefined' ? window : null);
