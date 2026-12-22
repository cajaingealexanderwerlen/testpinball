(function (root) {
  'use strict';

  // Efectos sintetizados con Web Audio (sin archivos). Cada efecto es una lista
  // de tonos: { type, f0, f1, dur, gain, delay } (frecuencias en Hz, tiempos en s).
  var EFFECTS = {
    flipper:   [{ type: 'square',   f0: 140, f1: 70,   dur: 0.06, gain: 0.12 }],
    bumper:    [{ type: 'triangle', f0: 520, f1: 880,  dur: 0.12, gain: 0.22 },
                { type: 'sine',     f0: 1040, f1: 1040, dur: 0.08, gain: 0.08, delay: 0.02 }],
    slingshot: [{ type: 'sawtooth', f0: 330, f1: 220,  dur: 0.07, gain: 0.12 }],
    launch:    [{ type: 'sawtooth', f0: 120, f1: 520,  dur: 0.30, gain: 0.16 }],
    lost:      [{ type: 'triangle', f0: 400, f1: 90,   dur: 0.55, gain: 0.22 }],
    // Melodía corta de game over: frase descendente en modo menor, estilo canción de taberna.
    gameover:  [{ type: 'square',   f0: 330, f1: 330,  dur: 0.20, gain: 0.14 },
                { type: 'square',   f0: 294, f1: 294,  dur: 0.20, gain: 0.14, delay: 0.22 },
                { type: 'square',   f0: 262, f1: 262,  dur: 0.20, gain: 0.14, delay: 0.44 },
                { type: 'square',   f0: 247, f1: 247,  dur: 0.20, gain: 0.14, delay: 0.66 },
                { type: 'square',   f0: 220, f1: 220,  dur: 0.30, gain: 0.14, delay: 0.88 },
                { type: 'triangle', f0: 220, f1: 110,  dur: 0.70, gain: 0.18, delay: 1.2 }],
    // Efectos de la mesa pirata
    cannon:    [{ type: 'sawtooth', f0: 170, f1: 38,   dur: 0.38, gain: 0.30 },
                { type: 'square',   f0: 70,  f1: 28,   dur: 0.30, gain: 0.26 }],
    coins:     [{ type: 'sine',     f0: 1318, f1: 1318, dur: 0.10, gain: 0.14 },
                { type: 'sine',     f0: 1760, f1: 1760, dur: 0.10, gain: 0.14, delay: 0.07 },
                { type: 'sine',     f0: 2093, f1: 2093, dur: 0.16, gain: 0.14, delay: 0.14 }],
    wood:      [{ type: 'triangle', f0: 240, f1: 110,  dur: 0.07, gain: 0.26 },
                { type: 'square',   f0: 900, f1: 400,  dur: 0.03, gain: 0.06 }],
    bell:      [{ type: 'sine',     f0: 880,  f1: 880,  dur: 0.55, gain: 0.18 },
                { type: 'sine',     f0: 1760, f1: 1760, dur: 0.38, gain: 0.08 },
                { type: 'sine',     f0: 2640, f1: 2640, dur: 0.22, gain: 0.04 }],
    whoosh:    [{ type: 'sawtooth', f0: 200, f1: 1400, dur: 0.40, gain: 0.07 },
                { type: 'triangle', f0: 300, f1: 1800, dur: 0.35, gain: 0.05, delay: 0.05 }]
  };

  // `AudioContextCtor`: constructor de AudioContext (o undefined si no existe).
  // `isMuted`: función que devuelve true si el sonido está silenciado.
  // El contexto se crea en `unlock()`, que se llama tras el primer gesto del usuario.
  function createAudio(AudioContextCtor, isMuted) {
    var ctx = null;
    var master = null;

    function unlock() {
      try {
        if (!ctx && AudioContextCtor) {
          ctx = new AudioContextCtor();
          master = ctx.createGain();
          master.gain.value = 0.5;
          master.connect(ctx.destination);
        }
        if (ctx && ctx.state === 'suspended' && ctx.resume) ctx.resume();
      } catch (e) {
        ctx = null; // sin audio: el juego sigue funcionando
      }
    }

    function playTone(t0, tone) {
      var start = t0 + (tone.delay || 0);
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = tone.type;
      osc.frequency.setValueAtTime(tone.f0, start);
      if (tone.f1 !== tone.f0) osc.frequency.exponentialRampToValueAtTime(tone.f1, start + tone.dur);
      g.gain.setValueAtTime(tone.gain, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + tone.dur);
      osc.connect(g);
      g.connect(master);
      osc.start(start);
      osc.stop(start + tone.dur + 0.02);
    }

    function play(name) {
      if (isMuted()) return false;
      var effect = EFFECTS[name];
      if (!effect || !ctx) return false;
      try {
        var t0 = ctx.currentTime;
        for (var i = 0; i < effect.length; i++) playTone(t0, effect[i]);
        return true;
      } catch (e) {
        return false;
      }
    }

    return { unlock: unlock, play: play, effects: Object.keys(EFFECTS) };
  }

  var api = { createAudio: createAudio };

  root.Pinball = root.Pinball || {};
  Object.keys(api).forEach(function (k) { root.Pinball[k] = api[k]; });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
