'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { TABLE } = require('../../js/table.js');

const inside = (p, margin = 0) =>
  p.x >= margin && p.x <= TABLE.width - margin && p.y >= margin && p.y <= TABLE.height - margin;

test('ningún segmento tiene longitud 0', () => {
  assert.ok(TABLE.walls.length > 0);
  TABLE.walls.forEach((w, i) => {
    assert.ok(Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) > 0, `pared ${i} de longitud 0`);
  });
  TABLE.slingshots.forEach((s, i) => {
    [[s.a, s.b], [s.b, s.c], [s.c, s.a]].forEach(([p, q]) => {
      assert.ok(Math.hypot(q.x - p.x, q.y - p.y) > 0, `slingshot ${i} degenerado`);
    });
  });
});

test('las paredes quedan dentro de la mesa', () => {
  TABLE.walls.forEach((w, i) => {
    assert.ok(inside(w.a) && inside(w.b), `pared ${i} fuera de ${TABLE.width}x${TABLE.height}`);
  });
});

test('bumpers y slingshots quedan dentro de la mesa', () => {
  assert.strictEqual(TABLE.bumpers.length, 3);
  TABLE.bumpers.forEach((b, i) => {
    assert.ok(
      b.x - b.r >= 0 && b.x + b.r <= TABLE.width && b.y - b.r >= 0 && b.y + b.r <= TABLE.height,
      `bumper ${i} fuera de la mesa`
    );
    assert.strictEqual(b.points, 100);
  });
  assert.strictEqual(TABLE.slingshots.length, 2);
  TABLE.slingshots.forEach((s, i) => {
    assert.ok(inside(s.a) && inside(s.b) && inside(s.c), `slingshot ${i} fuera de la mesa`);
    assert.strictEqual(s.points, 10);
  });
});

test('flippers y plunger quedan dentro de la mesa', () => {
  assert.strictEqual(TABLE.flippers.length, 2);
  TABLE.flippers.forEach((f) => {
    assert.ok(inside(f.pivot));
    [f.restAngle, f.upAngle].forEach((ang) => {
      const tip = {
        x: f.pivot.x + Math.cos(ang) * f.length,
        y: f.pivot.y + Math.sin(ang) * f.length
      };
      assert.ok(inside(tip), `punta del flipper ${f.side} fuera de la mesa`);
    });
  });
  assert.ok(inside(TABLE.plunger, TABLE.ballRadius));
});

test('el drenaje queda debajo de la mesa', () => {
  assert.ok(TABLE.drainY >= TABLE.height);
});
