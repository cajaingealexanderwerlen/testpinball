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

  var ball = { x: 0, y: 0, vx: 0, vy: 0 };
  var flipperStates = TABLE.flippers.map(P.createFlipperState);
  var input = P.createInput(window);
  var maxTipSpeed = Math.max.apply(null, TABLE.flippers.map(P.flipperTipSpeed));

  var plunger = TABLE.plunger;
  var game = P.createGameState(P.loadHighScore());
  var audio = P.createAudio(globalThis.AudioContext || globalThis.webkitAudioContext,
    function () { return game.muted; });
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

  function collideAll() {
    var i, vx, vy, hit;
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
  }

  function update(dt) {
    if (!flipperStates[0].pressed && input.pressed.left) audio.play('flipper');
    if (!flipperStates[1].pressed && input.pressed.right) audio.play('flipper');
    flipperStates[0].pressed = input.pressed.left;
    flipperStates[1].pressed = input.pressed.right;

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
      P.integrate(ball, 0, TABLE.gravity, h);
      collideAll();
      for (f = 0; f < flipperStates.length; f++) {
        P.collideFlipper(ball, R, TABLE.flippers[f], flipperStates[f], FLIPPER_RESTITUTION);
      }
      P.limitSpeed(ball, TABLE.maxBallSpeed);
    }
    updateAntiStuck(dt);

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

  // HUD en la zona libre bajo el arco superior.
  function drawHud() {
    var cx = WIDTH / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9a9ad0';
    ctx.font = '16px sans-serif';
    ctx.fillText('RÉCORD ' + Math.max(game.highScore, game.score), cx, 48);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(String(game.score), cx, 94);
    for (var i = 0; i < P.BALLS_PER_GAME; i++) {
      ctx.beginPath();
      ctx.arc(cx + (i - 1) * 24, 118, 7, 0, Math.PI * 2);
      if (i < game.ballsLeft) {
        ctx.fillStyle = '#e8ecff';
        ctx.fill();
      } else {
        ctx.strokeStyle = '#5a5a9a';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function drawMuteIndicator() {
    if (!game.muted) return;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9a9ad0';
    ctx.font = '14px sans-serif';
    ctx.fillText('SILENCIADO (S)', WIDTH / 2, 142);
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
    ctx.fillStyle = '#c9c9ff';
    ctx.fillRect(plunger.x - 8, top, 16, HEIGHT - 4 - top);
    // Indicador de carga sobre el fondo del carril.
    if (game.phase === 'charging') {
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(plunger.x - 14, 874, 28 * charge, 3);
    }
  }

  function drawBall() {
    var g = ctx.createRadialGradient(ball.x - 3, ball.y - 3, 1, ball.x, ball.y, R);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#9aa4c8');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, R, 0, Math.PI * 2);
    ctx.fill();
  }

  placeBallAtPlunger();

  function render() {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    var bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    bg.addColorStop(0, '#1b1b3a');
    bg.addColorStop(1, '#0d0d1f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.strokeStyle = '#3a3a7a';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, WIDTH - 4, HEIGHT - 4);

    P.drawTable(ctx, TABLE);
    P.drawFlippers(ctx, TABLE, flipperStates, P.FLIPPER_HALF_WIDTH);
    drawPlunger();
    drawBall();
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
      flippers: flipperStates.map(function (f) { return { angle: f.angle }; })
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
