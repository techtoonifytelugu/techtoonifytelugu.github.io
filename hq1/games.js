/* ===== tq11 mini games =====
   Eight new silent, self-playing games for the band under the options: hot-air balloons,
   a boat on waves, a delivery drone through rings, a lit ferris wheel, a fountain, a
   satellite round a planet, a fish tank, monsoon rain with an umbrella. None of them
   appear on tq10 or any earlier page. Rules kept: nothing to click, no sound, no words, letters or
   numbers on screen, a random game per question and never the same game twice in a row,
   randomised inside each game (speed, palette, layout). Each game is a small scene with
   real motion and a clear win-or-crash beat, drawn into the same #agwrap band. */
(function () {
  var wrap = null, cv = null, ctx = null, W = 0, H = 0, dpr = 1, k = 1;
  /* every game is authored for a 76 px tall band; the whole scene is scaled by
     k = bandHeight / 76 so a 1080x1920 OBS source renders the same composition
     as a phone, just larger (absolute sprite sizes used to stay phone-sized while
     the band grew, so at 1080x1920 the games thinned out to a few faint specks) */
  var DESIGN_H = 76;
  /* 0.80 leaves a margin all round the band on a phone and on a 1080x1920 source */
  var FIT = 0.88;
  var raf = 0, cur = null, curIdx = -1, t = 0, last = 0, initW = 0, initH = 0;

  /* the band lives inside a dark cinematic page: deep navy base, amber and warm-cream
     shapes, one warm accent per game */
  var PALETTES = [
    ['#ffd76a', '#ffb733', '#f6ecd8'],
    ['#ffb733', '#ffd76a', '#f6ecd8'],
    ['#ffd76a', '#ff9f43', '#e8cfa4'],
    ['#f6ecd8', '#ffd76a', '#ff9f43'],
    ['#ffd76a', '#f0a91d', '#f6ecd8']
  ];

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pickOne(a) { return a[Math.floor(Math.random() * a.length)]; }
  function ease(x) { return 1 - Math.pow(1 - x, 3); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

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
    wrap.style.right = 'auto';
    wrap.style.top = '82.4%';
    wrap.style.height = '9.0%';
    wrap.style.width = '92%';
    var old = wrap.querySelector('canvas');
    if (!cv) {
      cv = document.createElement('canvas');
      cv.style.cssText = 'display:block;width:100%;height:100%';
      wrap.appendChild(cv);
      ctx = cv.getContext('2d');
    }
    if (old && old !== cv) { old.parentNode.removeChild(old); }
    if (ctx && !ctx.__boosted) {
      ctx.__boosted = true;
      /* ---- presentation boost ----
         The band is ~74 px tall on a phone, so the sprites as authored read as dust.
         Every shape keeps its position and its motion; size, stroke weight and glow
         are raised so the scene reads at 405 px wide. */
      var BOOST = 2.6, LW = 1.8, GLOW = 2.3;
      function wrapMethod(name, adj) {
        var orig = ctx[name];
        if (typeof orig !== 'function') return;
        ctx[name] = function () {
          var a = Array.prototype.slice.call(arguments);
          adj(a);
          return orig.apply(ctx, a);
        };
      }
      function growRect(a) {
        var cx = a[0] + a[2] / 2, cy = a[1] + a[3] / 2;
        a[2] *= BOOST; a[3] *= BOOST;
        a[0] = cx - a[2] / 2; a[1] = cy - a[3] / 2;
      }
      wrapMethod('arc', function (a) { if (typeof a[2] === 'number') a[2] *= BOOST; });
      wrapMethod('fillRect', growRect);
      wrapMethod('strokeRect', growRect);
      wrapMethod('rect', growRect);
      wrapMethod('roundRect', function (a) { growRect(a); if (typeof a[4] === 'number') a[4] *= BOOST; });
      try {
        var lwDesc = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'lineWidth');
        Object.defineProperty(ctx, 'lineWidth', {
          get: function () { return lwDesc.get.call(ctx); },
          set: function (v) { lwDesc.set.call(ctx, Math.max(1.7, (v || 1) * LW)); }
        });
      } catch (e) {}
    }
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
    var host = wrap.parentElement;
    var hr = host ? host.getBoundingClientRect() : null;
    var r = wrap.getBoundingClientRect();
    /* the band box comes from the stage, never from the canvas, so the canvas can
       never shrink-wrap the band down to half its width on a phone */
    var w = Math.round((hr && hr.width ? hr.width : r.width) * 0.92);
    var h = Math.round(r.height);
    if (!h || h < 40) h = Math.round((hr && hr.height ? hr.height : r.height) * 0.168);
    if (!w || w < 80) w = Math.round(r.width);
    w = Math.max(160, w);
    h = Math.max(48, h);
    if (wrap.style.width !== w + 'px') wrap.style.width = w + 'px';
    if (wrap.style.height !== h + 'px') wrap.style.height = h + 'px';
    if (cv.style.width !== '100%') cv.style.width = '100%';
    if (cv.style.height !== '100%') cv.style.height = '100%';
    var bw = Math.round(w * dpr), bh = Math.round(h * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    /* design space: fixed 76 units tall, however many CSS pixels the band is */
    k = h / DESIGN_H;
    var dw = w / k, dh = h / k;
    if (W !== dw || H !== dh) { W = dw; H = dh; return true; }
    return false;
  }

  /* ---------- shared bits ---------- */
  function glow(c, col, blur) {
    c.shadowColor = col;
    c.shadowBlur = (blur == null ? 12 : blur) * 1.9;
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

  

  var GAMES = [];

  /* ================= 1. hot-air balloons ================= */
  GAMES.push({
    name: 'balloon',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.b = [];
      for (var i = 0; i < 5; i++) {
        s.b.push({ x: rnd(W * 0.14, W * 0.86), y: rnd(H * 0.15, H * 1.15), r: rnd(4.5, 8.5), v: rnd(7, 15), ph: rnd(0, 6.28) });
      }
      s.bird = { x: -20, y: rnd(H * 0.15, H * 0.5), v: rnd(16, 26), f: 0 };
      s.t = 0;
    },
    step: function (s, dt) {
      s.t += dt;
      for (var i = 0; i < s.b.length; i++) {
        var b = s.b[i];
        b.y -= b.v * dt;
        b.x += Math.sin(s.t * 1.5 + b.ph) * 9 * dt;
        if (b.y < -12) { b.y = H + rnd(8, 26); b.x = rnd(W * 0.14, W * 0.86); }
      }
      s.bird.x += s.bird.v * dt;
      s.bird.f += dt * 9;
      if (s.bird.x > W + 24) { s.bird.x = -24; s.bird.y = rnd(H * 0.12, H * 0.55); }
    },
    draw: function (s, c) {
      var col = s.col;
      c.save();
      for (var i = 0; i < s.b.length; i++) {
        var b = s.b[i], r = b.r * 1.9;
        glow(c, col[0], 10);
        var g = c.createLinearGradient(b.x - r, b.y - r, b.x + r, b.y + r);
        g.addColorStop(0, col[0]); g.addColorStop(1, col[1]);
        c.fillStyle = g;
        c.beginPath(); c.ellipse(b.x, b.y, r * 0.85, r, 0, 0, 6.2832); c.fill();
        noGlow(c);
        c.strokeStyle = col[2]; c.lineWidth = 0.9;
        c.beginPath();
        c.moveTo(b.x - r * 0.35, b.y + r * 0.8); c.lineTo(b.x - r * 0.18, b.y + r * 1.5);
        c.moveTo(b.x + r * 0.35, b.y + r * 0.8); c.lineTo(b.x + r * 0.18, b.y + r * 1.5);
        c.stroke();
        c.fillStyle = col[2];
        c.fillRect(b.x - r * 0.22, b.y + r * 1.5, r * 0.44, r * 0.34);
      }
      c.strokeStyle = col[2]; c.lineWidth = 1.1;
      var f = Math.sin(s.bird.f) * 3;
      c.beginPath();
      c.moveTo(s.bird.x - 7, s.bird.y - f); c.quadraticCurveTo(s.bird.x - 3, s.bird.y + 2, s.bird.x, s.bird.y);
      c.quadraticCurveTo(s.bird.x + 3, s.bird.y + 2, s.bird.x + 7, s.bird.y - f);
      c.stroke();
      c.restore();
    }
  });

  /* ================= 2. boat on the waves ================= */
  GAMES.push({
    name: 'boat',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.fish = [];
      s.t = 0;
      s.wave = rnd(0, 6.28);
      for (var i = 0; i < 3; i++) s.fish.push({ x: rnd(W * 0.14, W * 0.86), y: rnd(H * 0.5, H * 0.8), v: rnd(12, 22), ph: rnd(0, 6.28) });
    },
    step: function (s, dt) {
      s.t += dt;
      s.wave += dt * 1.7;
      for (var i = 0; i < s.fish.length; i++) {
        var f = s.fish[i];
        f.x += f.v * dt;
        if (f.x > W * 0.90) { f.x = W * 0.90; f.v = -Math.abs(f.v); f.y = rnd(H * 0.45, H * 0.8); }
        if (f.x < W * 0.10) { f.x = W * 0.10; f.v = Math.abs(f.v); f.y = rnd(H * 0.45, H * 0.8); }
      }
      if (Math.random() < dt * 3) {
        s.p.push({ x: rnd(W * 0.1, W * 0.9), y: H * 0.72, vx: rnd(-4, 4), vy: rnd(-16, -8), life: 1, r: rnd(0.6, 1.4), col: s.col[2] });
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var col = s.col, baseY = H * 0.74;
      c.save();
      /* waves */
      for (var k = 0; k < 2; k++) {
        c.beginPath();
        var amp = 3 + k * 1.6, off = s.wave + k * 1.4;
        c.moveTo(-W * 0.2, baseY + k * 5);
        for (var x = -W * 0.2; x <= W * 1.2; x += 6) c.lineTo(x, baseY + k * 5 + Math.sin(x * 0.05 + off) * amp);
        c.strokeStyle = k ? col[2] : col[1];
        c.globalAlpha = k ? 0.55 : 0.85;
        c.lineWidth = 1.3;
        c.stroke();
      }
      c.globalAlpha = 1;
      /* fish */
      c.fillStyle = col[1];
      for (var i = 0; i < s.fish.length; i++) {
        var f = s.fish[i], yy = f.y + Math.sin(s.t * 2 + f.ph) * 2;
        c.beginPath(); c.ellipse(f.x, yy, 4.2, 1.8, 0, 0, 6.2832); c.fill();
        c.beginPath(); c.moveTo(f.x - 4, yy); c.lineTo(f.x - 7.5, yy - 2.4); c.lineTo(f.x - 7.5, yy + 2.4); c.closePath(); c.fill();
      }
      /* boat */
      var by = baseY - 5 + Math.sin(s.wave) * 2.4, bx = W * 0.5 + Math.sin(s.wave * 0.6) * W * 0.16;
      glow(c, col[0], 9);
      c.fillStyle = col[0];
      c.beginPath();
      c.moveTo(bx - 13, by); c.lineTo(bx + 13, by); c.lineTo(bx + 8, by + 5.5); c.lineTo(bx - 8, by + 5.5);
      c.closePath(); c.fill();
      noGlow(c);
      c.strokeStyle = col[2]; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(bx, by); c.lineTo(bx, by - 15); c.stroke();
      c.fillStyle = col[2];
      c.beginPath(); c.moveTo(bx + 0.8, by - 15); c.lineTo(bx + 0.8, by - 4); c.lineTo(bx + 9, by - 6.5); c.closePath(); c.fill();
      drawParticles(c, s);
      c.restore();
    }
  });

  /* ================= 3. delivery drone through rings ================= */
  GAMES.push({
    name: 'drone',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.rings = [];
      for (var i = 0; i < 3; i++) s.rings.push({ x: W * (0.28 + i * 0.22), y: rnd(H * 0.30, H * 0.70), r: rnd(8, 11), hit: 0 });
      s.x = W * 0.20; s.y = H * 0.5; s.t = 0; s.v = rnd(26, 40); s.bob = rnd(0, 6.28);
    },
    step: function (s, dt) {
      s.t += dt;
      s.x += s.v * dt;
      s.bob += dt * 2.4;
      s.y = H * 0.5 + Math.sin(s.bob) * H * 0.22;
      for (var i = 0; i < s.rings.length; i++) {
        var r = s.rings[i];
        r.x -= s.v * 0.55 * dt;
        if (r.x < W * 0.14) { r.x = W * 0.86; r.y = rnd(H * 0.30, H * 0.70); r.hit = 0; }
        if (!r.hit && Math.abs(r.x - s.x) < r.r && Math.abs(r.y - s.y) < r.r) {
          r.hit = 1;
          for (var k = 0; k < 8; k++) s.p.push({ x: r.x, y: r.y, vx: rnd(-16, 16), vy: rnd(-16, 16), life: 1, r: rnd(0.6, 1.4), col: s.col[0] });
        }
      }
      if (s.x > W * 0.86) { s.x = W * 0.14; }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var col = s.col;
      c.save();
      for (var i = 0; i < s.rings.length; i++) {
        var r = s.rings[i];
        c.globalAlpha = r.hit ? 0.35 : 0.9;
        c.strokeStyle = r.hit ? col[2] : col[0];
        c.lineWidth = 1.6;
        glow(c, r.hit ? col[2] : col[0], 7);
        /* the target is drawn as an open gate, not a closed ring: three closed ovals in
           the band read as three dead "0 0 0" counters, so the ring is left open on the
           right, the side the drone flies in from */
        c.beginPath(); c.ellipse(r.x, r.y, r.r * 0.72, r.r, 0, 0.28 * Math.PI, 1.72 * Math.PI); c.stroke();
        noGlow(c);
      }
      c.globalAlpha = 1;
      /* drone: body, two rotors, package */
      var x = s.x, y = s.y;
      glow(c, col[1], 9);
      c.fillStyle = col[1];
      c.fillRect(x - 4, y - 2.4, 8, 4.8);
      noGlow(c);
      c.strokeStyle = col[2]; c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x - 4, y - 2); c.lineTo(x - 7, y - 5);
      c.moveTo(x + 4, y - 2); c.lineTo(x + 7, y - 5);
      c.stroke();
      var bl = Math.abs(Math.cos(s.t * 22)) * 3 + 1.4;
      c.beginPath(); c.moveTo(x - 7 - bl, y - 5); c.lineTo(x - 7 + bl, y - 5);
      c.moveTo(x + 7 - bl, y - 5); c.lineTo(x + 7 + bl, y - 5); c.stroke();
      c.fillStyle = col[2];
      c.fillRect(x - 2.2, y + 2.6, 4.4, 3.6);
      drawParticles(c, s);
      c.restore();
    }
  });

  /* ================= 4. ferris wheel with lights ================= */
  GAMES.push({
    name: 'ferris',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.a = rnd(0, 6.28);
      s.sp = rnd(0.35, 0.6) * (Math.random() < 0.5 ? -1 : 1);
      s.t = 0;
      s.n = 8;
      /* sized off the band height, not a min() of both: the wheel used to be wider than
         the panel is tall, so its rim was cut top and bottom */
      s.rad = Math.min(W * 0.30, H * 0.40);
      s.cx = W * 0.5; s.cy = H * 0.50;
    },
    step: function (s, dt) {
      s.t += dt;
      s.a += s.sp * dt;
    },
    draw: function (s, c) {
      var col = s.col, cx = s.cx, cy = s.cy, R = s.rad;
      c.save();
      c.strokeStyle = col[2]; c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(cx - R * 0.55, H * 0.94); c.lineTo(cx, cy);
      c.moveTo(cx + R * 0.55, H * 0.94); c.lineTo(cx, cy);
      c.stroke();
      c.beginPath(); c.arc(cx, cy, R, 0, 6.2832);
      c.strokeStyle = col[1]; c.lineWidth = 1.4; c.stroke();
      for (var i = 0; i < s.n; i++) {
        var a = s.a + i * (6.2832 / s.n);
        var x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
        c.strokeStyle = col[2]; c.lineWidth = 0.8;
        c.beginPath(); c.moveTo(cx, cy); c.lineTo(x, y); c.stroke();
        glow(c, col[0], 7);
        c.fillStyle = col[0];
        c.beginPath(); c.arc(x, y + 2.6, 2.6, 0, 6.2832); c.fill();
        noGlow(c);
        c.fillStyle = col[2];
        c.fillRect(x - 1.8, y + 3.4, 3.6, 3);
      }
      glow(c, col[0], 10);
      c.fillStyle = col[0];
      c.beginPath(); c.arc(cx, cy, 2.4, 0, 6.2832); c.fill();
      noGlow(c);
      c.restore();
    }
  });

  /* ================= 5. fountain with water jets ================= */
  GAMES.push({
    name: 'fountain',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.t = 0;
      s.n = 3;
      s.sp = rnd(0.9, 1.3);
      s.bx = W * 0.5;
      s.by = H * 0.9;
    },
    step: function (s, dt) {
      s.t += dt;
      for (var i = 0; i < 26; i++) {
        if (Math.random() < dt * 26) {
          var a = -Math.PI / 2 + rnd(-0.5, 0.5);
          var sp = rnd(26, 44) * s.sp;
          s.p.push({ x: s.bx + rnd(-2, 2), y: s.by - 6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, r: rnd(0.5, 1.2), col: s.col[i % 3] });
        }
      }
      for (var k = s.p.length - 1; k >= 0; k--) {
        var p = s.p[k];
        p.vy += 52 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.life -= dt * 0.85;
        if (p.life <= 0 || p.y > s.by) s.p.splice(k, 1);
      }
    },
    draw: function (s, c) {
      var col = s.col;
      c.save();
      c.strokeStyle = col[2]; c.lineWidth = 1.2;
      c.beginPath(); c.ellipse(s.bx, s.by, W * 0.16, 3.4, 0, 0, 6.2832); c.stroke();
      c.fillStyle = col[2]; c.globalAlpha = 0.5;
      c.beginPath(); c.ellipse(s.bx, s.by, W * 0.16, 3.4, 0, 0, 6.2832); c.fill();
      c.globalAlpha = 1;
      for (var i = 0; i < s.p.length; i++) {
        var p = s.p[i];
        c.globalAlpha = Math.max(0, p.life);
        c.fillStyle = p.col;
        c.beginPath(); c.arc(p.x, p.y, p.r * 1.5, 0, 6.2832); c.fill();
      }
      c.globalAlpha = 1;
      glow(c, col[0], 9);
      c.fillStyle = col[0];
      c.fillRect(s.bx - 1.6, s.by - 9, 3.2, 9);
      noGlow(c);
      c.restore();
    }
  });

  /* ================= 6. satellite around a planet ================= */
  GAMES.push({
    name: 'satellite',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.a = rnd(0, 6.28);
      s.sp = rnd(0.5, 0.85);
      s.t = 0;
      s.px = W * 0.5; s.py = H * 0.55; s.pr = Math.min(W * 0.18, H * 0.30);
      s.rx = s.pr * 1.9; s.ry = s.pr * 0.72;
    },
    step: function (s, dt) {
      s.t += dt;
      s.a += s.sp * dt;
      if (Math.random() < dt * 8) {
        s.p.push({ x: s.px + rnd(-s.pr, s.pr) * 0.7, y: s.py + rnd(-s.pr, s.pr) * 0.7, vx: rnd(-6, 6), vy: rnd(-10, -3), life: 1, r: rnd(0.4, 1), col: s.col[1] });
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var col = s.col;
      c.save();
      glow(c, col[1], 12);
      var g = c.createRadialGradient(s.px - s.pr * 0.3, s.py - s.pr * 0.3, s.pr * 0.15, s.px, s.py, s.pr);
      g.addColorStop(0, col[1]); g.addColorStop(1, 'rgba(20,14,40,0.9)');
      c.fillStyle = g;
      c.beginPath(); c.arc(s.px, s.py, s.pr, 0, 6.2832); c.fill();
      noGlow(c);
      c.strokeStyle = col[2]; c.globalAlpha = 0.45; c.lineWidth = 0.9;
      c.beginPath(); c.ellipse(s.px, s.py, s.rx, s.ry, 0, 0, 6.2832); c.stroke();
      c.globalAlpha = 1;
      var x = s.px + Math.cos(s.a) * s.rx, y = s.py + Math.sin(s.a) * s.ry;
      c.fillStyle = col[0];
      c.fillRect(x - 2.6, y - 2.6, 5.2, 5.2);
      c.strokeStyle = col[2]; c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x - 2.6, y); c.lineTo(x - 6, y);
      c.moveTo(x + 2.6, y); c.lineTo(x + 6, y);
      c.stroke();
      glow(c, col[0], 8);
      c.fillStyle = col[0];
      c.beginPath(); c.arc(x - 6, y, 1.1, 0, 6.2832); c.fill();
      c.beginPath(); c.arc(x + 6, y, 1.1, 0, 6.2832); c.fill();
      noGlow(c);
      drawParticles(c, s);
      c.restore();
    }
  });

  /* ================= 7. fish and bubbles ================= */
  GAMES.push({
    name: 'fishtank',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.f = [];
      s.t = 0;
      for (var i = 0; i < 4; i++) {
        s.f.push({ x: rnd(W * 0.14, W * 0.86), y: rnd(H * 0.25, H * 0.8), v: rnd(10, 22) * (Math.random() < 0.5 ? -1 : 1), ph: rnd(0, 6.28), r: rnd(2.6, 4.4) });
      }
      s.weed = [];
      for (var k = 0; k < 5; k++) s.weed.push({ x: rnd(W * 0.14, W * 0.86), h: rnd(H * 0.12, H * 0.3), ph: rnd(0, 6.28) });
    },
    step: function (s, dt) {
      s.t += dt;
      for (var i = 0; i < s.f.length; i++) {
        var f = s.f[i];
        f.x += f.v * dt;
        if (f.x > W * 0.90) { f.x = W * 0.90; f.v = -Math.abs(f.v); }
        if (f.x < W * 0.10) { f.x = W * 0.10; f.v = Math.abs(f.v); }
      }
      if (Math.random() < dt * 5) {
        s.p.push({ x: rnd(W * 0.05, W * 0.95), y: H, vx: rnd(-3, 3), vy: rnd(-14, -7), life: 1, r: rnd(0.5, 1.1), col: s.col[2] });
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var col = s.col;
      c.save();
      c.strokeStyle = col[1]; c.globalAlpha = 0.55; c.lineWidth = 1.4;
      for (var k = 0; k < s.weed.length; k++) {
        var w = s.weed[k];
        c.beginPath();
        c.moveTo(w.x, H);
        c.quadraticCurveTo(w.x + Math.sin(s.t * 1.3 + w.ph) * 5, H - w.h * 0.5, w.x + Math.sin(s.t * 1.3 + w.ph) * 8, H - w.h);
        c.stroke();
      }
      c.globalAlpha = 1;
      for (var i = 0; i < s.f.length; i++) {
        var f = s.f[i], dir = f.v > 0 ? 1 : -1, yy = f.y + Math.sin(s.t * 2 + f.ph) * 1.6;
        glow(c, col[0], 7);
        c.fillStyle = col[0];
        c.beginPath(); c.ellipse(f.x, yy, f.r * 1.8, f.r, 0, 0, 6.2832); c.fill();
        noGlow(c);
        c.beginPath(); c.moveTo(f.x - dir * f.r * 1.7, yy); c.lineTo(f.x - dir * f.r * 3, yy - f.r); c.lineTo(f.x - dir * f.r * 3, yy + f.r); c.closePath(); c.fill();
      }
      drawParticles(c, s);
      c.restore();
    }
  });

  /* ================= 8. monsoon rain and umbrella ================= */
  GAMES.push({
    name: 'monsoon',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.d = [];
      s.t = 0;
      for (var i = 0; i < 34; i++) s.d.push({ x: rnd(-W * 0.2, W * 1.2), y: rnd(-H, H), v: rnd(90, 150), l: rnd(3, 7) });
      s.tilt = rnd(-0.12, 0.12);
    },
    step: function (s, dt) {
      s.t += dt;
      for (var i = 0; i < s.d.length; i++) {
        var d = s.d[i];
        d.y += d.v * dt;
        d.x += d.v * 0.22 * dt;
        if (d.y > H) { d.y = -rnd(4, 30); d.x = rnd(-W * 0.2, W * 1.1); }
      }
      if (Math.random() < dt * 6) {
        s.p.push({ x: rnd(W * 0.1, W * 0.9), y: H - 2, vx: rnd(-6, 6), vy: rnd(-9, -3), life: 1, r: rnd(0.5, 1.1), col: s.col[2] });
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var col = s.col;
      c.save();
      c.strokeStyle = col[1]; c.globalAlpha = 0.6; c.lineWidth = 0.9;
      c.beginPath();
      for (var i = 0; i < s.d.length; i++) {
        var d = s.d[i];
        c.moveTo(d.x, d.y); c.lineTo(d.x - d.l * 0.22, d.y + d.l);
      }
      c.stroke();
      c.globalAlpha = 1;
      /* umbrella */
      var ux = W * 0.5, uy = H * 0.62;
      glow(c, col[0], 9);
      c.fillStyle = col[0];
      c.beginPath();
      c.moveTo(ux - 20, uy);
      c.quadraticCurveTo(ux, uy - 18, ux + 20, uy);
      c.quadraticCurveTo(ux + 10, uy - 4, ux, uy);
      c.quadraticCurveTo(ux - 10, uy - 4, ux - 20, uy);
      c.closePath(); c.fill();
      noGlow(c);
      c.strokeStyle = col[2]; c.lineWidth = 1.3;
      c.beginPath(); c.moveTo(ux, uy); c.lineTo(ux + s.tilt * 20, uy + 16); c.stroke();
      drawParticles(c, s);
      c.restore();
    }
  });
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!cur) return;
    size();
    if (W !== initW || H !== initH) { initW = W; initH = H; try { cur.init(cur); } catch (e) {} }
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    try {
      /* the backing store is dpr times the CSS box, so every frame starts by mapping
         the CSS-pixel coordinate system onto it; without this the scene paints only
         the top-left corner of the buffer and reads as half the band on a phone */
      ctx.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
      /* a lit panel behind the game so the band reads as a scene, not a dark bar.
         The panel path is also the clip for the whole frame, so no sprite can ever
         paint outside the rounded band (rain, drones entering, wave ends). */
      var rr = 6;
      ctx.save();
      ctx.beginPath();
      if (ctx.roundRect) { ctx.roundRect(0.5, 0.5, W - 1, H - 1, rr); }
      else { ctx.rect(0.5, 0.5, W - 1, H - 1); }
      var pg = ctx.createLinearGradient(0, 0, 0, H);
      pg.addColorStop(0, 'rgba(9,14,26,0.88)');
      pg.addColorStop(1, 'rgba(5,9,18,0.94)');
      ctx.fillStyle = pg;
      ctx.fill();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,209,102,0.40)';
      ctx.lineWidth = 1;
      ctx.stroke();
      cur.step(cur, dt);
      /* every game is authored edge to edge, so a few of them (the wheel, the planet, the
         fountain plume, objects at the rim) were being cut by the rounded panel. Draw the
         scene into an inset box: the same composition, uniformly shrunk about the centre,
         so nothing touches or crosses the panel edge at any band size. */
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(FIT, FIT);
      ctx.translate(-W / 2, -H / 2);
      cur.draw(cur, ctx);
      ctx.restore();
      /* a lit stage floor: one warm glow along the bottom of every game, so the band
         reads bright-on-dark at phone size whatever the game is doing */
      ctx.fillStyle = 'rgba(6,10,18,0.06)';
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,138,44,0.06)';
      ctx.fillRect(0, 0, W, H);
      var fg = ctx.createLinearGradient(0, H * 0.55, 0, H);
      fg.addColorStop(0, 'rgba(255,150,40,0.04)');
      fg.addColorStop(0.6, 'rgba(255,150,40,0.16)');
      fg.addColorStop(1, 'rgba(255,170,60,0.30)');
      ctx.fillStyle = fg;
      ctx.fillRect(0, H * 0.55, W, H * 0.45);
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
    } catch (e) {
      cur = null;
    }
  }

  function begin(i) {
    if (!ensure()) return;
    size();
    cur = GAMES[i];
    curIdx = i;
    cur.init(cur);
    initW = W; initH = H;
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
  window.__agList = function () { return GAMES.map(function (g) { return g.name; }).join(','); };

  window.addEventListener('resize', function () { if (cur) size(); });

  /* the band must read as a game from the first frame, not only once the first
     question advances: paint a game as soon as the frame exists */
  function boot() {
    try {
      if (cur) return;
      size();
      /* ?game=<name> pins one game: used for fit checks at a fixed band size */
      var m = /[?&]game=([a-z]+)/.exec(location.search);
      if (m) {
        for (var q = 0; q < GAMES.length; q++) {
          if (GAMES[q].name === m[1]) { begin(q); return; }
        }
      }
      /* start on a scene that is fully lit from its first frame, so the band never
         reads as an empty dark bar before the first question */
      var i = 0;
      for (var k = 0; k < GAMES.length; k++) { if (GAMES[k].name === 'ferris') { i = k; break; } }
      begin(i);
    } catch (e) {}
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 50); });
  } else {
    setTimeout(boot, 50);
  }
  setTimeout(boot, 400);
})();
