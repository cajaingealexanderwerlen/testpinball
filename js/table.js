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
  var leftGuides = [
    seg(10, 300, 10, 704),   // pared lateral
    // Guía inferior hacia el flipper (canal exterior). Acaba en el punto tangente de
    // la cara superior del flipper en reposo y es paralela a ella (30°), para que la
    // bola pase de la guía al flipper sin escalón.
    seg(10, 704, 183.5, 804),
    seg(55, 620, 55, 684),   // guía interior del canal lateral
    seg(55, 684, 165, 755)
  ];
  var rightGuides = leftGuides.map(mirrorSeg);
  // La pared lateral derecha es la pared interior del carril del plunger (x=555).
  rightGuides[0] = seg(555, 230, 555, 700);

  var walls = []
    .concat(topArc())
    .concat(leftGuides)
    .concat(rightGuides)
    .concat([
      seg(590, 300, 590, 880), // pared exterior derecha (carril del plunger)
      seg(555, 700, 555, 880), // pared interior del carril, tramo inferior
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

  var TABLE = {
    width: 600,
    height: 900,
    ballRadius: 10,
    gravity: 1500,          // px/s^2 (mesa inclinada)
    restitutionWall: 0.5,
    maxBallSpeed: 2200,     // px/s
    fixedDt: 1 / 120,       // s
    maxStepsPerFrame: 10,
    bumpers: [
      { x: 185, y: 320, r: 28, kick: 350, points: 100 },
      { x: 380, y: 320, r: 28, kick: 350, points: 100 },
      { x: 282, y: 430, r: 28, kick: 350, points: 100 }
    ],
    slingshots: [slingLeft, slingRight],
    walls: walls,
    // Izquierdo: reposo hacia abajo-derecha (+30°), arriba hacia arriba-derecha (-30°).
    // Derecho: reposo hacia abajo-izquierda (150°), arriba hacia arriba-izquierda (210°).
    flippers: [
      { side: 'left', pivot: pt(180, 810), length: 90,
        restAngle: Math.PI / 6, upAngle: -Math.PI / 6, angularSpeed: 18 },
      { side: 'right', pivot: pt(MIRROR_X - 180, 810), length: 90,
        restAngle: (5 * Math.PI) / 6, upAngle: (7 * Math.PI) / 6, angularSpeed: 18 }
    ],
    // x, y: posición de reposo de la bola en el carril.
    plunger: { x: 572, y: 870, maxCharge: 1, chargeTime: 1.2, minLaunch: 900, maxLaunch: 2000 },
    drainY: 920
  };

  function drawTable(ctx, table) {
    table = table || TABLE;

    // Paredes y guías
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#8a8ae6';
    ctx.lineWidth = 6;
    ctx.beginPath();
    table.walls.forEach(function (w) {
      ctx.moveTo(w.a.x, w.a.y);
      ctx.lineTo(w.b.x, w.b.y);
    });
    ctx.stroke();

    // Slingshots
    table.slingshots.forEach(function (s) {
      ctx.fillStyle = '#2a2a5a';
      ctx.beginPath();
      ctx.moveTo(s.a.x, s.a.y);
      ctx.lineTo(s.b.x, s.b.y);
      ctx.lineTo(s.c.x, s.c.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffb347';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s.a.x, s.a.y);
      ctx.lineTo(s.b.x, s.b.y);
      ctx.stroke();
    });

    // Bumpers
    table.bumpers.forEach(function (b) {
      ctx.fillStyle = '#e63e6d';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffd1dc';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#ffd1dc';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.4, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // `states`: un { angle } por flipper, en el mismo orden que table.flippers.
  function drawFlippers(ctx, table, states, halfWidth) {
    ctx.lineCap = 'round';
    table.flippers.forEach(function (f, i) {
      var ang = states[i].angle;
      ctx.strokeStyle = '#f2f2ff';
      ctx.lineWidth = halfWidth * 2;
      ctx.beginPath();
      ctx.moveTo(f.pivot.x, f.pivot.y);
      ctx.lineTo(f.pivot.x + Math.cos(ang) * f.length, f.pivot.y + Math.sin(ang) * f.length);
      ctx.stroke();
      ctx.fillStyle = '#8a8ae6';
      ctx.beginPath();
      ctx.arc(f.pivot.x, f.pivot.y, halfWidth * 0.6, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  var api = { TABLE: TABLE, drawTable: drawTable, drawFlippers: drawFlippers };

  root.Pinball = root.Pinball || {};
  Object.keys(api).forEach(function (k) { root.Pinball[k] = api[k]; });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
