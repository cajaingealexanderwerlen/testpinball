(function (root) {
  'use strict';

  // Mesa fija. Origen arriba-izquierda, y hacia abajo, unidades en px lógicos.
  // Ángulos en radianes, positivos en sentido horario (convención del canvas).
  // La zona de juego va de x=10 a x=555; el carril del plunger, de x=555 a x=590.

  var MIRROR_X = 565; // x' = MIRROR_X - x refleja la mitad izquierda sobre la derecha

  function pt(x, y) { return { x: x, y: y }; }
  function seg(x1, y1, x2, y2) { return { a: pt(x1, y1), b: pt(x2, y2) }; }
  function mirrorSeg(s) { return seg(MIRROR_X - s.a.x, s.a.y, MIRROR_X - s.b.x, s.b.y); }

  // Arco superior: semicircunferencia centro (300,300), radio 290, de izquierda a derecha.
  function topArc() {
    var cx = 300, cy = 300, r = 290, n = 14;
    var pts = [];
    for (var i = 0; i <= n; i++) {
      var ang = Math.PI + (Math.PI * i) / n;
      pts.push(pt(
        Math.round((cx + r * Math.cos(ang)) * 100) / 100,
        Math.round((cy + r * Math.sin(ang)) * 100) / 100
      ));
    }
    var out = [];
    for (var j = 0; j < pts.length - 1; j++) {
      out.push({ a: pts[j], b: pts[j + 1] });
    }
    return out;
  }

  // Mitad izquierda de las guías; la derecha se genera por espejo.
  // Canal exterior (outlane): entre la pared (x=10) y el divisor (x=48); drena.
  // Canal interior (inlane): a la derecha del divisor; la guía lleva la bola al flipper.
  var leftGuides = [
    seg(10, 300, 10, 880),       // pared lateral (el canal exterior cae al drenaje)
    seg(48, 640, 48, 725.8),     // divisor entre outlane e inlane
    // Guía del inlane hacia el flipper. Acaba en el punto tangente de la cara superior
    // del flipper en reposo y es paralela a ella (30°), para que la bola pase de la
    // guía al flipper sin escalón.
    seg(48, 725.8, 183.5, 804)
  ];
  var rightGuides = leftGuides.map(mirrorSeg);
  // La pared lateral derecha es la pared interior del carril del plunger (x=555).
  rightGuides[0] = seg(555, 230, 555, 880);

  var walls = []
    .concat(topArc())
    .concat(leftGuides)
    .concat(rightGuides)
    .concat([
      seg(590, 300, 590, 880), // pared exterior derecha (carril del plunger)
      seg(555, 880, 590, 880)  // fondo del carril, donde reposa la bola
    ]);

  var slingLeft = {
    a: pt(100, 520), b: pt(155, 615), c: pt(100, 615), // a-b es el borde activo
    kick: 450, points: 10
  };
  var slingRight = {
    a: pt(MIRROR_X - 100, 520), b: pt(MIRROR_X - 155, 615), c: pt(MIRROR_X - 100, 615),
    kick: 450, points: 10
  };

  // Banco de la Tripulación: 6 targets P-I-R-A-T-A sobre la pared izquierda.
  var LETTER_IDS = ['P', 'I', 'R', 'A', 'T', 'A2'];
  var targets = LETTER_IDS.map(function (id, i) {
    var y0 = 335 + i * 36;
    return { id: id, a: pt(12, y0), b: pt(12, y0 + 30), points: 100 };
  });

  // Cañones: 3 drop targets verticales sobre el centro.
  var dropTargets = [240, 300, 360].map(function (x, i) {
    return { id: 'canon' + (i + 1), a: pt(x, 455), b: pt(x, 487), points: 200 };
  });

  // Rampas (capa elevada). Mientras la bola recorre `path` no colisiona con la capa base.
  //   entry: boca de entrada { x, y, r } y `dir` (la bola debe ir hacia allí a >= minSpeed).
  //   exit:  boca de salida; la bola sale con `exitSpeed` en la dirección del último tramo.
  var ramps = [
    {
      id: 'galeon',
      entry: { x: 524, y: 172, r: 24, dir: pt(-0.55, -0.83), minSpeed: 150 },
      exit: { x: 108, y: 238, r: 10 },
      path: [pt(524, 172), pt(492, 122), pt(420, 78), pt(300, 62), pt(190, 80),
             pt(118, 130), pt(88, 190), pt(108, 238)],
      travelMs: 1100, exitSpeed: 260, points: 750
    },
    {
      id: 'puerto',
      entry: { x: 36, y: 590, r: 22, dir: pt(0, -1), minSpeed: 250 },
      exit: { x: 528, y: 372, r: 10 },
      path: [pt(36, 590), pt(30, 440), pt(32, 300), pt(60, 190), pt(130, 100),
             pt(220, 52), pt(300, 42), pt(380, 52), pt(470, 100), pt(525, 190),
             pt(535, 290), pt(528, 372)],
      travelMs: 1500, exitSpeed: 200, points: 400
    }
  ];

  var TABLE = {
    width: 600,
    height: 900,
    ballRadius: 9,
    gravity: 1500,          // px/s^2 (mesa inclinada)
    restitutionWall: 0.5,
    maxBallSpeed: 2200,     // px/s
    fixedDt: 1 / 120,       // s
    maxStepsPerFrame: 10,
    // Isla de la Calavera: 4 barriles agrupados.
    bumpers: [
      { x: 235, y: 290, r: 22, kick: 350, points: 100 },
      { x: 365, y: 290, r: 22, kick: 350, points: 100 },
      { x: 300, y: 242, r: 22, kick: 350, points: 100 },
      { x: 300, y: 340, r: 22, kick: 350, points: 100 }
    ],
    slingshots: [slingLeft, slingRight],
    walls: walls,
    // Nido del Vigía: 3 carriles bajo el arco (sensores sin rebote).
    rollovers: [
      { x: 215, y: 192, r: 14, points: 50 },
      { x: 300, y: 192, r: 14, points: 50 },
      { x: 385, y: 192, r: 14, points: 50 }
    ],
    targets: targets,
    dropTargets: dropTargets,
    // Cueva del Tesoro: retiene la bola holdMs y la expulsa hacia los barriles.
    saucer: { x: 150, y: 420, r: 18, holdMs: 1000, ejectSpeed: 750,
              ejectAngle: -Math.PI * 0.3, points: 500 },
    ramps: ramps,
    // Izquierdo: reposo hacia abajo-derecha (+30°), arriba hacia arriba-derecha (-30°).
    // Derecho: reposo hacia abajo-izquierda (150°), arriba hacia arriba-izquierda (210°).
    // Superior: como el derecho, arriba a la derecha; usa la misma tecla que el derecho.
    flippers: [
      { side: 'left', pivot: pt(180, 810), length: 90,
        restAngle: Math.PI / 6, upAngle: -Math.PI / 6, angularSpeed: 18 },
      { side: 'right', pivot: pt(MIRROR_X - 180, 810), length: 90,
        restAngle: (5 * Math.PI) / 6, upAngle: (7 * Math.PI) / 6, angularSpeed: 18 },
      { side: 'right', upper: true, pivot: pt(545, 420), length: 78,
        restAngle: (5 * Math.PI) / 6, upAngle: (7 * Math.PI) / 6, angularSpeed: 18 }
    ],
    // x, y: posición de reposo de la bola en el carril.
    plunger: { x: 572, y: 870, maxCharge: 1, chargeTime: 1.2, minLaunch: 900, maxLaunch: 2000 },
    drainY: 920,
    assets: {
      background: 'assets/mesa.svg', galeon: 'assets/galeon.svg', skull: 'assets/calavera.svg',
      chest: 'assets/cofre.svg', cannon: 'assets/canon.svg', barrel: 'assets/barril.svg',
      letters: 'assets/letras.svg', frame: 'assets/marco.svg'
    }
  };

  // --- Dibujo ------------------------------------------------------------
  // `assets` es el cargador de js/assets.js (get(name) devuelve null si falta la
  // imagen: entonces simplemente no se dibuja ese arte; la física no cambia).

  var LETTER_CELL = 36; // celda de assets/letras.svg (fila 0 apagada, fila 1 encendida)

  // Luz desde arriba a la izquierda: las sombras caen hacia abajo a la derecha.
  var SHADOW = 'rgba(0, 0, 0, 0.45)';
  function shadowOn(ctx, dx, dy, blur, color) {
    ctx.shadowColor = color || SHADOW;
    ctx.shadowOffsetX = dx;
    ctx.shadowOffsetY = dy;
    ctx.shadowBlur = blur;
  }
  function shadowOff(ctx) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0)';
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.shadowBlur = 0;
  }

  function img(assets, name) { return assets && assets.get ? assets.get(name) : null; }

  function drawCentered(ctx, image, x, y, w, h) {
    if (image) ctx.drawImage(image, x - w / 2, y - h / 2, w, h);
  }

  function tracePath(ctx, path) {
    ctx.beginPath();
    ctx.moveTo(path[0].x, path[0].y);
    for (var i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
  }

  // Capa estática: fondo, rieles, slingshots, barriles y adornos. Se pre-renderiza una vez.
  function drawStatic(ctx, table, assets) {
    table = table || TABLE;
    var bg = img(assets, 'background');
    if (bg) ctx.drawImage(bg, 0, 0, table.width, table.height);

    shadowOn(ctx, 4, 6, 6);
    drawCentered(ctx, img(assets, 'galeon'), 462, 262, 96, 88);
    drawCentered(ctx, img(assets, 'skull'), 300, 291, 54, 54);
    shadowOff(ctx);

    // Rieles con relieve: sombra proyectada, cuerpo oscuro, latón y filo de luz.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    function strokeWalls(dx, dy) {
      ctx.beginPath();
      table.walls.forEach(function (w) {
        ctx.moveTo(w.a.x + dx, w.a.y + dy);
        ctx.lineTo(w.b.x + dx, w.b.y + dy);
      });
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 10;
    strokeWalls(4, 6);
    ctx.strokeStyle = '#2a1608';
    ctx.lineWidth = 10;
    strokeWalls(0, 0);
    ctx.strokeStyle = '#b9822f';
    ctx.lineWidth = 6;
    strokeWalls(0, 0);
    ctx.strokeStyle = '#e8b25a';
    ctx.lineWidth = 3;
    strokeWalls(-0.8, -0.8);
    ctx.strokeStyle = 'rgba(255, 240, 190, 0.7)';
    ctx.lineWidth = 1;
    strokeWalls(-1.4, -1.4);

    // Slingshots: cuña de madera con borde activo dorado
    table.slingshots.forEach(function (sl) {
      shadowOn(ctx, 4, 6, 6);
      ctx.fillStyle = '#3d2410';
      ctx.beginPath();
      ctx.moveTo(sl.a.x, sl.a.y);
      ctx.lineTo(sl.b.x, sl.b.y);
      ctx.lineTo(sl.c.x, sl.c.y);
      ctx.closePath();
      ctx.fill();
      shadowOff(ctx);
      var sg = ctx.createLinearGradient(sl.a.x, sl.a.y, sl.c.x, sl.c.y);
      sg.addColorStop(0, 'rgba(255, 220, 150, 0.30)');
      sg.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
      ctx.fillStyle = sg;
      ctx.fill();
      ctx.strokeStyle = '#1d1007';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(sl.a.x, sl.a.y);
      ctx.lineTo(sl.b.x, sl.b.y);
      ctx.stroke();
    });

    // Barriles (bumpers)
    var barrel = img(assets, 'barrel');
    shadowOn(ctx, 4, 7, 7);
    table.bumpers.forEach(function (bp) {
      drawCentered(ctx, barrel, bp.x, bp.y, bp.r * 2 + 6, bp.r * 2 + 6);
    });
    shadowOff(ctx);

    // Carriles del Nido del Vigía: flechas tenues
    ctx.fillStyle = 'rgba(30, 16, 7, 0.35)';
    table.rollovers.forEach(function (r) {
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r + 5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Capa dinámica: lo que cambia con el estado de la mesa (`ts` = tableState).
  function drawDynamic(ctx, table, assets, ts) {
    table = table || TABLE;
    ts = ts || {};

    // Rollovers
    table.rollovers.forEach(function (r, i) {
      var lit = ts.rollovers && ts.rollovers[i];
      var g = ctx.createRadialGradient(r.x - 3, r.y - 3, 1, r.x, r.y, r.r);
      g.addColorStop(0, lit ? '#fff6c8' : '#6a5a3a');
      g.addColorStop(1, lit ? '#f0b020' : '#2c2216');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r - 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = lit ? '#fff0a0' : '#8a6a30';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r - 4, Math.PI * 0.95, Math.PI * 1.55);
      ctx.stroke();
      if (lit) {
        ctx.fillStyle = 'rgba(255, 220, 100, 0.22)';
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r + 5, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // Cañones (drop targets): en pie o abatidos
    var cannon = img(assets, 'cannon');
    table.dropTargets.forEach(function (d, i) {
      var up = !ts.dropTargets || ts.dropTargets[i];
      var my = (d.a.y + d.b.y) / 2;
      if (!up) {
        // Ranura hundida: borde oscuro arriba-izquierda, claro abajo-derecha
        ctx.fillStyle = 'rgba(10, 6, 3, 0.6)';
        ctx.fillRect(d.a.x - 9, my - 13, 18, 26);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(d.a.x - 9, my + 13);
        ctx.lineTo(d.a.x - 9, my - 13);
        ctx.lineTo(d.a.x + 9, my - 13);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 230, 170, 0.35)';
        ctx.beginPath();
        ctx.moveTo(d.a.x + 9, my - 13);
        ctx.lineTo(d.a.x + 9, my + 13);
        ctx.lineTo(d.a.x - 9, my + 13);
        ctx.stroke();
        return;
      }
      if (cannon) {
        ctx.save();
        shadowOn(ctx, 4, 3, 5);
        ctx.translate(d.a.x, my);
        ctx.rotate(-Math.PI / 2);
        ctx.drawImage(cannon, -22, -22, 44, 44);
        ctx.restore();
      }
    });

    // Cueva del Tesoro
    var sc = table.saucer;
    var holding = ts.saucer && ts.saucer.holding;
    if (holding) {
      ctx.fillStyle = 'rgba(255, 217, 102, 0.35)';
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, sc.r + 10, 0, Math.PI * 2);
      ctx.fill();
    }
    shadowOn(ctx, 3, 5, 6);
    drawCentered(ctx, img(assets, 'chest'), sc.x, sc.y, sc.r * 2 + 14, sc.r * 2 + 14);
    shadowOff(ctx);
  }

  // Capa elevada de las rampas: se dibuja por encima de la bola cuando va por la base.
  function drawRamps(ctx, table, ts) {
    table = table || TABLE;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    table.ramps.forEach(function (rp) {
      var active = ts && ts.layer === 'ramp:' + rp.id;
      // Sombra lejana sobre la base: la rampa está elevada.
      ctx.save();
      ctx.translate(7, 12);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.lineWidth = 20;
      tracePath(ctx, rp.path);
      ctx.stroke();
      ctx.restore();
      [['rgba(20, 10, 4, 0.55)', 22], [active ? 'rgba(255, 217, 102, 0.55)' : 'rgba(200, 146, 58, 0.30)', 16],
       ['rgba(255, 235, 170, 0.5)', 2]].forEach(function (st) {
        ctx.strokeStyle = st[0];
        ctx.lineWidth = st[1];
        tracePath(ctx, rp.path);
        ctx.stroke();
      });
      // Filo de luz en el borde superior-izquierdo del tubo
      ctx.save();
      ctx.translate(-5, -5);
      ctx.strokeStyle = 'rgba(255, 245, 200, 0.45)';
      ctx.lineWidth = 1.5;
      tracePath(ctx, rp.path);
      ctx.stroke();
      ctx.restore();
      [rp.entry, rp.exit].forEach(function (m, k) {
        ctx.strokeStyle = k === 0 ? '#ffd34d' : '#9be3a0';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(m.x, m.y, Math.min(m.r, 18), 0, Math.PI * 2);
        ctx.stroke();
      });
    });
  }

  // Letras P-I-R-A-T-A: se dibujan por encima de la rampa del Puerto y del cabo del marco.
  function drawLetters(ctx, table, assets, ts) {
    table = table || TABLE;
    var letters = img(assets, 'letters');
    if (!letters) return;
    shadowOn(ctx, 3, 4, 4);
    table.targets.forEach(function (t, i) {
      var lit = ts && ts.letters && ts.letters[t.id];
      var my = (t.a.y + t.b.y) / 2;
      ctx.drawImage(letters, i * LETTER_CELL, lit ? LETTER_CELL : 0, LETTER_CELL, LETTER_CELL,
        13, my - 14, 28, 28);
    });
    shadowOff(ctx);
  }

  function drawFrame(ctx, table, assets) {
    table = table || TABLE;
    var fr = img(assets, 'frame');
    if (fr) ctx.drawImage(fr, 0, 0, table.width, table.height);
  }

  // Conveniencia: capa estática + dinámica.
  function drawTable(ctx, table, assets, ts) {
    drawStatic(ctx, table, assets);
    drawDynamic(ctx, table, assets, ts);
  }

  // `states`: un { angle } por flipper, en el mismo orden que table.flippers.
  function drawFlippers(ctx, table, states, halfWidth) {
    ctx.lineCap = 'round';
    table.flippers.forEach(function (f, i) {
      var ang = states[i].angle;
      var tx = f.pivot.x + Math.cos(ang) * f.length;
      var ty = f.pivot.y + Math.sin(ang) * f.length;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.lineWidth = halfWidth * 2 + 4;
      ctx.beginPath();
      ctx.moveTo(f.pivot.x + 4, f.pivot.y + 7);
      ctx.lineTo(tx + 4, ty + 7);
      ctx.stroke();
      ctx.strokeStyle = '#2a1608';
      ctx.lineWidth = halfWidth * 2 + 4;
      ctx.beginPath();
      ctx.moveTo(f.pivot.x, f.pivot.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.strokeStyle = '#e9d3a0';
      ctx.lineWidth = halfWidth * 2 - 1;
      ctx.beginPath();
      ctx.moveTo(f.pivot.x, f.pivot.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      // Filo de luz en la cara superior y remache del pivote
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(f.pivot.x - 1.5, f.pivot.y - 3.5);
      ctx.lineTo(tx - 1.5, ty - 3.5);
      ctx.stroke();
      var pg = ctx.createRadialGradient(f.pivot.x - 2, f.pivot.y - 2, 0.5, f.pivot.x, f.pivot.y, halfWidth * 0.7);
      pg.addColorStop(0, '#ffe9a8');
      pg.addColorStop(1, '#8a5a1a');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(f.pivot.x, f.pivot.y, halfWidth * 0.6, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  var api = {
    TABLE: TABLE, LETTER_IDS: LETTER_IDS, drawTable: drawTable, drawStatic: drawStatic,
    drawDynamic: drawDynamic, drawRamps: drawRamps, drawFrame: drawFrame, drawLetters: drawLetters, drawFlippers: drawFlippers
  };

  root.Pinball = root.Pinball || {};
  Object.keys(api).forEach(function (k) { root.Pinball[k] = api[k]; });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
