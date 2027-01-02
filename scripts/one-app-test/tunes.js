/* Made-up walk-up tunes for the test copy, played by the browser itself: no
   recordings and no real songs. DemoTunes.play(n, secs, from) returns a stop(). */
(function () {
  let ac = null;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  // bpm, key, bass and lead by sixteenths (scale steps, '.' is a rest), kick/snare/hat, sound
  const MIN = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22], MAJ = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
  const SONGS = [
    [124, 45, MIN, '0.0.0.3.0.0.4.3.', '5.5.7.5.8.7.5...', 'x...x...x...x...', '....x.......x...', 'x.x.x.x.x.x.x.x.', 'sawtooth'],
    [96, 40, MIN, '0..0..0.3..3..2.', '....5.4.....3.2.', 'x..x..x...x.....', '....x.......x..x', 'x.x.x.x.x.x.x.x.', 'square'],
    [110, 43, MIN, '0.0.0.0.2.2.3.3.', '7...5...8...7.5.', 'x...x...x...x...', '....x.......x...', '..x...x...x...x.', 'triangle'],
    [92, 41, MAJ, '0...0.0.3...4...', '5.6.7...6.5.4...', 'x......xx.......', '....x.......x...', 'x.xxx.xxx.xxx.xx', 'square'],
    [136, 40, MIN, '00.000.033.33.22', '5..5..7.8..7..5.', 'x...x...x...x...', '....x.......x...', 'x.x.x.x.x.x.x.x.', 'sawtooth'],
    [150, 45, MAJ, '0.0.3.3.4.4.3.3.', '5.5.5.7.8.7.5.4.', 'x.......x.x.....', '....x.......x...', 'x.x.x.x.x.x.x.x.', 'triangle'],
    [118, 38, MIN, '0..0..0.0..0..3.', '8.7.5...7.5.3...', 'x...x...x...x...', '....x.......x.x.', 'x.x.x.x.x.x.x.x.', 'sawtooth'],
    [140, 43, MIN, '0000....3333....', '5.7.8.7.5.7.8.9.', 'x..x..x.x..x..x.', '........x.......', 'xxxxxxxxxxxxxxxx', 'square'],
    [128, 48, MAJ, '0.0.0.0.3.3.4.4.', '5...7.7.8...7.7.', 'x...x...x...x...', '....x.......x...', '..x...x...x...x.', 'square'],
    [104, 41, MAJ, '0...3...4...3...', '7.6.5.6.7...8...', 'x.......x.......', '....x.......x...', 'x...x...x...x...', 'triangle'],
    [100, 38, MIN, '0..0.3..0..0.4.3', '....8.7...5.7...', 'x..x....x..x....', '....x.......x...', 'x.xxx.x.x.xxx.x.', 'sawtooth'],
    [84, 45, MAJ, '0..0..3.3..4..3.', '5...7...9.8.7...', 'x.....x.x.......', '....x.......x...', 'x.x.x.x.x.x.x.x.', 'sawtooth'],
  ];
  function play(n, secs, from) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) throw new Error('no sound');
    ac = ac || (window.Announcer && window.Announcer.ctx()) || new AC(); ac.resume(); // the app's one sound output, where there is one
    const [bpm, key, scale, bass, lead, kick, snare, hat, wave] = SONGS[n % SONGS.length], out = ac.createGain(), comp = ac.createDynamicsCompressor(), t0 = ac.currentTime + .06, step = 60 / bpm / 4, end = t0 + secs;
    out.gain.setValueAtTime(.55, t0); out.gain.setValueAtTime(.55, end - 1.2); out.gain.linearRampToValueAtTime(.0001, end);
    out.connect(comp); comp.connect(window.Announcer ? window.Announcer.output() : ac.destination);
    const noise = ac.createBuffer(1, ac.sampleRate * .2, ac.sampleRate), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const note = (f, t, len, type, vol, cut) => { const o = ac.createOscillator(), g = ac.createGain(), l = ac.createBiquadFilter(); o.type = type; o.frequency.value = f; l.type = 'lowpass'; l.frequency.value = cut; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(l); l.connect(g); g.connect(out); o.start(t); o.stop(t + len + .02); };
    const hit = (t, len, vol, hp) => { const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter(); s.buffer = noise; f.type = 'highpass'; f.frequency.value = hp; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + len); };
    const drum = t => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + .13); g.gain.setValueAtTime(.95, t); g.gain.exponentialRampToValueAtTime(.0001, t + .22); o.connect(g); g.connect(out); o.start(t); o.stop(t + .24); };
    for (let i = Math.round((from || 0) / step), t = t0; t < end; i++, t += step) {
      const k = i % 16, bar = Math.floor(i / 16), b = bass[k], m = lead[k];
      if (kick[k] === 'x') drum(t); if (snare[k] === 'x') hit(t, .16, .5, 1400); if (hat[k] === 'x') hit(t, .04, .16, 7000);
      if (b !== '.') note(hz(key + scale[Number(b)] - 0), t, step * 1.7, 'sawtooth', .34, 520);
      if (m !== '.' && bar > 0) { const f = hz(key + 12 + scale[Number(m)]); note(f, t, step * 2.2, wave, .2, 2600); note(f * 1.005, t, step * 2.2, wave, .12, 2600); }
    }
    return () => { const t = ac.currentTime; out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(.4, t); out.gain.linearRampToValueAtTime(.0001, t + .12); setTimeout(() => { try { out.disconnect(); } catch (e) {} }, 300); };
  }
  window.DemoTunes = { play, count: SONGS.length };
})();
