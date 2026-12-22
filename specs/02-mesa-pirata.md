# SPEC 02 — Mesa pirata completa (arte, layout, targets, rampas y audio)

> **Status:** Approved
> **Depends on:** SPEC 01
> **Date:** 2026-12-22
> **Objective:** Rehacer la mesa única como un pinball de temática pirata, con arte SVG propio, un layout denso de 600×900 con targets, rampas/órbitas, cueva-saucer y flipper superior, y audio sintetizado pirata, sin tocar el modelo de una sola bola.

---

## Por qué existe esta spec

La spec 01 dejó una mesa funcional pero mínima (3 bumpers, 2 slingshots, 2 flippers, colores planos). El pedido original abarca también misiones, multiplicador, multibola y bola extra. Son más de cuatro dominios (física, reglas, arte, audio), así que se divide en dos:

- **Esta spec (02):** todo lo que se ve y se toca en la mesa (arte, geometría, targets, rampas, saucer, audio) y su puntaje directo.
- **Spec 03 (futura):** misiones, multiplicador de bonus, multibola y bola extra. Se apoya en los targets, rampas y eventos que deja esta spec.

---

## Scope

**In:**

- Mesa de **una sola pantalla de 600×900** (sin scroll ni cámara). Los elementos se hacen más pequeños si hace falta; `ballRadius` baja de 10 a 9 y los flippers se reajustan.
- Temática pirata con zonas nombradas, de arriba abajo:
  - **Nido del Vigía:** 3 carriles superiores (rollovers) bajo el arco.
  - **Isla de la Calavera:** 4 bumpers ("barriles") agrupados.
  - **Banco de la Tripulación:** 6 stand-up targets con las letras P-I-R-A-T-A.
  - **Cañones:** banco de 3 drop targets.
  - **Cueva del Tesoro:** un saucer que retiene la bola 1 s y la expulsa.
  - **Rampa del Galeón:** rampa elevada (entrada a la derecha, salida arriba a la izquierda).
  - **Órbita del Puerto:** órbita elevada que sale del canal izquierdo y baja por el derecho.
  - **Zona inferior:** 2 slingshots, 2 canales laterales (inlane/outlane) y 2 flippers inferiores, más **1 flipper superior** a la derecha, que usa la misma tecla que el flipper derecho.
- Capas de rampa: la bola puede circular por una **capa elevada** (entra por una boca, no colisiona con la capa base, sale por otra boca y suma puntos).
- Arte en **SVG escritos a mano** en `assets/`: fondo de la mesa (madera y mapa del tesoro), barco/galeón, calavera, cofre, cañones, barriles, letras de los targets y marco/HUD. Se dibujan sobre el canvas con `drawImage`.
- Aspecto **2.5D**: el arte SVG tiene volumen (biseles, sombras, luz desde arriba a la izquierda) y el canvas añade sombras proyectadas, rieles con relieve, flippers con volumen, rampas elevadas con sombra y una bola esférica. Es solo presentación: la física sigue siendo 2D.
- Puntajes directos (sin misiones): ver Data model.
- Audio pirata sintetizado con Web Audio: cañonazo, monedas, madera, campana, whoosh de rampa y melodía corta de game over.
- Actualizar tests unitarios y E2E a la nueva geometría y a las nuevas reglas de puntaje.
- Una pasada final en la que Claude juega con Playwright y revisa capturas.

**Out of scope (para la spec 03 u otras):**

- Misiones, multiplicador de bonus, bonus de fin de bola.
- Multibola y bola extra (el modelo sigue siendo una sola bola en juego).
- Scroll, cámara o mesa más alta que 600×900.
- Varias mesas o islas seleccionables, editor de mesas.
- Física 3D real (la altura es solo una capa lógica).
- Música de fondo continua y archivos de audio.
- Arte descargado de terceros o fotorrealista.
- Controles táctiles, gamepad, nudge/tilt.

---

## Data model

Se mantiene el patrón de la spec 01 (scripts clásicos, `globalThis.Pinball`, `module.exports`). `TABLE` crece con estos campos; `bumpers`, `slingshots`, `walls`, `flippers` y `plunger` se conservan con otra geometría.

