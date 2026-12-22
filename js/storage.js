(function (root) {
  'use strict';

  // Récord (mejor puntaje) en localStorage, con fallback en memoria.
  // Clave exacta: pinball:v1:highscore. Valor: entero en texto decimal.

  var KEY = 'pinball:v1:highscore';

  // `getStorage` devuelve el objeto tipo localStorage; puede lanzar (modo privado,
  // file:// bloqueado). Se inyecta para poder probarlo con un localStorage falso.
  function createHighScoreStore(getStorage) {
    var memory = 0;

    function parse(raw) {
      if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) return 0;
      var n = parseInt(raw, 10);
      return isFinite(n) && n > 0 ? n : 0;
    }

    function loadHighScore() {
      try {
        var n = parse(getStorage().getItem(KEY));
        // Si una escritura anterior falló, el valor en memoria puede ser mayor.
        memory = Math.max(memory, n);
        return memory;
      } catch (e) {
        return memory;
      }
    }

    function saveHighScore(score) {
      var n = Math.floor(Number(score));
      if (!isFinite(n) || n < 0) n = 0;
      memory = n;
      try {
        getStorage().setItem(KEY, String(n));
      } catch (e) {
        // Sin persistencia: el valor sigue disponible en memoria.
      }
      return n;
    }

    return { loadHighScore: loadHighScore, saveHighScore: saveHighScore };
  }

  var store = createHighScoreStore(function () { return root.localStorage; });

  var api = {
    HIGHSCORE_KEY: KEY,
    createHighScoreStore: createHighScoreStore,
    loadHighScore: store.loadHighScore,
    saveHighScore: store.saveHighScore
  };

  root.Pinball = root.Pinball || {};
  Object.keys(api).forEach(function (k) { root.Pinball[k] = api[k]; });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
