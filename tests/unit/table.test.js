'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { TABLE, LETTER_IDS } = require('../../js/table.js');

const inside = (p, margin = 0) =>
  p.x >= margin && p.x <= TABLE.width - margin && p.y >= margin && p.y <= TABLE.height - margin;
const circleInside = (c) =>
  c.x - c.r >= 0 && c.x + c.r <= TABLE.width && c.y - c.r >= 0 && c.y + c.r <= TABLE.height;
const len = (s) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);

test('la mesa mide 600x900 y la bola 9 de radio', () => {
  assert.strictEqual(TABLE.width, 600);
  assert.strictEqual(TABLE.height, 900);
  assert.strictEqual(TABLE.ballRadius, 9);
});

test('ningún segmento tiene longitud 0', () => {
  assert.ok(TABLE.walls.length > 0);
  TABLE.walls.forEach((w, i) => assert.ok(len(w) > 0, `pared ${i} de longitud 0`));
  TABLE.targets.forEach((t) => assert.ok(len(t) > 0, `target ${t.id} de longitud 0`));
  TABLE.dropTargets.forEach((d) => assert.ok(len(d) > 0, `drop target ${d.id} de longitud 0`));
  TABLE.slingshots.forEach((s, i) => {
    [[s.a, s.b], [s.b, s.c], [s.c, s.a]].forEach(([p, q]) => {
      assert.ok(Math.hypot(q.x - p.x, q.y - p.y) > 0, `slingshot ${i} degenerado`);
    });
  });
  TABLE.ramps.forEach((r) => {
    for (let i = 1; i < r.path.length; i++) {
      assert.ok(len({ a: r.path[i - 1], b: r.path[i] }) > 0, `rampa ${r.id}: tramo ${i} de longitud 0`);
    }
  });
});

test('paredes, targets, drop targets, slingshots y sensores caben en 600x900', () => {
  TABLE.walls.forEach((w, i) => assert.ok(inside(w.a) && inside(w.b), `pared ${i} fuera`));
  TABLE.targets.forEach((t) => assert.ok(inside(t.a) && inside(t.b), `target ${t.id} fuera`));
  TABLE.dropTargets.forEach((d) => assert.ok(inside(d.a) && inside(d.b), `drop ${d.id} fuera`));
  TABLE.slingshots.forEach((s, i) => assert.ok(inside(s.a) && inside(s.b) && inside(s.c), `sling ${i} fuera`));
  TABLE.bumpers.forEach((b, i) => assert.ok(circleInside(b), `bumper ${i} fuera`));
  TABLE.rollovers.forEach((r, i) => assert.ok(circleInside(r), `rollover ${i} fuera`));
  assert.ok(circleInside(TABLE.saucer), 'saucer fuera');
  TABLE.ramps.forEach((r) => {
    assert.ok(circleInside(r.entry) && circleInside(r.exit), `rampa ${r.id}: bocas fuera`);
    r.path.forEach((p) => assert.ok(inside(p), `rampa ${r.id}: punto fuera`));
  });
});

test('hay 4 bumpers de 100, 2 slingshots de 10 y los elementos de la mesa pirata', () => {
  assert.strictEqual(TABLE.bumpers.length, 4);
  TABLE.bumpers.forEach((b) => assert.strictEqual(b.points, 100));
  assert.strictEqual(TABLE.slingshots.length, 2);
  TABLE.slingshots.forEach((s) => assert.strictEqual(s.points, 10));
  assert.strictEqual(TABLE.rollovers.length, 3);
  TABLE.rollovers.forEach((r) => assert.strictEqual(r.points, 50));
  assert.deepStrictEqual(TABLE.targets.map((t) => t.id), ['P', 'I', 'R', 'A', 'T', 'A2']);
  assert.deepStrictEqual(TABLE.targets.map((t) => t.id), LETTER_IDS);
  TABLE.targets.forEach((t) => assert.strictEqual(t.points, 100));
  assert.strictEqual(TABLE.dropTargets.length, 3);
  TABLE.dropTargets.forEach((d) => assert.strictEqual(d.points, 200));
  assert.strictEqual(TABLE.saucer.points, 500);
  assert.strictEqual(TABLE.saucer.holdMs, 1000);
  assert.deepStrictEqual(TABLE.ramps.map((r) => [r.id, r.points]), [['galeon', 750], ['puerto', 400]]);
});

test('los bumpers no se solapan entre sí ni con la cueva', () => {
  const circles = TABLE.bumpers.concat([TABLE.saucer]);
  for (let i = 0; i < circles.length; i++) {
    for (let j = i + 1; j < circles.length; j++) {
      const d = Math.hypot(circles[i].x - circles[j].x, circles[i].y - circles[j].y);
      assert.ok(d > circles[i].r + circles[j].r + 2 * TABLE.ballRadius, `círculos ${i} y ${j} muy juntos`);
    }
  }
});

test('hay 3 flippers: izquierdo, derecho y superior (que usa el lado derecho)', () => {
  assert.strictEqual(TABLE.flippers.length, 3);
  assert.deepStrictEqual(TABLE.flippers.map((f) => f.side), ['left', 'right', 'right']);
  assert.deepStrictEqual(TABLE.flippers.map((f) => !!f.upper), [false, false, true]);
  TABLE.flippers.forEach((f) => {
    assert.ok(inside(f.pivot));
    [f.restAngle, f.upAngle].forEach((ang) => {
      const tip = { x: f.pivot.x + Math.cos(ang) * f.length, y: f.pivot.y + Math.sin(ang) * f.length };
      assert.ok(inside(tip), `punta del flipper ${f.side} fuera de la mesa`);
    });
  });
  assert.ok(inside(TABLE.plunger, TABLE.ballRadius));
});

test('el hueco entre los flippers inferiores deja pasar la bola', () => {
  const [l, r] = TABLE.flippers;
  const tipL = l.pivot.x + Math.cos(l.restAngle) * l.length;
  const tipR = r.pivot.x + Math.cos(r.restAngle) * r.length;
  assert.ok(tipR - tipL > 2 * (TABLE.ballRadius + 7) + 4, 'el hueco es demasiado estrecho');
});

test('el drenaje queda debajo de la mesa', () => {
  assert.ok(TABLE.drainY >= TABLE.height);
});

test('TABLE.assets lista las 8 imágenes SVG de assets/', () => {
  assert.deepStrictEqual(Object.keys(TABLE.assets).sort(),
    ['background', 'barrel', 'cannon', 'chest', 'frame', 'galeon', 'letters', 'skull']);
  Object.values(TABLE.assets).forEach((p) => assert.match(p, /^assets\/[a-z]+\.svg$/));
});