```js
// js/table.js — campos nuevos o modificados. Mismas convenciones que la spec 01.
const TABLE = {
  width: 600, height: 900,
  ballRadius: 9,                       // antes 10
  bumpers: [/* { x, y, r, kick, points: 100 } x4 */],
  flippers: [/* 3: left, right (inferiores) y right (superior, upper: true) */],

  rollovers: [/* { x, y, r, points: 50 } x3  (carriles del Nido del Vigía) */],
  targets: [/* { id:'P'|'I'|'R'|'A'|'T'|'A2', a:{x,y}, b:{x,y}, points: 100 } x6 */],
  dropTargets: [/* { id, a:{x,y}, b:{x,y}, points: 200 } x3 */],
  saucer: { x, y, r, holdMs: 1000, ejectSpeed, ejectAngle, points: 500 },

  ramps: [
    // Capa elevada. Dentro de `path` la bola ignora las paredes de la capa base.
    // { id:'galeon'|'puerto', entry:{x,y,r}, exit:{x,y,r}, path:[{x,y}...], travelMs, points }
  ],
  assets: {
    background: 'assets/mesa.svg', galeon: 'assets/galeon.svg', skull: 'assets/calavera.svg',
    chest: 'assets/cofre.svg', cannon: 'assets/canon.svg', barrel: 'assets/barril.svg',
    letters: 'assets/letras.svg', frame: 'assets/marco.svg'
  }
};

// Estado nuevo de la mesa (js/rules.js), se reinicia con cada partida nueva.
const tableState = {
  rollovers: [false, false, false],   // encendidos
  letters: { P:false, I:false, R:false, A:false, T:false, A2:false },
  dropTargets: [true, true, true],    // true = en pie
  saucer: { holding: false, msLeft: 0 },
  layer: 'base',                      // 'base' | 'ramp:galeon' | 'ramp:puerto'
};
```

Tabla de puntaje (sin multiplicadores; se suma al `score` de la spec 01):

| Evento | Puntos |
| --- | --- |
| Bumper | 100 (igual que spec 01) |
| Slingshot | 10 (igual que spec 01) |
| Rollover | 50 la primera vez; al encender los 3, +500 y se apagan |
| Letra P-I-R-A-T-A | 100 por letra nueva; al completar las 6, +5000 y se apagan |
| Drop target | 200 cada uno; al bajar los 3, +1000 y se levantan |
| Cueva del Tesoro | 500 al entrar |
| Rampa del Galeón | 750 al salir |
| Órbita del Puerto | 400 al salir |

Hook de pruebas (`window.__pinball`, se conserva): `getState()` agrega `rollovers`, `letters`, `dropTargets`, `saucer` y `layer`. `step(n)` y `pause()` no cambian.

Convenciones:

- Mismas coordenadas, ángulos y paso fijo de 120 Hz de la spec 01.
- Los SVG viven en `assets/` y se cargan con `new Image()` desde rutas relativas (funciona con `file://`). El estado del juego y la física **nunca** dependen de que una imagen haya cargado.
- Persistencia: sin cambios. La clave sigue siendo `pinball:v1:highscore`.

---

## Implementation plan

Cada paso deja el juego ejecutable. Los pasos de geometría revisan las constantes de los E2E existentes (ángulos de flippers, `SCORING_CHARGE_STEPS`).

