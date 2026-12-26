/* ===== /mixq/ mini games =====
   Nine new silent, self-playing games for the band under the options. These replace the
   gate/lane/catch/orbit/tiles/comet/hex/radar/domino set that /sam4h/ uses, so nothing
   here repeats another page. Rules kept: nothing to click, no sound, no words, letters or
   numbers on screen, a random game per question and never the same game twice in a row,
   randomised inside each game (speed, palette, layout). Each game is a small scene with
   real motion and a clear win-or-crash beat, drawn into the same #agwrap band. */
(function () {
  var wrap = null, cv = null, ctx = null, W = 0, H = 0, dpr = 1;
  var raf = 0, cur = null, curIdx = -1, t = 0, last = 0;

  /* the band lives inside a dark cinematic page: every game draws in deep navy with
     warm amber and warm white, plus the page's own blue as the one cool accent */
  var PALETTES = [
    ['#ffd76a', '#f0a91d', '#f6ecd8'],
    ['#ffb733', '#ffd76a', '#f6ecd8'],
    ['#f0a91d', '#ffe08a', '#c8a86a'],
    ['#f6ecd8', '#ffd76a', '#ff9f43'],
    ['#ffd76a', '#ffb733', '#f6ecd8']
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
    wrap.style.top = '85.2%';
    wrap.style.height = '11.6%';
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
         The band is only ~74 px tall on a phone, so the sprites as authored read as a
         few pixels of dust. Every shape keeps its position and its motion; only its
         size, stroke weight and glow are raised so the scene reads at 405 px wide. */
      var BOOST = 2.2, LW = 1.5, GLOW = 1.9;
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
      wrapMethod('roundRect', function (a) {
        growRect(a);
        if (typeof a[4] === 'number') a[4] *= BOOST;
      });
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
    if (W !== w || H !== h) { W = w; H = h; return true; }
    return false;
  }

  /* ---------- shared bits ---------- */
  function glow(c, col, blur) {
    c.shadowColor = col;
    c.shadowBlur = (blur == null ? 12 : blur) * 1.7;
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

  /* ================= 1. rocket launch ================= */
  GAMES.push({
    name: 'rocket',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.stars = [];
      for (var i = 0; i < 46; i++) {
        s.stars.push({ x: rnd(0, W), y: rnd(0, H), r: rnd(0.4, 1.5), v: rnd(6, 26) });
      }
      s.x = W * 0.32;
      s.y = H * 0.92;
      s.phase = 'pad';
      s.t = 0;
      s.speed = rnd(0.85, 1.25);
      s.ast = [];
      s.spawn = 0.7;
      s.weave = rnd(0, 6.28);
      s.alt = 0;
    },
    step: function (s, dt) {
      s.t += dt;
      var sp = s.speed;
      for (var i = 0; i < s.stars.length; i++) {
        var st = s.stars[i];
        st.y += (14 + st.v) * dt * sp;
        if (st.y > H) { st.y = -2; st.x = rnd(0, W); }
      }
      if (s.phase === 'pad') {
        if (s.t > 0.9) { s.phase = 'fly'; s.t = 0; }
      } else if (s.phase === 'fly') {
        s.alt = Math.min(1, s.alt + dt * 0.22 * sp);
        s.y = H * 0.92 - s.alt * H * 0.72;
        s.weave += dt * 3.1;
        s.x = W * 0.32 + Math.sin(s.weave) * W * 0.1;
        s.spawn -= dt;
        if (s.spawn <= 0 && s.alt < 0.92) {
          s.spawn = rnd(0.35, 0.7);
          s.ast.push({ x: W + 14, y: rnd(H * 0.1, H * 0.95), r: rnd(3.5, 8), rot: rnd(0, 6.28), vr: rnd(-2.4, 2.4), vy: rnd(-8, 8) });
        }
        for (var j = s.ast.length - 1; j >= 0; j--) {
          var a = s.ast[j];
          a.x -= (60 + a.r * 7) * dt * sp;
          a.y += a.vy * dt;
          a.rot += a.vr * dt;
          var dx = a.x - s.x, dy = a.y - s.y;
          if (dx * dx + dy * dy < (a.r + 5) * (a.r + 5)) {
            s.phase = 'boom'; s.t = 0;
            spark(s, s.x, s.y, 26, '#ffd166', 140);
            spark(s, s.x, s.y, 14, s.col[0], 90);
            break;
          }
          if (a.x < -20) s.ast.splice(j, 1);
        }
        if (Math.random() < dt * 40) {
          s.p.push({ x: s.x + rnd(-2, 2), y: s.y + 6, vx: rnd(-8, 8), vy: rnd(40, 90), life: 0.7, col: '#ffb457', r: rnd(0.8, 2.2) });
        }
        if (s.alt >= 1) { s.phase = 'win'; s.t = 0; }
      } else if (s.phase === 'win') {
        if (s.t < 0.35 && Math.random() < dt * 60) {
          spark(s, s.x, s.y, 3, s.col[1], 70);
        }
        if (s.t > 1.15) { s.init(s); }
      } else if (s.phase === 'boom') {
        if (s.t > 1.1) { s.init(s); }
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var sky = c.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#0d1a2c');
      sky.addColorStop(0.55, '#152b45');
      sky.addColorStop(1, '#1d3c5a');
      c.fillStyle = sky; c.fillRect(0, 0, W, H);
      for (var i = 0; i < s.stars.length; i++) {
        var st = s.stars[i];
        c.globalAlpha = 0.25 + 0.6 * (st.r / 1.5);
        c.fillStyle = '#f6ecd8';
        c.fillRect(st.x, st.y, st.r, st.r * (1 + s.alt * 2.5));
      }
      c.globalAlpha = 1;
      if (s.phase !== 'win') {
        for (var j = 0; j < s.ast.length; j++) {
          var a = s.ast[j];
          c.save(); c.translate(a.x, a.y); c.rotate(a.rot);
          c.fillStyle = '#1a2942';
          c.strokeStyle = 'rgba(255,219,153,.5)'; c.lineWidth = 1;
          c.beginPath();
          for (var k = 0; k < 7; k++) {
            var ang = k / 7 * 6.2832, rr = a.r * (0.75 + ((k * 37) % 10) / 22);
            if (k === 0) c.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
            else c.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
          }
          c.closePath(); c.fill(); c.stroke();
          c.restore();
        }
      }
      if (s.phase === 'pad' || s.phase === 'fly') {
        var flame = s.phase === 'pad' ? rnd(5, 9) : rnd(9, 17);
        glow(c, '#ffb457', 18);
        c.fillStyle = '#ffd166';
        c.beginPath();
        c.moveTo(s.x - 3, s.y + 6);
        c.lineTo(s.x + 3, s.y + 6);
        c.lineTo(s.x, s.y + 6 + flame);
        c.closePath(); c.fill();
        noGlow(c);
        c.fillStyle = '#f6ecd8';
        c.beginPath();
        c.moveTo(s.x, s.y - 10);
        c.lineTo(s.x + 4.2, s.y + 5);
        c.lineTo(s.x - 4.2, s.y + 5);
        c.closePath(); c.fill();
        c.fillStyle = s.col[0];
        c.beginPath(); c.arc(s.x, s.y - 2, 1.7, 0, 6.2832); c.fill();
      }
      if (s.phase === 'win') {
        var rr2 = 6 + s.t * 70;
        c.strokeStyle = s.col[1];
        c.globalAlpha = Math.max(0, 1 - s.t);
        glow(c, s.col[1], 20);
        c.lineWidth = 2.4;
        c.beginPath(); c.arc(s.x, s.y, rr2, 0, 6.2832); c.stroke();
        c.globalAlpha = 1; noGlow(c);
      }
      if (s.phase === 'boom') {
        c.fillStyle = 'rgba(255,190,90,' + Math.max(0, 0.5 - s.t * 0.5) + ')';
        c.fillRect(0, 0, W, H);
      }
      drawParticles(c, s);
    }
  });

  /* ================= 2. cricket six ================= */
  GAMES.push({
    name: 'cricket',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.phase = 'run';
      s.t = 0;
      s.speed = rnd(0.9, 1.2);
      s.six = Math.random() < 0.62;
      s.ball = { x: W * 0.62, y: H * 0.62, vx: 0, vy: 0 };
      s.bowler = W * 0.05;
      s.swing = 0;
      s.flies = [];
    },
    step: function (s, dt) {
      s.t += dt * s.speed;
      if (s.phase === 'run') {
        s.bowler = W * 0.05 + s.t * W * 0.16;
        if (s.t > 1.0) { s.phase = 'deliver'; s.t = 0; s.ball.x = s.bowler + 6; s.ball.y = H * 0.6; }
      } else if (s.phase === 'deliver') {
        s.ball.x += (W * 0.55 - s.ball.x) * Math.min(1, dt * 9);
        s.ball.y = H * 0.62 + Math.sin(s.t * 18) * 1.6;
        if (s.t > 0.42) { s.phase = 'hit'; s.t = 0; s.swing = 1; }
      } else if (s.phase === 'hit') {
        s.swing = Math.max(0, s.swing - dt * 3.4);
        var p = Math.min(1, s.t / 1.15);
        if (s.six) {
          s.ball.x = W * 0.62 + p * W * 0.5;
          s.ball.y = H * 0.62 - Math.sin(p * Math.PI * 0.85) * H * 0.62;
          if (Math.random() < dt * 30) {
            s.p.push({ x: s.ball.x, y: s.ball.y, vx: rnd(-10, 10), vy: rnd(-6, 10), life: 0.5, col: '#ffe08a', r: rnd(0.6, 1.6) });
          }
        } else {
          var q = Math.min(1, s.t / 0.9);
          var fx = W * 0.62 + q * W * 0.16, fy = H * 0.62 - Math.sin(q * Math.PI) * H * 0.42;
          s.ball.x = fx; s.ball.y = fy;
        }
        if (s.t > (s.six ? 1.15 : 0.9)) { s.phase = s.six ? 'six' : 'caught'; s.t = 0; }
      } else if (s.phase === 'six') {
        if (s.t < 0.5) {
          if (Math.random() < dt * 70) {
            spark(s, W * 0.9, rnd(H * 0.2, H * 0.6), 1, pickOne(['#ffd166', s.col[1], '#fff']), 90);
          }
        }
        if (s.t > 1.3) { s.init(s); }
      } else if (s.phase === 'caught') {
        if (s.t > 1.0) { s.init(s); }
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#101d2f');
      g.addColorStop(0.42, '#17334b');
      g.addColorStop(1, '#203f5e');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      /* crowd band */
      for (var i = 0; i < 46; i++) {
        c.globalAlpha = 0.16 + ((i * 13) % 7) / 22;
        c.fillStyle = i % 3 ? '#3d5a7a' : '#e0b34f';
        c.fillRect((i * 9) % W, H * 0.06 + ((i * 7) % 5), 2.2, 2.2);
      }
      c.globalAlpha = 1;
      /* floodlights */
      glow(c, '#f6ecd8', 26);
      c.fillStyle = 'rgba(255,219,153,.75)';
      c.fillRect(W * 0.08, 2, 1.6, 8);
      c.fillRect(W * 0.9, 2, 1.6, 8);
      noGlow(c);
      /* pitch + rope */
      c.fillStyle = 'rgba(200,235,170,.3)';
      c.fillRect(0, H * 0.58, W, H * 0.14);
      c.strokeStyle = 'rgba(255,219,153,.6)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(0, H * 0.86);
      c.quadraticCurveTo(W * 0.5, H * 0.62, W, H * 0.9);
      c.stroke();
      /* stumps */
      c.fillStyle = '#f6ecd8';
      c.fillRect(W * 0.635, H * 0.5, 1.4, 11);
      c.fillRect(W * 0.65, H * 0.5, 1.4, 11);
      c.fillRect(W * 0.665, H * 0.5, 1.4, 11);
      /* batsman */
      c.fillStyle = s.col[0];
      c.beginPath(); c.arc(W * 0.6, H * 0.44, 2.6, 0, 6.2832); c.fill();
      c.fillRect(W * 0.6 - 1.2, H * 0.46, 2.4, 9);
      c.save();
      c.translate(W * 0.6 + 1, H * 0.5);
      c.rotate(-0.7 + s.swing * 2.1);
      c.fillStyle = '#f0c98a';
      c.fillRect(0, -1.4, 9, 2.4);
      c.restore();
      /* bowler */
      if (s.phase === 'run' || s.phase === 'deliver') {
        c.fillStyle = '#5b7a9c';
        c.beginPath(); c.arc(s.bowler, H * 0.5, 2.2, 0, 6.2832); c.fill();
        c.fillRect(s.bowler - 1, H * 0.52, 2, 7);
      }
      /* fielder dive on a catch */
      if (s.phase === 'caught') {
        var q = Math.min(1, s.t / 0.5);
        c.save();
        c.translate(W * 0.78 + q * 10, H * 0.46 + q * H * 0.3);
        c.rotate(q * 1.2);
        c.fillStyle = '#5b7a9c';
        c.fillRect(-1, -1, 2.4, 8);
        c.restore();
      }
      /* ball */
      if (s.phase === 'deliver' || s.phase === 'hit') {
        glow(c, '#ffd9a0', 12);
        c.fillStyle = '#ffe9c4';
        c.beginPath(); c.arc(s.ball.x, s.ball.y, 2.1, 0, 6.2832); c.fill();
        noGlow(c);
      }
      if (s.phase === 'six') {
        c.strokeStyle = s.col[1];
        c.globalAlpha = Math.max(0, 1 - s.t);
        glow(c, s.col[1], 18);
        c.lineWidth = 2;
        c.beginPath(); c.arc(W * 0.9, H * 0.42, 6 + s.t * 46, 0, 6.2832); c.stroke();
        c.globalAlpha = 1; noGlow(c);
      }
      drawParticles(c, s);
    }
  });

  /* ================= 3. kabaddi raid ================= */
  GAMES.push({
    name: 'kabaddi',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.phase = 'raid';
      s.t = 0;
      s.speed = rnd(0.95, 1.25);
      s.safe = Math.random() < 0.6;
      s.line = W * 0.72;
      s.x = W * 0.16;
      s.def = [];
      for (var i = 0; i < 3; i++) {
        s.def.push({ x: W * (0.5 + i * 0.09), y: H * (0.34 + (i % 2) * 0.36), side: i % 2 ? 1 : -1, lean: rnd(0, 6.28) });
      }
      s.dust = 0;
    },
    step: function (s, dt) {
      s.t += dt * s.speed;
      var span = 1.5;
      if (s.phase === 'raid') {
        s.x = W * 0.16 + Math.min(1, s.t / span) * (s.line - W * 0.16);
        for (var i = 0; i < s.def.length; i++) {
          var d = s.def[i];
          d.lean += dt * 6;
          d.x -= dt * 6 * (1 - Math.abs(d.x - s.x) / W);
          if (s.t > span) { s.phase = 'turn'; s.t = 0; spark(s, s.x, H * 0.5, 12, s.col[1], 80); }
        }
      } else if (s.phase === 'turn') {
        if (s.t > 0.22) { s.phase = 'back'; s.t = 0; }
      } else if (s.phase === 'back') {
        var p = Math.min(1, s.t / span);
        s.x = s.line - p * (s.line - W * 0.1);
        for (var j = 0; j < s.def.length; j++) {
          var dd = s.def[j];
          if (s.safe) { dd.x -= dt * 9; dd.lean += dt * 9; }
          else { dd.x += (s.x - dd.x) * Math.min(1, dt * 2.6); dd.y += (H * 0.5 - dd.y) * Math.min(1, dt * 2.4); }
        }
        if (s.safe) {
          if (s.t > span) { s.phase = 'safe'; s.t = 0; spark(s, s.x, H * 0.5, 16, s.col[0], 100); }
        } else if (s.t > span * 0.55) {
          s.phase = 'tackle'; s.t = 0; s.dust = 1;
          for (var k = 0; k < 14; k++) {
            s.p.push({ x: s.x, y: H * 0.5, vx: rnd(-60, 60), vy: rnd(-40, 20), life: 0.8, col: '#c9a97a', r: rnd(1, 2.6) });
          }
        }
      } else if (s.phase === 'safe') {
        if (s.t > 0.9) { s.init(s); }
      } else if (s.phase === 'tackle') {
        if (s.t > 1.0) { s.init(s); }
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#1c2739');
      g.addColorStop(1, '#402e1d');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      /* court mat */
      c.fillStyle = 'rgba(214,183,132,.14)';
      c.fillRect(0, H * 0.22, W, H * 0.62);
      c.strokeStyle = 'rgba(255,255,255,.65)';
      c.lineWidth = 1.1;
      c.beginPath(); c.moveTo(0, H * 0.84); c.lineTo(W, H * 0.84); c.stroke();
      c.strokeStyle = s.phase === 'turn' ? s.col[1] : 'rgba(255,255,255,.3)';
      c.lineWidth = s.phase === 'turn' ? 2.2 : 1.1;
      c.beginPath(); c.moveTo(s.line, H * 0.3); c.lineTo(s.line, H * 0.8); c.stroke();
      /* defenders */
      for (var i = 0; i < s.def.length; i++) {
        var d = s.def[i];
        c.fillStyle = '#3f5f80';
        c.beginPath(); c.arc(d.x, d.y, 2.4, 0, 6.2832); c.fill();
        c.fillRect(d.x - 1.2, d.y + 2, 2.4, 8);
        c.strokeStyle = 'rgba(223,192,134,.75)';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(d.x, d.y + 3);
        c.lineTo(d.x + Math.cos(d.lean) * 7 * d.side, d.y + 3 + Math.sin(d.lean) * 4);
        c.stroke();
      }
      /* raider */
      var show = s.phase !== 'tackle';
      if (show) {
        glow(c, s.col[0], 14);
        c.fillStyle = s.col[0];
        c.beginPath(); c.arc(s.x, H * 0.48, 2.8, 0, 6.2832); c.fill();
        c.fillRect(s.x - 1.4, H * 0.5, 2.8, 9);
        noGlow(c);
        c.strokeStyle = s.col[0];
        c.globalAlpha = 0.35;
        c.lineWidth = 1;
        for (var m = 1; m <= 3; m++) {
          c.beginPath();
          c.moveTo(s.x - m * 6, H * 0.46 + m);
          c.lineTo(s.x - m * 6 - 5, H * 0.46 + m);
          c.stroke();
        }
        c.globalAlpha = 1;
      }
      if (s.phase === 'safe') {
        c.strokeStyle = s.col[0];
        c.globalAlpha = Math.max(0, 1 - s.t);
        c.lineWidth = 2;
        glow(c, s.col[0], 16);
        c.beginPath(); c.arc(W * 0.12, H * 0.5, 5 + s.t * 40, 0, 6.2832); c.stroke();
        c.globalAlpha = 1; noGlow(c);
      }
      drawParticles(c, s);
    }
  });

  /* ================= 4. kite duel ================= */
  GAMES.push({
    name: 'kite',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.phase = 'duel';
      s.t = 0;
      s.speed = rnd(0.9, 1.2);
      s.a = { x: W * 0.32, y: H * 0.36, vx: 1, vy: 1 };
      s.b = { x: W * 0.66, y: H * 0.5, vx: -1, vy: 1 };
      s.cut = Math.random() < 0.6;
      s.spin = 0;
    },
    step: function (s, dt) {
      s.t += dt * s.speed;
      var wob = function (o, ph, amp) {
        o.x += Math.sin(s.t * 1.7 + ph) * amp * dt * 60;
        o.y += Math.cos(s.t * 2.1 + ph) * amp * dt * 46;
        o.x = clamp(o.x, 8, W - 8);
        o.y = clamp(o.y, H * 0.12, H * 0.8);
      };
      if (s.phase === 'duel') {
        wob(s.a, 0, 0.35);
        wob(s.b, 2.2, 0.35);
        if (s.t > 1.5) { s.phase = 'dive'; s.t = 0; }
      } else if (s.phase === 'dive') {
        var tgt = s.cut ? s.b : s.a;
        var atk = s.cut ? s.a : s.b;
        atk.x += (tgt.x - atk.x) * Math.min(1, dt * 2.4);
        atk.y += (tgt.y - atk.y) * Math.min(1, dt * 2.4);
        wob(tgt, 1.1, 0.22);
        var dx = atk.x - tgt.x, dy = atk.y - tgt.y;
        if (dx * dx + dy * dy < 90) {
          s.phase = s.cut ? 'cut' : 'cut';
          s.t = 0;
          spark(s, tgt.x, tgt.y, 16, '#ffe08a', 90);
        } else if (s.t > 1.3) { s.phase = 'duel'; s.t = 0; }
      } else if (s.phase === 'cut') {
        var loser = s.cut ? s.b : s.a;
        s.spin += dt * 6.5;
        loser.y += dt * 34;
        loser.x += Math.sin(s.spin) * dt * 26;
        if (Math.random() < dt * 18) {
          s.p.push({ x: loser.x, y: loser.y, vx: rnd(-14, 14), vy: rnd(-6, 16), life: 0.7, col: '#f6ecd8', r: rnd(0.5, 1.4) });
        }
        if (s.t > 1.4) { s.init(s); }
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#101f34');
      g.addColorStop(0.6, '#182f49');
      g.addColorStop(1, '#162d45');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      /* clouds drifting */
      c.fillStyle = 'rgba(236,203,142,.08)';
      for (var i = 0; i < 4; i++) {
        var cx = ((i * W * 0.33 + s.t * 12) % (W + 60)) - 30;
        c.beginPath();
        c.ellipse(cx, H * (0.2 + i * 0.18), 22, 5, 0, 0, 6.2832);
        c.fill();
      }
      function kite(o, col, rot) {
        c.save();
        c.translate(o.x, o.y);
        c.rotate(rot);
        glow(c, col, 14);
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(0, -7); c.lineTo(5.5, 0); c.lineTo(0, 7); c.lineTo(-5.5, 0);
        c.closePath(); c.fill();
        noGlow(c);
        c.strokeStyle = 'rgba(255,255,255,.35)';
        c.lineWidth = 0.8;
        c.beginPath(); c.moveTo(0, -7); c.lineTo(0, 7); c.moveTo(-5.5, 0); c.lineTo(5.5, 0); c.stroke();
        c.restore();
        /* string down to the ground */
        c.strokeStyle = 'rgba(255,219,153,.28)';
        c.lineWidth = 0.7;
        c.beginPath();
        c.moveTo(o.x, o.y + 7);
        c.quadraticCurveTo(o.x + 12, (o.y + H) / 2, o.x + 4, H);
        c.stroke();
      }
      kite(s.a, s.col[0], Math.sin(s.t * 2) * 0.2);
      kite(s.b, s.cut ? '#ff9f43' : s.col[1], Math.sin(s.t * 1.6 + 1) * 0.2);
      drawParticles(c, s);
    }
  });

  /* ================= 5. ramp jump ================= */
  GAMES.push({
    name: 'bikejump',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.phase = 'ride';
      s.t = 0;
      s.speed = rnd(0.95, 1.2);
      s.x = -10;
      s.y = H * 0.78;
      s.vy = 0;
      s.rot = 0;
      s.land = Math.random() < 0.65;
      s.cam = 0;
      s.rampX = W * 0.42;
    },
    step: function (s, dt) {
      s.t += dt * s.speed;
      if (s.phase === 'ride') {
        s.cam += dt * 120;
        s.x = -10 + s.t * W * 0.5;
        s.y = H * 0.78 - Math.max(0, (s.x - s.rampX)) * 0.5;
        if (s.x > s.rampX + 22) { s.phase = 'air'; s.t = 0; s.vy = -95; s.rot = 0; }
      } else if (s.phase === 'air') {
        s.vy += 190 * dt;
        s.x += 90 * dt;
        s.y += s.vy * dt;
        s.rot += (s.land ? 3.4 : 6.4) * dt;
        if (s.y > H * 0.8 && s.vy > 0) {
          s.y = H * 0.8;
          s.phase = s.land ? 'land' : 'crash';
          s.t = 0;
          spark(s, s.x, s.y + 4, s.land ? 12 : 22, '#c9a97a', s.land ? 70 : 120);
        }
      } else if (s.phase === 'land') {
        if (Math.random() < dt * 20) {
          s.p.push({ x: s.x, y: s.y + 5, vx: rnd(-40, 40), vy: rnd(-30, 0), life: 0.6, col: '#c9a97a', r: rnd(0.8, 2) });
        }
        if (s.t > 0.9) { s.init(s); }
      } else if (s.phase === 'crash') {
        s.rot += dt * 9;
        s.x += dt * 40;
        if (s.t > 1.1) { s.init(s); }
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#111a33');
      g.addColorStop(0.5, '#1f3751');
      g.addColorStop(1, '#0e1629');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      /* distant mesas, parallax */
      c.fillStyle = 'rgba(149,128,89,.35)';
      for (var i = 0; i < 5; i++) {
        var mx = ((i * 90 - s.cam * 0.25) % (W + 120)) - 60;
        c.beginPath();
        c.moveTo(mx, H * 0.72);
        c.lineTo(mx + 26, H * 0.42);
        c.lineTo(mx + 52, H * 0.72);
        c.closePath(); c.fill();
      }
      c.fillStyle = 'rgba(86,74,52,.8)';
      for (var j = 0; j < 6; j++) {
        var bx = ((j * 74 - s.cam * 0.55) % (W + 100)) - 50;
        c.beginPath();
        c.moveTo(bx, H * 0.8);
        c.lineTo(bx + 18, H * 0.56);
        c.lineTo(bx + 36, H * 0.8);
        c.closePath(); c.fill();
      }
      /* gorge floor */
      c.fillStyle = '#0c0812';
      c.fillRect(0, H * 0.8, W, H * 0.2);
      /* ramp */
      var rx = s.rampX - s.cam * 0;
      c.fillStyle = 'rgba(255,219,153,.25)';
      c.beginPath();
      c.moveTo(rx - 30, H * 0.8);
      c.lineTo(rx + 22, H * 0.66);
      c.lineTo(rx + 22, H * 0.8);
      c.closePath(); c.fill();
      /* bike */
      var bx2 = s.x, by2 = s.y;
      c.save();
      c.translate(bx2, by2);
      c.rotate(s.rot);
      glow(c, s.col[0], 14);
      c.strokeStyle = s.col[0];
      c.lineWidth = 1.6;
      c.beginPath(); c.arc(-4, 0, 3.4, 0, 6.2832); c.stroke();
      c.beginPath(); c.arc(4, 0, 3.4, 0, 6.2832); c.stroke();
      c.fillStyle = s.col[1];
      c.fillRect(-4, -3.2, 8, 2.2);
      c.fillStyle = '#f6ecd8';
      c.beginPath(); c.arc(-1, -6, 2.2, 0, 6.2832); c.fill();
      c.restore();
      noGlow(c);
      drawParticles(c, s);
    }
  });

  /* ================= 6. reef dive ================= */
  GAMES.push({
    name: 'dive',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.t = 0;
      s.depth = 0;
      s.x = W * 0.5;
      s.fish = [];
      for (var i = 0; i < 7; i++) {
        s.fish.push({ x: rnd(0, W), y: rnd(H * 0.2, H * 0.85), v: rnd(18, 46) * (Math.random() < 0.5 ? -1 : 1), r: rnd(1.6, 3.4) });
      }
      s.shark = { x: W + 40, y: H * 0.45, hit: Math.random() < 0.3 };
      s.pearl = { x: W * 0.5, y: H * 0.92, got: false };
      s.phase = 'down';
    },
    step: function (s, dt) {
      s.t += dt;
      for (var i = 0; i < s.fish.length; i++) {
        var f = s.fish[i];
        f.x += f.v * dt;
        if (f.x < -10) f.x = W + 10;
        if (f.x > W + 10) f.x = -10;
      }
      s.shark.x -= 52 * dt;
      s.shark.y += Math.sin(s.t * 1.4) * 6 * dt;
      if (s.phase === 'down') {
        s.depth = Math.min(1, s.depth + dt * 0.42);
        s.x = W * 0.5 + Math.sin(s.t * 1.2) * W * 0.18;
        s.pearl.y = H * 0.92 - s.depth * 4;
        if (Math.random() < dt * 26) {
          s.p.push({ x: s.x + rnd(-2, 2), y: s.y0 || H * 0.2, vx: rnd(-6, 6), vy: rnd(-26, -10), life: 1.2, col: '#f6ecd8', r: rnd(0.6, 1.6) });
        }
        var px = s.pearl.x - s.x, py = s.pearl.y - (H * 0.2 + s.depth * H * 0.62);
        var sharkNear = Math.abs(s.shark.x - s.x) < 14 && Math.abs(s.shark.y - (H * 0.2 + s.depth * H * 0.62)) < 14;
        if (s.shark.hit && sharkNear) { s.phase = 'scare'; s.t = 0; spark(s, s.x, H * 0.5, 18, '#f6ecd8', 90); }
        else if (s.depth >= 1) { s.phase = 'grab'; s.t = 0; spark(s, s.pearl.x, s.pearl.y, 20, '#ffe9a8', 70); }
      } else if (s.phase === 'grab' || s.phase === 'scare') {
        if (s.t > 1.1) { s.init(s); }
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#112e42');
      g.addColorStop(0.35, '#0e2435');
      g.addColorStop(1, '#0a1926');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      /* surface shimmer */
      c.strokeStyle = 'rgba(255,219,153,.35)';
      c.lineWidth = 1;
      for (var i = 0; i < 3; i++) {
        c.beginPath();
        for (var x = 0; x <= W; x += 6) {
          var y = 4 + i * 3 + Math.sin((x * 0.06) + s.t * 2 + i) * 1.8;
          if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        c.stroke();
      }
      /* light shafts */
      c.fillStyle = 'rgba(250,215,150,.05)';
      for (var k = 0; k < 4; k++) {
        var sx = ((k * W * 0.3 + s.t * 8) % (W + 40)) - 20;
        c.beginPath();
        c.moveTo(sx, 0); c.lineTo(sx + 10, 0); c.lineTo(sx + 26, H); c.lineTo(sx - 6, H);
        c.closePath(); c.fill();
      }
      /* fish */
      for (var f = 0; f < s.fish.length; f++) {
        var fi = s.fish[f];
        c.fillStyle = 'rgba(246,212,148,.55)';
        c.beginPath();
        c.ellipse(fi.x, fi.y, fi.r * 1.6, fi.r, 0, 0, 6.2832);
        c.fill();
        c.beginPath();
        c.moveTo(fi.x - fi.r * 1.6 * Math.sign(fi.v), fi.y);
        c.lineTo(fi.x - fi.r * 2.8 * Math.sign(fi.v), fi.y - fi.r);
        c.lineTo(fi.x - fi.r * 2.8 * Math.sign(fi.v), fi.y + fi.r);
        c.closePath(); c.fill();
      }
      /* shark silhouette */
      var sh = s.shark;
      c.fillStyle = 'rgba(64,55,38,.95)';
      c.beginPath();
      c.ellipse(sh.x, sh.y, 12, 4.6, 0, 0, 6.2832);
      c.fill();
      c.beginPath();
      c.moveTo(sh.x - 11, sh.y);
      c.lineTo(sh.x - 18, sh.y - 4.5);
      c.lineTo(sh.x - 18, sh.y + 4.5);
      c.closePath(); c.fill();
      c.beginPath();
      c.moveTo(sh.x, sh.y - 4);
      c.lineTo(sh.x + 3, sh.y - 8);
      c.lineTo(sh.x + 5, sh.y - 4);
      c.closePath(); c.fill();
      /* diver */
      var dy = H * 0.2 + s.depth * H * 0.62;
      glow(c, s.col[0], 14);
      c.fillStyle = s.col[0];
      c.beginPath(); c.arc(s.x, dy - 4, 2.6, 0, 6.2832); c.fill();
      c.fillRect(s.x - 1.6, dy - 2, 3.2, 8);
      c.strokeStyle = s.col[1];
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(s.x, dy + 6); c.lineTo(s.x + Math.sin(s.t * 3) * 4, dy + 10);
      c.stroke();
      noGlow(c);
      /* pearl */
      glow(c, '#ffe9a8', 18);
      c.fillStyle = '#fff4cf';
      c.beginPath(); c.arc(s.pearl.x, s.pearl.y, 2.6, 0, 6.2832); c.fill();
      noGlow(c);
      drawParticles(c, s);
    }
  });

  /* ================= 7. volcano ================= */
  GAMES.push({
    name: 'volcano',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.t = 0;
      s.bombs = [];
      s.spawn = 0.2;
      s.speed = rnd(0.95, 1.25);
      s.hits = 0;
      s.houses = [];
      for (var i = 0; i < 5; i++) s.houses.push({ x: W * (0.08 + i * 0.2), lit: 0 });
      s.flash = 0;
    },
    step: function (s, dt) {
      s.t += dt * s.speed;
      s.spawn -= dt;
      if (s.spawn <= 0) {
        s.spawn = rnd(0.28, 0.55);
        var fromX = W * 0.5 + rnd(-8, 8);
        s.bombs.push({
          x: fromX, y: H * 0.2,
          vx: rnd(-70, 70), vy: rnd(-120, -80),
          r: rnd(1.6, 3.2), trail: []
        });
      }
      for (var i = s.bombs.length - 1; i >= 0; i--) {
        var b = s.bombs[i];
        b.vy += 210 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 10) b.trail.shift();
        if (b.y > H * 0.82) {
          var hi = clamp(Math.floor((b.x / W) * s.houses.length), 0, s.houses.length - 1);
          if (Math.random() < 0.75) { s.houses[hi].lit = 1; s.hits++; s.flash = 1; }
          spark(s, b.x, H * 0.82, 12, '#ff9f43', 90);
          s.bombs.splice(i, 1);
        }
      }
      for (var h = 0; h < s.houses.length; h++) {
        if (s.houses[h].lit > 0) s.houses[h].lit = Math.max(0, s.houses[h].lit - dt * 0.35);
      }
      s.flash = Math.max(0, s.flash - dt * 2.4);
      if (Math.random() < dt * 24) {
        s.p.push({ x: W * 0.5 + rnd(-6, 6), y: H * 0.22, vx: rnd(-14, 14), vy: rnd(-40, -18), life: 1, col: '#ffb457', r: rnd(0.6, 1.6) });
      }
      if (s.t > 9) { s.init(s); }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#18131c');
      g.addColorStop(0.55, '#421f15');
      g.addColorStop(1, '#130c10');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      /* volcano cone */
      c.fillStyle = '#160a14';
      c.beginPath();
      c.moveTo(W * 0.34, H);
      c.lineTo(W * 0.48, H * 0.2);
      c.lineTo(W * 0.54, H * 0.2);
      c.lineTo(W * 0.68, H);
      c.closePath(); c.fill();
      /* crater glow */
      glow(c, '#ff7b2f', 26);
      c.fillStyle = 'rgba(255,140,60,.9)';
      c.fillRect(W * 0.475, H * 0.18, W * 0.06, 2.4);
      noGlow(c);
      /* bombs with trails */
      for (var i = 0; i < s.bombs.length; i++) {
        var b = s.bombs[i];
        for (var k = 0; k < b.trail.length; k++) {
          var p = b.trail[k];
          c.globalAlpha = (k / b.trail.length) * 0.55;
          c.fillStyle = '#ff9f43';
          c.beginPath(); c.arc(p.x, p.y, b.r * (0.4 + k / b.trail.length * 0.5), 0, 6.2832); c.fill();
        }
        c.globalAlpha = 1;
        glow(c, '#ffb457', 14);
        c.fillStyle = '#ffd166';
        c.beginPath(); c.arc(b.x, b.y, b.r, 0, 6.2832); c.fill();
        noGlow(c);
      }
      /* houses */
      for (var h = 0; h < s.houses.length; h++) {
        var ho = s.houses[h];
        c.fillStyle = ho.lit > 0 ? 'rgba(255,150,80,' + (0.35 + ho.lit * 0.65) + ')' : 'rgba(238,205,143,.35)';
        c.fillRect(ho.x, H * 0.78, 9, 8);
        c.beginPath();
        c.moveTo(ho.x - 1, H * 0.78);
        c.lineTo(ho.x + 4.5, H * 0.72);
        c.lineTo(ho.x + 10, H * 0.78);
        c.closePath(); c.fill();
      }
      if (s.flash > 0) {
        c.fillStyle = 'rgba(255,140,60,' + s.flash * 0.16 + ')';
        c.fillRect(0, 0, W, H);
      }
      drawParticles(c, s);
    }
  });

  /* ================= 8. train race ================= */
  GAMES.push({
    name: 'trains',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.t = 0;
      s.speed = rnd(0.9, 1.2);
      s.a = 0; s.b = 0;
      s.win = Math.random() < 0.5;
      s.finish = W * 0.78;
      s.done = false;
    },
    step: function (s, dt) {
      s.t += dt * s.speed;
      var lead = s.win ? 1 : 0.86;
      s.a += dt * 78 * lead;
      s.b += dt * 78 * (1.14 - lead * 0.14);
      if (!s.done && (s.a > s.finish || s.b > s.finish)) {
        s.done = true;
        spark(s, s.finish, H * 0.42, 18, s.col[1], 90);
      }
      if (s.t > 3.2) { s.init(s); }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#12293d');
      g.addColorStop(1, '#1a4059');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      /* sleepers scrolling for speed */
      var off = (s.a * 0.5) % 14;
      c.strokeStyle = 'rgba(202,174,121,.22)';
      c.lineWidth = 1;
      for (var x = -14 + off; x < W; x += 14) {
        c.beginPath(); c.moveTo(x, H * 0.62); c.lineTo(x + 6, H * 0.9); c.stroke();
      }
      /* rails */
      c.strokeStyle = 'rgba(255,219,153,.45)';
      c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(0, H * 0.7); c.lineTo(W, H * 0.7); c.stroke();
      c.beginPath(); c.moveTo(0, H * 0.84); c.lineTo(W, H * 0.84); c.stroke();
      /* finish line */
      c.strokeStyle = 'rgba(255,255,255,.5)';
      c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(s.finish, H * 0.2); c.lineTo(s.finish, H * 0.9); c.stroke();
      c.setLineDash([]);
      /* two trains, different rows for depth */
      function train(x, y, col, sc) {
        c.save();
        c.translate(x, y);
        c.scale(sc, sc);
        glow(c, col, 12);
        c.fillStyle = col;
        c.beginPath();
        if (c.roundRect) { c.roundRect(-26, -6, 30, 12, 3); } else { c.rect(-26, -6, 30, 12); }
        c.fill();
        c.fillStyle = 'rgba(255,219,153,.85)';
        c.fillRect(-22, -3, 4, 4);
        c.fillRect(-14, -3, 4, 4);
        noGlow(c);
        c.fillStyle = 'rgba(246,236,216,.9)';
        c.beginPath(); c.arc(6, 2, 2.4, 0, 6.2832); c.fill();
        c.restore();
      }
      train(s.a, H * 0.66, s.win ? s.col[0] : '#4a6480', 1);
      train(s.b, H * 0.84, s.win ? '#4a6480' : s.col[1], 1);
      if (s.done) {
        c.fillStyle = 'rgba(255,183,51,' + Math.max(0, 0.12 - s.t * 0.03) + ')';
        c.fillRect(0, 0, W, H);
      }
      drawParticles(c, s);
    }
  });

  /* ================= 9. lamp race ================= */
  GAMES.push({
    name: 'diya',
    init: function (s) {
      s.col = pickOne(PALETTES);
      s.p = [];
      s.t = 0;
      s.speed = rnd(0.9, 1.2);
      s.lamps = [];
      for (var i = 0; i < 5; i++) {
        s.lamps.push({ x: rnd(0, W * 0.5), y: H * (0.38 + i * 0.11), v: rnd(26, 44), ph: rnd(0, 6.28) });
      }
      s.arch = W * 0.82;
    },
    step: function (s, dt) {
      s.t += dt * s.speed;
      var best = 0;
      for (var i = 0; i < s.lamps.length; i++) {
        var l = s.lamps[i];
        l.x += l.v * dt * (1 + (i === 0 ? 0.35 : 0));
        l.y += Math.sin(s.t * 1.6 + l.ph) * 3 * dt;
        if (l.x > best) best = l.x;
        if (l.x > s.arch && Math.random() < dt * 20) {
          s.p.push({ x: l.x, y: l.y, vx: rnd(-12, 12), vy: rnd(-22, -6), life: 0.9, col: '#ffd166', r: rnd(0.6, 1.8) });
        }
        if (l.x > W + 20) { l.x = -20; l.y = H * (0.38 + Math.random() * 0.44); }
      }
      if (Math.random() < dt * 10) {
        s.p.push({ x: rnd(0, W), y: rnd(H * 0.4, H * 0.9), vx: rnd(-4, 4), vy: rnd(-8, -2), life: 1.2, col: '#ffcf7a', r: rnd(0.4, 1.2) });
      }
      stepParticles(s, dt);
    },
    draw: function (s, c) {
      var g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#181835');
      g.addColorStop(0.45, '#202f50');
      g.addColorStop(1, '#101d2f');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      /* temple arch silhouette */
      c.strokeStyle = 'rgba(255,210,140,.35)';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(s.arch, H * 0.9, H * 0.5, Math.PI, 0);
      c.stroke();
      /* water line + reflections */
      c.strokeStyle = 'rgba(202,174,121,.25)';
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(0, H * 0.32); c.lineTo(W, H * 0.32); c.stroke();
      for (var i = 0; i < s.lamps.length; i++) {
        var l = s.lamps[i];
        /* reflection */
        c.globalAlpha = 0.18;
        c.fillStyle = '#ffcf7a';
        c.beginPath(); c.ellipse(l.x, l.y + 8, 3.4, 1.4, 0, 0, 6.2832); c.fill();
        c.globalAlpha = 1;
        /* lamp body */
        c.fillStyle = '#8a5a2b';
        c.beginPath();
        c.moveTo(l.x - 4, l.y); c.lineTo(l.x + 4, l.y); c.lineTo(l.x + 2.4, l.y + 2.6); c.lineTo(l.x - 2.4, l.y + 2.6);
        c.closePath(); c.fill();
        /* flame */
        glow(c, '#ffb457', 14);
        c.fillStyle = '#ffd166';
        c.beginPath();
        c.ellipse(l.x, l.y - 2.4, 1.5, 2.6, 0, 0, 6.2832);
        c.fill();
        noGlow(c);
      }
      drawParticles(c, s);
    }
  });

  /* ---------- runner ---------- */
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!cur) return;
    size();
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    try {
      /* the backing store is dpr times the CSS box, so every frame starts by mapping
         the CSS-pixel coordinate system onto it; without this the scene paints only
         the top-left corner of the buffer and reads as half the band on a phone */
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cur.step(cur, dt);
      cur.draw(cur, ctx);
      /* a lit stage floor: every game shares one warm glow along the bottom of the band,
         so the scene reads bright-on-dark at phone size whatever the game is doing */
      /* a warm wash over the whole band keeps the average hue warm on a navy base,
         then a lit stage floor along the bottom gives the scene its bright anchor */
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,138,44,0.10)';
      ctx.fillRect(0, 0, W, H);
      var fg = ctx.createLinearGradient(0, H * 0.5, 0, H);
      fg.addColorStop(0, 'rgba(255,150,40,0.02)');
      fg.addColorStop(0.55, 'rgba(255,150,40,0.14)');
      fg.addColorStop(1, 'rgba(255,170,60,0.30)');
      ctx.fillStyle = fg;
      ctx.fillRect(0, H * 0.5, W, H * 0.5);
      ctx.globalCompositeOperation = 'source-over';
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
})();
