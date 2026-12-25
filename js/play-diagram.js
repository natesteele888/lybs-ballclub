/* ============================================================
   Play Diagrams -- situational positioning a coach draws up once
   and the team can reference later ("bunt coverage, runner on
   first", "relay from the gap"), not a per-game plan like Lineups
   or a season-long assignment like Depth Chart. Tap the field to
   drop a labeled marker anywhere -- no fixed 9 positions, since a
   cutoff man or a covering infielder's situational spot often isn't
   one of those anyway.

   Draws over the exact same field art Depth Chart uses
   (window.DepthChart.fieldSvg(), exported for this reason) so a
   marker's x/y percentage means the same spot on the same diamond
   in both tools, rather than re-tracing or approximating it again.

   Stored at teams/{teamId}/playDiagrams = [{id, title, note,
   markers: [{id, x, y, label}]}]. Coach-only, same write rule as
   Lineups/Depth Chart/Practice Plan -- this is coaching strategy
   content, same category, same gate.
   ============================================================ */
(function () {
  const cache = {}; // teamId -> diagrams[]
  const pending = {}; // teamId -> in-flight ensureDiagrams() promise

  // Caches the in-flight fetch itself, not just its resolved value --
  // without `pending`, two near-simultaneous callers (e.g. opening the
  // Play Diagrams sub-tab right as Practice Catalog's "Add diagram to my
  // Play Diagrams" button fires) would each see cache[teamId] still
  // unset and start their own dbGet, and whichever resolved second would
  // clobber cache[teamId] with its own (now stale) array, silently
  // dropping whatever the other call had just added and already saved.
  async function ensureDiagrams(teamId) {
    if (cache[teamId]) return cache[teamId];
    if (pending[teamId]) return pending[teamId];
    pending[teamId] = (async () => {
      try {
        const data = await window.dbGet(window.teamPath(teamId, 'playDiagrams'));
        cache[teamId] = window.ListSync.fillInner(window.ListSync.cleanList(data), 'markers');
        return cache[teamId];
      } finally {
        delete pending[teamId]; // on success this is now redundant with cache[teamId] short-circuiting future calls, but on failure it's what lets the next call retry instead of replaying this same rejection forever
      }
    })();
    return pending[teamId];
  }
  // Takes the current array explicitly, rather than reading it back out of
  // cache, because the list gets reassigned (not just mutated) on delete --
  // see the #pdDelete handler below. Updates the cache to match.
  async function saveDiagrams(teamId, diagrams) {
    await window.dbPut(window.teamPath(teamId, 'playDiagrams'), diagrams);
    cache[teamId] = window.ListSync.fillInner(diagrams, 'markers');
  }

  window.PlayDiagram = {
    // Called by the Practice Catalog tab's "Add diagram to my Play
    // Diagrams" pull-in button -- same ensure/save round-trip as every
    // other mutation here, for the same cache-coherence reason as
    // PracticePlan.addDrillToPlan. Marker ids are regenerated so pulling
    // the same catalog diagram in twice doesn't collide.
    async addFromCatalog(teamId, diagramLike) {
      const diagrams = await ensureDiagrams(teamId);
      const d = {
        id: uid('pd'), title: diagramLike.title || '', note: diagramLike.note || '',
        markers: (diagramLike.markers || []).map(m => ({ ...m, id: uid('mk') })),
      };
      diagrams.unshift(d);
      await saveDiagrams(teamId, diagrams);
      return d;
    },

    async render(containerEl, teamId) {
      let diagrams = await ensureDiagrams(teamId);
      let view = { mode: 'list' };
      // Same pattern as js/lineup-builder.js's/js/practice-plan.js's own
      // unsavedIds: a diagram created by #pdNew but abandoned via #pdBack
      // without ever getting a title, note, or marker gets discarded
      // instead of persisted as an empty "Untitled" diagram.
      const unsavedIds = new Set();

      function listHtml() {
        const rows = diagrams.map(d => `
          <div class="listRow" data-id="${escapeHtml(d.id)}">
            <div class="listRowMain">
              <div class="listRowTitle">${escapeHtml(d.title || 'Untitled')}</div>
              <div class="listRowSub">${d.markers.length} marker${d.markers.length === 1 ? '' : 's'}${d.note ? ' &middot; ' + escapeHtml(d.note) : ''}</div>
            </div>
          </div>`).join('');
        return `
          <div class="drillHero">
            <div class="drillHeroTitle">Play Diagrams</div>
            <div class="drillHeroSub">Situational positioning to reference later -- tap the field to drop a labeled spot.</div>
          </div>
          <button class="btn" id="pdNew" style="width:100%;margin-bottom:14px;">+ New diagram</button>
          <div class="listBody">${rows || '<div class="emptyState">No play diagrams saved yet.</div>'}</div>`;
      }

      function markerHtml(m) {
        return `
          <button class="pdMarker" style="left:${m.x}%;top:${m.y}%;" data-marker="${escapeHtml(m.id)}">
            <span class="pdMarkerDot"></span>
            <span class="pdMarkerLabel">${escapeHtml(m.label)}</span>
          </button>`;
      }

      function editHtml(d) {
        return `
          <div class="sectionHeader">
            <button class="btn btnGhost btnSmall" id="pdBack">&larr; Diagrams</button>
            <div class="recordLine">${d.markers.length} marker${d.markers.length === 1 ? '' : 's'}</div>
          </div>
          <label class="drillFieldLabel">Title
            <input class="drillFreeInput" id="pdTitle" value="${escapeHtml(d.title || '')}" placeholder="e.g. Bunt coverage -- runner on 1st">
          </label>
          <label class="drillFieldLabel" style="margin-top:10px;">Note (optional)
            <input class="drillFreeInput" id="pdNote" value="${escapeHtml(d.note || '')}" placeholder="Anything worth remembering about this one">
          </label>
          <div class="sectionLabel" style="margin-top:16px;">Field</div>
          <div class="helpText" style="margin-bottom:8px;">Tap an open spot to add a marker. Tap a marker to remove it.</div>
          <div class="depthField" id="pdField">
            ${window.DepthChart.fieldSvg()}
            ${d.markers.map(markerHtml).join('')}
          </div>
          <div class="sectionHeader" style="margin-top:16px;">
            <button class="btn" id="pdSave">Save diagram</button>
            <button class="btn btnDanger" id="pdDelete">Delete</button>
          </div>`;
      }

      function refresh() {
        if (view.mode === 'list') {
          containerEl.innerHTML = listHtml();
          containerEl.querySelector('#pdNew').addEventListener('click', () => {
            const d = { id: uid('pd'), title: '', note: '', markers: [] };
            diagrams.unshift(d);
            unsavedIds.add(d.id);
            view = { mode: 'edit', id: d.id };
            refresh();
          });
          containerEl.querySelectorAll('.listRow').forEach(row => {
            row.addEventListener('click', () => { view = { mode: 'edit', id: row.dataset.id }; refresh(); });
          });
        } else {
          const d = diagrams.find(x => x.id === view.id);
          if (!d) { view = { mode: 'list' }; refresh(); return; }
          containerEl.innerHTML = editHtml(d);
          containerEl.querySelector('#pdBack').addEventListener('click', async () => {
            d.title = containerEl.querySelector('#pdTitle').value.trim();
            d.note = containerEl.querySelector('#pdNote').value.trim();
            const hasContent = d.title || d.note || d.markers.length;
            // Persisted below either way, not just filtered locally -- the
            // field-tap and data-marker handlers below both call
            // saveDiagrams() unconditionally, so a diagram that briefly got
            // a marker added and then removed again before Back was tapped
            // already has a real (if now-empty) record in the backend from
            // that round trip; a local-only filter would leave that ghost
            // both in cache[teamId] and in Firestore.
            if (unsavedIds.has(d.id) && !hasContent) {
              diagrams = diagrams.filter(x => x.id !== d.id);
            } else {
              unsavedIds.delete(d.id);
            }
            await saveDiagrams(teamId, diagrams);
            view = { mode: 'list' }; refresh();
          });
          containerEl.querySelector('#pdTitle').addEventListener('change', e => { d.title = e.target.value.trim(); });
          containerEl.querySelector('#pdNote').addEventListener('change', e => { d.note = e.target.value.trim(); });

          const field = containerEl.querySelector('#pdField');
          field.addEventListener('click', async e => {
            const rect = field.getBoundingClientRect();
            const rawX = ((e.clientX - rect.left) / rect.width) * 100;
            const rawY = ((e.clientY - rect.top) / rect.height) * 100;
            if (rawX < 0 || rawX > 100 || rawY < 0 || rawY > 100) return;
            // .depthField clips overflow and a marker's label (up to 110px
            // wide, centered on the tap point) can be nearly a third of
            // that width -- a marker placed right at an edge had its own
            // label clipped off. Keep placed markers inset the same way
            // Depth Chart's own fixed position presets already stay well
            // clear of the edges.
            const x = Math.round(Math.min(96, Math.max(4, rawX)) * 10) / 10;
            const y = Math.round(Math.min(96, Math.max(4, rawY)) * 10) / 10;
            const label = await promptModal('Label for this spot (e.g. "Cutoff man"):');
            if (!label || !label.trim()) return;
            d.markers.push({ id: uid('mk'), x, y, label: label.trim() });
            await saveDiagrams(teamId, diagrams);
            refresh();
          });
          containerEl.querySelectorAll('[data-marker]').forEach(btn => {
            btn.addEventListener('click', async e => {
              e.stopPropagation();
              const i = d.markers.findIndex(m => m.id === btn.dataset.marker);
              if (i === -1) return;
              if (!(await confirmModal(`Remove "${d.markers[i].label}"?`))) return;
              d.markers.splice(i, 1);
              await saveDiagrams(teamId, diagrams);
              refresh();
            });
          });

          containerEl.querySelector('#pdSave').addEventListener('click', async btnEvt => {
            d.title = containerEl.querySelector('#pdTitle').value.trim();
            d.note = containerEl.querySelector('#pdNote').value.trim();
            await withBusyButton(btnEvt.target, 'Saving...', () => saveDiagrams(teamId, diagrams));
            btnEvt.target.textContent = 'Saved!';
            setTimeout(() => refresh(), 500);
          });
          containerEl.querySelector('#pdDelete').addEventListener('click', async () => {
            if (!(await confirmModal('Delete this play diagram?'))) return;
            diagrams = diagrams.filter(x => x.id !== d.id);
            await saveDiagrams(teamId, diagrams);
            view = { mode: 'list' }; refresh();
          });
        }
      }
      refresh();
    },
  };
})();
