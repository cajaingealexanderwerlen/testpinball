'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createAudio } = require('../../js/audio.js');

// AudioContext falso que cuenta osciladores y contextos creados.
function makeFake() {
  const counts = { contexts: 0, oscillators: 0, started: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  class FakeAudioContext {
    constructor() {
      counts.contexts++;
      this.currentTime = 0;
      this.state = 'running';
      this.destination = {};
    }
    createGain() { return { gain: param(), connect() {} }; }
    createOscillator() {
      counts.oscillators++;
      return {
        type: '', frequency: param(), connect() {},
        start() { counts.started++; }, stop() {}
      };
    }
  }
  return { FakeAudioContext, counts };
}

test('con audio silenciado no se crea ningún oscilador', () => {
  const { FakeAudioContext, counts } = makeFake();
  const audio = createAudio(FakeAudioContext, () => true);
  audio.unlock();
  audio.effects.forEach((name) => assert.strictEqual(audio.play(name), false));
  assert.strictEqual(counts.oscillators, 0);
});

test('sin silenciar, cada efecto crea al menos un oscilador', () => {
  const { FakeAudioContext, counts } = makeFake();
  const audio = createAudio(FakeAudioContext, () => false);
  audio.unlock();
  audio.effects.forEach((name) => {
    const before = counts.oscillators;
    assert.strictEqual(audio.play(name), true, name);
    assert.ok(counts.oscillators > before, `${name} no creó osciladores`);
  });
  assert.strictEqual(counts.started, counts.oscillators);
});

test('existen los efectos de la spec 01 y los piratas de la spec 02', () => {
  const audio = createAudio(undefined, () => false);
  ['flipper', 'bumper', 'slingshot', 'launch', 'lost', 'gameover',
    'cannon', 'coins', 'wood', 'bell', 'whoosh'].forEach((n) => {
    assert.ok(audio.effects.includes(n), n);
  });
});

test('cada evento pirata nuevo crea al menos un oscilador si no está silenciado', () => {
  ['cannon', 'coins', 'wood', 'bell', 'whoosh', 'gameover'].forEach((name) => {
    const { FakeAudioContext, counts } = makeFake();
    const audio = createAudio(FakeAudioContext, () => false);
    audio.unlock();
    assert.strictEqual(audio.play(name), true, name);
    assert.ok(counts.oscillators >= 1, `${name} no creó osciladores`);
  });
});

test('la melodía de game over tiene varias notas', () => {
  const { FakeAudioContext, counts } = makeFake();
  const audio = createAudio(FakeAudioContext, () => false);
  audio.unlock();
  audio.play('gameover');
  assert.ok(counts.oscillators >= 5);
});

test('los eventos piratas silenciados no crean osciladores', () => {
  const { FakeAudioContext, counts } = makeFake();
  const audio = createAudio(FakeAudioContext, () => true);
  audio.unlock();
  ['cannon', 'coins', 'wood', 'bell', 'whoosh'].forEach((n) => assert.strictEqual(audio.play(n), false));
  assert.strictEqual(counts.oscillators, 0);
});

test('el AudioContext no se crea hasta unlock()', () => {
  const { FakeAudioContext, counts } = makeFake();
  const audio = createAudio(FakeAudioContext, () => false);
  assert.strictEqual(counts.contexts, 0);
  assert.strictEqual(audio.play('bumper'), false); // sin gesto previo no suena
  assert.strictEqual(counts.oscillators, 0);
  audio.unlock();
  audio.unlock();
  assert.strictEqual(counts.contexts, 1);
});

test('si no hay AudioContext o falla al crearse, no lanza y no suena', () => {
  const none = createAudio(undefined, () => false);
  assert.doesNotThrow(() => none.unlock());
  assert.strictEqual(none.play('bumper'), false);

  const broken = createAudio(class { constructor() { throw new Error('bloqueado'); } }, () => false);
  assert.doesNotThrow(() => broken.unlock());
  assert.strictEqual(broken.play('bumper'), false);
});

test('el silencio se evalúa en cada reproducción', () => {
  const { FakeAudioContext, counts } = makeFake();
  let muted = false;
  const audio = createAudio(FakeAudioContext, () => muted);
  audio.unlock();
  assert.strictEqual(audio.play('flipper'), true);
  const n = counts.oscillators;
  muted = true;
  assert.strictEqual(audio.play('flipper'), false);
  assert.strictEqual(counts.oscillators, n);
});
