// @ts-check
const { test, expect } = require('@playwright/test');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const URL = pathToFileURL(path.join(__dirname, '..', '..', 'index.html')).href;
const HIGHSCORE_KEY = 'pinball:v1:highscore';

// Ángulos de los flippers (js/table.js).
const LEFT = { rest: Math.PI / 6, up: -Math.PI / 6 };
const RIGHT = { rest: (5 * Math.PI) / 6, up: (7 * Math.PI) / 6 };

// Pasos de carga del plunger con los que la bola, sin tocar los flippers,
// golpea un bumper antes de drenar (la simulación es determinista).
const SCORING_CHARGE_STEPS = 90;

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
  { name: '←', key: 'ArrowLeft', idx: 0, angles: LEFT },
  { name: 'Z', key: 'KeyZ', idx: 0, angles: LEFT },
  { name: '→', key: 'ArrowRight', idx: 1, angles: RIGHT },
  { name: '/', key: 'Slash', idx: 1, angles: RIGHT }
];

for (const f of FLIPPER_KEYS) {
  test(`mantener ${f.name} sube su flipper y soltarlo lo baja`, async ({ page }) => {
    await openPaused(page);
    const other = 1 - f.idx;
    const otherRest = f.idx === 0 ? RIGHT.rest : LEFT.rest;

    let s = await getState(page);
    expect(s.flippers[f.idx].angle).toBeCloseTo(f.angles.rest, 5);

    await page.keyboard.down(f.key);
    await step(page, 30);
    s = await getState(page);
    expect(s.flippers[f.idx].angle).toBeCloseTo(f.angles.up, 5);
    expect(s.flippers[other].angle).toBeCloseTo(otherRest, 5); // el otro no se mueve

    await page.keyboard.up(f.key);
    await step(page, 30);
    s = await getState(page);
    expect(s.flippers[f.idx].angle).toBeCloseTo(f.angles.rest, 5);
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
