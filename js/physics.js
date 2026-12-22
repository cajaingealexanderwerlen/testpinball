(function (root) {
  'use strict';

  // Física pura: sin DOM ni estado global. Origen arriba-izquierda, y hacia abajo.

  var EPS = 1e-9;

  // Integración semi-implícita de Euler. Muta la bola.
  function integrate(ball, ax, ay, dt) {
    ball.vx += ax * dt;
    ball.vy += ay * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    return ball;
  }

  // Limita el módulo de la velocidad a maxSpeed. Muta la bola.
  function limitSpeed(ball, maxSpeed) {
    var speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    if (speed > maxSpeed) {
      var k = maxSpeed / speed;
      ball.vx *= k;
      ball.vy *= k;
    }
    return ball;
  }

  // Número de sub-pasos para que la bola no avance más de radius/2 por sub-paso
  // (así su centro no puede cruzar un segmento sin que se detecte la colisión).
  // `extraSpeed` suma la velocidad máxima de superficies móviles (puntas de flipper).
  function subSteps(ball, dt, radius, extraSpeed) {
    var speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy) + (extraSpeed || 0);
    var maxMove = radius * 0.5;
    return Math.max(1, Math.ceil((speed * dt) / maxMove));
  }

  // Resuelve el contacto: separa la bola a lo largo de la normal (nx, ny, hacia
  // la bola) y refleja la componente normal de la velocidad relativa a la
  // superficie, que puede moverse con velocidad (svx, svy).
  // Devuelve la velocidad normal relativa de salida (>= 0).
  function resolveContact(ball, nx, ny, penetration, restitution, kick, svx, svy) {
    svx = svx || 0;
    svy = svy || 0;
    ball.x += nx * penetration;
    ball.y += ny * penetration;

    var vn = (ball.vx - svx) * nx + (ball.vy - svy) * ny;
    var out;
    if (vn < 0) {
      out = -vn * restitution;
      if (kick && out < kick) out = kick;
    } else if (kick && vn < kick) {
      out = kick;
    } else {
      return vn;
    }
    ball.vx += (out - vn) * nx;
    ball.vy += (out - vn) * ny;
    return out;
  }

  // Colisión círculo (bola de radio `radius`) contra segmento a-b.
  // `thickness` (opcional) engrosa el segmento como una cápsula. `motion`
  // (opcional) { cx, cy, omega } es una rotación rígida del segmento alrededor
  // de (cx, cy) con velocidad angular omega (rad/s, positiva en sentido horario).
  // Devuelve null si no hay contacto, o { nx, ny, px, py, speed } si lo hay.
  function collideCircleSegment(ball, radius, a, b, restitution, kick, motion, thickness) {
    var abx = b.x - a.x;
    var aby = b.y - a.y;
    var lenSq = abx * abx + aby * aby;
    var t = 0;
    if (lenSq > EPS) {
      t = ((ball.x - a.x) * abx + (ball.y - a.y) * aby) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    var px = a.x + abx * t;
    var py = a.y + aby * t;

    var dx = ball.x - px;
    var dy = ball.y - py;
    var distSq = dx * dx + dy * dy;
    var reach = radius + (thickness || 0);
    if (distSq >= reach * reach) return null;

    var dist = Math.sqrt(distSq);
    var nx, ny;
    if (dist > EPS) {
      nx = dx / dist;
      ny = dy / dist;
    } else if (lenSq > EPS) {
      // Centro exactamente sobre el segmento: normal perpendicular al lado de
      // donde viene la bola.
      var len = Math.sqrt(lenSq);
      nx = -aby / len;
      ny = abx / len;
      if (ball.vx * nx + ball.vy * ny > 0) { nx = -nx; ny = -ny; }
    } else {
      nx = 0;
      ny = -1;
    }

    var svx = 0;
    var svy = 0;
    if (motion) {
      svx = -motion.omega * (py - motion.cy);
      svy = motion.omega * (px - motion.cx);
    }
    var speed = resolveContact(ball, nx, ny, reach - dist, restitution, kick, svx, svy);
    return { nx: nx, ny: ny, px: px, py: py, speed: speed };
  }

  // Colisión círculo (bola) contra círculo fijo { x, y, r } (bumper).
  // `kick` es la velocidad normal mínima de salida.
  function collideCircleCircle(ball, radius, circle, restitution, kick) {
    var dx = ball.x - circle.x;
    var dy = ball.y - circle.y;
    var minDist = radius + circle.r;
    var distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist) return null;

    var dist = Math.sqrt(distSq);
    var nx, ny;
    if (dist > EPS) {
      nx = dx / dist;
      ny = dy / dist;
    } else {
      nx = 0;
      ny = -1;
    }

    var speed = resolveContact(ball, nx, ny, minDist - dist, restitution, kick);
    return { nx: nx, ny: ny, speed: speed };
  }

  // --- Flippers ---------------------------------------------------------

  var FLIPPER_HALF_WIDTH = 7;

  function createFlipperState(def) {
    return { angle: def.restAngle, angularVelocity: 0, pressed: false };
  }

  // Mueve el flipper hacia su ángulo objetivo a def.angularSpeed. Muta el estado.
  function updateFlipper(def, state, dt) {
    var target = state.pressed ? def.upAngle : def.restAngle;
    var delta = target - state.angle;
    var maxMove = def.angularSpeed * dt;
    if (Math.abs(delta) <= maxMove) {
      state.angle = target;
      state.angularVelocity = delta / dt; // 0 si ya estaba en el objetivo
    } else {
      var move = delta > 0 ? maxMove : -maxMove;
      state.angle += move;
      state.angularVelocity = move / dt;
    }
    return state;
  }

  function flipperSegment(def, state) {
    return {
      a: { x: def.pivot.x, y: def.pivot.y },
      b: {
        x: def.pivot.x + Math.cos(state.angle) * def.length,
        y: def.pivot.y + Math.sin(state.angle) * def.length
      }
    };
  }

  // Colisión de la bola con un flipper en movimiento (cápsula giratoria).
  function collideFlipper(ball, radius, def, state, restitution) {
    var s = flipperSegment(def, state);
    return collideCircleSegment(
      ball, radius, s.a, s.b, restitution, 0,
      { cx: def.pivot.x, cy: def.pivot.y, omega: state.angularVelocity },
      FLIPPER_HALF_WIDTH
    );
  }

  // Velocidad máxima de la punta de un flipper (para calcular sub-pasos).
  function flipperTipSpeed(def) {
    return def.angularSpeed * def.length;
  }

  // --- Plunger ----------------------------------------------------------

  // Carga (0..maxCharge) tras mantener el plunger `heldTime` segundos.
  function plungerCharge(plunger, heldTime) {
    var c = (Math.max(0, heldTime) / plunger.chargeTime) * plunger.maxCharge;
    return Math.min(plunger.maxCharge, c);
  }

  // Velocidad de lanzamiento (px/s, hacia arriba) para una carga dada:
  // lineal entre minLaunch y maxLaunch, acotada a ese intervalo.
  function launchSpeed(plunger, charge) {
    var f = Math.max(0, Math.min(1, charge / plunger.maxCharge));
    return plunger.minLaunch + (plunger.maxLaunch - plunger.minLaunch) * f;
  }

  var api = {
    plungerCharge: plungerCharge,
    launchSpeed: launchSpeed,
    FLIPPER_HALF_WIDTH: FLIPPER_HALF_WIDTH,
    createFlipperState: createFlipperState,
    updateFlipper: updateFlipper,
    flipperSegment: flipperSegment,
    collideFlipper: collideFlipper,
    flipperTipSpeed: flipperTipSpeed,
    integrate: integrate,
    limitSpeed: limitSpeed,
    subSteps: subSteps,
    collideCircleSegment: collideCircleSegment,
    collideCircleCircle: collideCircleCircle
  };

  root.Pinball = root.Pinball || {};
  Object.keys(api).forEach(function (k) { root.Pinball[k] = api[k]; });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
