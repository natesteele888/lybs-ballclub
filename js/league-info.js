/* ============================================================
   League Info -- field addresses/map links, important dates,
   league officials, and age-cutoff tables, mirrored from
   macleague.org's About section (data/league-info.json). Static
   reference content: the league publishes it, we don't edit it
   here, so unlike rules.js this never mirrors into shared/ -- a
   plain fetch is enough, same as club-logos.js's static town list.

   Only the league-wide administrator email is included from the
   officials list -- no per-town personal phone numbers or emails,
   even though some town pages on macleague.org show them for their
   own reps. Not ours to republish.
   ============================================================ */
(function () {
  let cache = null; // league-info.json contents
  let siteDates = null; // data/lybs-dates.json: the dates on lunenburgybs.com
  // Important Dates shows Lunenburg's own dates from lunenburgybs.com
  // (Nathan, Dec 5: the MAC League's generic dates aren't the ones the
  // league uses). The MAC season cards are only switched off, not
  // deleted: set this to true to show them again under the site's dates.
  const SHOW_MAC_DATES = false;

  // ---- Age eligibility chart: an overlapping-bars timeline (one bar per
  // division, positioned by its real birth-date cutoff range) instead of
  // the flat table's row-by-row list -- makes the actual overlap between
  // adjacent divisions (a family's own read of "which bracket is my kid
  // in") visible at a glance, the way the flat dates can't. ----
  function parseAgeDate(s) {
    const m = (s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    return m ? new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2])) : null;
  }
  function fmtAgeDate(d) {
    return `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(-2)}`;
  }
  function classifyDivision(name) {
    // CSS custom properties, not literal hex -- these feed an SVG `fill`
    // via inline style below, which (unlike a bare fill="#hex" attribute)
    // resolves var() and re-renders live on a theme toggle, the same as
    // every other light-mode-aware color in this app. The raw hex this
    // used to be (#E6B935 gold, #E8599E pink) was never touched by this
    // session's earlier light-mode sweeps since those only searched CSS
    // `color:`/style strings, not SVG presentation attributes -- #E6B935
    // was ~1.85:1 against a white chart background, effectively invisible.
    if (/^t-ball/i.test(name)) return { sport: 'tball', label: name, color: 'var(--accent-purple)' };
    if (/^baseball\s+/i.test(name)) return { sport: 'baseball', label: name.replace(/^baseball\s+/i, ''), color: 'var(--lybs-blue-bright)' };
    if (/^softball\s+/i.test(name)) return { sport: 'softball', label: name.replace(/^softball\s+/i, ''), color: 'var(--accent-pink)' };
    return { sport: 'other', label: name, color: 'var(--text2)' };
  }
  // Greedy interval packing -- assigns each item (sorted by start) to the
  // first sub-row whose last-placed item has already ended, opening a new
  // sub-row only when every existing one is still occupied. Keeps bars that
  // truly overlap (T-Ball starts before Rookies' range ends) from drawing
  // on top of each other, without forcing every division onto its own row
  // when most ranges are actually adjacent, not overlapping.
  function packRows(items) {
    const rowEnds = [];
    const placed = items.map(item => {
      let row = rowEnds.findIndex(end => end <= item.start.getTime());
      if (row === -1) { row = rowEnds.length; rowEnds.push(item.end.getTime()); }
      else rowEnds[row] = item.end.getTime();
      return Object.assign({}, item, { row });
    });
    return { placed, rowCount: rowEnds.length };
  }
  function ageChartSvg(entries) {
    const parsed = entries
      .map(e => Object.assign({ range: e.range, division: e.division }, classifyDivision(e.division), (() => {
        const [startStr, endStr] = (e.range || '').split(' to ');
        return { start: parseAgeDate(startStr), end: parseAgeDate(endStr) };
      })()))
      .filter(e => e.start && e.end);
    if (!parsed.length) return '';

    const tracks = [
      { title: 'Baseball & T-Ball', items: parsed.filter(e => e.sport === 'baseball' || e.sport === 'tball') },
      { title: 'Softball', items: parsed.filter(e => e.sport === 'softball') },
      { title: 'Other', items: parsed.filter(e => e.sport === 'other') },
    ].filter(t => t.items.length);
    tracks.forEach(t => t.items.sort((a, b) => a.start - b.start));

    const allDates = parsed.reduce((acc, e) => acc.concat([e.start, e.end]), []);
    const minYear = Math.min.apply(null, allDates.map(d => d.getFullYear()));
    const maxYear = Math.max.apply(null, allDates.map(d => d.getFullYear())) + 1;
    const axisStart = new Date(minYear, 0, 1).getTime();
    const axisEnd = new Date(maxYear, 0, 1).getTime();

    const PX_PER_YEAR = 72, MARGIN_L = 14, MARGIN_R = 14;
    const chartWidth = (maxYear - minYear) * PX_PER_YEAR;
    const svgWidth = chartWidth + MARGIN_L + MARGIN_R;
    const xOf = date => MARGIN_L + ((date.getTime() - axisStart) / (axisEnd - axisStart)) * chartWidth;

    const BAR_H = 42, ROW_GAP = 8, TRACK_GAP = 24, TRACK_LABEL_H = 20, TOP_PAD = 10, AXIS_H = 26;
    let y = TOP_PAD;
    const barsSvg = [];
    tracks.forEach(track => {
      const { placed, rowCount } = packRows(track.items);
      barsSvg.push(`<text x="${MARGIN_L}" y="${y + 12}" class="ageChartTrackLabel">${escapeHtml(track.title)}</text>`);
      y += TRACK_LABEL_H;
      placed.forEach(item => {
        const x1 = xOf(item.start), x2 = xOf(item.end);
        const w = Math.max(2, x2 - x1);
        const barY = y + item.row * (BAR_H + ROW_GAP);
        barsSvg.push(`
          <g>
            <rect x="${x1}" y="${barY}" width="${w}" height="${BAR_H}" rx="10" style="fill:${item.color};stroke:${item.color};" fill-opacity="0.22" stroke-width="1.5"></rect>
            <text x="${x1 + 10}" y="${barY + 18}" class="ageChartBarLabel" style="fill:${item.color};">${escapeHtml(item.label)}</text>
            <text x="${x1 + 10}" y="${barY + 33}" class="ageChartBarRange">${escapeHtml(fmtAgeDate(item.start))}&ndash;${escapeHtml(fmtAgeDate(item.end))}</text>
          </g>`);
      });
      y += rowCount * BAR_H + (rowCount - 1) * ROW_GAP + TRACK_GAP;
    });

    const axisY = y - TRACK_GAP + 10;
    const ticks = [];
    for (let yr = minYear; yr <= maxYear; yr++) {
      const x = xOf(new Date(yr, 0, 1));
      ticks.push(`<line x1="${x}" y1="${TOP_PAD}" x2="${x}" y2="${axisY}" class="ageChartGrid"></line>`);
      ticks.push(`<text x="${x}" y="${axisY + 17}" class="ageChartTick">${yr}</text>`);
    }
    const svgHeight = axisY + AXIS_H;

    return `
      <div class="ageChartLegend">
        <span class="ageChartLegendItem"><span class="ageChartSwatch" style="background:var(--lybs-blue-bright);"></span>Baseball</span>
        <span class="ageChartLegendItem"><span class="ageChartSwatch" style="background:var(--accent-purple);"></span>T-Ball</span>
        <span class="ageChartLegendItem"><span class="ageChartSwatch" style="background:var(--accent-pink);"></span>Softball</span>
      </div>
      <div class="ageChartWrap">
        <svg class="ageChartSvg" viewBox="0 0 ${svgWidth} ${svgHeight}" width="${svgWidth}" height="${svgHeight}">
          ${ticks.join('')}
          <line x1="${MARGIN_L}" y1="${axisY}" x2="${svgWidth - MARGIN_R}" y2="${axisY}" class="ageChartAxisLine"></line>
          ${barsSvg.join('')}
        </svg>
      </div>
      <div class="helpText" style="margin-top:8px;">Birth date, left (older) to right (younger) &mdash; drag to scroll.</div>`;
  }

  // Directions from where the user is now. Coordinates (from a one-time
  // geocode of each address -- see scripts/geocode-facilities.mjs) land on
  // the field itself; the address is the fallback when a row has none.
  function fieldDirectionsUrl(f) {
    const hasCoords = f.lat != null && f.lng != null;
    return window.directionsLink(hasCoords ? `${f.lat},${f.lng}` : f.address);
  }

  window.LeagueInfo = {
    async ensureLoaded() {
      if (cache) return cache;
      // Lunenburg's own dates (the LYBS Dashboard's League calendar, via
      // js/league-events.js) open Important Dates; fetched alongside, and a
      // failure there just leaves them out.
      const [info, dates] = await Promise.all([
        fetch('data/league-info.json?v=' + window.BUILD_V).then(r => r.json()).catch(() => null),
        fetch('data/lybs-dates.json?v=' + window.BUILD_V).then(r => r.json()).catch(() => null),
        window.LeagueEvents ? window.LeagueEvents.ensureLoaded().catch(() => null) : null,
      ]);
      cache = info;
      siteDates = dates;
      return cache;
    },

    // Standings has no season field of its own (the scraper mirrors
    // macleague.org's live table, which doesn't name a season) -- this
    // lets any tab that wants a label like "2026 Fall Season" borrow the
    // one already maintained here instead of duplicating it. Sync, so a
    // caller that already awaited ensureLoaded() elsewhere (every tab
    // does, on tab-open) can use it inline during render.
    currentSeasonLabel() {
      const season = cache && Array.isArray(cache.seasons) ? cache.seasons.find(s => s.status === 'current') : null;
      return season ? season.label : '';
    },

    render(containerEl, opts) {
      opts = opts || {};
      if (!cache) {
        containerEl.innerHTML = '<div class="emptyState">League info isn\'t available right now.</div>';
        return;
      }
      let expanded = 'fields';

      function fieldRow(f) {
        const badge = window.ClubLogos.badgeHtml(f.town, 44);
        const canRoute = (f.lat != null && f.lng != null) || !!f.address;
        return `
          <div class="listRow" style="cursor:default;">
            ${badge || '<div class="fieldBadgeFallback">' + escapeHtml((f.town || '?').trim().charAt(0).toUpperCase()) + '</div>'}
            <div class="listRowMain">
              <div class="listRowTitle">${escapeHtml(f.name)}</div>
              <div class="listRowSub">${escapeHtml(f.town)} &middot; ${escapeHtml(f.address)}</div>
              ${fieldHas(f)}
            </div>
            <div class="fieldRowLinks">
              ${f.address ? `<button type="button" class="btn btnGhost btnTiny mapTriggerBtn" data-map-label="${escapeHtml(f.name)}" data-map-address="${escapeHtml(f.address)}">Map</button>` : ''}
              ${canRoute ? `<a class="btn btnGhost btnTiny" href="${fieldDirectionsUrl(f)}" target="_blank" rel="noopener">Directions</a>` : ''}
              ${opts.isBoard && window.FieldPhotos ? `<button type="button" class="btn btnGhost btnTiny" data-fac-photo="${escapeHtml(f.name)}">Photo</button>` : ''}
            </div>
          </div>`;
      }

      // What a home field has (restrooms, snack shack, its diamonds), from
      // its macleague.org Facilities page. The Directions pop-up
      // (js/field-directions.js) shows the same.
      function fieldHas(f) {
        if (!window.FieldDirections || (!(f.amenities || []).length && !(f.diamonds || []).length)) return '';
        return `<div class="facHas">${window.FieldDirections.pillsHtml(window.FieldDirections.haveFor(f, null), f.diamonds)}</div>`;
      }

      function renderFields() {
        const home = cache.facilities.filter(f => f.home);
        const others = cache.facilities.filter(f => !f.home);
        return `
          <div class="sectionLabel">Lunenburg home fields</div>
          <div class="listBody">${home.map(fieldRow).join('')}</div>
          <div class="helpText" style="margin-top:14px;">${cache.facilityRules.map(r => `&bull; ${escapeHtml(r)}`).join('<br>')}</div>
          <div class="sectionLabel" style="margin-top:18px;">Other league fields</div>
          <div class="listBody">${others.map(fieldRow).join('')}</div>`;
      }

      // One big card per season instead of a flat bulleted block -- each
      // card's own accent (top bar + every row's left border) picks up the
      // status color, so "this is the one happening now" reads at a glance
      // before anyone reads the Current/Draft badge text itself.
      // The dates on lunenburgybs.com, soonest first. A dated item drops
      // off once it (or its last day, for a run like the winter clinics)
      // has passed; an item the site gives only roughly ("Around April
      // 1") keeps its words and sorts by its rough date. The site's
      // "coming soon, no date yet" events get a card of their own.
      function renderSiteDates() {
        if (!siteDates || !Array.isArray(siteDates.items)) return '';
        const t = new Date();
        const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
        const fmt = (iso, o) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', o);
        const items = siteDates.items
          .filter(ev => (ev.end || ev.date || ev.sortDate || today) >= today)
          .sort((a, b) => (a.date || a.sortDate || '').localeCompare(b.date || b.sortDate || ''));
        const rows = items.map(ev => {
          const when = ev.date ? fmt(ev.date, { weekday: 'short', month: 'short', day: 'numeric' }) + (ev.end ? ' to ' + fmt(ev.end, { month: 'short', day: 'numeric' }) : '') : ev.when;
          const sub = [when, ev.time, ev.where].filter(Boolean).join(' · ');
          return `
            <div class="dateEventRow">
              ${ev.date ? `
                <div class="dateChip">
                  <div class="dateChipMonth">${escapeHtml(fmt(ev.date, { month: 'short' }))}</div>
                  <div class="dateChipDay">${Number(ev.date.slice(8))}</div>
                </div>` : ''}
              <div class="dateEventBody">
                <div class="dateEventTitle">${escapeHtml(ev.title || '')}</div>
                ${sub ? `<div class="dateEventSub">${escapeHtml(sub)}</div>` : ''}
                ${ev.note ? `<div class="dateEventSub">${escapeHtml(ev.note)}</div>` : ''}
              </div>
            </div>`;
        }).join('');
        const soon = Array.isArray(siteDates.comingSoon) ? siteDates.comingSoon : [];
        return (rows ? `
          <div class="dateSeasonCard dateSeasonCardCurrent">
            <div class="dateSeasonHeader"><div class="dateSeasonTitle">Lunenburg (LYBS) dates</div></div>
            <div class="dateEventGrid">${rows}</div>
          </div>` : '') + (soon.length ? `
          <div class="dateSeasonCard">
            <div class="dateSeasonHeader"><div class="dateSeasonTitle">Coming soon, no date yet</div></div>
            <div class="dateEventGrid">${soon.map(s => `<div class="dateEventRow"><div class="dateEventBody"><div class="dateEventValue">${escapeHtml(s)}</div></div></div>`).join('')}</div>
          </div>` : '');
      }

      function renderDates() {
        const statusBadge = (status) => {
          if (status === 'current') return '<span class="badge badgeW">Current</span>';
          if (status === 'draft') return '<span class="badge" style="background:rgba(180,187,191,0.15);color:var(--lybs-silver);border:1px solid rgba(180,187,191,0.3);">Draft</span>';
          return '';
        };
        // Every item is "Label: value", except a handful whose value itself
        // needs an embedded colon ("Season start -- Rookies, Minors &
        // Majors: Monday, April 26th") -- those use " -- " as the label
        // split instead, checked first so the first *real* colon inside
        // the value doesn't get mistaken for the split point.
        function parseEventItem(item) {
          const dashIdx = item.indexOf(' -- ');
          if (dashIdx !== -1) return { label: item.slice(0, dashIdx), value: item.slice(dashIdx + 4) };
          const colonIdx = item.indexOf(': ');
          if (colonIdx !== -1) return { label: item.slice(0, colonIdx), value: item.slice(colonIdx + 2) };
          return { label: null, value: item };
        }
        // Pulls the first "[Weekday,] Month Day[st/nd/rd/th]" out of a
        // value, wherever it falls -- not just at the start, since several
        // values lead with a qualifier first ("Minors & Majors: Sunday,
        // June 6th ..."). Returns an abbreviated {month, day} for the date
        // chip plus whatever text surrounded it (joined back into one
        // "context" line, read under the title) -- falls back to null when
        // no such date is found (a day-of-week schedule like "Rookies:
        // Sundays 9am; ..." has no single date to call out) -- deliberately
        // no fuzzier a match than this, since a wrong guess here would call
        // out the wrong text, worse than not calling anything out.
        const MONTH_ABBR = {
          January: 'Jan', February: 'Feb', March: 'Mar', April: 'Apr', May: 'May', June: 'Jun',
          July: 'Jul', August: 'Aug', September: 'Sep', October: 'Oct', November: 'Nov', December: 'Dec',
        };
        const DATE_RE = /(?:(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),\s+)?(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:st|nd|rd|th)?/;
        function splitDate(value) {
          const m = value.match(DATE_RE);
          if (!m) return null;
          // A value naming more than one distinct date (e.g. "Blackouts:
          // Mother's Day (May 9th); Hit-a-Thons (May 15-16); Memorial Day
          // weekend (May 29-31)...") has no single date to call out --
          // pulling just the first into a chip would misrepresent it as a
          // one-day event and dump the other two dates into a run-on
          // subtitle. Bail to the same plain-value rendering used when no
          // date is found at all, same as the one-date case already does.
          if ((value.match(new RegExp(DATE_RE.source, 'g')) || []).length > 1) return null;
          let start = m.index, end = m.index + m[0].length;
          // Pull a tightly-wrapping paren pair out along with the date too --
          // "Mother's Day (May 9th); ..." would otherwise orphan the "("
          // in the lead text and the ")" in the trailing text.
          if (value[start - 1] === '(' && value[end] === ')') { start -= 1; end += 1; }
          const before = value.slice(0, start).trim().replace(/[:,;-]\s*$/, '');
          const after = value.slice(end).trim();
          // A trailing ", 8:00-9:00pm via Zoom"/"; Hit-a-Thons ..." is the
          // rest of the same sentence the date got pulled out of, not a
          // fragment of its own -- when there's a "before" half to attach
          // it to, keep its leading punctuation and butt them together
          // ("Mother's Day" + "; Hit-a-Thons...") rather than stripping it
          // to a bare space, which would read as a stray comma/semicolon
          // floating mid-line. With no "before" half, that leading
          // punctuation has nothing left to introduce, so it's dropped.
          let context;
          if (!before) context = after.replace(/^[,;:]\s*/, '');
          else if (/^[,;:]/.test(after)) context = before + after;
          else context = [before, after].filter(Boolean).join(' ');
          return { month: MONTH_ABBR[m[1]], day: m[2], context };
        }
        // Lunenburg's own upcoming dates first, as their own card: the
        // league's calendar from the LYBS Dashboard, the same list every
        // team's Home shows. The MAC League's cards follow.
        const siteCards = renderSiteDates();
        if (!SHOW_MAC_DATES) return siteCards || '<div class="detailCard"><div class="helpText">The league\'s dates couldn\'t load. They\'re on lunenburgybs.com.</div></div>';
        const lybs = window.LeagueEvents ? window.LeagueEvents.getUpcoming() : [];
        const lybsCard = !lybs.length ? '' : `
          <div class="dateSeasonCard dateSeasonCardCurrent">
            <div class="dateSeasonHeader">
              <div class="dateSeasonTitle">Lunenburg (LYBS) dates</div>
            </div>
            <div class="dateEventGrid">
              ${lybs.map(ev => {
                const d = ev.date ? new Date(ev.date + 'T12:00:00') : null;
                const sub = [d ? d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : ev.when,
                  ev.time, ev.location].filter(Boolean).join(' · ');
                return `
                  <div class="dateEventRow">
                    ${d ? `
                      <div class="dateChip">
                        <div class="dateChipMonth">${escapeHtml(d.toLocaleDateString('en-US', { month: 'short' }))}</div>
                        <div class="dateChipDay">${d.getDate()}</div>
                      </div>` : ''}
                    <div class="dateEventBody">
                      <div class="dateEventTitle">${escapeHtml(ev.title || '')}</div>
                      ${sub ? `<div class="dateEventSub">${escapeHtml(sub)}</div>` : ''}
                      ${ev.description ? `<div class="dateEventSub">${escapeHtml(ev.description)}</div>` : ''}
                    </div>
                  </div>`;
              }).join('')}
            </div>
          </div>`;
        return siteCards + lybsCard + cache.seasons.map(s => `
          <div class="dateSeasonCard ${s.status === 'current' ? 'dateSeasonCardCurrent' : ''}">
            <div class="dateSeasonHeader">
              <div class="dateSeasonTitle">${escapeHtml(s.label)}</div>
              ${statusBadge(s.status)}
            </div>
            <div class="dateEventGrid">
              ${s.items.map(item => {
                const { label, value } = parseEventItem(item);
                const split = splitDate(value);
                // No label in the source text at all (a handful of items
                // are plain day-of-week schedules, not a dated event) --
                // the raw value is the only thing worth showing, so it
                // becomes the body text itself instead of leaving the title
                // slot empty.
                const secondary = split ? split.context : value;
                return `
                  <div class="dateEventRow">
                    ${split ? `
                      <div class="dateChip">
                        <div class="dateChipMonth">${escapeHtml(split.month)}</div>
                        <div class="dateChipDay">${escapeHtml(split.day)}</div>
                      </div>` : ''}
                    <div class="dateEventBody">
                      ${label ? `<div class="dateEventTitle">${escapeHtml(label)}</div>` : ''}
                      ${secondary ? `<div class="${label ? 'dateEventSub' : 'dateEventValue'}">${escapeHtml(secondary)}</div>` : ''}
                    </div>
                  </div>`;
              }).join('')}
            </div>
          </div>`).join('');
      }

      // Grouped by town (one header + badge per town) instead of one flat
      // list repeating the same badge/town name on every row -- a league
      // with ~10 member towns reads a lot faster as "who represents each
      // town" than as 20-odd rows with no visual separation between them.
      function renderOfficials() {
        const officials = cache.governance.officials;
        const byTown = {};
        const townOrder = [];
        officials.forEach(o => {
          if (!byTown[o.town]) { byTown[o.town] = []; townOrder.push(o.town); }
          byTown[o.town].push(o);
        });
        const groups = townOrder.map(town => {
          const badge = window.ClubLogos.badgeHtml(town, 24);
          const rows = byTown[town].map(o => `
            <div class="listRow" style="cursor:default;">
              <div class="listRowMain"><div class="listRowTitle">${escapeHtml(o.name)}</div></div>
              <span class="badge" style="background:rgba(76,106,235,0.15);color:var(--accent-blue);border:1px solid rgba(76,106,235,0.3);">${escapeHtml(o.role)}</span>
            </div>`).join('');
          return `
            <div style="margin-bottom:16px;">
              <div class="sectionLabel" style="display:flex;align-items:center;gap:8px;">
                ${badge || `<div class="fieldBadgeFallback" style="width:24px;height:24px;font-size:11px;">${escapeHtml((town || '?').trim().charAt(0).toUpperCase())}</div>`}
                ${escapeHtml(town)}
              </div>
              <div class="listBody" style="margin-top:6px;">${rows}</div>
            </div>`;
        }).join('');
        return `
          <div class="helpText">League-wide questions: <a href="mailto:${escapeHtml(cache.governance.administratorEmail)}">${escapeHtml(cache.governance.administratorEmail)}</a>. ${escapeHtml(cache.governance.note)}</div>
          <div style="margin-top:10px;">${groups}</div>`;
      }

      // Links to macleague.org pages that aren't worth mirroring here --
      // either because rules.js already carries the full text (every other
      // item in the site's own Resources menu: Operating Guidelines,
      // Rookies/General/Minors/Majors/Junior & Senior/Playoff Rules, All
      // Stars Information), or because the content is inherently a
      // macleague.org/Crossbar function (accepting a team invite) that this
      // app has nothing to add to. Link out rather than duplicate.
      function renderResources() {
        const links = [
          { label: 'Coaches Meetings', desc: 'Dates and info for league coaches meetings.', url: 'https://www.macleague.org/coaching-resources/coaches-meetings/10779' },
          { label: 'HowTo -- Accept Invite', desc: "Crossbar's own guide to accepting a team invite as a coach or player.", url: 'https://www.macleague.org/coaching-resources/howto-accept-invite/167551' },
        ];
        return `
          <div class="helpText">Rules content (Majors, Minors, Rookies, Juniors &amp; Seniors, General, Playoff, All-Stars, Operating Guidelines) lives in full under the Rules tab. These two don't have an in-app equivalent, so they link straight to macleague.org.</div>
          <div class="listBody" style="margin-top:10px;">
            ${links.map(l => `
              <a class="listRow" href="${l.url}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit;">
                <div class="listRowMain">
                  <div class="listRowTitle">${escapeHtml(l.label)}</div>
                  <div class="listRowSub">${escapeHtml(l.desc)}</div>
                </div>
                <span style="color:var(--text2);">&rarr;</span>
              </a>`).join('')}
          </div>`;
      }

      // Birth date -> which division(s) it falls in, straight against
      // the same ranges the chart/table above draw from (no separate age-
      // math -- a birth date either lands inside a division's own [start,
      // end] or it doesn't). Usually one match; can be two when divisions
      // genuinely overlap (T-Ball/Rookies -- see ageChartSvg's packRows
      // comment), so this shows every match rather than assuming one.
      // From November on people are signing up for next spring, so use next
      // year's cutoffs as soon as they're in the file.
      const ageYear = (() => {
        const have = Object.keys(cache.leagueAges || {}).filter(k => /^\d{4}$/.test(k)).sort(), now = new Date();
        const want = String(now.getFullYear() + (now.getMonth() >= 10 ? 1 : 0));
        return have.includes(want) ? want : have.filter(y => y <= want).pop() || have[0];
      })();
      function eligibleDivisions(dob) {
        return cache.leagueAges[ageYear]
          .map(a => {
            const [startStr, endStr] = (a.range || '').split(' to ');
            const start = parseAgeDate(startStr), end = parseAgeDate(endStr);
            return Object.assign({}, a, { start, end });
          })
          .filter(a => a.start && a.end && dob >= a.start && dob <= a.end);
      }
      function wireAgeEligibility(root) {
        const input = root.querySelector('#ageEligInput');
        const resultEl = root.querySelector('#ageEligResult');
        if (!input) return;
        input.addEventListener('change', () => {
          if (!input.value) { resultEl.innerHTML = ''; return; }
          const [y, m, d] = input.value.split('-').map(Number);
          const matches = eligibleDivisions(new Date(y, m - 1, d));
          resultEl.innerHTML = matches.length
            ? `
              <div class="listBody">
                ${matches.map(m2 => `
                  <div class="listRow" style="cursor:default;">
                    <div class="listRowMain"><div class="listRowTitle">${escapeHtml(m2.division)}</div></div>
                    <div class="listRowSub">${escapeHtml(m2.range)}</div>
                  </div>`).join('')}
              </div>
              <a class="btn btnSmall" style="width:100%;margin-top:10px;" href="https://lunenburgybs.com" target="_blank" rel="noopener">Register on lunenburgybs.com</a>`
            : `<div class="emptyState">No ${ageYear} division matches that birth date.</div>`;
        });
      }

      function renderAges() {
        const yr = cache.leagueAges[ageYear];
        return `
          <div class="helpText">${escapeHtml(cache.leagueAges.note)}</div>
          <div class="detailCard" style="margin-top:12px;">
            <div class="sectionLabel" style="margin:0 0 8px;">Am I eligible?</div>
            <label class="drillFieldLabel">Birth date
              <input type="date" id="ageEligInput" class="drillFreeInput" style="margin-top:4px;">
            </label>
            <div id="ageEligResult" style="margin-top:10px;"></div>
          </div>
          ${ageChartSvg(yr)}
          <div class="listBody" style="margin-top:16px;">
            ${yr.map(a => `
              <div class="listRow" style="cursor:default;">
                <div class="listRowMain"><div class="listRowTitle">${escapeHtml(a.division)}</div></div>
                <div class="listRowSub">${escapeHtml(a.range)}</div>
              </div>`).join('')}
          </div>`;
      }

      const sections = [
        { id: 'fields', title: 'Fields & Facilities', run: renderFields },
        { id: 'dates', title: 'Important Dates', run: renderDates },
        { id: 'officials', title: 'League Officials', run: renderOfficials },
        { id: 'ages', title: `League Ages (${ageYear})`, run: renderAges },
        { id: 'resources', title: 'Resources', run: renderResources },
      ];

      function renderAll() {
        const current = sections.find(s => s.id === expanded) || sections[0];
        // Dates supplies its own per-season cards (see renderDates) -- the
        // shared .detailCard wrapper every other section uses would just
        // nest a card around cards.
        const body = current.id === 'dates' ? current.run() : `<div class="detailCard">${current.run()}</div>`;
        containerEl.innerHTML = `
          <div class="helpText">${current.id === 'dates' && !SHOW_MAC_DATES ? 'Lunenburg\'s own dates, from lunenburgybs.com.' : 'Mirrored from macleague.org -- field addresses, league dates, officials, and age cutoffs in one place.'}</div>
          <div class="leagueSectionTabs">
            ${sections.map(s => `<button class="tabBtn ${s.id === current.id ? 'active' : ''}" data-id="${s.id}">${escapeHtml(s.title)}</button>`).join('')}
          </div>
          ${body}
          <div class="helpText" style="margin-top:12px;">${escapeHtml(current.id === 'dates' && !SHOW_MAC_DATES && siteDates ? siteDates.source : cache.source)}</div>`;
        scrollActiveTabIntoView(containerEl);
        containerEl.querySelectorAll('.leagueSectionTabs [data-id]').forEach(el => {
          el.addEventListener('click', () => {
            expanded = el.dataset.id;
            renderAll();
          });
        });
        containerEl.querySelectorAll('.mapTriggerBtn').forEach(el => {
          el.addEventListener('click', () => window.openMapModal(el.dataset.mapLabel, el.dataset.mapAddress));
        });
        // Board: a league field's photo for the game and practice cards.
        containerEl.querySelectorAll('[data-fac-photo]').forEach(el => {
          el.addEventListener('click', () => { const f = cache.facilities.find(x => x.name === el.dataset.facPhoto); if (f) window.FieldPhotos.openFacility(f); });
        });
        if (current.id === 'ages') wireAgeEligibility(containerEl);
      }
      renderAll();
    },
  };
})();
