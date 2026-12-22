# SPEC 01 — Pinball jugable en el navegador, de forma local

> **Status:** Approved
> **Depends on:** None
> **Date:** 2026-12-22
> **Objective:** Un pinball de una sola mesa, jugable con teclado desde `index.html` abierto localmente (sin servidor ni build), con puntaje, 3 bolas, récord persistente, audio sintetizado y tests automáticos (unitarios y E2E).

---

## Por qué existe esta spec

Es la primera spec del proyecto (carpeta vacía). Fija las decisiones de arquitectura que condicionan todo lo demás: sin build, scripts clásicos (los módulos ES no cargan con `file://`) y lógica pura separada del dibujo para poder probarla en Node.

---

## Scope

**In:**

- Una mesa fija en `<canvas>` 2D: paredes, rampa de lanzamiento, 2 flippers, 3 bumpers, 2 slingshots, 2 canales laterales con guías y un drenaje inferior.
- Bola con física propia: paso fijo a 120 Hz, colisión círculo vs segmentos y círculo vs círculo, con sub-pasos contra el efecto túnel.
- Controles solo por teclado: `←` o `Z` flipper izquierdo, `→` o `/` flipper derecho, `Espacio` plunger (mantener para cargar, soltar para lanzar), `P` pausa, `S` silenciar, `Enter` reiniciar tras game over.
- Reglas: 3 bolas por partida, bumper = 100 pts, slingshot = 10 pts, sin multiplicadores. Game over al perder la 3.ª bola.
- Récord (mejor puntaje) en `localStorage`, con fallback en memoria si no está disponible.
- Audio sintetizado con Web Audio (sin archivos): flipper, bumper, slingshot, lanzamiento, bola perdida, game over.
- Hook de pruebas `window.__pinball` (estado de solo lectura y `step(n)` determinista).
- Tests unitarios con `node:test` y tests E2E con Playwright.
- Una pasada final en la que Claude juega la partida de verdad con Playwright y revisa capturas.

**Out of scope (para futuras specs):**

- Rampas elevadas, multibola, targets, misiones, multiplicadores, modos de bonus.
- Tabla de top 10, nombres de jugador, pantalla de ranking.
- Controles táctiles y gamepad.
- Nudge/tilt (sacudir la mesa).
- Múltiples mesas o editor de mesas.
- Archivos de audio o música.
- Multijugador, sincronización en la nube.
- Empaquetado, despliegue o hosting.

---

## Data model

El juego no usa módulos ES. Cada archivo de lógica pura se carga con `<script>` y se publica en `globalThis.Pinball` (y en `module.exports` si existe, para que Node lo pueda `require`).

```js
// Constantes de la mesa (js/table.js). Origen arriba-izquierda, unidades en px lógicos.
const TABLE = {
  width: 600,
  height: 900,
  ballRadius: 10,
  gravity: 1500,          // px/s^2 (mesa inclinada)
  restitutionWall: 0.5,
  maxBallSpeed: 2200,     // px/s
  fixedDt: 1 / 120,       // s
  maxStepsPerFrame: 10,
  bumpers: [/* { x, y, r, kick, points: 100 } x3 */],
  slingshots: [/* { a:{x,y}, b:{x,y}, c:{x,y}, kick, points: 10 } x2 */],
  walls: [/* { a:{x,y}, b:{x,y} } */],
  flippers: [/* { side:'left'|'right', pivot:{x,y}, length, restAngle, upAngle, angularSpeed } */],
  plunger: { x, y, maxCharge: 1, chargeTime: 1.2, minLaunch: 900, maxLaunch: 2000 },
  drainY: 920,
};

// Estado de la partida (js/rules.js)
const gameState = {
  phase: 'ready',         // 'ready' | 'charging' | 'playing' | 'paused' | 'gameover'
  score: 0,
  ballsLeft: 3,           // incluye la bola en juego
  highScore: 0,
  muted: false,
};

// Bola y flippers (js/physics.js)
const ball = { x: 0, y: 0, vx: 0, vy: 0 };
const flipperState = { angle: 0, angularVelocity: 0, pressed: false };
```

Persistencia (`js/storage.js`):

- Clave exacta: `pinball:v1:highscore`. Valor: entero en texto decimal.
- Valor ausente, no numérico o negativo se interpreta como `0`.
- Si `localStorage` lanza excepción (modo privado, `file://` bloqueado), se usa una variable en memoria.

Hook de pruebas (`js/game.js`):

```js
window.__pinball = {
  getState(),   // copia: { phase, score, ballsLeft, highScore, muted, ball:{x,y,vx,vy}, flippers:[{angle}] }
  step(n),      // avanza n pasos fijos de simulación, sin depender del reloj
  pause(), // detiene el bucle de requestAnimationFrame para que los tests sean deterministas
};
```

Convenciones:

- Coordenadas: origen arriba-izquierda, `y` crece hacia abajo.
- Ángulos en radianes, positivos en sentido horario (convención del canvas).
- Velocidades en px/s; el paso fijo es `1/120` s.

---

## Implementation plan

