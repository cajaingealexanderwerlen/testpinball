'use strict';

// Carga js/*.js y js/game.js en Node con un DOM falso (canvas, teclado) para
// simular partidas con el hook `window.__pinball`, sin navegador.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const SCRIPTS = ['physics', 'assets', 'table', 'input', 'rules', 'storage', 'audio', 'game'];

function loadGame() {
  const listeners = {};
  const ctx = new Proxy(function () {}, {
    get: (t, k) => {
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} });
      return ctx;
    },
    set: () => true,
    apply: () => ctx
  });
  const canvas = { getContext: () => ctx, width: 600, height: 900 };
  const win = {
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {}
  };
  const sandbox = {
    window: win,
    document: { getElementById: (id) => (id === 'table' ? canvas : null), createElement: () => canvas },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    Image: undefined, // sin imágenes: la física no depende del arte
    console
  };
  sandbox.globalThis = sandbox;
  win.globalThis = sandbox;
  vm.createContext(sandbox);
  SCRIPTS.forEach((name) => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', name + '.js'), 'utf8'), sandbox, { filename: name + '.js' });
  });
  const fire = (type, code) => (listeners[type] || []).forEach((fn) =>
    fn({ code, key: code, preventDefault() {}, repeat: false }));
  return {
    // Los objetos vienen de otro contexto de vm: se normalizan para deepStrictEqual.
    game: {
      getState: () => JSON.parse(JSON.stringify(sandbox.window.__pinball.getState())),
      step: (n) => sandbox.window.__pinball.step(n)
    },
    down: (code) => fire('keydown', code),
    up: (code) => fire('keyup', code)
  };
}

module.exports = { loadGame };
