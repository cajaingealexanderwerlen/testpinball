(function () {
  'use strict';

  var TABLE = globalThis.Pinball.TABLE;
  var WIDTH = TABLE.width;
  var HEIGHT = TABLE.height;
  var FIXED_DT = TABLE.fixedDt;
  var MAX_STEPS_PER_FRAME = TABLE.maxStepsPerFrame;

  var canvas = document.getElementById('table');
  var ctx = canvas.getContext('2d');

  var accumulator = 0;
  var lastTime = null;
  var rafId = null;

  var P = globalThis.Pinball;
  var R = TABLE.ballRadius;

  var FLIPPER_RESTITUTION = 0.4;

  // Arte: SVG de assets/. Si alguno falla, el juego sigue (la física no depende de él).
  var assets = P.createAssets(globalThis.Image, TABLE.assets, function () { render(); });

  var ball = { x: 0, y: 0, vx: 0, vy: 0 };
  var flipperStates = TABLE.flippers.map(P.createFlipperState);
  var input = P.createInput(window);
  var maxTipSpeed = Math.max.apply(null, TABLE.flippers.map(P.flipperTipSpeed));

  var plunger = TABLE.plunger;
  var game = P.createGameState(P.loadHighScore());
  var audio = P.createAudio(globalThis.AudioContext || globalThis.webkitAudioContext,
    function () { return game.muted; });
  var rolloverInside = TABLE.rollovers.map(function () { return false; });
  var charge = 0;
  var heldTime = 0;
  var plungerWasDown = true; // exige soltar Espacio antes de poder cargar de nuevo

  function placeBallAtPlunger() {
    ball.x = plunger.x;
    ball.y = plunger.y;
    ball.vx = 0;
    ball.vy = 0;
    charge = 0;
    heldTime = 0;
    stillTime = 0;
    plungerWasDown = true;
    rolloverInside = TABLE.rollovers.map(function () { return false; });
    ejectCount = 0;
  }

  // Devuelve true mientras la bola está sujeta por el plunger (sin física).
  function updatePlunger(dt) {
    var down = input.pressed.plunger;
    if (down && !plungerWasDown && P.startCharging(game)) {
      heldTime = 0;
    }
    if (game.phase === 'charging') {
      if (down) {
        heldTime += dt;
        charge = P.plungerCharge(plunger, heldTime);
      } else {
        ball.vx = 0;
        ball.vy = -P.launchSpeed(plunger, charge);
        if (P.launch(game)) audio.play('launch');
      }
    }
    plungerWasDown = down;
    return game.phase !== 'playing';
  }

  // Si la bola vuelve a quedar quieta en el fondo del carril (lanzamiento débil),
  // el plunger la recoge y se puede lanzar de nuevo.
  // Antiatasco (spec, Risks): si la bola va a menos de STUCK_SPEED px/s durante
  // STUCK_SECONDS en 'playing', se le da un pequeño empuje hacia abajo.
  var STUCK_SPEED = 5;
  var STUCK_SECONDS = 3;
  var STUCK_NUDGE = 150; // px/s
  var stillTime = 0;

  function updateAntiStuck(dt) {
    if (Math.hypot(ball.vx, ball.vy) < STUCK_SPEED) {
      stillTime += dt;
      if (stillTime >= STUCK_SECONDS) {
        ball.vy += STUCK_NUDGE;
        stillTime = 0;
      }
    } else {
      stillTime = 0;
    }
  }

  function ballRestedInLane() {
    return ball.x > 555 && ball.y >= plunger.y - 0.5 &&
      Math.abs(ball.vx) < 20 && Math.abs(ball.vy) < 20;
  }

  // Segmentos sólidos de cada slingshot que no son el borde activo (a-b).
  var slingSolidEdges = [];
  TABLE.slingshots.forEach(function (s) {
    slingSolidEdges.push({ a: s.b, b: s.c });
    slingSolidEdges.push({ a: s.c, b: s.a });
  });

  // Una colisión solo puntúa si la bola se acercaba a la superficie (evita
  // contar dos veces un mismo golpe).
  function wasApproaching(vx, vy, hit) {
    return hit && vx * hit.nx + vy * hit.ny < 0;
  }

  // Desvíos (rad) de la expulsión de la cueva, en ciclo: evita bucles cueva-rampa-cueva.
  var EJECT_JITTER = [0, -0.14, 0.1, -0.06, 0.16];
  var ejectCount = 0;
  var STANDUP_RESTITUTION = 0.6;
  var STANDUP_KICK = 120;
  var DROP_RESTITUTION = 0.4;

  // Suena la campana si el golpe sumó un bono además de los puntos del elemento.
  function playScore(sound, pts, base) {
    if (pts > base) audio.play('bell');
    else audio.play(sound);
  }

  function collideAll() {
    var i, vx, vy, hit, pts;
    for (i = 0; i < TABLE.walls.length; i++) {
      P.collideCircleSegment(ball, R, TABLE.walls[i].a, TABLE.walls[i].b, TABLE.restitutionWall);
    }
    for (i = 0; i < slingSolidEdges.length; i++) {
      P.collideCircleSegment(ball, R, slingSolidEdges[i].a, slingSolidEdges[i].b, TABLE.restitutionWall);
    }
    for (i = 0; i < TABLE.bumpers.length; i++) {
      var b = TABLE.bumpers[i];
      vx = ball.vx; vy = ball.vy;
      hit = P.collideCircleCircle(ball, R, b, 1, b.kick);
      if (wasApproaching(vx, vy, hit)) {
        P.addScore(game, b.points);
        audio.play('bumper');
      }
    }
    for (i = 0; i < TABLE.slingshots.length; i++) {
      var s = TABLE.slingshots[i];
      vx = ball.vx; vy = ball.vy;
      hit = P.collideCircleSegment(ball, R, s.a, s.b, 1, s.kick);
      if (wasApproaching(vx, vy, hit)) {
        P.addScore(game, s.points);
        audio.play('slingshot');
      }
    }
    // Banco de la Tripulación: la letra puntúa solo si es nueva, pero siempre rebota.
    for (i = 0; i < TABLE.targets.length; i++) {
      var t = TABLE.targets[i];
      vx = ball.vx; vy = ball.vy;
      hit = P.collideCircleSegment(ball, R, t.a, t.b, STANDUP_RESTITUTION, STANDUP_KICK);
      if (wasApproaching(vx, vy, hit)) {
        pts = P.hitLetter(game, t.id, t.points);
        if (pts > t.points) audio.play('bell'); else audio.play('wood');
      }
    }
    // Cañones: solo colisionan mientras están en pie.
    for (i = 0; i < TABLE.dropTargets.length; i++) {
      if (!game.table.dropTargets[i]) continue;
      var d = TABLE.dropTargets[i];
      vx = ball.vx; vy = ball.vy;
      hit = P.collideCircleSegment(ball, R, d.a, d.b, DROP_RESTITUTION, 0);
      if (wasApproaching(vx, vy, hit)) {
        pts = P.hitDropTarget(game, i, d.points);
        playScore('cannon', pts, d.points);
      }
    }
  }

  // Sensores sin rebote: rollovers (por borde de entrada), cueva y bocas de rampa.
  function senseAll(h) {
    var i, pts;
    for (i = 0; i < TABLE.rollovers.length; i++) {
      var inside = P.insideCircle(ball, TABLE.rollovers[i]);
      if (inside && !rolloverInside[i]) {
        pts = P.hitRollover(game, i, TABLE.rollovers[i].points);
        if (pts) audio.play('bell');
      }
      rolloverInside[i] = inside;
    }
    if (P.updateSaucer(TABLE.saucer, game.table.saucer, ball, h * 1000) === 'captured') {
      P.enterSaucer(game, TABLE.saucer.points);
      audio.play('coins');
      return;
    }
    for (i = 0; i < TABLE.ramps.length; i++) {
      if (P.rampCanEnter(TABLE.ramps[i], ball) && P.enterRamp(game, TABLE.ramps[i].id)) {
        audio.play('whoosh');
        return;
      }
    }
  }

  function currentRamp() {
    var layer = game.table.layer;
    for (var i = 0; i < TABLE.ramps.length; i++) {
      if (layer === 'ramp:' + TABLE.ramps[i].id) return TABLE.ramps[i];
    }
    return null;
  }

  // Un sub-paso de la bola según la capa: rampa (sin colisiones), cueva (retenida) o base.
  function stepBall(h) {
    var ramp = currentRamp();
    if (ramp) {
      game.table.rampMs += h * 1000;
      if (P.rampStep(ramp, game.table.rampMs, ball)) {
        if (P.exitRamp(game, ramp.id, ramp.points)) audio.play('coins');
      }
      return;
    }
    if (game.table.saucer.holding) {
      if (P.updateSaucer(TABLE.saucer, game.table.saucer, ball, h * 1000,
          EJECT_JITTER[ejectCount % EJECT_JITTER.length]) === 'ejected') {
        ejectCount++;
        audio.play('cannon');
      }
      return;
    }
    P.integrate(ball, 0, TABLE.gravity, h);
    collideAll();
    for (var f = 0; f < flipperStates.length; f++) {
      P.collideFlipper(ball, R, TABLE.flippers[f], flipperStates[f], FLIPPER_RESTITUTION);
    }
    senseAll(h);
    P.limitSpeed(ball, TABLE.maxBallSpeed);
  }

  function update(dt) {
    // El flipper superior comparte tecla con el derecho; el sonido suena una vez por lado.
    var soundLeft = false, soundRight = false;
    for (var q = 0; q < flipperStates.length; q++) {
      var want = TABLE.flippers[q].side === 'left' ? input.pressed.left : input.pressed.right;
      if (!flipperStates[q].pressed && want) {
        if (TABLE.flippers[q].side === 'left') soundLeft = true; else soundRight = true;
      }
      flipperStates[q].pressed = want;
    }
    if (soundLeft || soundRight) audio.play('flipper');

    if (game.phase === 'paused') return;

    if (updatePlunger(dt)) {
      // Bola sujeta: solo se mueven los flippers.
      for (var g = 0; g < flipperStates.length; g++) {
        P.updateFlipper(TABLE.flippers[g], flipperStates[g], dt);
      }
      return;
    }

    var n = P.subSteps(ball, dt, R, maxTipSpeed);
    var h = dt / n;
    for (var k = 0; k < n; k++) {
      for (var f = 0; f < flipperStates.length; f++) {
        P.updateFlipper(TABLE.flippers[f], flipperStates[f], h);
      }
      stepBall(h);
    }
    // Retenida en la cueva o en una rampa, la bola no cuenta como atascada.
    if (game.table.layer !== 'base' || game.table.saucer.holding) stillTime = 0;
    else updateAntiStuck(dt);

    if (ball.y > TABLE.drainY) {
      P.loseBall(game);
      if (game.phase === 'gameover') P.saveHighScore(game.highScore);
      audio.play(game.phase === 'gameover' ? 'gameover' : 'lost');
      placeBallAtPlunger();
    } else if (ballRestedInLane() && P.recallBall(game)) {
      placeBallAtPlunger();
    }
  }

  // El AudioContext se crea tras el primer gesto (política de autoplay).
  window.addEventListener('keydown', function () { audio.unlock(); });
  input.on('mute', function () { P.toggleMute(game); render(); });

  input.on('pause', function () { P.togglePause(game); render(); });
  input.on('restart', function () {
    if (P.restart(game)) placeBallAtPlunger();
    render();
  });

  // HUD pirata sobre el tablón de assets/marco.svg (récord, puntaje, bolas y letras).
  var HUD_FONT = '"Trebuchet MS", Verdana, sans-serif'; // cifras alineadas (Georgia usa cifras antiguas)
  function drawHud() {
    var cx = WIDTH / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8c97a';
    ctx.font = 'bold 14px ' + HUD_FONT;
    ctx.fillText('RÉCORD ' + Math.max(game.highScore, game.score), cx, 76);
    ctx.fillStyle = '#fff3c4';
    ctx.font = 'bold 40px ' + HUD_FONT;
    ctx.fillText(String(game.score), cx, 116);
    for (var i = 0; i < P.BALLS_PER_GAME; i++) {
      ctx.beginPath();
      ctx.arc(cx + (i - 1) * 24, 134, 6, 0, Math.PI * 2);
      if (i < game.ballsLeft) {
        ctx.fillStyle = '#e8ecff';
        ctx.fill();
      } else {
        ctx.strokeStyle = '#a07a3a';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    // Letras P-I-R-A-T-A encendidas
    ctx.font = 'bold 17px ' + HUD_FONT;
    P.LETTER_IDS.forEach(function (id, k) {
      ctx.fillStyle = game.table.letters[id] ? '#ffd34d' : 'rgba(224, 176, 64, 0.28)';
      ctx.fillText('PIRATA'.charAt(k), cx + (k - 2.5) * 22, 162);
    });
  }

  function drawMuteIndicator() {
    if (!game.muted) return;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '13px ' + HUD_FONT;
    ctx.fillText('SILENCIADO (S)', WIDTH / 2, 215);
  }

  var announceEl = document.getElementById('announce');
  function announce() {
    var text = game.phase === 'gameover' ? 'GAME OVER' : game.phase === 'paused' ? 'PAUSA' : '';
    if (announceEl && announceEl.textContent !== text) announceEl.textContent = text;
  }

  function drawOverlay() {
    if (game.phase !== 'paused' && game.phase !== 'gameover') return;
    ctx.fillStyle = 'rgba(5, 5, 15, 0.6)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 56px sans-serif';
    ctx.fillText(game.phase === 'paused' ? 'PAUSA' : 'GAME OVER', WIDTH / 2, HEIGHT / 2);
    ctx.font = '22px sans-serif';
    ctx.fillText(game.phase === 'paused' ? 'P para continuar' : 'Enter para jugar de nuevo',
      WIDTH / 2, HEIGHT / 2 + 40);
  }

  function drawPlunger() {
    // Varilla que se comprime bajo el carril según la carga.
    var top = plunger.y + R + 4 + 12 * charge;
    var rod = ctx.createLinearGradient(plunger.x - 8, 0, plunger.x + 8, 0);
    rod.addColorStop(0, '#f4e3b0');
    rod.addColorStop(0.45, '#c8923a');
    rod.addColorStop(1, '#5a3b17');
    ctx.fillStyle = rod;
    ctx.fillRect(plunger.x - 8, top, 16, HEIGHT - 4 - top);
    // Indicador de carga sobre el fondo del carril.
    if (game.phase === 'charging') {
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(plunger.x - 14, 874, 28 * charge, 3);
    }
  }

  // Bola esférica: sombra proyectada, degradado con brillo especular y luz de borde.
  // En una rampa está elevada: más grande y con la sombra más lejos.
  function drawBall() {
    var lift = game.table.layer === 'base' ? 0 : 1;
    var rr = R * (1 + 0.12 * lift);
    var bx = ball.x - 3 * lift;
    var by = ball.y - 5 * lift;
    // Sombra
    ctx.fillStyle = 'rgba(0, 0, 0, ' + (0.38 - 0.1 * lift) + ')';
    ctx.beginPath();
    ctx.ellipse(ball.x + 4 + 5 * lift, ball.y + 5 + 8 * lift, rr * 0.95, rr * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cuerpo
    var g = ctx.createRadialGradient(bx - rr * 0.35, by - rr * 0.4, rr * 0.1, bx, by, rr);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, '#dfe6f5');
    g.addColorStop(0.8, '#7f8aa8');
    g.addColorStop(1, '#3d4663');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, rr, 0, Math.PI * 2);
    ctx.fill();
    // Brillo especular y luz rebotada
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.ellipse(bx - rr * 0.32, by - rr * 0.38, rr * 0.28, rr * 0.18, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 220, 160, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(bx, by, rr - 1, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
  }

  placeBallAtPlunger();

  // La capa estática (fondo, rieles, barriles...) se pre-renderiza una sola vez y se
  // vuelve a generar solo cuando termina de cargar otra imagen.
  var staticLayer = null;
  var staticKey = -1;
  function drawStaticLayer() {
    var key = assets.loadedCount();
    if (!staticLayer) {
      try {
        staticLayer = document.createElement('canvas');
        staticLayer.width = WIDTH;
        staticLayer.height = HEIGHT;
      } catch (e) {
        staticLayer = null;
      }
    }
    if (!staticLayer) { P.drawStatic(ctx, TABLE, assets); return; }
    if (key !== staticKey) {
      var sctx = staticLayer.getContext('2d');
      sctx.clearRect(0, 0, WIDTH, HEIGHT);
      sctx.fillStyle = '#3d2410';
      sctx.fillRect(0, 0, WIDTH, HEIGHT);
      P.drawStatic(sctx, TABLE, assets);
      staticKey = key;
    }
    ctx.drawImage(staticLayer, 0, 0);
  }

  function render() {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    drawStaticLayer();
    P.drawDynamic(ctx, TABLE, assets, game.table);
    P.drawFlippers(ctx, TABLE, flipperStates, P.FLIPPER_HALF_WIDTH);
    drawPlunger();
    // La capa elevada de las rampas pasa por encima de la bola en la base,
    // y por debajo cuando la bola va por la rampa.
    if (game.table.layer === 'base') {
      drawBall();
      P.drawRamps(ctx, TABLE, game.table);
    } else {
      P.drawRamps(ctx, TABLE, game.table);
      drawBall();
    }
    P.drawFrame(ctx, TABLE, assets);
    P.drawLetters(ctx, TABLE, assets, game.table);
    drawHud();
    drawMuteIndicator();
    drawOverlay();
    announce();
  }

  function frame(now) {
    if (lastTime === null) lastTime = now;
    var elapsed = (now - lastTime) / 1000;
    lastTime = now;

    // Evita la espiral de la muerte tras pestañas en segundo plano.
    accumulator += Math.min(elapsed, MAX_STEPS_PER_FRAME * FIXED_DT);

    var steps = 0;
    while (accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
      update(FIXED_DT);
      accumulator -= FIXED_DT;
      steps++;
    }

    render();
    rafId = requestAnimationFrame(frame);
  }

  // Hook de pruebas: estado de solo lectura y avance determinista sin reloj.
  function getState() {
    return {
      phase: game.phase,
      score: game.score,
      ballsLeft: game.ballsLeft,
      highScore: game.highScore,
      muted: game.muted,
      ball: { x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy },
      flippers: flipperStates.map(function (f) { return { angle: f.angle }; }),
      rollovers: game.table.rollovers.slice(),
      letters: Object.assign({}, game.table.letters),
      dropTargets: game.table.dropTargets.slice(),
      saucer: { holding: game.table.saucer.holding, msLeft: game.table.saucer.msLeft },
      layer: game.table.layer
    };
  }

  // Avanza n pasos fijos de simulación y redibuja.
  function step(n) {
    n = Math.max(0, Math.floor(Number(n) || 0));
    for (var i = 0; i < n; i++) update(FIXED_DT);
    render();
  }

  // Detiene el bucle de requestAnimationFrame para que los tests sean deterministas.
  function pauseLoop() {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    accumulator = 0;
    lastTime = null;
  }

  window.__pinball = Object.freeze({ getState: getState, step: step, pause: pauseLoop });

  render();
  rafId = requestAnimationFrame(frame);
})();
