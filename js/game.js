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
  var game = P.createGameState(0);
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
        P.launch(game);
      }
    }
    plungerWasDown = down;
    return game.phase !== 'playing';
  }

  // Si la bola vuelve a quedar quieta en el fondo del carril (lanzamiento débil),
  // el plunger la recoge y se puede lanzar de nuevo.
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
      if (wasApproaching(vx, vy, hit)) P.addScore(game, b.points);
    }
    for (i = 0; i < TABLE.slingshots.length; i++) {
      var s = TABLE.slingshots[i];
      vx = ball.vx; vy = ball.vy;
      hit = P.collideCircleSegment(ball, R, s.a, s.b, 1, s.kick);
      if (wasApproaching(vx, vy, hit)) P.addScore(game, s.points);
    }
  }

  function update(dt) {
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
    if (ball.y > TABLE.drainY) {
      P.loseBall(game);
      placeBallAtPlunger();
    } else if (ballRestedInLane() && P.recallBall(game)) {
      placeBallAtPlunger();
    }
  }

  input.on('pause', function () { P.togglePause(game); });
  input.on('restart', function () {
    if (P.restart(game)) placeBallAtPlunger();
  });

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
    drawOverlay();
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

  render();
  rafId = requestAnimationFrame(frame);
})();
