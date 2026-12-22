// @ts-check
const { test, expect } = require('@playwright/test');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const URL = pathToFileURL(path.join(__dirname, '..', '..', 'index.html')).href;
const HIGHSCORE_KEY = 'pinball:v1:highscore';

// Ángulos de los flippers (js/table.js).
const LEFT = { rest: Math.PI / 6, up: -Math.PI / 6 };
const RIGHT = { rest: (5 * Math.PI) / 6, up: (7 * Math.PI) / 6 };
// Índices de flippers en getState().flippers: izquierdo, derecho inferior y superior.
const UPPER_ANGLES = RIGHT; // el superior se mueve como el derecho

// Pasos de carga del plunger con los que la bola, sin tocar los flippers,
// golpea un bumper antes de drenar (la simulación es determinista).
const SCORING_CHARGE_STEPS = 90;

// Pasos de carga con los que la bola, sin tocar los flippers, entra a la Rampa del Galeón.
const GALEON_CHARGE_STEPS = 100;

/** Abre el juego, detiene el bucle y devuelve la página lista para usar step(). */
async function openPaused(page) {
  await page.goto(URL);
  await page.evaluate(() => window.__pinball.pause());
  // El juego exige un paso con Espacio suelto; no depender de que haya corrido un fotograma.
  await page.evaluate(() => window.__pinball.step(1));
}

const getState = (page) => page.evaluate(() => window.__pinball.getState());
const step = (page, n) => page.evaluate((k) => window.__pinball.step(k), n);

/** Mantiene Espacio `chargeSteps` pasos, suelta y avanza hasta que la bola deja de estar en juego. */
async function launchAndDrain(page, chargeSteps) {
  // Un paso con Espacio suelto: el juego exige haberlo soltado antes de volver a cargar.
  await step(page, 1);
  await page.keyboard.down('Space');
  await step(page, chargeSteps);
  await page.keyboard.up('Space');
  await step(page, 1);
  const state = await page.evaluate(() => {
    let i = 0;
    while (window.__pinball.getState().phase === 'playing' && i < 8000) {
      window.__pinball.step(1);
      i++;
    }
    return window.__pinball.getState();
  });
  return state;
}

/** Juega 3 bolas; la primera puntúa. Termina en gameover. */
async function playFullGame(page) {
  await launchAndDrain(page, SCORING_CHARGE_STEPS);
  await launchAndDrain(page, 144);
  return launchAndDrain(page, 144);
}

test('abrir index.html con file:// no produce errores ni advertencias en consola', async ({ page }) => {
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  await page.goto(URL);
  await page.evaluate(() => window.__pinball.pause());
  await page.keyboard.press('ArrowLeft');
  await step(page, 120);
  expect(problems).toEqual([]);
});

test('se sirve sin servidor ni recursos externos (solo peticiones file://)', async ({ page }) => {
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(URL);
  await page.waitForLoadState('load');
  expect(requests.length).toBeGreaterThan(0);
  const outside = requests.filter((u) => !u.startsWith('file://'));
  expect(outside).toEqual([]);
});

const FLIPPER_KEYS = [
  { name: '←', key: 'ArrowLeft', idxs: [0], angles: LEFT },
  { name: 'Z', key: 'KeyZ', idxs: [0], angles: LEFT },
  { name: '→', key: 'ArrowRight', idxs: [1, 2], angles: RIGHT },
  { name: '/', key: 'Slash', idxs: [1, 2], angles: RIGHT }
];
const REST_ANGLES = [LEFT.rest, RIGHT.rest, UPPER_ANGLES.rest];

