'use strict';

// Física de la mesa pirata: sensores, cueva, rampas y colisiones sin túnel.

const test = require('node:test');
const assert = require('node:assert');
const P = require('../../js/physics.js');
const { TABLE } = require('../../js/table.js');

const R = TABLE.ballRadius;
const DT = TABLE.fixedDt;

// --- Sensores ----------------------------------------------------------

test('insideCircle: dentro y fuera del sensor, sin tocar la bola', () => {
  const sensor = TABLE.rollovers[0];
  const ball = { x: sensor.x, y: sensor.y, vx: 10, vy: 20 };
  assert.strictEqual(P.insideCircle(ball, sensor), true);
  assert.deepStrictEqual(ball, { x: sensor.x, y: sensor.y, vx: 10, vy: 20 }); // sin rebote
  ball.x = sensor.x + sensor.r + 1;
  assert.strictEqual(P.insideCircle(ball, sensor), false);
});

// --- Cueva del Tesoro ----------------------------------------------------

test('cueva: captura la bola, la deja quieta holdMs y la expulsa con la velocidad configurada', () => {
  const def = TABLE.saucer;
  const st = P.createSaucerState();
  const ball = { x: def.x + 5, y: def.y - 4, vx: 100, vy: 300 };

  assert.strictEqual(P.updateSaucer(def, st, ball, 10), 'captured');
  assert.strictEqual(st.holding, true);
  assert.deepStrictEqual([ball.x, ball.y, ball.vx, ball.vy], [def.x, def.y, 0, 0]);

  // Durante la retención la bola no se mueve.
  const steps = def.holdMs / 10;
  for (let i = 0; i < steps - 1; i++) {
    assert.strictEqual(P.updateSaucer(def, st, ball, 10), null);
    assert.strictEqual(st.holding, true);
    assert.deepStrictEqual([ball.x, ball.y, ball.vx, ball.vy], [def.x, def.y, 0, 0]);
  }
  assert.strictEqual(P.updateSaucer(def, st, ball, 10), 'ejected');
  assert.strictEqual(st.holding, false);
  assert.ok(Math.abs(Math.hypot(ball.vx, ball.vy) - def.ejectSpeed) < 1e-9);
  assert.ok(Math.abs(Math.atan2(ball.vy, ball.vx) - def.ejectAngle) < 1e-9);
});

test('cueva: la bola expulsada queda fuera del radio y no se vuelve a capturar', () => {
  const def = TABLE.saucer;
  const st = P.createSaucerState();
  const ball = { x: def.x, y: def.y, vx: 0, vy: 0 };
  P.updateSaucer(def, st, ball, 10);
  for (let i = 0; i < def.holdMs / 10; i++) P.updateSaucer(def, st, ball, 10);
  assert.strictEqual(st.holding, false);
  assert.strictEqual(P.insideCircle(ball, def), false);
  assert.strictEqual(P.updateSaucer(def, st, ball, 10), null);
});

test('cueva: una bola fuera del radio no se captura', () => {
  const def = TABLE.saucer;
  const st = P.createSaucerState();
  const ball = { x: def.x + def.r + 2, y: def.y, vx: 0, vy: 0 };
  assert.strictEqual(P.updateSaucer(def, st, ball, 10), null);
  assert.strictEqual(st.holding, false);
});

// --- Rampas --------------------------------------------------------------

test('pathLength y pathPoint recorren la polilínea', () => {
  const path = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 40 }];
  assert.strictEqual(P.pathLength(path), 70);
  assert.deepStrictEqual(P.pathPoint(path, 15), { x: 15, y: 0, tx: 1, ty: 0 });
  const p = P.pathPoint(path, 50);
  assert.deepStrictEqual([p.x, p.y, p.tx, p.ty], [30, 20, 0, 1]);
  const end = P.pathPoint(path, 1000); // acotado al final
  assert.deepStrictEqual([end.x, end.y], [30, 40]);
});

test('rampCanEnter: solo dentro de la boca y yendo hacia la dirección de entrada', () => {
  TABLE.ramps.forEach((ramp) => {
    const e = ramp.entry;
    const fast = e.minSpeed + 100;
    const ok = { x: e.x, y: e.y, vx: e.dir.x * fast, vy: e.dir.y * fast };
    assert.strictEqual(P.rampCanEnter(ramp, ok), true, `${ramp.id}: debería entrar`);
    assert.strictEqual(P.rampCanEnter(ramp, { ...ok, vx: -ok.vx, vy: -ok.vy }), false, `${ramp.id}: sentido contrario`);
    assert.strictEqual(P.rampCanEnter(ramp, { ...ok, vx: e.dir.x * 10, vy: e.dir.y * 10 }), false, `${ramp.id}: muy lenta`);
    assert.strictEqual(P.rampCanEnter(ramp, { ...ok, x: e.x + e.r + 5 }), false, `${ramp.id}: fuera de la boca`);
  });
});

