'use strict';

const test = require('node:test');
const assert = require('node:assert');
const P = require('../../js/physics.js');
const { TABLE } = require('../../js/table.js');

const R = TABLE.ballRadius;
const DT = TABLE.fixedDt;
const E = 0.4;
const speedOf = (b) => Math.hypot(b.vx, b.vy);

// Un frame de simulación con sub-pasos; devuelve la velocidad de impacto del
// primer contacto con el flipper (o null si no hubo).
function stepFrame(ball, def, state, onHit) {
  const n = P.subSteps(ball, DT, R, P.flipperTipSpeed(def));
  const h = DT / n;
  for (let i = 0; i < n; i++) {
    P.updateFlipper(def, state, h);
    P.integrate(ball, 0, 0, h);
    const before = speedOf(ball);
    if (P.collideFlipper(ball, R, def, state, E) && onHit) onHit(before);
    P.limitSpeed(ball, TABLE.maxBallSpeed);
  }
}

const left = TABLE.flippers[0];
const right = TABLE.flippers[1];

test('updateFlipper sube hasta upAngle, se detiene y vuelve a restAngle', () => {
  const st = P.createFlipperState(left);
  assert.strictEqual(st.angle, left.restAngle);
  st.pressed = true;
  for (let i = 0; i < 60; i++) P.updateFlipper(left, st, DT);
  assert.strictEqual(st.angle, left.upAngle);
  assert.strictEqual(st.angularVelocity, 0);
  st.pressed = false;
  for (let i = 0; i < 60; i++) P.updateFlipper(left, st, DT);
  assert.strictEqual(st.angle, left.restAngle);
});

test('el flipper derecho sube en sentido contrario al izquierdo', () => {
  const st = P.createFlipperState(right);
  st.pressed = true;
  P.updateFlipper(right, st, DT);
  assert.ok(st.angularVelocity > 0);
  const stL = P.createFlipperState(left);
  stL.pressed = true;
  P.updateFlipper(left, stL, DT);
  assert.ok(stL.angularVelocity < 0);
});

test('una bola golpeada por un flipper en movimiento sale más rápido que al impactar', () => {
  TABLE.flippers.forEach((def) => {
    const st = P.createFlipperState(def);
    st.pressed = true;
    // Punto a 60 px del pivote sobre el flipper en reposo, y normal hacia arriba.
    const seg = P.flipperSegment(def, st);
    const ux = (seg.b.x - seg.a.x) / def.length;
    const uy = (seg.b.y - seg.a.y) / def.length;
    let nx = uy, ny = -ux;
    if (ny > 0) { nx = -nx; ny = -ny; }
    const gap = R + P.FLIPPER_HALF_WIDTH + 4;
    const ball = {
      x: seg.a.x + ux * 60 + nx * gap,
      y: seg.a.y + uy * 60 + ny * gap,
      vx: 0,
      vy: 200
    };
    let impact = null;
    for (let i = 0; i < 30 && impact === null; i++) {
      stepFrame(ball, def, st, (s) => { if (impact === null) impact = s; });
    }
    assert.ok(impact !== null, `la bola no tocó el flipper ${def.side}`);
    const out = speedOf(ball);
    assert.ok(out > impact, `flipper ${def.side}: salida ${out} <= impacto ${impact}`);
  });
});

test('una bola a maxBallSpeed no atraviesa un flipper en reposo', () => {
  TABLE.flippers.forEach((def) => {
    const st = P.createFlipperState(def);
    const seg = P.flipperSegment(def, st);
    const mid = { x: (seg.a.x + seg.b.x) / 2, y: (seg.a.y + seg.b.y) / 2 };
    const ball = { x: mid.x, y: mid.y - 300, vx: 0, vy: TABLE.maxBallSpeed };
    for (let i = 0; i < 60; i++) {
      stepFrame(ball, def, st);
      assert.ok(ball.y < mid.y + 1, `${def.side}: la bola cruzó el flipper en el frame ${i}`);
    }
  });
});

test('una bola a maxBallSpeed no atraviesa un flipper que sube', () => {
  TABLE.flippers.forEach((def) => {
    const st = P.createFlipperState(def);
    st.pressed = true;
    const seg = P.flipperSegment(def, st);
    const mid = { x: (seg.a.x + seg.b.x) / 2, y: (seg.a.y + seg.b.y) / 2 };
    const ball = { x: mid.x, y: mid.y - 120, vx: 0, vy: TABLE.maxBallSpeed };
    for (let i = 0; i < 60; i++) {
      stepFrame(ball, def, st);
      assert.ok(ball.y < def.pivot.y + def.length, `${def.side}: la bola cruzó el flipper (frame ${i})`);
    }
  });
});

test('hay 3 flippers y el superior se mueve igual que el derecho', () => {
  assert.strictEqual(TABLE.flippers.length, 3);
  const upper = TABLE.flippers[2];
  assert.strictEqual(upper.upper, true);
  assert.strictEqual(upper.side, 'right');
  const st = P.createFlipperState(upper);
  st.pressed = true;
  for (let i = 0; i < 60; i++) P.updateFlipper(upper, st, DT);
  assert.strictEqual(st.angle, upper.upAngle);
});