for (const f of FLIPPER_KEYS) {
  test(`mantener ${f.name} sube sus flippers y soltarlo los baja`, async ({ page }) => {
    await openPaused(page);
    const others = [0, 1, 2].filter((i) => !f.idxs.includes(i));

    let s = await getState(page);
    expect(s.flippers).toHaveLength(3);
    for (const i of f.idxs) expect(s.flippers[i].angle).toBeCloseTo(f.angles.rest, 5);

    await page.keyboard.down(f.key);
    await step(page, 30);
    s = await getState(page);
    for (const i of f.idxs) expect(s.flippers[i].angle).toBeCloseTo(f.angles.up, 5);
    for (const i of others) expect(s.flippers[i].angle).toBeCloseTo(REST_ANGLES[i], 5); // los demás no se mueven

    await page.keyboard.up(f.key);
    await step(page, 30);
    s = await getState(page);
    for (const i of f.idxs) expect(s.flippers[i].angle).toBeCloseTo(f.angles.rest, 5);
  });
}

test('mantener Espacio y soltar lanza la bola: ready -> playing', async ({ page }) => {
  await openPaused(page);
  let s = await getState(page);
  expect(s.phase).toBe('ready');
  const startY = s.ball.y;

  await page.keyboard.down('Space');
  await step(page, 30);
  expect((await getState(page)).phase).toBe('charging');

  await page.keyboard.up('Space');
  await step(page, 5);
  s = await getState(page);
  expect(s.phase).toBe('playing');
  expect(s.ball.y).toBeLessThan(startY);
  expect(s.ball.vy).toBeLessThan(0);
});

test('P pausa (la bola no se mueve con step) y P de nuevo reanuda', async ({ page }) => {
  await openPaused(page);
  await page.keyboard.down('Space');
  await step(page, 90);
  await page.keyboard.up('Space');
  await step(page, 10);
  expect((await getState(page)).phase).toBe('playing');

  await page.keyboard.press('KeyP');
  const paused = await getState(page);
  expect(paused.phase).toBe('paused');
  await step(page, 120);
  const after = await getState(page);
  expect(after.ball).toEqual(paused.ball);
  await expect(page.locator('#announce')).toHaveText('PAUSA');

  await page.keyboard.press('KeyP');
  expect((await getState(page)).phase).toBe('playing');
  await step(page, 5);
  expect((await getState(page)).ball).not.toEqual(paused.ball);
  await expect(page.locator('#announce')).toHaveText('');
});

test('tras perder 3 bolas aparece GAME OVER y Enter inicia una partida nueva', async ({ page }) => {
  await openPaused(page);

  let s = await launchAndDrain(page, 144);
  expect(s.phase).toBe('ready');
  expect(s.ballsLeft).toBe(2);
  s = await launchAndDrain(page, 144);
  expect(s.phase).toBe('ready');
  expect(s.ballsLeft).toBe(1);
  s = await launchAndDrain(page, 144);
  expect(s.phase).toBe('gameover');
  expect(s.ballsLeft).toBe(0);
  await expect(page.locator('#announce')).toHaveText('GAME OVER');

  await page.keyboard.press('Enter');
  s = await getState(page);
  expect(s.phase).toBe('ready');
  expect(s.score).toBe(0);
  expect(s.ballsLeft).toBe(3);
  await expect(page.locator('#announce')).toHaveText('');
});

test('si el puntaje final supera el récord, tras recargar el HUD muestra el nuevo récord', async ({ page }) => {
  await openPaused(page);
  await page.evaluate((k) => localStorage.removeItem(k), HIGHSCORE_KEY);
  await page.reload();
  await page.evaluate(() => window.__pinball.pause());

  const final = await playFullGame(page);
  expect(final.phase).toBe('gameover');
  expect(final.score).toBeGreaterThan(0);
  expect(final.highScore).toBe(final.score);
  expect(await page.evaluate((k) => localStorage.getItem(k), HIGHSCORE_KEY)).toBe(String(final.score));

  await page.reload();
  await page.evaluate(() => window.__pinball.pause());
  const reloaded = await getState(page);
  expect(reloaded.highScore).toBe(final.score);
  expect(reloaded.score).toBe(0);
  expect(reloaded.phase).toBe('ready');

  // El HUD (canvas) también lo dibuja: se comprueba que cambia al cambiar el récord.
  const hudWithRecord = await page.locator('#table').screenshot();
  await page.evaluate((k) => localStorage.setItem(k, '0'), HIGHSCORE_KEY);
  await page.reload();
  await page.evaluate(() => window.__pinball.pause());
  const hudWithoutRecord = await page.locator('#table').screenshot();
  expect(hudWithRecord.equals(hudWithoutRecord)).toBe(false);
});