test('rampStep: recorre el path en travelMs y sale por la boca de salida con exitSpeed', () => {
  TABLE.ramps.forEach((ramp) => {
    const ball = { x: 0, y: 0, vx: 0, vy: 0 };
    assert.strictEqual(P.rampStep(ramp, 0, ball), false);
    assert.deepStrictEqual([ball.x, ball.y], [ramp.path[0].x, ramp.path[0].y]);

    assert.strictEqual(P.rampStep(ramp, ramp.travelMs / 2, ball), false);
    assert.ok(Math.hypot(ball.vx, ball.vy) > 0);

    assert.strictEqual(P.rampStep(ramp, ramp.travelMs, ball), true);
    const last = ramp.path[ramp.path.length - 1];
    assert.deepStrictEqual([ball.x, ball.y], [last.x, last.y]);
    assert.ok(P.insideCircle(ball, ramp.exit), `${ramp.id}: la salida cae en su boca de salida`);
    assert.ok(Math.abs(Math.hypot(ball.vx, ball.vy) - ramp.exitSpeed) < 1e-9);
  });
});

test('la boca de salida de cada rampa no es una boca de entrada de ninguna', () => {
  TABLE.ramps.forEach((a) => {
    const last = a.path[a.path.length - 1];
    TABLE.ramps.forEach((b) => {
      assert.strictEqual(P.insideCircle({ x: last.x, y: last.y }, b.entry), false, `${a.id} sale dentro de ${b.id}`);
    });
    assert.strictEqual(P.insideCircle(last, TABLE.saucer), false);
  });
});

// --- Sin túnel a maxBallSpeed ----------------------------------------------

// Dispara la bola a maxBallSpeed contra el centro del segmento, desde cada lado, y
// comprueba que su centro nunca cruza la recta del segmento.
function assertNoTunnel(seg, label, restitution = 0.5) {
  const mx = (seg.a.x + seg.b.x) / 2;
  const my = (seg.a.y + seg.b.y) / 2;
  const l = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
  const nx = -(seg.b.y - seg.a.y) / l;
  const ny = (seg.b.x - seg.a.x) / l;
  [1, -1].forEach((side) => {
    const ball = { x: mx + nx * side * 60, y: my + ny * side * 60,
      vx: -nx * side * TABLE.maxBallSpeed, vy: -ny * side * TABLE.maxBallSpeed };
    for (let frame = 0; frame < 20; frame++) {
      const n = P.subSteps(ball, DT, R, 0);
      for (let k = 0; k < n; k++) {
        P.integrate(ball, 0, 0, DT / n);
        P.collideCircleSegment(ball, R, seg.a, seg.b, restitution);
        P.limitSpeed(ball, TABLE.maxBallSpeed);
        const d = ((ball.x - mx) * nx + (ball.y - my) * ny) * side;
        assert.ok(d > 0, `${label}: la bola cruzó el segmento (lado ${side}, frame ${frame})`);
      }
    }
  });
}

test('una bola a maxBallSpeed no atraviesa ninguna pared', () => {
  TABLE.walls.forEach((w, i) => assertNoTunnel(w, `pared ${i}`));
});

test('una bola a maxBallSpeed no atraviesa los targets P-I-R-A-T-A', () => {
  TABLE.targets.forEach((t) => assertNoTunnel(t, `target ${t.id}`, 0.6));
});

test('una bola a maxBallSpeed no atraviesa los drop targets en pie', () => {
  TABLE.dropTargets.forEach((d) => assertNoTunnel(d, `drop ${d.id}`, 0.4));
});

test('una bola a maxBallSpeed no atraviesa los slingshots', () => {
  TABLE.slingshots.forEach((s, i) => {
    assertNoTunnel({ a: s.b, b: s.c }, `sling ${i} b-c`);
    assertNoTunnel({ a: s.c, b: s.a }, `sling ${i} c-a`);
  });
});

test('una bola a maxBallSpeed no atraviesa ninguno de los 3 flippers (reposo)', () => {
  TABLE.flippers.forEach((def, idx) => {
    const st = P.createFlipperState(def);
    const seg = P.flipperSegment(def, st);
    const mid = { x: (seg.a.x + seg.b.x) / 2, y: (seg.a.y + seg.b.y) / 2 };
    const ball = { x: mid.x, y: mid.y - 200, vx: 0, vy: TABLE.maxBallSpeed };
    for (let frame = 0; frame < 30; frame++) {
      const n = P.subSteps(ball, DT, R, P.flipperTipSpeed(def));
      for (let k = 0; k < n; k++) {
        P.updateFlipper(def, st, DT / n);
        P.integrate(ball, 0, 0, DT / n);
        P.collideFlipper(ball, R, def, st, 0.4);
        P.limitSpeed(ball, TABLE.maxBallSpeed);
        assert.ok(ball.y < mid.y + 1, `flipper ${idx}: la bola cruzó en el frame ${frame}`);
      }
    }
  });
});