1. **Cargador de assets.** Crear `js/assets.js` (UMD-lite, antes de `table.js` en `index.html`) que precarga las imágenes de `TABLE.assets`, expone `get(name)` y no lanza error si una falla. Test unitario con un `Image` falso (carga ok, carga fallida no lanza).
2. **Arte base.** Crear `assets/mesa.svg` (madera, mapa, olas en los bordes) y `assets/marco.svg`; dibujarlos detrás de la mesa en `drawTable`. Prueba manual: abrir `index.html` y ver el fondo sin errores en consola.
3. **Nueva geometría base.** Rehacer en `js/table.js` paredes, arco, canales laterales y `ballRadius: 9`. Reajustar flippers inferiores y slingshots. Test unitario: ningún segmento mide 0 y todo cabe en 600×900. Actualizar las constantes de los E2E que dependan de la geometría.
4. **Isla de la Calavera.** 4 bumpers (`assets/barril.svg`, `assets/calavera.svg`). Prueba: el test de 100 pts por bumper sigue pasando.
5. **Rollovers.** Añadir `rollovers` en `table.js`, la detección en `physics.js` (círculo sensor, sin rebote) y su lógica en `rules.js`. Tests unitarios: +50 la primera vez, 0 si ya estaba encendido, +500 y reinicio al completar los 3.
6. **Targets PIRATA.** Añadir `targets` (segmentos con rebote), letras en `assets/letras.svg` y la lógica de letras. Tests unitarios: +100 por letra nueva, 0 si repite, +5000 y reinicio al completar las 6.
7. **Drop targets (Cañones).** Añadir `dropTargets` (segmento activo mientras están en pie, `assets/canon.svg`). Tests unitarios: +200 al bajar, la bola atraviesa uno bajado, +1000 y reinicio al bajar los 3.
8. **Cueva del Tesoro (saucer).** Añadir el saucer: retiene la bola `holdMs` y la expulsa con `ejectSpeed`/`ejectAngle`, siempre en pasos fijos. Tests unitarios: +500, la bola queda quieta durante la retención y sale con la velocidad esperada.
9. **Capas de rampa.** Añadir `ramps` en `physics.js`: al entrar por la boca la capa pasa a `ramp:<id>`, la bola recorre `path` en `travelMs` sin colisionar con la capa base y sale por la boca de salida con puntaje. Tests unitarios: entrada, salida, +750 y +400, no colisiona con la capa base dentro de la rampa, y una bola que sale del juego no deja la capa en estado inconsistente.
10. **Flipper superior.** Tercer flipper (arriba a la derecha) con la misma tecla que el derecho. Test unitario: la bola golpeada sale más rápida que el impacto, sin túnel a `maxBallSpeed`.
11. **Arte restante.** Crear `assets/galeon.svg`, `assets/cofre.svg` y los demás, y dibujar la capa elevada de las rampas por encima de la bola. HUD con estilo pirata (récord, bolas, puntaje, letras encendidas).
12. **Audio pirata.** Ampliar `js/audio.js` con cañonazo, monedas, madera, campana, whoosh y melodía corta de game over. Test unitario con `AudioContext` falso: silenciado no crea osciladores y cada evento nuevo crea al menos uno.
13. **Tests E2E.** Actualizar `tests/e2e/pinball.spec.js` a la nueva geometría y añadir casos de los criterios `[E]` de abajo.
14. **Partida jugada por Claude.** Con Playwright, jugar partidas completas con teclas reales, capturar cada zona (rollovers, letras, cañones, cueva, ambas rampas, flipper superior) y revisar capturas. Anotar y corregir defectos visuales o de física, incluida la bola atascada.

---

## Acceptance criteria

Marcados `[U]` por test unitario (`npm test`), `[E]` por E2E (`npm run test:e2e`) y `[M]` por la partida jugada por Claude (paso 14).

- [x] `[E]` Abrir `index.html` con `file://` no produce errores ni advertencias en la consola y no hace peticiones de red.
- [x] `[U]` `TABLE.width` es 600, `TABLE.height` es 900, y todos los segmentos, targets y sensores caben en esa área.
- [x] `[U]` Una bola a `maxBallSpeed` no atraviesa paredes, targets, drop targets en pie ni ninguno de los 3 flippers.
- [x] `[U]` Bumper suma 100 y slingshot 10 (sin cambio respecto de la spec 01).
- [x] `[U]` Cada rollover suma 50 la primera vez y 0 al repetir; al encender los 3 suma +500 y se apagan.
- [x] `[U]` Cada letra nueva suma 100; una letra repetida suma 0; completar P-I-R-A-T-A suma +5000 y reinicia las letras.
- [x] `[U]` Cada drop target suma 200; bajar los 3 suma +1000 y los levanta; una bola atraviesa un drop target bajado.
- [x] `[U]` La Cueva del Tesoro suma 500, retiene la bola `holdMs` y la expulsa con la velocidad configurada.
- [x] `[U]` La Rampa del Galeón suma 750 y la Órbita del Puerto 400 solo al salir por su boca de salida; en la capa de rampa la bola no colisiona con la capa base.
- [x] `[U]` Las letras, rollovers, drop targets y la capa se reinician al empezar una partida nueva y se conservan al perder una bola. El puntaje se conserva al perder una bola.
- [x] `[U]` Con el audio silenciado no se crea ningún oscilador; cada evento nuevo de audio crea al menos uno si no está silenciado.
- [x] `[U]` Si una imagen de `TABLE.assets` falla al cargar, `Assets.get` no lanza excepción y el cargador sigue funcionando.
- [x] `[E]` Los 3 flippers responden a sus teclas (`←`/`Z` izquierdo; `→`/`/` derecho inferior y superior) y se bajan al soltar.
- [x] `[E]` Con `step(n)` desde el mismo estado inicial y las mismas entradas, dos ejecuciones dan el mismo `getState()`, incluidos `letters`, `dropTargets`, `saucer` y `layer`.
- [x] `[E]` Se puede completar una rampa y `getState().layer` vuelve a `'base'` al salir.
- [x] `[E]` Los criterios `[E]` de la spec 01 (pausa, game over, `Enter`, récord y `localStorage` bloqueado) siguen cumpliéndose.
- [ ] `[M]` Claude juega partidas completas con teclas reales y comprueba en capturas que el arte pirata se ve correctamente en todas las zonas, que cada elemento reacciona al toque y que la bola no queda atascada ni sale de la mesa.
- [x] `[U][E]` `npm test` y `npm run test:e2e` terminan con 0 fallos.

