/* ===== /sam4h/ mini games =====
   Five new silent, self-playing games for the band under the options. They replace the
   Rocket Run / Brick Breaker / Pong / Snake / Car Dodge set so nothing here repeats what
   the other pages show. Rules kept from before: nothing to click, no sound, no words, no
   letters, no numbers on screen, a random game per question and never the same game twice
   in a row, randomised inside each game (speed, palette, layout).
   Each game draws into the same #agwrap band, so the geometry and the clear comment band
   are unchanged. */
(function () {
  var wrap = null, cv = null, ctx = null, W = 0, H = 0, dpr = 1;
  var raf = 0, cur = null, curIdx = -1, t = 0, last = 0;

  var PALETTES = [
    ['#22d3ee', '#a855f7', '#f0abfc'],
    ['#38bdf8', '#818cf8', '#e879f9'],
    ['#fbbf24', '#fb7185', '#a78bfa'],
    ['#34d399', '#22d3ee', '#c084fc'],
    ['#f472b6', '#facc15', '#60a5fa']
  ];

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pickOne(a) { return a[Math.floor(Math.random() * a.length)]; }
  function ease(x) { return 1 - Math.pow(1 - x, 3); }

  /* ---------- canvas plumbing ---------- */
  function ensure() {
    var frame = document.getElementById('frame');
    wrap = document.getElementById('agwrap');
    if (!wrap && frame) {
      wrap = document.createElement('div');
      wrap.id = 'agwrap';
      frame.appendChild(wrap);
    }
    if (!wrap) return false;
    /* The band is positioned in cqw/cqh units by the engine stylesheet. Browsers without
       container query units drop those declarations, the absolutely positioned band then
       shrink-wraps to the canvas and the game only paints a narrow panel on the left.
       Percentages of the same stage give identical geometry everywhere. */
    wrap.style.left = '4%';
    wrap.style.right = '4%';
    wrap.style.top = '60.4%';
    wrap.style.height = '16.8%';
    wrap.style.width = 'auto';
    var old = wrap.querySelector('canvas');
    if (!cv) {
      cv = document.createElement('canvas');
      cv.style.cssText = 'display:block;width:100%;height:100%';
      wrap.appendChild(cv);
      ctx = cv.getContext('2d');
    }
    if (old && old !== cv) { old.parentNode.removeChild(old); }
    /* the old layer put a game title and a score on the band; keep the band textless */
    ['agtag', 'agscore'].forEach(function (id) {
      var e = document.getElementById(id);
      if (e) { e.style.display = 'none'; }
    });
    return true;
  }

  function size() {
    if (!cv) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    var r = wrap.getBoundingClientRect();
    var host = wrap.parentElement;
    var hr = host ? host.getBoundingClientRect() : r;
    var w = Math.round(r.width), h = Math.round(r.height);
    /* if the band has collapsed to its content, take the stage width instead of a sliver */
    if (!w || w < hr.width * 0.6) w = Math.round(hr.width * 0.92);
    if (!h || h < 40) h = Math.round(hr.height * 0.168);
    w = Math.max(160, w); h = Math.max(48, h);
    if (cv.style.width !== w + 'px') cv.style.width = w + 'px';
    if (cv.style.height !== h + 'px') cv.style.height = h + 'px';
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    if (W !== w || H !== h) { W = w; H = h; return true; }
    return false;
  }

  /* ---------- shared bits ---------- */
  function glow(c, col, blur) {
    c.shadowColor = col;
    c.shadowBlur = blur == null ? 12 : blur;
  }
  function noGlow(c) { c.shadowBlur = 0; c.shadowColor = 'transparent'; }

  function trailClear(c, alpha) {
    c.fillStyle = 'rgba(4,8,18,' + (alpha == null ? 0.28 : alpha) + ')';
    c.fillRect(0, 0, W, H);
  }

  function spark(s, x, y, n, col, spread) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, Math.PI * 2), sp = rnd(0.2, 1) * (spread || 60);
      s.p.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, col: col, r: rnd(0.8, 2.4) });
    }
  }
  function stepParticles(s, dt) {
    for (var i = s.p.length - 1; i >= 0; i--) {
      var p = s.p[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.96; p.vy *= 0.96; p.life -= dt * 1.6;
      if (p.life <= 0) s.p.splice(i, 1);
    }
  }
  function drawParticles(c, s) {
    for (var i = 0; i < s.p.length; i++) {
      var p = s.p[i];
      c.globalAlpha = Math.max(0, p.life);
      glow(c, p.col, 8);
      c.fillStyle = p.col;
      c.beginPath(); c.arc(p.x, p.y, p.r * (0.6 + p.life * 0.6), 0, 6.2832); c.fill();
    }
    c.globalAlpha = 1; noGlow(c);
  }

  /* ================= 1. gate threader ================= */
  var GATE = {
    name: 'gates',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.x = W * 0.22;
      s.y = H * 0.5;
      s.vy = 0;
      s.speed = rnd(70, 105);
      s.gapH = H * rnd(0.44, 0.58);
      s.gates = [];
      s.spawn = 0;
      s.hue = 0;
    },
    step: function (s, dt) {
      s.spawn -= dt;
      if (s.spawn <= 0) {
        s.spawn = rnd(0.85, 1.25);
        s.gates.push({ x: W + 20, gap: rnd(s.gapH * 0.5 + 6, H - s.gapH * 0.5 - 6), w: rnd(9, 15), hue: rnd(0, 60) });
      }
      var target = H * 0.5, best = null;
      for (var i = 0; i < s.gates.length; i++) {
        var g = s.gates[i];
        if (g.x + g.w > s.x - 6 && (best === null || g.x < best.x)) { best = g; }
      }
      if (best) { target = best.gap; }
      var want = (target - s.y) * 5.2;
      s.vy += (want - s.vy) * Math.min(1, dt * 7);
      s.y += s.vy * dt;
      s.y = Math.max(6, Math.min(H - 6, s.y));
      for (var j = s.gates.length - 1; j >= 0; j--) {
        var gg = s.gates[j];
        gg.x -= s.speed * dt;
        if (!gg.passed && gg.x + gg.w < s.x) { gg.passed = true; spark(s, s.x, s.y, 8, s.col[1], 45); }
        if (gg.x < -30) s.gates.splice(j, 1);
      }
      if (Math.random() < dt * 30) {
        s.p.push({ x: s.x, y: s.y, vx: rnd(-14, -40), vy: rnd(-10, 10), life: 0.9, col: s.col[0], r: rnd(0.7, 1.8) });
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      trailClear(c, 0.3);
      for (var i = 0; i < s.gates.length; i++) {
        var g = s.gates[i];
        glow(c, s.col[1], 14);
        var grd = c.createLinearGradient(g.x, 0, g.x + g.w, 0);
        grd.addColorStop(0, s.col[0]); grd.addColorStop(1, s.col[1]);
        c.fillStyle = grd;
        c.globalAlpha = 0.92;
        c.fillRect(g.x, 0, g.w, g.gap - s.gapH / 2);
        c.fillRect(g.x, g.gap + s.gapH / 2, g.w, H - (g.gap + s.gapH / 2));
        c.globalAlpha = 1;
      }
      drawParticles(c, s);
      glow(c, s.col[0], 22);
      c.fillStyle = '#eaf7ff';
      c.beginPath(); c.arc(s.x, s.y, 4.4, 0, 6.2832); c.fill();
      noGlow(c);
    }
  };

  /* ================= 2. lane rush ================= */
  var LANE = {
    name: 'lanes',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.lanes = Math.random() < 0.5 ? 3 : 4;
      s.lane = Math.floor(rnd(0, s.lanes));
      s.pos = s.lane;
      s.speed = rnd(120, 190);
      s.dash = 0;
      s.switch = rnd(0.9, 1.5);
    },
    step: function (s, dt) {
      s.dash = (s.dash + s.speed * dt) % 34;
      s.switch -= dt;
      if (s.switch <= 0) {
        s.switch = rnd(0.9, 1.7);
        var n = Math.floor(rnd(0, s.lanes));
        if (n === s.lane) n = (n + 1 + Math.floor(rnd(0, s.lanes - 1))) % s.lanes;
        s.lane = n;
      }
      s.pos += (s.lane - s.pos) * Math.min(1, dt * 4.5);
      var y = H * 0.5 + (s.pos - (s.lanes - 1) / 2) * (H * 0.62 / s.lanes);
      s.y = y;
      if (Math.random() < dt * 26) {
        s.p.push({ x: W * 0.5 + rnd(-6, 6), y: y + rnd(-2, 2), vx: -s.speed * 1.2, vy: rnd(-6, 6), life: 1, col: s.col[0], r: rnd(0.8, 2) });
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      trailClear(c, 0.34);
      /* road */
      var top = H * 0.12, bot = H * 0.92;
      for (var i = 0; i <= s.lanes; i++) {
        var y = top + (bot - top) * (i / s.lanes);
        c.globalAlpha = 0.16;
        glow(c, s.col[1], 10);
        c.strokeStyle = s.col[1];
        c.lineWidth = 1;
        c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
        c.globalAlpha = 1;
      }
      /* moving dashes */
      c.setLineDash([14, 20]);
      c.lineDashOffset = -s.dash;
      c.globalAlpha = 0.4;
      glow(c, s.col[0], 12);
      c.strokeStyle = s.col[0];
      c.lineWidth = 2;
      for (var j = 0; j < s.lanes; j++) {
        var yy = top + (bot - top) * ((j + 0.5) / s.lanes);
        c.beginPath(); c.moveTo(0, yy); c.lineTo(W, yy); c.stroke();
      }
      c.setLineDash([]);
      c.globalAlpha = 1;
      drawParticles(c, s);
      glow(c, s.col[0], 24);
      c.fillStyle = '#f2fbff';
      c.beginPath();
      c.ellipse(W * 0.5, s.y, 9, 3.6, 0, 0, 6.2832);
      c.fill();
      noGlow(c);
    }
  };

  /* ================= 3. crystal catch ================= */
  var CATCH = {
    name: 'catch',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.cx = W * 0.5;
      s.dir = 1;
      s.speed = rnd(90, 150);
      s.items = [];
      s.spawn = 0.2;
    },
    step: function (s, dt) {
      s.cx += s.dir * s.speed * dt;
      if (s.cx > W - 26) { s.cx = W - 26; s.dir = -1; }
      if (s.cx < 26) { s.cx = 26; s.dir = 1; }
      if (Math.random() < dt * 0.6) s.dir *= -1;
      s.spawn -= dt;
      if (s.spawn <= 0) {
        s.spawn = rnd(0.4, 0.9);
        s.items.push({ x: rnd(14, W - 14), y: -8, vy: rnd(40, 80), r: rnd(2.4, 4), spin: rnd(0, 6) });
      }
      for (var i = s.items.length - 1; i >= 0; i--) {
        var it = s.items[i];
        it.y += it.vy * dt; it.spin += dt * 3;
        if (it.y > H - 14) {
          if (Math.abs(it.x - s.cx) < 24) { spark(s, it.x, H - 12, 10, s.col[2], 55); }
          s.items.splice(i, 1);
        }
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      trailClear(c, 0.3);
      for (var i = 0; i < s.items.length; i++) {
        var it = s.items[i];
        glow(c, s.col[2], 12);
        c.fillStyle = s.col[2];
        c.save(); c.translate(it.x, it.y); c.rotate(it.spin);
        c.beginPath();
        c.moveTo(0, -it.r * 1.6); c.lineTo(it.r, 0); c.lineTo(0, it.r * 1.6); c.lineTo(-it.r, 0);
        c.closePath(); c.fill(); c.restore();
      }
      noGlow(c);
      drawParticles(c, s);
      glow(c, s.col[0], 20);
      c.strokeStyle = s.col[0];
      c.lineWidth = 3;
      c.beginPath();
      c.arc(s.cx, H + 6, 26, Math.PI * 1.15, Math.PI * 1.85);
      c.stroke();
      noGlow(c);
    }
  };

  /* ================= 4. orbit drift ================= */
  var ORBIT = {
    name: 'orbit',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.cx = W * 0.26; s.cy = H * 0.5;
      s.r = Math.min(H * 0.3, W * 0.14);
      s.a = rnd(0, 6.2832);
      s.w = rnd(1.1, 1.9) * (Math.random() < 0.5 ? 1 : -1);
      s.rocks = [];
      s.spawn = 0.3;
      s.tilt = rnd(-0.35, 0.35);
    },
    step: function (s, dt) {
      s.a += s.w * dt;
      s.spawn -= dt;
      if (s.spawn <= 0) {
        s.spawn = rnd(0.7, 1.3);
        s.rocks.push({ x: W + 12, y: rnd(8, H - 8), r: rnd(2, 5), v: rnd(35, 70) });
      }
      for (var i = s.rocks.length - 1; i >= 0; i--) {
        var r = s.rocks[i];
        r.x -= r.v * dt;
        if (r.x < -12) s.rocks.splice(i, 1);
      }
      if (Math.random() < dt * 18) {
        var px = s.cx + Math.cos(s.a) * s.r, py = s.cy + Math.sin(s.a) * s.r * Math.cos(s.tilt);
        s.p.push({ x: px, y: py, vx: rnd(-8, 8), vy: rnd(-8, 8), life: 0.8, col: s.col[0], r: rnd(0.6, 1.6) });
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      trailClear(c, 0.32);
      /* planet */
      var g = c.createRadialGradient(s.cx, s.cy, 1, s.cx, s.cy, s.r * 1.8);
      g.addColorStop(0, s.col[1]); g.addColorStop(1, 'rgba(6,10,24,0)');
      c.globalAlpha = 0.55; c.fillStyle = g;
      c.beginPath(); c.arc(s.cx, s.cy, s.r * 1.8, 0, 6.2832); c.fill();
      c.globalAlpha = 1;
      glow(c, s.col[1], 18);
      c.strokeStyle = s.col[1];
      c.lineWidth = 1;
      c.beginPath();
      c.ellipse(s.cx, s.cy, s.r * 1.5, s.r * 1.5 * Math.cos(s.tilt), s.tilt, 0, 6.2832);
      c.stroke();
      noGlow(c);
      /* asteroids */
      c.fillStyle = 'rgba(200,214,240,.5)';
      for (var i = 0; i < s.rocks.length; i++) {
        var r = s.rocks[i];
        c.beginPath(); c.arc(r.x, r.y, r.r, 0, 6.2832); c.fill();
      }
      drawParticles(c, s);
      /* satellite */
      var px = s.cx + Math.cos(s.a) * s.r, py = s.cy + Math.sin(s.a) * s.r * Math.cos(s.tilt);
      glow(c, s.col[0], 20);
      c.fillStyle = '#f4fbff';
      c.beginPath(); c.arc(px, py, 3.2, 0, 6.2832); c.fill();
      noGlow(c);
    }
  };

  /* ================= 5. tile pulse ================= */
  var TILE = {
    name: 'tiles',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.cols = Math.max(6, Math.round(W / 46));
      s.rows = 2;
      s.cw = W / s.cols;
      s.ch = H / s.rows;
      s.c = Math.floor(rnd(0, s.cols));
      s.r = Math.floor(rnd(0, s.rows));
      s.step = 0;
      s.wait = 0.18;
      s.lit = {};
      s.hue = rnd(0, 1);
    },
    step: function (s, dt) {
      s.wait -= dt;
      if (s.wait <= 0) {
        s.wait = rnd(0.22, 0.42);
        var opts = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        var d = pickOne(opts);
        s.c = Math.max(0, Math.min(s.cols - 1, s.c + d[0]));
        s.r = Math.max(0, Math.min(s.rows - 1, s.r + d[1]));
        s.lit[s.c + ':' + s.r] = 1;
        spark(s, (s.c + 0.5) * s.cw, (s.r + 0.5) * s.ch, 5, s.col[2], 40);
      }
      for (var k in s.lit) { s.lit[k] -= dt * 0.85; if (s.lit[k] <= 0) delete s.lit[k]; }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      trailClear(c, 0.34);
      for (var i = 0; i < s.cols; i++) {
        for (var j = 0; j < s.rows; j++) {
          var a = s.lit[i + ':' + j] || 0;
          var x = i * s.cw + 3, y = j * s.ch + 3, w = s.cw - 6, h = s.ch - 6;
          c.globalAlpha = 0.1 + a * 0.75;
          glow(c, s.col[1], 14 * a);
          c.fillStyle = a > 0 ? s.col[1] : 'rgba(120,150,210,.5)';
          var rr = Math.min(6, h / 2);
          c.beginPath();
          if (c.roundRect) { c.roundRect(x, y, w, h, rr); } else { c.rect(x, y, w, h); }
          c.fill();
        }
      }
      c.globalAlpha = 1; noGlow(c);
      drawParticles(c, s);
      var px = (s.c + 0.5) * s.cw, py = (s.r + 0.5) * s.ch;
      glow(c, s.col[0], 22);
      c.fillStyle = '#ffffff';
      c.beginPath(); c.arc(px, py, 4, 0, 6.2832); c.fill();
      noGlow(c);
    }
  };

  /* ================= 6. comet ================= */
  var COMET = {
    name: 'comet',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.trail = [];
      s.reset = function () {
        s.x = -20; s.y = rnd(H * 0.25, H * 0.75);
        s.vx = rnd(85, 150); s.vy = rnd(-14, 14);
        s.amp = rnd(H * 0.12, H * 0.3); s.ph = rnd(0, 6.2832); s.wave = rnd(1.2, 2.4);
      };
      s.reset();
    },
    step: function (s, dt) {
      s.ph += dt * s.wave;
      s.x += s.vx * dt;
      s.y += (s.vy + Math.cos(s.ph) * s.amp) * dt;
      if (s.y < 6) { s.y = 6; s.vy = Math.abs(s.vy); }
      if (s.y > H - 6) { s.y = H - 6; s.vy = -Math.abs(s.vy); }
      s.trail.push({ x: s.x, y: s.y, life: 1 });
      if (s.trail.length > 46) s.trail.shift();
      for (var i = 0; i < s.trail.length; i++) s.trail[i].life -= dt * 0.75;
      if (Math.random() < dt * 22) {
        s.p.push({ x: s.x, y: s.y, vx: rnd(-24, -6), vy: rnd(-10, 10), life: 0.9, col: s.col[2], r: rnd(0.6, 1.8) });
      }
      if (s.x > W + 24) { spark(s, W - 6, s.y, 16, s.col[1], 90); s.reset(); s.x = -20; }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      trailClear(c, 0.24);
      for (var i = 1; i < s.trail.length; i++) {
        var a = s.trail[i - 1], b = s.trail[i];
        var k = Math.max(0, b.life);
        if (k <= 0) continue;
        c.globalAlpha = 0.55 * k;
        glow(c, s.col[0], 16 * k);
        c.strokeStyle = i > s.trail.length - 8 ? s.col[2] : s.col[0];
        c.lineWidth = 1 + 5 * k;
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      }
      c.globalAlpha = 1;
      drawParticles(c, s);
      glow(c, s.col[2], 26);
      c.fillStyle = '#ffffff';
      c.beginPath(); c.arc(s.x, s.y, 4.6, 0, 6.2832); c.fill();
      noGlow(c);
    }
  };

  /* ================= 7. hex bounce ================= */
  var HEX = {
    name: 'hex',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.cx = W * 0.5; s.cy = H * 0.5;
      s.R = Math.min(W * 0.3, H * 0.44);
      s.rot = rnd(0, 1); s.spin = (Math.random() < 0.5 ? -1 : 1) * rnd(0.25, 0.55);
      s.orbs = [];
      var n = 2 + Math.floor(rnd(0, 2));
      for (var i = 0; i < n; i++) {
        var a = rnd(0, 6.2832), sp = rnd(45, 95);
        s.orbs.push({ x: s.cx + Math.cos(a) * s.R * 0.4, y: s.cy + Math.sin(a) * s.R * 0.4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rnd(2.6, 4), c: s.col[i % 3] });
      }
    },
    step: function (s, dt) {
      s.rot += s.spin * dt;
      var ap = s.R * 0.5 * Math.sqrt(3) * 0.94;
      for (var i = 0; i < s.orbs.length; i++) {
        var o = s.orbs[i];
        o.x += o.vx * dt; o.y += o.vy * dt;
        for (var k = 0; k < 6; k++) {
          var a = s.rot + k * Math.PI / 3;
          var nx = Math.cos(a + Math.PI / 2), ny = Math.sin(a + Math.PI / 2);
          var d = (o.x - s.cx) * nx + (o.y - s.cy) * ny;
          if (d > ap - o.r) {
            var push = d - (ap - o.r);
            o.x -= nx * push; o.y -= ny * push;
            var dot = o.vx * nx + o.vy * ny;
            o.vx -= 2 * dot * nx; o.vy -= 2 * dot * ny;
            if (Math.random() < 0.5) spark(s, o.x, o.y, 3, o.c, 30);
          }
        }
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      trailClear(c, 0.34);
      glow(c, s.col[1], 16);
      c.strokeStyle = s.col[1];
      c.lineWidth = 1.6;
      c.beginPath();
      for (var k = 0; k <= 6; k++) {
        var a = s.rot + k * Math.PI / 3;
        var x = s.cx + Math.cos(a) * s.R, y = s.cy + Math.sin(a) * s.R;
        if (k === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
      noGlow(c);
      for (var i = 0; i < s.orbs.length; i++) {
        var o = s.orbs[i];
        glow(c, o.c, 20);
        c.fillStyle = o.c;
        c.beginPath(); c.arc(o.x, o.y, o.r, 0, 6.2832); c.fill();
      }
      drawParticles(c, s);
      noGlow(c);
    }
  };

  /* ================= 8. radar sweep ================= */
  var RADAR = {
    name: 'radar',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.cx = W * 0.5; s.cy = H * 0.5;
      s.R = Math.min(W * 0.42, H * 0.46);
      s.ang = rnd(0, 6.2832);
      s.spd = rnd(1.3, 2.1) * (Math.random() < 0.5 ? -1 : 1);
      s.rings = 3;
      s.blips = [];
      s.spawn = 0.1;
    },
    step: function (s, dt) {
      s.ang += s.spd * dt;
      s.spawn -= dt;
      if (s.spawn <= 0 && s.blips.length < 7) {
        s.spawn = rnd(0.3, 0.7);
        s.blips.push({ a: rnd(0, 6.2832), r: rnd(s.R * 0.25, s.R * 0.95), life: 1 });
      }
      for (var i = s.blips.length - 1; i >= 0; i--) {
        var b = s.blips[i];
        b.life -= dt * 0.32;
        if (b.life <= 0) s.blips.splice(i, 1);
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      trailClear(c, 0.4);
      c.strokeStyle = 'rgba(140,170,220,.22)';
      c.lineWidth = 1;
      for (var k = 1; k <= s.rings; k++) {
        c.beginPath(); c.arc(s.cx, s.cy, s.R * k / s.rings, 0, 6.2832); c.stroke();
      }
      c.beginPath(); c.moveTo(s.cx - s.R, s.cy); c.lineTo(s.cx + s.R, s.cy);
      c.moveTo(s.cx, s.cy - s.R); c.lineTo(s.cx, s.cy + s.R); c.stroke();
      /* sweep */
      var grd = c.createConicGradient ? null : null;
      for (var j = 0; j < 26; j++) {
        var a = s.ang - j * 0.035 * Math.sign(s.spd);
        c.globalAlpha = 0.5 * (1 - j / 26);
        glow(c, s.col[0], 10);
        c.strokeStyle = s.col[0];
        c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(s.cx, s.cy); c.lineTo(s.cx + Math.cos(a) * s.R, s.cy + Math.sin(a) * s.R); c.stroke();
      }
      c.globalAlpha = 1; noGlow(c);
      for (var i = 0; i < s.blips.length; i++) {
        var b = s.blips[i];
        var bx = s.cx + Math.cos(b.a) * b.r, by = s.cy + Math.sin(b.a) * b.r;
        c.globalAlpha = 0.25 + 0.75 * b.life;
        glow(c, s.col[2], 16);
        c.fillStyle = s.col[2];
        c.beginPath(); c.arc(bx, by, 2.6, 0, 6.2832); c.fill();
      }
      c.globalAlpha = 1; noGlow(c);
      drawParticles(c, s);
    }
  };

  /* ================= 9. domino wave ================= */
  var DOMINO = {
    name: 'domino',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.n = Math.max(8, Math.min(22, Math.floor(W / 26)));
      s.gap = W / (s.n + 1);
      s.tileW = Math.max(4, s.gap * 0.34);
      s.tileH = H * rnd(0.42, 0.56);
      s.base = H * 0.86;
      s.wave = -1.2;
      s.speed = rnd(1.1, 1.9);
      s.hold = 0;
    },
    step: function (s, dt) {
      if (s.hold > 0) {
        s.hold -= dt;
        if (s.hold <= 0) { s.wave = -1.2; }
      } else {
        s.wave += dt * s.speed * 3.2;
        if (s.wave - s.n > 2.2) s.hold = rnd(0.5, 0.9);
      }
      if (Math.random() < dt * 12) {
        s.p.push({ x: rnd(0, W), y: rnd(H * 0.3, s.base), vx: rnd(-6, 6), vy: rnd(-14, -4), life: 0.8, col: s.col[0], r: rnd(0.5, 1.4) });
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      trailClear(c, 0.36);
      c.strokeStyle = 'rgba(150,180,230,.25)';
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(0, s.base); c.lineTo(W, s.base); c.stroke();
      for (var i = 0; i < s.n; i++) {
        var a = Math.max(0, Math.min(1.45, (s.wave - i) * 0.9));
        var x = s.gap * (i + 1);
        c.save();
        c.translate(x, s.base);
        c.rotate(a);
        glow(c, a > 0.05 ? s.col[1] : s.col[0], 10 + 10 * a);
        c.fillStyle = a > 0.05 ? s.col[1] : s.col[0];
        c.globalAlpha = 0.35 + 0.6 * Math.min(1, a * 2 + 0.2);
        var rr = Math.min(3, s.tileW / 2);
        c.beginPath();
        if (c.roundRect) { c.roundRect(-s.tileW / 2, -s.tileH, s.tileW, s.tileH, rr); } else { c.rect(-s.tileW / 2, -s.tileH, s.tileW, s.tileH); }
        c.fill();
        c.restore();
      }
      c.globalAlpha = 1; noGlow(c);
      drawParticles(c, s);
    }
  };

  var GAMES = [GATE, LANE, CATCH, ORBIT, TILE, COMET, HEX, RADAR, DOMINO];

  /* ---------- runner ---------- */
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!cur) return;
    size();
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    try {
      cur.step(cur, dt);
      cur.draw(cur, ctx);
    } catch (e) {
      /* a game must never take the quiz down: stop it and wait for the next question */
      cur = null;
    }
  }

  function begin(i) {
    if (!ensure()) return;
    size();
    cur = GAMES[i];
    curIdx = i;
    cur.init(cur);
    last = performance.now();
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function nextGame() {
    var i = Math.floor(Math.random() * GAMES.length);
    if (i === curIdx) { i = (i + 1 + Math.floor(Math.random() * (GAMES.length - 1))) % GAMES.length; }
    begin(i);
  }

  /* app.js installs its own __agNext when the DOM is ready, which lands after this file.
     A guarded property keeps this page's games in place whatever order the two run in. */
  function myNext() { nextGame(); }
  try {
    Object.defineProperty(window, '__agNext', {
      configurable: true,
      get: function () { return myNext; },
      set: function () { /* the old engine's assignment is ignored */ }
    });
  } catch (e) {
    window.__agNext = myNext;
    document.addEventListener('DOMContentLoaded', function () { window.__agNext = myNext; });
  }
  window.__agForce = function (name) {
    for (var i = 0; i < GAMES.length; i++) { if (GAMES[i].name === name) { begin(i); return name; } }
    return 'unknown';
  };
  window.__agState = function () { return cur ? cur.name : 'none'; };

  window.addEventListener('resize', function () { if (cur) size(); });
})();
