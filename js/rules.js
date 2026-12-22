(function (root) {
  'use strict';

  // Máquina de estados de la partida. Sin DOM ni reloj.
  // Fases: 'ready' | 'charging' | 'playing' | 'paused' | 'gameover'.
  // Cada transición devuelve true si se aplicó y false (sin tocar el estado) si no es válida.

  var BALLS_PER_GAME = 3;

  function createGameState(highScore) {
    return {
      phase: 'ready',
      score: 0,
      ballsLeft: BALLS_PER_GAME, // incluye la bola en juego
      highScore: highScore > 0 ? Math.floor(highScore) : 0,
      muted: false,
      resumePhase: null          // fase a la que vuelve la pausa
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
    return true;
  }

  // Suma puntos solo con la bola en juego.
  function addScore(s, points) {
    if (s.phase !== 'playing' || !(points > 0)) return false;
    s.score += points;
    return true;
  }

  // playing -> ready (con una bola menos) o gameover si era la última.
  function loseBall(s) {
    if (s.phase !== 'playing') return false;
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
    return true;
  }

  var api = {
    BALLS_PER_GAME: BALLS_PER_GAME,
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
