/* ============================================================
   Scores and recaps on the Practice Schedule page (schedule.html).

   Nathan, Dec 12-13 2026: GameChanger does the scoring; this page shows
   each team's GameChanger score widget and GameChanger's written game
   recap stories, with no new steps for coaches.

   Why a board member pastes the recaps in: GameChanger has no feed for
   recaps, a timed job can't sign in, and its terms bar bots and scraping.
   Team staff read recaps for free, so a board account that is staff on
   every team copies each recap from GameChanger and pastes it here.

   GameChanger's reuse rule (help.gc.com, "Game Recap Stories"): any reuse
   carries "Copyright © <year> GameChanger Media, Inc. All rights
   reserved." The page adds that line under every recap; nobody types it.

   Recaps name players, so they sit behind sign-in: database.rules.json
   gcRecaps/$teamId is readable only by that team's people and the board,
   and writable by the board only.

   The score widget is the same one the Coaches app uses
   (teams/{teamId}/gameChangerSnippet, js/gamechanger.js): third-party
   code from gc.com, so it draws inside a sandboxed iframe through the
   .srcdoc property (never an HTML attribute string), with no same-origin
   access to this page.

   Everything here is off for coaches until the board turns it on
   (fieldSched/features/gcRecaps), the same way as the team feed.
   ============================================================ */
