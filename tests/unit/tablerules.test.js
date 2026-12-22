'use strict';

// Reglas de puntaje de la mesa pirata (rollovers, letras, cañones, cueva y rampas).

const test = require('node:test');
const assert = require('node:assert');
const R = require('../../js/rules.js');
const { TABLE } = require('../../js/table.js');

function inPlay() {
  const s = R.createGameState(0);
  R.startCharging(s);
  R.launch(s);
  return s;
}

const ROLL = TABLE.rollovers[0].points;
const LETTER = TABLE.targets[0].points;
const DROP = TABLE.dropTargets[0].points;

test('bumper suma 100 y slingshot 10 (sin cambio respecto de la spec 01)', () => {
  const s = inPlay();
  assert.ok(R.addScore(s, TABLE.bumpers[0].points));
  assert.strictEqual(s.score, 100);
  assert.ok(R.addScore(s, TABLE.slingshots[0].points));
  assert.strictEqual(s.score, 110);
});

test('estado inicial de la mesa', () => {
  const t = R.createGameState(0).table;
  assert.deepStrictEqual(t.rollovers, [false, false, false]);
  assert.deepStrictEqual(t.letters, { P: false, I: false, R: false, A: false, T: false, A2: false });
  assert.deepStrictEqual(t.dropTargets, [true, true, true]);
  assert.deepStrictEqual(t.saucer, { holding: false, msLeft: 0 });
  assert.strictEqual(t.layer, 'base');
});

test('rollover: +50 la primera vez y 0 si ya estaba encendido', () => {
  const s = inPlay();
  assert.strictEqual(R.hitRollover(s, 0, ROLL), 50);
  assert.strictEqual(R.hitRollover(s, 0, ROLL), 0);
  assert.strictEqual(s.score, 50);
  assert.deepStrictEqual(s.table.rollovers, [true, false, false]);
});

test('rollover: al encender los 3 suma +500 y se apagan', () => {
  const s = inPlay();
  R.hitRollover(s, 0, ROLL);
  R.hitRollover(s, 1, ROLL);
  assert.strictEqual(R.hitRollover(s, 2, ROLL), 50 + 500);
  assert.strictEqual(s.score, 50 * 3 + 500);
  assert.deepStrictEqual(s.table.rollovers, [false, false, false]);
});

test('letras: +100 por letra nueva, 0 si repite', () => {
  const s = inPlay();
  assert.strictEqual(R.hitLetter(s, 'P', LETTER), 100);
  assert.strictEqual(R.hitLetter(s, 'P', LETTER), 0);
  assert.strictEqual(R.hitLetter(s, 'A', LETTER), 100);
  assert.strictEqual(R.hitLetter(s, 'A2', LETTER), 100); // las dos A son letras distintas
  assert.strictEqual(s.score, 300);
});

test('letras: completar P-I-R-A-T-A suma +5000 y reinicia las letras', () => {
  const s = inPlay();
  ['P', 'I', 'R', 'A', 'T'].forEach((id) => R.hitLetter(s, id, LETTER));
  assert.strictEqual(s.score, 500);
  assert.strictEqual(R.hitLetter(s, 'A2', LETTER), 100 + 5000);
  assert.strictEqual(s.score, 5600);
  assert.ok(Object.values(s.table.letters).every((v) => v === false));
});

test('drop targets: +200 al bajar cada uno y 0 si ya estaba abajo', () => {
  const s = inPlay();
  assert.strictEqual(R.hitDropTarget(s, 0, DROP), 200);
  assert.strictEqual(R.hitDropTarget(s, 0, DROP), 0);
  assert.deepStrictEqual(s.table.dropTargets, [false, true, true]);
});

test('drop targets: al bajar los 3 suma +1000 y se levantan', () => {
  const s = inPlay();
  R.hitDropTarget(s, 0, DROP);
  R.hitDropTarget(s, 1, DROP);
  assert.strictEqual(R.hitDropTarget(s, 2, DROP), 200 + 1000);
  assert.strictEqual(s.score, 600 + 1000);
  assert.deepStrictEqual(s.table.dropTargets, [true, true, true]);
});