Cada paso deja el sistema ejecutable y se puede commitear solo.

1. **Esqueleto.** Crear `index.html`, `style.css` y `js/game.js` con un canvas 600×900 escalado a la ventana y el bucle `requestAnimationFrame` con acumulador de tiempo fijo. Prueba manual: abrir `index.html` con doble clic, ver el fondo de la mesa sin errores en consola.
2. **Tooling de tests.** Crear `package.json` (script `test` = `node --test tests/unit`, script `test:e2e` = `playwright test`), `.gitignore` (`node_modules`, `test-results`) y un test unitario trivial. Prueba: `npm test` pasa.
3. **Física pura.** Crear `js/physics.js` con `integrate`, `collideCircleSegment`, `collideCircleCircle` y limitador de velocidad, más `tests/unit/physics.test.js` (rebote en pared, rebote en círculo, no atravesar un segmento a `maxBallSpeed`).
4. **Mesa.** Crear `js/table.js` con `TABLE` y dibujar paredes, bumpers, slingshots y guías. Prueba unitaria: ningún segmento tiene longitud 0 y todos los elementos quedan dentro de `width × height`.
5. **Bola en la mesa.** Conectar bola, gravedad y colisiones con paredes, bumpers y slingshots en `js/game.js`. Prueba manual: una bola colocada arriba cae, rebota y llega al drenaje.
6. **Flippers.** Añadir flippers (segmentos con velocidad angular) en `js/physics.js` y `js/input.js` (teclas `←`/`Z`, `→`/`/`). Prueba unitaria: la bola golpeada por un flipper en movimiento sale con velocidad mayor que la de impacto; una bola a 2200 px/s no lo atraviesa.
7. **Plunger y lanzamiento.** Añadir carga con `Espacio`, carril de lanzamiento y paso a fase `playing`. Prueba unitaria: la velocidad de salida crece de forma monótona con la carga entre `minLaunch` y `maxLaunch`.
8. **Reglas.** Crear `js/rules.js`: puntaje, 3 bolas, pérdida por drenaje, `gameover`, reinicio con `Enter`, pausa con `P`. Tests unitarios de la máquina de estados (transiciones válidas e inválidas, bumper suma 100, slingshot suma 10, tercera bola perdida lleva a `gameover`).
9. **Persistencia.** Crear `js/storage.js` con `loadHighScore` y `saveHighScore` y fallback en memoria. Tests unitarios con un `localStorage` falso (valor válido, valor corrupto, excepción al leer, excepción al escribir). Mostrar puntaje, bolas y récord en el HUD.
10. **Audio.** Crear `js/audio.js` con efectos Web Audio generados por osciladores; el `AudioContext` se crea tras el primer gesto del usuario. Tecla `S` silencia. Prueba unitaria con un `AudioContext` falso: silenciado no crea osciladores.
11. **Hook de pruebas.** Exponer `window.__pinball` con `getState`, `step` y `pause`.
12. **Tests E2E.** Instalar `@playwright/test` como devDependency, crear `playwright.config.js` (Chromium, URL `file://` a `index.html`) y `tests/e2e/pinball.spec.js` que cubre los criterios de aceptación de abajo marcados como E2E.
13. **Partida jugada por Claude.** Con Playwright, jugar una partida completa pulsando teclas reales (plunger, flippers, pausa, reinicio), tomar capturas de la mesa en cada fase y revisarlas. Anotar en el resumen del paso cualquier defecto visual o de física y corregirlo antes de dar la spec por terminada.

---

## Acceptance criteria

Marcados `[U]` los verificados por test unitario (`npm test`), `[E]` por test E2E (`npm run test:e2e`) y `[M]` por la partida jugada por Claude (paso 13).

- [ ] `[E]` Abrir `index.html` con `file://` no produce errores ni advertencias en la consola.
- [ ] `[E]` La página se sirve sin servidor, sin paso de build y sin cargar ningún recurso externo (ninguna petición de red fuera de `file://`).
- [ ] `[U]` Una bola a `maxBallSpeed` no atraviesa una pared ni un flipper (sin efecto túnel).
- [ ] `[U]` Un bumper suma exactamente 100 puntos por golpe y un slingshot exactamente 10.
- [ ] `[U]` Perder la 3.ª bola lleva a `gameover`; perder la 1.ª o la 2.ª lleva a `ready` con `ballsLeft` reducido en 1.
- [ ] `[U]` El puntaje se conserva al perder una bola y se pone en 0 al reiniciar.
- [ ] `[U]` La velocidad de lanzamiento aumenta con el tiempo que se mantiene `Espacio`, acotada a `[minLaunch, maxLaunch]`.
- [ ] `[U]` `loadHighScore` devuelve `0` con valor ausente, no numérico, negativo o si `localStorage` lanza excepción.
- [ ] `[U]` `saveHighScore` no lanza excepción si `localStorage` falla y el valor sigue disponible en memoria.
- [ ] `[U]` Con audio silenciado no se crea ningún oscilador.
- [ ] `[E]` Mantener `←` sube el flipper izquierdo y soltarlo lo baja; lo mismo con `→` y el derecho; `Z` y `/` equivalen a `←` y `→`.
- [ ] `[E]` Mantener `Espacio` y soltar lanza la bola y la fase pasa de `ready` a `playing`.
- [ ] `[E]` `P` pausa: con `step(120)` la bola no cambia de posición; `P` de nuevo reanuda.
- [ ] `[E]` Tras perder 3 bolas aparece el texto "GAME OVER" y `Enter` inicia una partida nueva con `score = 0` y `ballsLeft = 3`.
- [ ] `[E]` Si el puntaje final supera el récord, tras recargar la página el HUD muestra el nuevo récord (clave `pinball:v1:highscore`).
- [ ] `[E]` Con `localStorage` bloqueado (`Storage.prototype.getItem` lanza), el juego sigue arrancando y jugable.
- [ ] `[E]` `window.__pinball.step(n)` avanza la simulación de forma determinista: dos ejecuciones con las mismas entradas dan el mismo `getState()`.
- [ ] `[M]` Claude juega una partida completa con teclas reales y verifica en capturas que la bola, flippers, bumpers y HUD se ven y se mueven correctamente, y no hay bola atascada ni fuera de la mesa.
- [ ] `[U][E]` `npm test` y `npm run test:e2e` terminan con 0 fallos.