(function () {
  const FEATURE = 'gcRecaps';
  const LIMITS = { opp: 60, text: 6000, by: 60 };
  const recapsPath = (teamId, id) => `gcRecaps/${teamId}${id ? '/' + id : ''}`;
  const snippetPath = teamId => (window.teamPath ? window.teamPath(teamId, 'gameChangerSnippet') : `teams/${teamId}/gameChangerSnippet`);
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /* ---------- Pure pieces (tests/gc-recaps.test.js) ---------- */

  // The line GameChanger asks for on any reuse, with the game's year.
  function copyright(rec) {
    const y = rec && /^\d{4}-/.test(rec.date || '') ? rec.date.slice(0, 4) : String(new Date().getFullYear());
    return `Copyright © ${y} GameChanger Media, Inc. All rights reserved.`;
  }

  // A pasted recap may already end with GameChanger's own copyright line,
  // or with "Read more in GameChanger" style leftovers; the page adds the
  // line itself, so a pasted one is taken off to avoid showing it twice.
  function cleanText(text) {
    return String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\n?\s*Copyright\s*©?\s*\d{4}\s*GameChanger Media,?\s*Inc\.?\s*All rights reserved\.?\s*$/i, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const score = v => {
    const s = String(v == null ? '' : v).trim();
    if (!/^\d{1,2}$/.test(s)) return null;
    return Number(s);
  };

  // Form fields -> the record saved at gcRecaps/{teamId}/{id}. Throws a
  // plain-words error the form shows.
  function recapRecord(input, by, now) {
    const date = String(input.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Pick the game’s date.');
    const opp = String(input.opp || '').trim().slice(0, LIMITS.opp);
    if (!opp) throw new Error('Type who they played.');
    const us = score(input.us), them = score(input.them);
    if (us == null || them == null) throw new Error('Type both scores as numbers.');
    const text = cleanText(input.text);
    if (text.length < 40) throw new Error('Paste the whole recap story from GameChanger.');
    if (text.length > LIMITS.text) throw new Error('That recap is longer than expected. Check you copied only the recap.');
    return { date, opp, us, them, text, by: String(by || 'League board').slice(0, LIMITS.by), at: Number(now) || Date.now() };
  }

  // Same checks the Coaches app makes on a pasted widget (js/gamechanger.js).
  function snippetProblem(html) {
    const s = String(html || '').trim();
    if (!s) return 'Paste the widget code from GameChanger first.';
    if (!/<script/i.test(s) && !/<iframe/i.test(s)) return 'That doesn’t look like the GameChanger widget code. It should have a <script> or <iframe> tag in it.';
    if (!/gc\.com|gamechanger/i.test(s)) return 'That code doesn’t mention gc.com. Copy it from web.gc.com, the team’s Tools tab, Create Scoreboard Widget.';
    if (s.length > 20000) return 'That code is longer than expected. Check you copied only the widget code.';
    return null;
  }

  function sorted(recaps) {
    return Object.keys(recaps || {}).map(id => Object.assign({ id }, recaps[id]))
      .filter(r => r && r.date && r.text)
      .sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  }

  // Past games of a team with no recap yet, newest first. games: [{date,
  // opp, key}] from the schedule; a recap matches a game on the same date.
  function waiting(games, recaps, today) {
    const have = new Set(sorted(recaps).map(r => r.date));
    return (games || []).filter(g => g && g.date && g.date < today && !have.has(g.date))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  function result(r) {
    const w = r.us > r.them ? 'W' : r.us < r.them ? 'L' : 'T';
    return { w, line: `${w} ${r.us}–${r.them}` };
  }

  const dayWords = d => { const [y, m, dd] = d.split('-').map(Number); const x = new Date(y, m - 1, dd, 12); return `${DAYS[x.getDay()]}, ${MONTHS[m - 1]} ${dd}`; };

  /* ---------- Data ---------- */
  async function load(teamIds) {
    const ids = (teamIds || []).filter(Boolean);
    const got = await Promise.all(ids.map(id => Promise.all([
      window.dbGet(recapsPath(id)).catch(() => null),
      window.dbGet(snippetPath(id)).catch(() => null),
    ])));
    const out = {};
    ids.forEach((id, i) => { out[id] = { recaps: got[i][0] || {}, widget: got[i][1] && got[i][1].snippet ? got[i][1] : null }; });
    return out;
  }
  async function saveRecap(teamId, rec) {
    const id = 'r' + rec.at.toString(36) + Math.random().toString(36).slice(2, 6);
    await window.dbPut(recapsPath(teamId, id), rec);
    return id;
  }
  const removeRecap = (teamId, id) => window.dbPut(recapsPath(teamId, id), null);
  async function saveWidget(teamId, snippet, by) {
    const bad = snippetProblem(snippet);
    if (bad) throw new Error(bad);
    await window.dbPut(snippetPath(teamId), { snippet: String(snippet).trim(), addedBy: String(by || 'League board').slice(0, 60), addedAt: new Date().toISOString() });
  }
  const removeWidget = teamId => window.dbPut(snippetPath(teamId), null);

  /* ---------- Drawing ---------- */
  const paras = t => cleanText(t).split(/\n{2,}|\n/).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');

  function recapCard(r, isBoard) {
    const res = result(r);
    return `<article class="ssRecap" id="gcr-${esc(r.id)}">
      <header class="ssRecapTop"><span class="ssRecapRes ssRecap${res.w}">${esc(res.line)}</span>
        <span><b>vs ${esc(r.opp)}</b><span class="ssMuted ssSmall">${esc(dayWords(r.date))}</span></span></header>
      <div class="ssRecapText">${paras(r.text)}</div>
      <p class="ssRecapCopy">Game recap from GameChanger. ${esc(copyright(r))}</p>
      ${isBoard ? `<button class="ssLink ssSmall" data-gcdel="${esc(r.id)}">Remove this recap</button>` : ''}
    </article>`;
  }

  // The latest recap for a team's home page, or ''.
  function homeCard(data, today) {
    const r = sorted(data && data.recaps)[0];
    if (!r) return '';
    const res = result(r);
    const [y, m, d] = r.date.split('-').map(Number);
    const days = Math.round((new Date(today + 'T12:00:00') - new Date(y, m - 1, d, 12)) / 864e5);
    if (days > 14) return '';
    const first = cleanText(r.text).split('\n')[0];
    return `<div class="ssSecHead"><h2>Last game</h2><button class="ssLink" data-gomore="scores">All recaps</button></div>
      <button class="ssPost ssRecapHome" data-gomore="scores"><span><b class="ssRecap${res.w}">${esc(res.line)}</b> vs ${esc(r.opp)} · ${esc(dayWords(r.date))}</span>
      <span class="ssMuted ssSmall">${esc(first.length > 140 ? first.slice(0, 137).replace(/\s+\S*$/, '') + '…' : first)}</span></button>`;
  }

  // ctx: {teamId, teamName, teams: [[id, name]], data, isBoard, on, games, today}
  function pageHtml(ctx) {
    const d = ctx.data || { recaps: {}, widget: null };
    const list = sorted(d.recaps);
    const switchHtml = !ctx.isBoard ? '' : `<section class="ssCard"><h2>Scores and recaps</h2>
        <p class="ssMuted">Each team’s GameChanger scores, and the game recap stories a board member pastes in. Coaches don’t do anything new.</p>
        <div class="ssSwitchRow"><span>Show to every team</span><button class="ssSwitch ${ctx.on ? 'ssSwitchOn' : ''}" role="switch" aria-checked="${!!ctx.on}" aria-label="Show scores and recaps to every team" data-gcswitch></button></div>
        <p class="ssMuted ssSmall">${ctx.on ? 'On. Every team sees its scores and recaps here.' : 'Off. Only the board sees this page. Nothing is deleted.'}</p>
        ${ctx.teams.length > 1 ? `<label class="ssLabel" for="gcTeam">Team</label>
        <select class="ssInput" id="gcTeam" data-gcteam>${ctx.teams.map(([id, n]) => `<option value="${esc(id)}" ${id === ctx.teamId ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}
      </section>`;
    if (!ctx.teamId) return `${switchHtml}<section class="ssCard"><p class="ssMuted">No teams on this field yet.</p></section>`;

    const widget = d.widget
      ? `<div class="ssGcFrame" data-gcframe="${esc(ctx.teamId)}"></div>`
      : `<p class="ssMuted">${ctx.isBoard ? 'No score widget for this team yet. Paste it below.' : 'Scores show here once the league adds your team’s GameChanger widget.'}</p>`;
    const widgetForm = !ctx.isBoard ? '' : `<details class="ssGcForm"${d.widget ? '' : ' open'}><summary>${d.widget ? 'Replace the score widget' : 'Add the score widget'}</summary>
        <p class="ssMuted ssSmall">On web.gc.com, open the team, then Tools, then Create Scoreboard Widget, and copy the code.</p>
        <textarea class="ssInput" rows="4" id="gcWidgetIn" placeholder="Paste the widget code here"></textarea>
        <div class="ssBtnRow"><button class="ssBtn" data-gcwidget>Save widget</button>${d.widget ? '<button class="ssBtn ssBtnGhost" data-gcwidgetoff>Remove</button>' : ''}</div>
        <p class="ssErr" id="gcWidgetErr" role="alert"></p></details>`;

    const todo = ctx.isBoard ? waiting(ctx.games, d.recaps, ctx.today).slice(0, 6) : [];
    const todoHtml = !todo.length ? '' : `<section class="ssCard ssCardHot"><h2>Games waiting for a recap</h2>
        ${todo.map(g => `<button class="ssRow ssRowBtn" data-gcfill="${esc(g.date)}" data-gcopp="${esc(g.opp || '')}"><span class="ssWhen">${esc(dayWords(g.date))}</span><span class="ssWhat">vs ${esc(g.opp || 'TBD')}</span><span class="ssChev" aria-hidden="true">›</span></button>`).join('')}
        <p class="ssMuted ssSmall">Recaps show up in GameChanger once a game is final. Tap a game to fill in its date and opponent below.</p></section>`;

    const form = !ctx.isBoard ? '' : `<section class="ssCard" id="gcForm"><h2>Add a game recap</h2>
        <p class="ssMuted ssSmall">In GameChanger, open the finished game, then Recap Story, and copy the whole story. The page adds GameChanger’s copyright line.</p>
        <div class="ssGcGrid">
          <label class="ssLabel">Date<input class="ssInput" type="date" id="gcDate" value="${esc(ctx.today)}"></label>
          <label class="ssLabel">Played<input class="ssInput" id="gcOpp" maxlength="${LIMITS.opp}" placeholder="Opponent"></label>
          <label class="ssLabel">${esc(ctx.teamShort || 'Our score')}<input class="ssInput" id="gcUs" inputmode="numeric" maxlength="2" placeholder="0"></label>
          <label class="ssLabel">Their score<input class="ssInput" id="gcThem" inputmode="numeric" maxlength="2" placeholder="0"></label>
        </div>
        <label class="ssLabel" for="gcText">Recap story</label>
        <textarea class="ssInput" rows="8" id="gcText" placeholder="Paste the recap story from GameChanger"></textarea>
        <button class="ssBtn ssWide" data-gcsave>Save recap</button>
        <p class="ssErr" id="gcErr" role="alert"></p></section>`;

    return `${switchHtml}
      <section class="ssCard"><h2>${esc(ctx.teamName)} scores</h2>${widget}${widgetForm}</section>
      ${todoHtml}${form}
      <div class="ssSecHead"><h2>Game recaps</h2></div>
      ${list.length ? list.map(r => recapCard(r, ctx.isBoard)).join('') : `<div class="ssEmpty">${ctx.isBoard ? 'No recaps for this team yet.' : 'Game recaps show here after games.'}</div>`}`;
  }

  // Draws each widget inside its sandboxed iframe (see the header).
  function mount(root, dataById) {
    root.querySelectorAll('[data-gcframe]').forEach(slot => {
      const d = dataById[slot.dataset.gcframe];
      if (!d || !d.widget || !d.widget.snippet) return;
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
      frame.setAttribute('title', 'GameChanger scores');
      frame.referrerPolicy = 'no-referrer';
      frame.className = 'ssGcIframe';
      frame.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;font-family:-apple-system,BlinkMacSystemFont,sans-serif;}</style></head><body>' + d.widget.snippet + '</body></html>';
      slot.replaceChildren(frame);
    });
  }

  window.GcRecaps = {
    FEATURE, load, saveRecap, removeRecap, saveWidget, removeWidget,
    recapRecord, snippetProblem, pageHtml, homeCard, mount, sorted, waiting,
    _test: { copyright, cleanText, recapRecord, snippetProblem, sorted, waiting, result, recapsPath },
  };
})();
