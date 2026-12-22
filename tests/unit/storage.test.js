'use strict';

const test = require('node:test');
const assert = require('node:assert');
const S = require('../../js/storage.js');

// localStorage falso en memoria.
function fakeStorage(initial) {
  const data = Object.assign({}, initial);
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); }
  };
}

const store = (ls) => S.createHighScoreStore(() => ls);
const KEY = 'pinball:v1:highscore';

test('la clave es exactamente pinball:v1:highscore', () => {
  assert.strictEqual(S.HIGHSCORE_KEY, 'pinball:v1:highscore');
});

test('loadHighScore devuelve el valor guardado', () => {
  assert.strictEqual(store(fakeStorage({ [KEY]: '1500' })).loadHighScore(), 1500);
});

test('loadHighScore devuelve 0 con valor ausente', () => {
  assert.strictEqual(store(fakeStorage()).loadHighScore(), 0);
});

test('loadHighScore devuelve 0 con valor no numérico', () => {
  ['abc', '', '12abc', 'NaN', 'null', '1.5', '1e3'].forEach((v) => {
    assert.strictEqual(store(fakeStorage({ [KEY]: v })).loadHighScore(), 0, `valor ${JSON.stringify(v)}`);
  });
});

test('loadHighScore devuelve 0 con valor negativo', () => {
  assert.strictEqual(store(fakeStorage({ [KEY]: '-300' })).loadHighScore(), 0);
});

test('loadHighScore devuelve 0 si localStorage lanza al leer', () => {
  const s = S.createHighScoreStore(() => { throw new Error('bloqueado'); });
  assert.strictEqual(s.loadHighScore(), 0);
  const s2 = S.createHighScoreStore(() => ({ getItem() { throw new Error('x'); } }));
  assert.strictEqual(s2.loadHighScore(), 0);
});

test('saveHighScore escribe el entero en texto decimal', () => {
  const ls = fakeStorage();
  const s = store(ls);
  s.saveHighScore(2300);
  assert.strictEqual(ls.data[KEY], '2300');
  assert.strictEqual(s.loadHighScore(), 2300);
});

test('saveHighScore no lanza si localStorage falla al escribir y el valor sigue en memoria', () => {
  const ls = { getItem: () => null, setItem() { throw new Error('cuota'); } };
  const s = store(ls);
  assert.doesNotThrow(() => s.saveHighScore(900));
  // getItem devuelve null (ausente) pero el valor sigue disponible en memoria.
  assert.strictEqual(s.loadHighScore(), 900);
});

test('con localStorage inaccesible el valor guardado sigue disponible en memoria', () => {
  const s = S.createHighScoreStore(() => { throw new Error('bloqueado'); });
  assert.doesNotThrow(() => s.saveHighScore(750));
  assert.strictEqual(s.loadHighScore(), 750);
});

test('saveHighScore normaliza valores inválidos a 0 o entero', () => {
  const ls = fakeStorage();
  const s = store(ls);
  s.saveHighScore(-5);
  assert.strictEqual(ls.data[KEY], '0');
  s.saveHighScore(12.9);
  assert.strictEqual(ls.data[KEY], '12');
  s.saveHighScore(NaN);
  assert.strictEqual(ls.data[KEY], '0');
});
