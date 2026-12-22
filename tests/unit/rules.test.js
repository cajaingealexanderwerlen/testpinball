'use strict';

const test = require('node:test');
const assert = require('node:assert');
const R = require('../../js/rules.js');
const { TABLE } = require('../../js/table.js');

const BUMPER = TABLE.bumpers[0].points;
const SLING = TABLE.slingshots[0].points;

function inPlay(highScore) {
  const s = R.createGameState(highScore);
  assert.ok(R.startCharging(s));
  assert.ok(R.launch(s));
  return s;
}

test('estado inicial: ready, 0 puntos, 3 bolas', () => {
  const s = R.createGameState(0);
  assert.strictEqual(s.phase, 'ready');
  assert.strictEqual(s.score, 0);
  assert.strictEqual(s.ballsLeft, 3);
  assert.strictEqual(s.highScore, 0);
  assert.strictEqual(s.muted, false);
});

test('el récord inicial inválido se normaliza a 0', () => {
  assert.strictEqual(R.createGameState(-5).highScore, 0);
  assert.strictEqual(R.createGameState(NaN).highScore, 0);
  assert.strictEqual(R.createGameState(1200).highScore, 1200);
});

test('transiciones válidas: ready -> charging -> playing', () => {
  const s = R.createGameState(0);
  assert.ok(R.startCharging(s));
  assert.strictEqual(s.phase, 'charging');
  assert.ok(R.launch(s));
  assert.strictEqual(s.phase, 'playing');
});

test('transiciones inválidas no cambian el estado', () => {
  const s = R.createGameState(0);
  const before = JSON.stringify(s);
  assert.strictEqual(R.launch(s), false);       // ready -> playing sin cargar
  assert.strictEqual(R.loseBall(s), false);     // perder bola sin jugar
  assert.strictEqual(R.addScore(s, 100), false);// puntos fuera de juego
  assert.strictEqual(R.restart(s), false);      // reiniciar sin game over
  assert.strictEqual(R.recallBall(s), false);
  assert.strictEqual(JSON.stringify(s), before);

  R.startCharging(s);
  assert.strictEqual(R.startCharging(s), false);
  assert.strictEqual(s.phase, 'charging');
});

test('un bumper suma exactamente 100 y un slingshot exactamente 10', () => {
  assert.strictEqual(BUMPER, 100);
  assert.strictEqual(SLING, 10);
  const s = inPlay(0);
  R.addScore(s, BUMPER);
  assert.strictEqual(s.score, 100);
  R.addScore(s, SLING);
  assert.strictEqual(s.score, 110);
});

test('perder la 1.ª o la 2.ª bola lleva a ready con una bola menos', () => {
  const s = inPlay(0);
  assert.ok(R.loseBall(s));
  assert.strictEqual(s.phase, 'ready');
  assert.strictEqual(s.ballsLeft, 2);

  R.startCharging(s);
  R.launch(s);
  assert.ok(R.loseBall(s));
  assert.strictEqual(s.phase, 'ready');
  assert.strictEqual(s.ballsLeft, 1);
});

test('perder la 3.ª bola lleva a gameover', () => {
  const s = inPlay(0);
  R.loseBall(s);
  R.startCharging(s); R.launch(s); R.loseBall(s);
  R.startCharging(s); R.launch(s);
  assert.ok(R.loseBall(s));
  assert.strictEqual(s.phase, 'gameover');
  assert.strictEqual(s.ballsLeft, 0);
});

test('el puntaje se conserva al perder una bola', () => {
  const s = inPlay(0);
  R.addScore(s, 300);
  R.loseBall(s);
  assert.strictEqual(s.score, 300);
  R.startCharging(s); R.launch(s);
  R.addScore(s, 100);
  assert.strictEqual(s.score, 400);
});

test('reiniciar tras gameover pone el puntaje en 0, 3 bolas y conserva el récord', () => {
  const s = inPlay(50);
  R.addScore(s, 500);
  R.loseBall(s);
  R.startCharging(s); R.launch(s); R.loseBall(s);
  R.startCharging(s); R.launch(s); R.loseBall(s);
  assert.strictEqual(s.phase, 'gameover');
  assert.strictEqual(s.highScore, 500);
  assert.ok(R.restart(s));
  assert.strictEqual(s.phase, 'ready');
  assert.strictEqual(s.score, 0);
  assert.strictEqual(s.ballsLeft, 3);
  assert.strictEqual(s.highScore, 500);
});

test('el récord no baja si la partida no lo supera', () => {
  const s = inPlay(1000);
  R.addScore(s, 100);
  R.loseBall(s);
  R.startCharging(s); R.launch(s); R.loseBall(s);
  R.startCharging(s); R.launch(s); R.loseBall(s);
  assert.strictEqual(s.highScore, 1000);
});

test('pausa: playing <-> paused y vuelve a la misma fase', () => {
  const s = inPlay(0);
  assert.ok(R.togglePause(s));
  assert.strictEqual(s.phase, 'paused');
  assert.strictEqual(R.addScore(s, 100), false);
  assert.strictEqual(R.loseBall(s), false);
  assert.ok(R.togglePause(s));
  assert.strictEqual(s.phase, 'playing');

  const r = R.createGameState(0);
  R.togglePause(r);
  R.togglePause(r);
  assert.strictEqual(r.phase, 'ready');
});

test('no se puede pausar en gameover', () => {
  const s = inPlay(0);
  R.loseBall(s);
  R.startCharging(s); R.launch(s); R.loseBall(s);
  R.startCharging(s); R.launch(s); R.loseBall(s);
  assert.strictEqual(R.togglePause(s), false);
  assert.strictEqual(s.phase, 'gameover');
});

test('recallBall devuelve playing a ready sin perder bola', () => {
  const s = inPlay(0);
  assert.ok(R.recallBall(s));
  assert.strictEqual(s.phase, 'ready');
  assert.strictEqual(s.ballsLeft, 3);
});

test('toggleMute alterna muted en cualquier fase', () => {
  const s = R.createGameState(0);
  assert.ok(R.toggleMute(s));
  assert.strictEqual(s.muted, true);
  R.startCharging(s); R.launch(s); R.togglePause(s);
  assert.ok(R.toggleMute(s));
  assert.strictEqual(s.muted, false);
  assert.strictEqual(s.phase, 'paused');
});
