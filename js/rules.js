(function (root) {
  'use strict';

  // Máquina de estados de la partida. Sin DOM ni reloj.
  // Fases: 'ready' | 'charging' | 'playing' | 'paused' | 'gameover'.
  // Cada transición devuelve true si se aplicó y false (sin tocar el estado) si no es válida.

  var BALLS_PER_GAME = 3;

  // Bonos de la mesa pirata (los puntos base de cada elemento viven en TABLE).
  var ROLLOVERS_BONUS = 500;
  var LETTERS_BONUS = 5000;
  var DROP_TARGETS_BONUS = 1000;
  var LETTER_IDS = ['P', 'I', 'R', 'A', 'T', 'A2'];

  // Estado de los elementos de la mesa; se reinicia con cada partida nueva.
  function createTableState() {
    var letters = {};
    LETTER_IDS.forEach(function (id) { letters[id] = false; });
    return {
      rollovers: [false, false, false],  // encendidos
      letters: letters,
      dropTargets: [true, true, true],   // true = en pie
      saucer: { holding: false, msLeft: 0 },
      layer: 'base',                     // 'base' | 'ramp:galeon' | 'ramp:puerto'
      rampMs: 0                          // tiempo recorrido en la rampa actual
    };
  }

  function createGameState(highScore) {
    return {
      phase: 'ready',
      score: 0,
      ballsLeft: BALLS_PER_GAME, // incluye la bola en juego
      highScore: highScore > 0 ? Math.floor(highScore) : 0,
      muted: false,
      resumePhase: null,         // fase a la que vuelve la pausa
      table: createTableState()
    };
  }

  // ready -> charging (el jugador empieza a mantener el plunger).
  function startCharging(s) {
    if (s.phase !== 'ready') return false;
    s.phase = 'charging';
    return true;
  }

  // charging -> playing (el jugador suelta el plunger).
  function launch(s) {
    if (s.phase !== 'charging') return false;
    s.phase = 'playing';
    return true;
  }

  // playing -> ready sin coste: la bola volvió a quedar en el carril.
  function recallBall(s) {
    if (s.phase !== 'playing') return false;
    s.phase = 'ready';
    clearTransient(s);
    return true;
  }

  // La bola salió de juego: la capa vuelve a 'base' y el saucer se libera.
  // Letras, rollovers y cañones se conservan (solo se reinician con una partida nueva).
  function clearTransient(s) {
    s.table.layer = 'base';
    s.table.rampMs = 0;
    s.table.saucer.holding = false;
    s.table.saucer.msLeft = 0;
  }

  // Suma puntos solo con la bola en juego.
  function addScore(s, points) {
    if (s.phase !== 'playing' || !(points > 0)) return false;
    s.score += points;
    return true;
  }

  // Todas las funciones devuelven los puntos sumados (0 si no hubo efecto o si la
  // bola no está en juego). `points` es el valor base del elemento (TABLE).

  // Rollover: `points` la primera vez; al encender los 3, +500 y se apagan.
  function hitRollover(s, i, points) {
    if (s.phase !== 'playing' || s.table.rollovers[i] !== false) return 0;
    var t = s.table;
    t.rollovers[i] = true;
    var pts = points;
    if (t.rollovers.every(Boolean)) {
      pts += ROLLOVERS_BONUS;
      t.rollovers = t.rollovers.map(function () { return false; });
    }
    addScore(s, pts);
    return pts;
  }

  // Letra de P-I-R-A-T-A: `points` por letra nueva (0 si repite); al completar, +5000.
  function hitLetter(s, id, points) {
    if (s.phase !== 'playing' || s.table.letters[id] !== false) return 0;
    var t = s.table;
    t.letters[id] = true;
    var pts = points;
    if (LETTER_IDS.every(function (k) { return t.letters[k]; })) {
      pts += LETTERS_BONUS;
      LETTER_IDS.forEach(function (k) { t.letters[k] = false; });
    }
    addScore(s, pts);
    return pts;
  }

  // Drop target: `points` al bajarlo; al bajar los 3, +1000 y se levantan.
  function hitDropTarget(s, i, points) {
    if (s.phase !== 'playing' || s.table.dropTargets[i] !== true) return 0;
    var t = s.table;
    t.dropTargets[i] = false;
    var pts = points;
    if (!t.dropTargets.some(Boolean)) {
      pts += DROP_TARGETS_BONUS;
      t.dropTargets = t.dropTargets.map(function () { return true; });
    }
    addScore(s, pts);
    return pts;
  }

  // Cueva del Tesoro: puntos al entrar la bola.
  function enterSaucer(s, points) {
    if (s.phase !== 'playing') return 0;
    return addScore(s, points) ? points : 0;
  }

  // Rampa: al entrar la capa pasa a 'ramp:<id>' (sin puntos); al salir vuelve a
  // 'base' y suma los puntos de la rampa.
  function enterRamp(s, id) {
    if (s.phase !== 'playing' || s.table.layer !== 'base') return false;
    s.table.layer = 'ramp:' + id;
    s.table.rampMs = 0;
    return true;
  }

  function exitRamp(s, id, points) {
    if (s.phase !== 'playing' || s.table.layer !== 'ramp:' + id) return 0;
    s.table.layer = 'base';
    s.table.rampMs = 0;
    return addScore(s, points) ? points : 0;
  }

  // playing -> ready (con una bola menos) o gameover si era la última.
  function loseBall(s) {
    if (s.phase !== 'playing') return false;
    clearTransient(s);
    s.ballsLeft -= 1;
    if (s.ballsLeft <= 0) {
      s.ballsLeft = 0;
      s.phase = 'gameover';
      if (s.score > s.highScore) s.highScore = s.score;
    } else {
      s.phase = 'ready';
    }
    return true;
  }

  // ready | charging | playing <-> paused.
  function togglePause(s) {
    if (s.phase === 'paused') {
      s.phase = s.resumePhase || 'ready';
      s.resumePhase = null;
      return true;
    }
    if (s.phase === 'ready' || s.phase === 'charging' || s.phase === 'playing') {
      s.resumePhase = s.phase;
      s.phase = 'paused';
      return true;
    }
    return false;
  }

  // Silenciar / activar el sonido; válido en cualquier fase.
  function toggleMute(s) {
    s.muted = !s.muted;
    return true;
  }

  // gameover -> ready con partida nueva; conserva el récord.
  function restart(s) {
    if (s.phase !== 'gameover') return false;
    s.phase = 'ready';
    s.score = 0;
    s.ballsLeft = BALLS_PER_GAME;
    s.resumePhase = null;
    s.table = createTableState();
    return true;
  }

  var api = {
    BALLS_PER_GAME: BALLS_PER_GAME,
    ROLLOVERS_BONUS: ROLLOVERS_BONUS,
    LETTERS_BONUS: LETTERS_BONUS,
    DROP_TARGETS_BONUS: DROP_TARGETS_BONUS,
    LETTER_IDS: LETTER_IDS,
    createTableState: createTableState,
    hitRollover: hitRollover,
    hitLetter: hitLetter,
    hitDropTarget: hitDropTarget,
    enterSaucer: enterSaucer,
    enterRamp: enterRamp,
    exitRamp: exitRamp,
    createGameState: createGameState,
    startCharging: startCharging,
    launch: launch,
    recallBall: recallBall,
    addScore: addScore,
    loseBall: loseBall,
    togglePause: togglePause,
    toggleMute: toggleMute,
    restart: restart
  };

  root.Pinball = root.Pinball || {};
  Object.keys(api).forEach(function (k) { root.Pinball[k] = api[k]; });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
