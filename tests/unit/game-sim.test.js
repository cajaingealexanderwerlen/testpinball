'use strict';

// Simulación del juego completo (game.js) en Node con un DOM falso: comprueba que la
// física, las reglas y las capas funcionan juntas y de forma determinista.

const test = require('node:test');
const assert = require('node:assert');
const { loadGame } = require('../helpers/load-game.js');
const { TABLE } = require('../../js/table.js');
const P = require('../../js/physics.js');

// Pasos de carga del plunger con los que la bola entra a la Rampa del Galeón.
const GALEON_CHARGE_STEPS = 100;

function launch(g, chargeSteps) {
  g.game.step(1); // el juego exige un paso con Espacio suelto
  g.down('Space');
  g.game.step(chargeSteps);
  g.up('Space');
  g.game.step(1);
}

function distanceToPath(path, p) {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const abx = b.x - a.x, aby = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / (abx * abx + aby * aby)));
    best = Math.min(best, Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t)));
  }
  return best;
}

test('estado inicial: getState incluye rollovers, letters, dropTargets, saucer y layer', () => {
  const g = loadGame();
  const s = g.game.getState();
  assert.deepStrictEqual(s.rollovers, [false, false, false]);
  assert.deepStrictEqual(s.letters, { P: false, I: false, R: false, A: false, T: false, A2: false });
  assert.deepStrictEqual(s.dropTargets, [true, true, true]);
  assert.deepStrictEqual(s.saucer, { holding: false, msLeft: 0 });
  assert.strictEqual(s.layer, 'base');
  assert.strictEqual(s.flippers.length, 3);
});

test('el flipper superior sube y baja con la misma tecla que el derecho', () => {
  const g = loadGame();
  const [left, right, upper] = TABLE.flippers;
  g.down('ArrowRight');
  g.game.step(30);
  let s = g.game.getState();
  assert.ok(Math.abs(s.flippers[1].angle - right.upAngle) < 1e-9);
  assert.ok(Math.abs(s.flippers[2].angle - upper.upAngle) < 1e-9);
  assert.ok(Math.abs(s.flippers[0].angle - left.restAngle) < 1e-9);
  g.up('ArrowRight');
  g.game.step(30);
  s = g.game.getState();
  assert.ok(Math.abs(s.flippers[2].angle - upper.restAngle) < 1e-9);
});

test('rampa del Galeón: la capa pasa a ramp:galeon, la bola sigue el path, y al salir suma 750 y vuelve a base', () => {
  const g = loadGame();
  const ramp = TABLE.ramps[0];
  launch(g, GALEON_CHARGE_STEPS);

  let entered = null;
  for (let i = 0; i < 3000 && g.game.getState().phase === 'playing'; i++) {
    g.game.step(1);
    if (g.game.getState().layer === 'ramp:galeon') { entered = g.game.getState(); break; }
  }
  assert.ok(entered, 'la bola no entró a la rampa');
  const scoreOnEntry = entered.score;

  let steps = 0;
  while (g.game.getState().layer === 'ramp:galeon') {
    g.game.step(1);
    steps++;
    const s = g.game.getState();
    if (s.layer !== 'ramp:galeon') break;
    assert.ok(distanceToPath(ramp.path, s.ball) < 1e-6, 'la bola se salió del path');
    assert.strictEqual(s.score, scoreOnEntry, 'no puntúa mientras recorre la rampa');
    assert.ok(steps < 600, 'la rampa no termina');
  }
  const after = g.game.getState();
  assert.strictEqual(after.layer, 'base');
  assert.strictEqual(after.score, scoreOnEntry + ramp.points);
  assert.ok(steps * TABLE.fixedDt * 1000 >= ramp.travelMs - 20, 'salió antes de travelMs');
});

test('la simulación completa es determinista, incluidos letters, dropTargets, saucer y layer', () => {
  function run() {
    const g = loadGame();
    launch(g, GALEON_CHARGE_STEPS);
    g.game.step(150);
    g.down('ArrowLeft'); g.game.step(80); g.up('ArrowLeft');
    g.down('Slash'); g.game.step(200);
    return g.game.getState();
  }
  assert.deepStrictEqual(run(), run());
});

test('una bola que drena dentro de la capa de rampa no deja la capa inconsistente', () => {
  const g = loadGame();
  launch(g, GALEON_CHARGE_STEPS);
  for (let i = 0; i < 5000 && g.game.getState().phase === 'playing'; i++) g.game.step(1);
  const s = g.game.getState();
  assert.notStrictEqual(s.phase, 'playing');
  assert.strictEqual(s.layer, 'base');
  assert.strictEqual(s.saucer.holding, false);
});

test('puntaje y letras se conservan al perder una bola y se reinician con partida nueva', () => {
  const g = loadGame();
  launch(g, GALEON_CHARGE_STEPS);
  for (let i = 0; i < 5000 && g.game.getState().phase === 'playing'; i++) g.game.step(1);
  const lost = g.game.getState();
  assert.strictEqual(lost.ballsLeft, 2);
  assert.ok(lost.score > 0);
  // Pierde las bolas restantes y reinicia con Enter.
  for (let b = 0; b < 2; b++) {
    launch(g, 144);
    for (let i = 0; i < 5000 && g.game.getState().phase === 'playing'; i++) g.game.step(1);
  }
  assert.strictEqual(g.game.getState().phase, 'gameover');
  g.down('Enter'); g.up('Enter');
  const fresh = g.game.getState();
  assert.strictEqual(fresh.score, 0);
  assert.deepStrictEqual(fresh.letters, { P: false, I: false, R: false, A: false, T: false, A2: false });
  assert.deepStrictEqual(fresh.dropTargets, [true, true, true]);
  assert.strictEqual(fresh.layer, 'base');
});

test('la bola nunca sale de la mesa ni queda atascada en una partida larga', () => {
  const g = loadGame();
  for (let b = 0; b < 3; b++) {
    launch(g, 60 + b * 40);
    let n = 0;
    while (g.game.getState().phase === 'playing' && n < 20000) {
      g.game.step(1);
      n++;
      const s = g.game.getState();
      assert.ok(s.ball.x > -50 && s.ball.x < 650 && s.ball.y > -50 && s.ball.y < 1000, 'bola fuera de la mesa');
    }
    assert.notStrictEqual(g.game.getState().phase, 'playing', 'la bola quedó atascada');
  }
});

test('una bola en la cueva queda quieta holdMs y sale con ejectSpeed', () => {
  const def = TABLE.saucer;
  const st = P.createSaucerState();
  const ball = { x: def.x, y: def.y, vx: 0, vy: 0 };
  assert.strictEqual(P.updateSaucer(def, st, ball, TABLE.fixedDt * 1000), 'captured');
  let held = 0;
  while (st.holding) {
    P.updateSaucer(def, st, ball, TABLE.fixedDt * 1000);
    held++;
  }
  assert.ok(Math.abs(held * TABLE.fixedDt * 1000 - def.holdMs) <= TABLE.fixedDt * 1000 + 1e-6);
  assert.ok(Math.abs(Math.hypot(ball.vx, ball.vy) - def.ejectSpeed) < 1e-9);
});