---

## Decisions

- **Sí:** HTML + JS vanilla + Canvas 2D. Sin build ni dependencias de ejecución; se abre con doble clic.
- **No:** matter.js u otra librería de física. Habría que incluirla en el repo y la mesa es lo bastante simple para una física propia.
- **No:** Vite/React. Exige npm y servidor para algo que cabe en unos cientos de líneas.
- **Sí:** scripts clásicos con `<script>` y patrón UMD mínimo (`globalThis.Pinball` + `module.exports`). Los módulos ES fallan con `file://` por CORS, y así `node:test` puede `require` la misma lógica.
- **No:** un solo `index.html` con todo inline. Impide testear por partes y dividir en pasos commiteables.
- **Sí:** paso fijo a 120 Hz con acumulador y sub-pasos. Evita el efecto túnel en flippers y hace la simulación determinista para los tests.
- **No:** paso variable por frame. Con FPS bajos la bola atraviesa los flippers.
- **Sí:** 3 bolas, bumper 100, slingshot 10, sin multiplicadores. Reglas mínimas y fáciles de probar; la profundidad va en otra spec.
- **Sí:** solo teclado. `/` para el flipper derecho en lugar de `M`, para dejar la tecla `S` libre para silenciar sin conflicto de nombres.
- **Sí:** récord único en `localStorage` con clave versionada `pinball:v1:highscore`. Permite migrar el esquema si algún día hay top 10.
- **No:** IndexedDB ni cloud sync. Sobredimensionado para un solo entero.
- **Sí:** audio sintetizado con Web Audio. No requiere assets externos; se inicia tras el primer gesto por la política de autoplay.
- **Sí:** `node:test` para la lógica pura. Cero instalación para esa parte.
- **Sí:** Playwright como devDependency para E2E. Es la única parte con `node_modules`, y el juego no depende de ella en ejecución. Deja pruebas reproducibles y permite que Claude juegue de verdad y capture pantallas.
- **No:** Jest/Vitest. Añaden dependencias sin aportar nada que `node:test` no cubra aquí.
- **Sí:** hook `window.__pinball` de solo lectura más `step(n)`. Sin él los E2E dependen del reloj y serían inestables.

---

## Risks

| Riesgo | Mitigación |
| --- | --- |
| La bola atraviesa un flipper rápido (túnel) | Paso fijo a 120 Hz, sub-pasos por velocidad y limitador `maxBallSpeed`; test unitario específico. |
| `localStorage` falla o está bloqueado en `file://` | Fallback en memoria; el juego sigue jugable, solo no persiste. Cubierto por test E2E. |
| Navegadores bloquean el audio hasta un gesto | Crear el `AudioContext` en el primer `keydown`; si falla, el juego sigue sin sonido. |
| La bola se queda atascada (en un bumper o entre un flipper y la pared) | Impulso mínimo de los bumpers y detección de inactividad: si la velocidad es menor a 5 px/s durante 3 s en `playing`, se aplica un pequeño empuje hacia abajo. Se revisa en la partida del paso 13. |
| Playwright descarga Chromium (~150 MB) | Es solo para desarrollo; documentarlo en el paso 12. El juego y `npm test` no lo necesitan. |
| Tests E2E frágiles por tiempos | Usar `window.__pinball.pause()` y `step(n)` en vez de `waitForTimeout`. |

---

## What is **not** in this spec

- Rampas elevadas, multibola, targets, misiones y multiplicadores.
- Top 10, nombres de jugador y pantalla de ranking.
- Controles táctiles o gamepad.
- Nudge/tilt.
- Varias mesas o editor de mesas.
- Archivos de audio y música.
- Multijugador, nube, despliegue.

Cada uno de ellos, si llega, va en su propia spec.