---

## Decisions

- **Sí:** dividir el pedido en dos specs (02 mesa, 03 reglas avanzadas). Son más de cuatro dominios y la física puede romperse si se mezclan con multibola.
- **Sí:** misma pantalla de 600×900, con elementos más pequeños. Decisión del usuario; evita cámara y scroll.
- **No:** mesa con scroll vertical ni varias islas. Descartado por el usuario; las islas seleccionables serían una spec propia.
- **Sí:** arte en SVG escritos a mano en `assets/`. Decisión del usuario (imágenes en el repo); sin licencias ni descargas de terceros, y vectorial escala bien con el canvas.
- **No:** dibujo procedural puro como única fuente de arte. Se descartó por el usuario a favor de imágenes.
- **No:** fallback dibujado si falta una imagen. El juego sigue jugable porque la física no depende del arte; se acepta que falte el dibujo en ese caso (ver riesgos).
- **Sí:** capa elevada lógica para rampas y órbitas (entrada, recorrido y salida). Es simple y determinista; descarta física 3D.
- **No:** carriles abiertos sin capa. No permiten cruces, que es lo que hace "completa" a la mesa.
- **Sí:** saucer (Cueva del Tesoro) y flipper superior como parte del mapa completo. Tienen mecánica distinta y exigen pocas reglas nuevas.
- **Sí:** el puntaje de PIRATA, rollovers y cañones es directo, sin misiones. Las misiones y el multiplicador van en la spec 03.
- **No:** música de fondo continua. Solo efectos y una melodía corta de game over, sintetizados con Web Audio.
- **Sí:** `ballRadius` 9. Hace entrar los elementos nuevos en 600×900 sin que la mesa quede apretada.
- **Sí:** el flipper superior comparte tecla con el derecho. No hay teclas nuevas ni cambios en `input.js`.
- **Sí:** aspecto 2.5D solo visual (sombras y degradados en SVG y canvas). Pedido del usuario tras la primera versión; no cambia física ni reglas.
- **Sí:** la expulsión de la cueva varía de forma determinista (`EJECT_JITTER` en `game.js`, reiniciado por bola). Sin eso la bola podía repetir sin fin Galeón → cueva → Galeón.
- **Sí:** estado de rampas, letras y demás en `tableState`, reiniciado por partida. Hace los E2E deterministas.

---

## Risks

| Riesgo | Mitigación |
| --- | --- |
| `drawImage` de SVG por `file://` falla en algún navegador o la imagen no carga | `Assets.get` no lanza; la física es independiente. Se verifica en Chromium con Playwright (paso 14). |
| Más elementos hacen que la bola se atasque entre targets o en la cueva | Mantener la detección de inactividad de la spec 01 (empuje tras 3 s a menos de 5 px/s) y revisar capturas en el paso 14. |
| Bola que entra a una rampa y sale de la mesa o se pierde en la capa elevada | `travelMs` fijo y salida garantizada en el paso 9; el drenaje y `reset` devuelven `layer` a `'base'`. |
| Cambiar la geometría rompe los E2E que dependen de ángulos de flippers y `SCORING_CHARGE_STEPS` | Revisar esas constantes en el paso 3 y en cada paso de geometría posterior. |
| Túnel con 3 flippers y targets finos | Mantener paso fijo, sub-pasos y test de `maxBallSpeed` ampliado a todos los flippers y targets. |
| Peso de los SVG o dibujo lento por frame | Pre-render del fondo estático a un canvas auxiliar una sola vez. |

---

## What is **not** in this spec

- Misiones, multiplicador de bonus y bonus de fin de bola (spec 03).
- Multibola y bola extra (spec 03).
- Scroll, cámara o mesa más grande que 600×900.
- Varias mesas o islas seleccionables.
- Música de fondo continua y archivos de audio.
- Arte de terceros o fotorrealista.
- Controles táctiles, gamepad, nudge/tilt.

Cada uno de ellos, si llega, va en su propia spec.
