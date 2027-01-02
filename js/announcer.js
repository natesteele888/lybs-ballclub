/* ============================================================
   The announcer and the speaker, for walk-ups (the one coaches app).

   One tap: a faint hiss wakes a sleeping Bluetooth speaker, the announcer
   says "Now batting. Number 7. Milo!", then the song starts. The idea and
   the wording come from the Walk-Up app (natesteele888/apps, walkup/).

   Where the sound goes. A page can't pair a speaker: the phone does that in
   its Bluetooth settings, and then sends its media sound there. Songs, a
   coach's own recording, the hiss and the test music all play through the one
   sound output here, so they can't split up. The phone's reading voice is
   made by the phone, outside the page. Android plays it as media by default,
   the same as music. An iPhone may treat it a little differently (it turns
   music down while it talks), so the name always finishes before the song
   starts, "Test speaker" lets a coach hear both, and a recording is the sure
   way. The phone's voice doesn't work inside some apps' own browser windows.

   Announcer.words({name, number, say})  what gets read
   Announcer.unlock()      call it straight from a tap
   Announcer.say(who, on)  the lead-in and the name; resolves 'said',
                           'silent' (this phone couldn't) or 'stopped'
   Announcer.buffer(rec)   a saved sound file, ready to play
   Announcer.play(buf, o)  plays part of it; returns stop()
   Announcer.stop()        quiet, now
   Announcer.record(ms)    {stop()} and a promise of the recording
   Announcer.prefs / set   kept on this phone: on, voice, lead
   ============================================================ */
