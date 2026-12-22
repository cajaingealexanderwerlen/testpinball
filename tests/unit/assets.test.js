'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createAssets } = require('../../js/assets.js');

// Image falso: `outcomes` decide por ruta si carga ('ok') o falla ('error').
function makeFakeImage(outcomes) {
  const created = [];
  class FakeImage {
    constructor() { created.push(this); }
    set src(v) {
      this._src = v;
      const result = outcomes[v];
      // Asíncrono, como un Image real.
      queueMicrotask(() => {
        if (result === 'ok' && this.onload) this.onload();
        else if (this.onerror) this.onerror();
      });
    }
    get src() { return this._src; }
  }
  return { FakeImage, created };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

test('una imagen que carga bien se devuelve con get', async () => {
  const { FakeImage } = makeFakeImage({ 'a.svg': 'ok' });
  const assets = createAssets(FakeImage, { a: 'a.svg' });
  assert.strictEqual(assets.get('a'), null); // aún no cargó
  await tick();
  assert.ok(assets.get('a'));
  assert.strictEqual(assets.loadedCount(), 1);
});

test('una imagen que falla no lanza: get devuelve null y el resto sigue funcionando', async () => {
  const { FakeImage } = makeFakeImage({ 'a.svg': 'error', 'b.svg': 'ok' });
  let updates = 0;
  const assets = createAssets(FakeImage, { a: 'a.svg', b: 'b.svg' }, () => { updates++; });
  await tick();
  assert.doesNotThrow(() => assets.get('a'));
  assert.strictEqual(assets.get('a'), null);
  assert.ok(assets.get('b'));
  assert.strictEqual(assets.failedCount(), 1);
  assert.strictEqual(assets.pendingCount(), 0);
  assert.strictEqual(updates, 2);
});

test('get de un nombre desconocido devuelve null sin lanzar', () => {
  const { FakeImage } = makeFakeImage({});
  const assets = createAssets(FakeImage, {});
  assert.strictEqual(assets.get('nada'), null);
});

test('sin constructor de Image (o con uno que lanza) no lanza', () => {
  assert.doesNotThrow(() => createAssets(undefined, { a: 'a.svg' }));
  const none = createAssets(undefined, { a: 'a.svg' });
  assert.strictEqual(none.get('a'), null);

  const Broken = class { constructor() { throw new Error('sin imágenes'); } };
  assert.doesNotThrow(() => createAssets(Broken, { a: 'a.svg' }));
});

test('un onUpdate que lanza no rompe el cargador', async () => {
  const { FakeImage } = makeFakeImage({ 'a.svg': 'ok', 'b.svg': 'ok' });
  const assets = createAssets(FakeImage, { a: 'a.svg', b: 'b.svg' }, () => { throw new Error('x'); });
  await tick();
  assert.strictEqual(assets.loadedCount(), 2);
});
