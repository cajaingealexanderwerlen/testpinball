# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proyecto

Pinball de una mesa en `<canvas>` 2D, jugable abriendo `index.html` con doble clic (`file://`). **Sin build, sin servidor, sin dependencias en runtime.** Código y docs están en español. El diseño y las decisiones de alcance están en `specs/01-pinball-web-local.md`.

## Comandos

- `npm test` — tests unitarios (`node --test tests/unit`), sin instalar nada.
- Un solo archivo: `node --test tests/unit/physics.test.js`. Un solo test: `node --test --test-name-pattern="limitSpeed" tests/unit`.
- `npm run test:e2e` — Playwright (Chromium, abre `index.html` por `file://`). Requiere `npm install` y `npx playwright install chromium`.
- Un solo E2E: `npx playwright test -g "texto del test"`.
- CI (`.github/workflows/tests.yml`) corre ambos en PRs y push a `main`.

## Arquitectura

- **Scripts clásicos, no módulos ES** (los módulos no cargan con `file://`). Cada `js/*.js` es una IIFE que cuelga su API en `globalThis.Pinball` y, además, hace `module.exports` si existe `module`, para poder testearla en Node con `require`. Los archivos nuevos deben seguir ese patrón UMD-lite y agregarse a `index.html` **en orden de dependencia** (`physics`, `assets`, `table`, `input`, `rules`, `storage`, `audio`, `game`).
- **Lógica pura separada del dibujo/DOM**: `physics.js` (integración, colisiones círculo-segmento/círculo-círculo, flippers, plunger), `rules.js` (puntaje, bolas, game over), `storage.js` (récord en `localStorage` con fallback en memoria), `input.js`, `assets.js` (carga de los SVG de `assets/`, nunca lanza), `audio.js` (Web Audio sintetizado, sin archivos) y `table.js` (geometría de la mesa pirata en `TABLE` + funciones de dibujo). Todo eso es testeable en Node.
- `js/game.js` es el único que toca DOM/canvas y orquesta el bucle: paso fijo a 120 Hz con acumulador (`TABLE.fixedDt`, `maxStepsPerFrame`) y sub-pasos contra el efecto túnel. Los parámetros de la mesa (flippers, plunger, radio de bola) viven en `TABLE` de `table.js`.
- **Hook de pruebas** `window.__pinball` (congelado): `getState()`, `step(n)`, `pause()`. La simulación es determinista, así que los E2E pausan el bucle y avanzan con `step(n)` en lugar de depender de tiempos reales. Los E2E (`tests/e2e/pinball.spec.js`) dependen de valores concretos como los ángulos de los flippers de `table.js` y `SCORING_CHARGE_STEPS`; si cambias la geometría/física, revisa esas constantes.
- Clave de `localStorage` del récord: `pinball:v1:highscore`.

- **Mesa pirata (spec 02):** el arte vive en `assets/*.svg` (se dibuja con `drawImage`; si falta uno, la física no cambia). El aspecto 2.5D es solo presentación (sombras en `table.js`/`game.js`). Las rampas son una capa lógica (`tableState.layer`), sin física 3D. `tests/helpers/load-game.js` carga `game.js` en Node con un DOM falso para simular partidas en `tests/unit/game-sim.test.js`.

## Flujo de specs

El trabajo se organiza en `specs/NN-slug.md` (config en `specs/.spec-config.yml`: crea rama `spec-NN-slug` automáticamente y no commitea por paso). Lo marcado "Out of scope" en la spec 01 (multibola, táctil, tilt, etc.) es para specs futuras.
