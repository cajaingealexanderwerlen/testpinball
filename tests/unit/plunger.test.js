'use strict';

const test = require('node:test');
const assert = require('node:assert');
const P = require('../../js/physics.js');
const { TABLE } = require('../../js/table.js');

const pl = TABLE.plunger;

test('la carga crece con el tiempo y se satura en maxCharge', () => {
  assert.strictEqual(P.plungerCharge(pl, 0), 0);
  assert.ok(P.plungerCharge(pl, 0.3) < P.plungerCharge(pl, 0.6));
  assert.strictEqual(P.plungerCharge(pl, pl.chargeTime), pl.maxCharge);
  assert.strictEqual(P.plungerCharge(pl, 10), pl.maxCharge);
  assert.strictEqual(P.plungerCharge(pl, -1), 0);
});

test('la velocidad de lanzamiento crece de forma monótona entre minLaunch y maxLaunch', () => {
  assert.strictEqual(P.launchSpeed(pl, 0), pl.minLaunch);
  assert.strictEqual(P.launchSpeed(pl, pl.maxCharge), pl.maxLaunch);
  let prev = -Infinity;
  for (let i = 0; i <= 100; i++) {
    const v = P.launchSpeed(pl, (i / 100) * pl.maxCharge);
    assert.ok(v >= prev, `no monótona en i=${i}`);
    assert.ok(v >= pl.minLaunch && v <= pl.maxLaunch);
    prev = v;
  }
});

test('la velocidad de lanzamiento queda acotada fuera del rango de carga', () => {
  assert.strictEqual(P.launchSpeed(pl, -5), pl.minLaunch);
  assert.strictEqual(P.launchSpeed(pl, 99), pl.maxLaunch);
});

test('mantener más tiempo lanza más rápido (tiempo -> carga -> velocidad)', () => {
  const v = (t) => P.launchSpeed(pl, P.plungerCharge(pl, t));
  assert.ok(v(0.2) < v(0.6));
  assert.ok(v(0.6) < v(1.0));
  assert.strictEqual(v(5), pl.maxLaunch);
});
