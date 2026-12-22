(function (root) {
  'use strict';

  // Teclado -> acciones. Una acción está pulsada mientras alguna de sus teclas lo esté.
  // Se identifica la tecla por `code` (posición física) o por `key` (carácter),
  // para que `/` y `Z` funcionen también en otras distribuciones de teclado.
  var ACTIONS = {
    left: { codes: ['ArrowLeft', 'KeyZ'], keys: ['z', 'Z'] },
    right: { codes: ['ArrowRight', 'Slash'], keys: ['/'] },
    plunger: { codes: ['Space'], keys: [' '] },
    pause: { codes: ['KeyP'], keys: ['p', 'P'] },
    restart: { codes: ['Enter', 'NumpadEnter'], keys: ['Enter'] },
    mute: { codes: ['KeyS'], keys: ['s', 'S'] }
  };

  function actionFor(e) {
    for (var name in ACTIONS) {
      var def = ACTIONS[name];
      if (def.codes.indexOf(e.code) !== -1 || def.keys.indexOf(e.key) !== -1) return name;
    }
    return null;
  }

  // Devuelve { pressed, on } y mantiene el estado con los eventos de `target`.
  //   pressed: { left, right, plunger, pause, restart } (true mientras se mantiene la tecla).
  //   on(action, fn): llama a fn una vez por pulsación (sin repetición de teclado).
  function createInput(target) {
    var pressed = {};
    var listeners = {};
    var held = {}; // identificador de tecla -> acción
    Object.keys(ACTIONS).forEach(function (n) { pressed[n] = false; });

    function recompute() {
      Object.keys(ACTIONS).forEach(function (n) { pressed[n] = false; });
      Object.keys(held).forEach(function (id) { pressed[held[id]] = true; });
    }

    target.addEventListener('keydown', function (e) {
      var action = actionFor(e);
      if (!action) return;
      e.preventDefault();
      held[e.code || e.key] = action;
      recompute();
      if (!e.repeat && listeners[action]) {
        listeners[action].forEach(function (fn) { fn(); });
      }
    });

    target.addEventListener('keyup', function (e) {
      var action = actionFor(e);
      if (!action) return;
      e.preventDefault();
      delete held[e.code || e.key];
      recompute();
    });

    target.addEventListener('blur', function () {
      held = {};
      recompute();
    });

    function on(action, fn) {
      (listeners[action] = listeners[action] || []).push(fn);
    }

    return { pressed: pressed, on: on };
  }

  var api = { createInput: createInput };

  root.Pinball = root.Pinball || {};
  Object.keys(api).forEach(function (k) { root.Pinball[k] = api[k]; });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