test('cueva del tesoro: +500 al entrar', () => {
  const s = inPlay();
  assert.strictEqual(R.enterSaucer(s, TABLE.saucer.points), 500);
  assert.strictEqual(s.score, 500);
});

test('rampas: puntúan solo al salir (750 galeón, 400 puerto) y la capa vuelve a base', () => {
  const s = inPlay();
  assert.ok(R.enterRamp(s, 'galeon'));
  assert.strictEqual(s.table.layer, 'ramp:galeon');
  assert.strictEqual(s.score, 0);
  assert.strictEqual(R.exitRamp(s, 'puerto', 400), 0); // otra rampa: no sale
  assert.strictEqual(R.exitRamp(s, 'galeon', TABLE.ramps[0].points), 750);
  assert.strictEqual(s.table.layer, 'base');
  assert.ok(R.enterRamp(s, 'puerto'));
  assert.strictEqual(R.exitRamp(s, 'puerto', TABLE.ramps[1].points), 400);
  assert.strictEqual(s.score, 1150);
});

test('no se puede entrar a una rampa desde otra capa', () => {
  const s = inPlay();
  R.enterRamp(s, 'galeon');
  assert.strictEqual(R.enterRamp(s, 'puerto'), false);
  assert.strictEqual(s.table.layer, 'ramp:galeon');
});

test('sin la bola en juego nada puntúa ni cambia la mesa', () => {
  const s = R.createGameState(0); // 'ready'
  assert.strictEqual(R.hitRollover(s, 0, ROLL), 0);
  assert.strictEqual(R.hitLetter(s, 'P', LETTER), 0);
  assert.strictEqual(R.hitDropTarget(s, 0, DROP), 0);
  assert.strictEqual(R.enterSaucer(s, 500), 0);
  assert.strictEqual(R.enterRamp(s, 'galeon'), false);
  assert.deepStrictEqual(s.table, R.createTableState());
  assert.strictEqual(s.score, 0);
});

test('al perder una bola se conservan puntaje, letras, rollovers y cañones; la capa vuelve a base', () => {
  const s = inPlay();
  R.hitRollover(s, 0, ROLL);
  R.hitLetter(s, 'P', LETTER);
  R.hitDropTarget(s, 1, DROP);
  R.enterRamp(s, 'galeon'); // la bola sale de la mesa dentro de la rampa
  s.table.rampMs = 400;
  s.table.saucer.holding = true;
  s.table.saucer.msLeft = 500;
  assert.ok(R.loseBall(s));
  assert.strictEqual(s.phase, 'ready');
  assert.strictEqual(s.score, 50 + 100 + 200);
  assert.deepStrictEqual(s.table.rollovers, [true, false, false]);
  assert.strictEqual(s.table.letters.P, true);
  assert.deepStrictEqual(s.table.dropTargets, [true, false, true]);
  assert.strictEqual(s.table.layer, 'base');
  assert.strictEqual(s.table.rampMs, 0);
  assert.deepStrictEqual(s.table.saucer, { holding: false, msLeft: 0 });
});

test('al empezar una partida nueva se reinician letras, rollovers, cañones y capa', () => {
  const s = inPlay();
  R.hitRollover(s, 0, ROLL);
  R.hitLetter(s, 'P', LETTER);
  R.hitDropTarget(s, 0, DROP);
  s.phase = 'gameover';
  assert.ok(R.restart(s));
  assert.strictEqual(s.score, 0);
  assert.deepStrictEqual(s.table, R.createTableState());
});

test('recallBall (la bola vuelve al carril) también deja la capa en base', () => {
  const s = inPlay();
  R.enterRamp(s, 'puerto');
  assert.ok(R.recallBall(s));
  assert.strictEqual(s.table.layer, 'base');
});