test('con localStorage bloqueado el juego arranca y es jugable', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new Error('bloqueado'); };
    Storage.prototype.setItem = () => { throw new Error('bloqueado'); };
  });
  await openPaused(page);
  let s = await getState(page);
  expect(s.phase).toBe('ready');
  expect(s.highScore).toBe(0);

  s = await launchAndDrain(page, SCORING_CHARGE_STEPS);
  expect(s.ballsLeft).toBe(2);
  expect(s.score).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('step(n) es determinista: mismas entradas, mismo getState()', async ({ browser }) => {
  async function run() {
    const context = await browser.newContext({ viewport: { width: 700, height: 950 } });
    const page = await context.newPage();
    await openPaused(page);
    await page.keyboard.down('Space');
    await step(page, 100);
    await page.keyboard.up('Space');
    await step(page, 20);
    await page.keyboard.down('ArrowLeft');
    await step(page, 150);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.down('Slash');
    await step(page, 200);
    const s = await getState(page);
    await context.close();
    return s;
  }
  const a = await run();
  const b = await run();
  expect(a).toEqual(b);
  expect(a.phase !== 'ready' || a.ballsLeft < 3).toBe(true); // la partida sí avanzó
});

test('la mesa pirata arranca con todo apagado y la capa en base', async ({ page }) => {
  await openPaused(page);
  const s = await getState(page);
  expect(s.rollovers).toEqual([false, false, false]);
  expect(s.letters).toEqual({ P: false, I: false, R: false, A: false, T: false, A2: false });
  expect(s.dropTargets).toEqual([true, true, true]);
  expect(s.saucer).toEqual({ holding: false, msLeft: 0 });
  expect(s.layer).toBe('base');
});

test('se puede completar una rampa: la capa pasa a ramp:galeon y vuelve a base al salir', async ({ page }) => {
  await openPaused(page);
  await step(page, 1);
  await page.keyboard.down('Space');
  await step(page, GALEON_CHARGE_STEPS);
  await page.keyboard.up('Space');
  await step(page, 1);

  // Avanza hasta entrar a la rampa y luego hasta salir de ella.
  const result = await page.evaluate(() => {
    const pb = window.__pinball;
    let entered = null, scoreIn = 0, n = 0;
    while (pb.getState().phase === 'playing' && n < 8000) {
      pb.step(1); n++;
      const s = pb.getState();
      if (entered === null && s.layer !== 'base') { entered = s.layer; scoreIn = s.score; }
      if (entered !== null && s.layer === 'base') return { entered, scoreIn, scoreOut: s.score };
    }
    return { entered, scoreIn, scoreOut: null };
  });
  expect(result.entered).toBe('ramp:galeon');
  expect(result.scoreOut).toBe(result.scoreIn + 750);
  expect((await getState(page)).layer).toBe('base');
});

test('la cueva retiene la bola (saucer.holding) y la libera', async ({ page }) => {
  await openPaused(page);
  await step(page, 1);
  await page.keyboard.down('Space');
  await step(page, GALEON_CHARGE_STEPS); // la salida del Galeón cae en la cueva
  await page.keyboard.up('Space');
  await step(page, 1);
  const r = await page.evaluate(() => {
    const pb = window.__pinball;
    let held = 0, wasHolding = false, n = 0;
    while (pb.getState().phase === 'playing' && n < 8000) {
      pb.step(1); n++;
      const s = pb.getState();
      if (s.saucer.holding) { held++; wasHolding = true; }
      else if (wasHolding) return { held, released: true };
    }
    return { held, released: false };
  });
  expect(r.held).toBeGreaterThan(100); // ~1 s a 120 Hz
  expect(r.released).toBe(true);
});