(function () {
  const KEY = 'lybsAnnouncer', w = window;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let p = Object.assign({ on: true, voice: '', lead: 700 }, (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } })());
  const set = o => { p = Object.assign({}, p, o); try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} };

  /* ---------- the words ---------- */
  // The roster has "Milo F" on purpose: nobody is announced as "Milo Eff".
  const plain = name => String(name || '').replace(/\s+/g, ' ').trim().replace(/^(\S.*?) [A-Za-z]\.?$/, '$1');
  const number = n => { const t = String(n == null ? '' : n).replace(/^\s*#/, '').trim(); return t === '0' ? 'zero' : t === '00' ? 'double zero' : /^0\d$/.test(t) ? `oh ${t[1]}` : t; };
  const words = k => { const n = number(k.number), name = String(k.say || '').replace(/\s+/g, ' ').trim() || plain(k.name); return `Now batting.${n ? ` Number ${n}.` : ''}${name ? ` ${name}!` : ''}`; };

  /* ---------- the phone's voice ---------- */
  const can = () => { try { return !!(w.speechSynthesis && w.SpeechSynthesisUtterance); } catch (e) { return false; } };
  // English first, then the least robotic, then one that works with no signal.
  function score(v) {
    const lang = String(v.lang || '').replace('_', '-').toLowerCase(), n = `${v.name || ''} ${v.voiceURI || ''}`;
    if (!/^en(-|$)/.test(lang) || /espeak|novelty|whisper|bells|bubbles|boing|zarvox|trinoids|cellos|bad news|good news|organ|jester|superstar|wobble|albert|hysterical/i.test(n)) return -1;
    return 10 + (lang === 'en-us' ? 4 : /^en-(gb|au|ca|ie|nz)/.test(lang) ? 2 : 0) + (/natural|neural|enhanced|premium|studio|siri/i.test(n) ? 5 : 0) + (/google/i.test(n) ? 2 : 0) - (v.localService === false ? 6 : 0) - (/compact/i.test(n) ? 3 : 0);
  }
  const voices = () => { try { return can() ? (w.speechSynthesis.getVoices() || []).map(v => ({ v, s: score(v) })).filter(x => x.s >= 0).sort((a, b) => b.s - a.s).map(x => x.v) : []; } catch (e) { return []; } };
  let line = null, primed = false; // line: kept, or Chrome can drop it mid-word
  function speak(text) {
    return new Promise(done => {
      let t = 0, over = false; const fin = r => { if (over) return; over = true; clearTimeout(t); cutLine = null; done(r); };
      cutLine = () => { try { w.speechSynthesis.cancel(); } catch (e) {} fin('stopped'); };
      try {
        const u = line = new w.SpeechSynthesisUtterance(text), all = voices(), v = all.find(x => x.voiceURI === p.voice) || all[0];
        if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
        u.rate = .9; u.pitch = .85; u.volume = 1;
        const most = 2500 + text.split(' ').length * 800;
        u.onstart = () => { clearTimeout(t); t = setTimeout(() => { try { w.speechSynthesis.cancel(); } catch (e) {} fin('said'); }, most); };
        u.onend = () => fin('said'); u.onerror = () => fin('silent');
        t = setTimeout(() => { try { w.speechSynthesis.cancel(); } catch (e) {} fin('silent'); }, 3000); // it never started
        w.speechSynthesis.resume(); w.speechSynthesis.speak(u);
      } catch (e) { fin('silent'); }
    });
  }
  let cutLine = null;

  /* ---------- the one sound output ---------- */
  let ac = null, out = null, last = 0;
  function ctx() {
    if (ac) return ac;
    const AC = w.AudioContext || w.webkitAudioContext; if (!AC) return null;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} // iPhone: plays with the silent switch on
    ac = new AC(); out = ac.createGain(); out.connect(ac.destination); return ac;
  }
  const output = () => (ctx(), out);
  // Phones let a page make sound only after a tap. An iPhone wants its first spoken line inside the tap too.
  function unlock() {
    const c = ctx(); if (c && c.state !== 'running') { try { c.resume(); } catch (e) {} }
    if (!primed && can()) { primed = true; try { const u = new w.SpeechSynthesisUtterance(' '); u.volume = 0; w.speechSynthesis.speak(u); } catch (e) {} }
  }
  // Too quiet to hear, loud enough that the speaker and the phone's Bluetooth stay awake.
  function hiss() {
    const c = ctx(); if (!c) return () => {};
    const b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); let y = 0; for (let i = 0; i < d.length; i++) { y += .08 * (Math.random() * 2 - 1 - y); d[i] = y * .02; }
    const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(out); s.start(); return () => { try { s.stop(); s.disconnect(); } catch (e) {} };
  }
  async function buffer(rec) {
    const c = ctx(); if (!c || !rec || !rec.data) return null;
    const bin = atob(rec.data), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Promise((ok, no) => { const q = c.decodeAudioData(a.buffer, ok, no); if (q && q.then) q.then(ok, no); });
  }
  // Only the part that plays, so a few long songs don't fill the phone's memory.
  function part(buf, from, secs) {
    const c = ctx(), a = Math.max(0, Math.min(Math.floor((from || 0) * buf.sampleRate), buf.length - 1)), n = Math.max(1, Math.min(buf.length - a, Math.ceil(secs * buf.sampleRate))), b = c.createBuffer(buf.numberOfChannels, n, buf.sampleRate);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) b.copyToChannel(buf.getChannelData(ch).subarray(a, a + n), ch); return b;
  }
  function play(buf, o) {
    const c = ctx(), s = c.createBufferSource(), g = c.createGain(), t = c.currentTime + .03, from = (o && o.from) || 0, len = Math.min((o && o.secs) || 999, buf.duration - from), v = (o && o.gain) || 1, fade = Math.min((o && o.fade) || .02, len / 2);
    s.buffer = buf; s.connect(g); g.connect(out); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .02); g.gain.setValueAtTime(v, t + Math.max(.02, len - fade)); g.gain.linearRampToValueAtTime(0, t + len);
    s.start(t, from, len); s.onended = () => { last = Date.now(); if (o && o.end) o.end(); };
    return () => { const n = c.currentTime; last = Date.now(); try { g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(v, n); g.gain.linearRampToValueAtTime(0, n + .12); s.stop(n + .14); } catch (e) {} };
  }

  /* ---------- saying a name ---------- */
  let fails = 0, turn = 0, hush = () => {};
  function stop() { turn++; hush(); hush = () => {}; if (cutLine) { cutLine(); last = Date.now(); } }
  // who: {name, number, say, rec, test}. The wait is short when the speaker was playing a moment ago.
  async function say(who) {
    stop(); const me = turn, quiet = hiss(); let cut = () => {}; hush = () => { quiet(); cut(); };
    const clip = who.rec ? await buffer(who.rec).catch(() => null) : null; if (me !== turn) return 'stopped';
    await wait(Date.now() - last < 4000 ? 150 : p.lead); if (me !== turn) return 'stopped';
    let r = 'silent';
    if (clip) r = await new Promise(ok => { const a = who.rec.from || 0, b = who.rec.to || clip.duration, off = play(clip, { from: a, secs: b - a, gain: who.rec.gain || 1, end: () => ok('said') }); cut = () => { off(); ok('stopped'); }; });
    // A voice that failed twice isn't waited on again, or every kid's song would start late. A test tries it anyway.
    else if (can() && (fails < 2 || who.test)) { r = await speak(words(who)); fails = r === 'silent' ? fails + 1 : 0; }
    if (me !== turn) return 'stopped';
    // The hiss goes on a moment longer, so nothing sleeps before the song.
    setTimeout(quiet, 1500); hush = () => {}; last = Date.now(); return r;
  }

  /* ---------- a bit of music for the speaker test ---------- */
  function riff() {
    const c = ctx(); if (!c) return { secs: 0, stop() {} };
    const g = c.createGain(), t = c.currentTime + .05, hz = m => 440 * Math.pow(2, (m - 69) / 12), q = .2; g.gain.value = .5; g.connect(out);
    const note = (m, at, len, v) => [1, 2, 3].forEach(h => { const o = c.createOscillator(), e = c.createGain(); o.type = 'sine'; o.frequency.value = hz(m) * h; e.gain.setValueAtTime(0, t + at); e.gain.linearRampToValueAtTime(v / h, t + at + .015); e.gain.setValueAtTime(v / h, t + at + len - .05); e.gain.linearRampToValueAtTime(0, t + at + len); o.connect(e); e.connect(g); o.start(t + at); o.stop(t + at + len + .02); });
    [60, 64, 67, 72, 71, 67, 69, 65, 69, 72, 77, 76, 72, 74, 71, 67].forEach((m, i) => note(m, i * q, q * .9, .3));
    [[48, 55], [53, 60], [53, 60], [55, 59]].forEach((ch, i) => ch.forEach(m => note(m, i * 4 * q, 4 * q * .95, .16))); [60, 64, 67, 72].forEach(m => note(m, 16 * q, 1.1, .2));
    return { secs: 16 * q + 1.3, stop() { const n = c.currentTime; g.gain.setValueAtTime(.5, n); g.gain.linearRampToValueAtTime(0, n + .1); setTimeout(() => g.disconnect(), 200); } };
  }

  /* ---------- a coach's own voice ---------- */
  const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && w.MediaRecorder);
  // Where the talking starts and stops, and how much louder it can go.
  function trim(d, rate) {
    let top = 0; for (let i = 0; i < d.length; i++) top = Math.max(top, Math.abs(d[i])); if (top < .01) return null;
    const win = Math.max(1, Math.round(rate * .02)), loud = []; for (let i = 0; i < d.length; i += win) { let m = 0; for (let j = i; j < Math.min(d.length, i + win); j++) m = Math.max(m, Math.abs(d[j])); loud.push(m > top * .08); }
    const a = loud.indexOf(true), b = loud.lastIndexOf(true); return { from: Math.max(0, Math.round((a * win / rate - .06) * 100) / 100), to: Math.min(d.length / rate, Math.round(((b + 1) * win / rate + .15) * 100) / 100), gain: Math.min(6, Math.round(.95 / top * 100) / 100) };
  }
  async function record(ms) {
    unlock(); try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {}
    const back = () => { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} };
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); } catch (e) { back(); throw e; }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(t => { try { return w.MediaRecorder.isTypeSupported(t); } catch (e) { return false; } }), r = new w.MediaRecorder(stream, Object.assign({ audioBitsPerSecond: 64000 }, type ? { mimeType: type } : {})), bits = [];
    const got = new Promise((ok, no) => {
      r.ondataavailable = e => { if (e.data && e.data.size) bits.push(e.data); };
      r.onstop = async () => {
        stream.getTracks().forEach(t => t.stop()); back(); // the microphone off, so the phone goes back to playing music properly
        try {
          const blob = new Blob(bits, { type: r.mimeType || 'audio/webm' }), data = await new Promise((y, n) => { const f = new FileReader(); f.onload = () => y(String(f.result).replace(/^data:[^,]*,/, '')); f.onerror = n; f.readAsDataURL(blob); });
          const buf = await buffer({ data }), cut = buf && trim(buf.getChannelData(0), buf.sampleRate); if (!cut) throw new Error('quiet'); ok(Object.assign({ data, type: blob.type }, cut));
        } catch (e) { no(e); }
      };
    });
    got.catch(() => {}); r.start(); const t = setTimeout(() => stop2(), ms || 8000), stop2 = () => { clearTimeout(t); if (r.state !== 'inactive') r.stop(); };
    return { stop: stop2, got };
  }

  // Voices load a moment after the page does.
  try { if (can()) { w.speechSynthesis.getVoices(); } } catch (e) {}
  w.Announcer = { words, plain, can, voices, unlock, ctx, output, buffer, part, play, say, stop, riff, canRecord, record, set, get prefs() { return p; }, _test: { score, trim, number } };
})();
