'use strict';

const test = require('node:test');
const assert = require('node:assert');
const P = require('../../js/physics.js');

const R = 10;
const DT = 1 / 120;
const MAX_SPEED = 2200;

test('integrate avanza posición y velocidad con la gravedad', () => {
  const ball = { x: 0, y: 0, vx: 0, vy: 0 };
  P.integrate(ball, 0, 1500, DT);
  assert.ok(ball.vy > 0);
  assert.ok(ball.y > 0);
});

test('limitSpeed acota el módulo y conserva la dirección', () => {
  const ball = { x: 0, y: 0, vx: 3000, vy: 4000 };
  P.limitSpeed(ball, MAX_SPEED);
  assert.ok(Math.abs(Math.hypot(ball.vx, ball.vy) - MAX_SPEED) < 1e-6);
  assert.ok(Math.abs(ball.vy / ball.vx - 4 / 3) < 1e-9);
});

test('limitSpeed no toca una velocidad menor al límite', () => {
  const ball = { x: 0, y: 0, vx: 30, vy: 40 };
  P.limitSpeed(ball, MAX_SPEED);
  assert.strictEqual(ball.vx, 30);
  assert.strictEqual(ball.vy, 40);
});

test('rebote en pared: invierte la normal con la restitución', () => {
  const floor = { a: { x: 0, y: 100 }, b: { x: 200, y: 100 } };
  const ball = { x: 100, y: 95, vx: 40, vy: 200 };
  const hit = P.collideCircleSegment(ball, R, floor.a, floor.b, 0.5);
  assert.ok(hit);
  assert.ok(Math.abs(ball.vy - -100) < 1e-9);
  assert.strictEqual(ball.vx, 40);
  assert.ok(ball.y <= 100 - R + 1e-9);
});

test('sin contacto devuelve null y no modifica la bola', () => {
  const ball = { x: 100, y: 50, vx: 0, vy: 100 };
  const hit = P.collideCircleSegment(ball, R, { x: 0, y: 100 }, { x: 200, y: 100 }, 0.5);
  assert.strictEqual(hit, null);
  assert.deepStrictEqual(ball, { x: 100, y: 50, vx: 0, vy: 100 });
});

test('rebote en círculo: sale por la normal con la restitución', () => {
  const bumper = { x: 100, y: 100, r: 30 };
  const ball = { x: 100, y: 62, vx: 0, vy: 300 };
  const hit = P.collideCircleCircle(ball, R, bumper, 0.5, 0);
  assert.ok(hit);
  assert.ok(Math.abs(ball.vy - -150) < 1e-9);
  assert.ok(Math.hypot(ball.x - bumper.x, ball.y - bumper.y) >= R + bumper.r - 1e-9);
});

test('el kick garantiza una velocidad mínima de salida', () => {
  const bumper = { x: 100, y: 100, r: 30 };
  const ball = { x: 100, y: 62, vx: 0, vy: 10 };
  P.collideCircleCircle(ball, R, bumper, 0.5, 400);
  assert.ok(Math.abs(ball.vy - -400) < 1e-9);
});

test('una bola que se aleja no recibe rebote', () => {
  const bumper = { x: 100, y: 100, r: 30 };
  const ball = { x: 100, y: 62, vx: 0, vy: -50 };
  P.collideCircleCircle(ball, R, bumper, 0.5, 0);
  assert.strictEqual(ball.vy, -50);
});

// Avanza un frame de 1/120 s con sub-pasos y colisiones contra los segmentos.
function stepFrame(ball, segments) {
  const n = P.subSteps(ball, DT, R);
  const h = DT / n;
  for (let i = 0; i < n; i++) {
    P.integrate(ball, 0, 0, h);
    for (const s of segments) P.collideCircleSegment(ball, R, s.a, s.b, 0.5);
    P.limitSpeed(ball, MAX_SPEED);
  }
}

test('a maxBallSpeed la bola no atraviesa un segmento (sin túnel)', () => {
  const wall = { a: { x: 0, y: 500 }, b: { x: 600, y: 500 } };
  const ball = { x: 300, y: 100, vx: 0, vy: MAX_SPEED };
  for (let i = 0; i < 240; i++) {
    stepFrame(ball, [wall]);
    assert.ok(ball.y < 500, `la bola cruzó la pared en el frame ${i}: y=${ball.y}`);
  }
});

test('a maxBallSpeed en diagonal no atraviesa una pared inclinada', () => {
  const wall = { a: { x: 0, y: 600 }, b: { x: 600, y: 400 } };
  const ball = { x: 100, y: 100, vx: MAX_SPEED * 0.6, vy: MAX_SPEED * 0.8 };
  const side = (p) => (wall.b.x - wall.a.x) * (p.y - wall.a.y) - (wall.b.y - wall.a.y) * (p.x - wall.a.x);
  const initialSign = Math.sign(side(ball));
  for (let i = 0; i < 120; i++) {
    stepFrame(ball, [wall]);
    if (ball.x > 0 && ball.x < 600) {
      assert.strictEqual(Math.sign(side(ball)), initialSign, `cruzó en el frame ${i}`);
    }
  }
});

test('subSteps crece con la velocidad y es al menos 1', () => {
  assert.strictEqual(P.subSteps({ vx: 0, vy: 0 }, DT, R), 1);
  assert.ok(P.subSteps({ vx: 0, vy: MAX_SPEED }, DT, R) > 1);
});
