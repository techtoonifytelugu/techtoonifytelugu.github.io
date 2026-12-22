/* Quiz live engine - original implementation.
   Flow per item: question card + options appear -> question clip (question + all 4 options)
   -> 15 s guess timer starts only after that clip ends -> reveal (correct/wrong) + explanation
   -> answer clip (answer + reaction + explanation) -> CTA every 4th, answers-in-comments line every 5th. */

(function () {
  "use strict";
  var DBG = new URLSearchParams(location.search).get("debug") === "1";
  function say(m){ if(!DBG) return; var r=document.getElementById("report"); if(r) r.textContent = m; }
  window.addEventListener("error", function(e){ say("ERR " + e.message + " @line " + e.lineno); });
  window.addEventListener("unhandledrejection", function(e){ say("REJ " + (e.reason && e.reason.message ? e.reason.message : e.reason)); });

  var QS = new URLSearchParams(location.search);
  var CLOCK = QS.get("clock") === "1" || QS.get("selftest") === "1";
  var SELFTEST = QS.get("selftest") === "1";
  var AUTO = QS.get("auto") === "1";
  var START_AT = parseInt(QS.get("start") || "0", 10) || 0;
  var LIMIT = parseInt(QS.get("n") || "0", 10) || 0;
  var GUESS_SEC = parseFloat(QS.get("guess") || "0") || 15;
  var SPEED = parseFloat(QS.get("speed") || "0") || 1;

  var BANK = window.BANK || { items: [] };
  var MAN = window.MAN || { clips: {}, shared: {} };
  var ITEMS = (BANK.items || []).map(function (it) {
    if (!it.id && it.qid) it.id = it.qid;
    if (typeof it.a === "string") { var k = "ఎబిసిడి".indexOf(it.a); it.a = k >= 0 ? Math.floor(k / 1) : parseInt(it.a, 10); }
    return it;
  });

  var $ = function (s) { return document.querySelector(s); };
  var el = {
    bg: $("#bg"), burst: $("#burst"), brand: $("#brand"), topic: $("#topic"),
    prog: $("#prog"), qtext: $("#qtext"), ring: $("#ring"), ringProg: $("#ringProg"),
    tnum: $("#tnum"), opts: Array.prototype.slice.call(document.querySelectorAll("#opts li")),
    explain: $("#explain"), cta: $("#cta"), ctaLine: $("#ctaline"),
    foot: $("#foot"), start: $("#start"), startBtn: $("#startBtn"),
    startTitle: $("#startTitle"), startSub: $("#startSub"), bokeh: $("#bokeh"),
    report: $("#report")
  };

  /* ---------------- progress ---------------- */
  var KEY = "qz3h:" + (BANK.id || "bank") + ":pos";
  function loadPos() {
    if (QS.get("fresh") === "1") { try { localStorage.removeItem(KEY); } catch (e) {} return 0; }
    var v = 0;
    try { v = parseInt(localStorage.getItem(KEY) || "0", 10) || 0; } catch (e) { v = 0; }
    if (START_AT > 0) v = START_AT;
    if (v >= ITEMS.length) v = 0;
    return v;
  }
  function savePos(i) { try { localStorage.setItem(KEY, String(i)); } catch (e) {} }

  /* ---------------- procedural backgrounds ---------------- */
  var cv = el.bg, cx = cv.getContext("2d");
  var W = cv.width, H = cv.height;
  var snap = document.createElement("canvas"); snap.width = W; snap.height = H;
  var snapCx = snap.getContext("2d");

  var SCENES = [
    { id: "nebula", a: "#0a1636", b: "#04060f", glow: ["#2b6cff", "#a24bff", "#21d0c0"] },
    { id: "aurora", a: "#04201f", b: "#02070c", glow: ["#22e0a0", "#37b6ff", "#b6ff5a"] },
    { id: "ember", a: "#2a0f08", b: "#07040a", glow: ["#ff7a2f", "#ffc247", "#ff3d5e"] },
    { id: "ocean", a: "#032634", b: "#01070d", glow: ["#12c2e9", "#26e0b0", "#0a5fa8"] },
    { id: "dusk", a: "#2b1636", b: "#070510", glow: ["#ff9d5c", "#ffd76a", "#c05cff"] },
    { id: "neon", a: "#120a2e", b: "#03030a", glow: ["#ff2fd0", "#38d6ff", "#7a5cff"] }
  ];

  var scene = -1, sceneT0 = 0, fade = 1, fadeFrom = -1;
  var dust = [], stars = [];

  function seed() {
    dust = []; stars = [];
    for (var i = 0; i < 90; i++) {
      dust.push({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 4,
        vy: -0.15 - Math.random() * 0.7, vx: (Math.random() - .5) * 0.35,
        p: Math.random() * 6.28, c: Math.floor(Math.random() * 3) });
    }
    for (var j = 0; j < 160; j++) {
      stars.push({ x: Math.random() * W, y: Math.random() * H * 0.75, r: Math.random() * 1.8 + .3,
        p: Math.random() * 6.28, s: .3 + Math.random() * 1.4 });
    }
  }
  seed();

  function paint(c, sc, t) {
    var g = c.createLinearGradient(0, 0, W * .35, H);
    g.addColorStop(0, sc.a); g.addColorStop(1, sc.b);
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    // volumetric shafts
    c.save();
    c.globalCompositeOperation = "screen";
    for (var i = 0; i < 5; i++) {
      var ang = -0.55 + i * 0.26 + Math.sin(t * 0.00013 + i) * 0.06;
      var ox = W * (0.15 + i * 0.19) + Math.sin(t * 0.0002 + i * 1.7) * 60;
      var wdt = 120 + 90 * Math.sin(t * 0.0004 + i);
      var lg = c.createLinearGradient(ox, 0, ox + Math.tan(ang) * H, H);
      var col = sc.glow[i % sc.glow.length];
      lg.addColorStop(0, hexA(col, 0.30));
      lg.addColorStop(0.55, hexA(col, 0.07));
      lg.addColorStop(1, hexA(col, 0));
      c.fillStyle = lg;
      c.beginPath();
      c.moveTo(ox - wdt * .5, -40);
      c.lineTo(ox + wdt * .5, -40);
      c.lineTo(ox + Math.tan(ang) * H + wdt * 1.5, H + 40);
      c.lineTo(ox + Math.tan(ang) * H - wdt * 1.5, H + 40);
      c.closePath(); c.fill();
    }
    c.restore();

    // stars
    c.save();
    for (var s = 0; s < stars.length; s++) {
      var st = stars[s];
      var tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.0016 + st.p));
      c.globalAlpha = 0.35 * tw;
      c.fillStyle = "#dff0ff";
      c.beginPath(); c.arc(st.x, st.y, st.r * (0.7 + tw * .6), 0, 6.2832); c.fill();
    }
    c.restore();

    // drifting motes
    c.save();
    c.globalCompositeOperation = "screen";
    for (var d = 0; d < dust.length; d++) {
      var p = dust[d];
      var yy = (p.y + t * 0.00004 * p.vy * 60) % H; if (yy < 0) yy += H;
      var xx = (p.x + Math.sin(t * 0.0004 + p.p) * 40 + t * 0.00002 * p.vx * 60) % W;
      if (xx < 0) xx += W;
      var col2 = sc.glow[p.c % sc.glow.length];
      var rg = c.createRadialGradient(xx, yy, 0, xx, yy, p.r * 9);
      rg.addColorStop(0, hexA(col2, 0.55));
      rg.addColorStop(1, hexA(col2, 0));
      c.fillStyle = rg;
      c.beginPath(); c.arc(xx, yy, p.r * 9, 0, 6.2832); c.fill();
    }
    c.restore();

    // soft floor glow
    var fg = c.createRadialGradient(W * .5, H * 1.02, 10, W * .5, H * 1.02, W * .95);
    fg.addColorStop(0, hexA(sc.glow[0], 0.20));
    fg.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = fg; c.fillRect(0, H * .55, W, H * .45);

    // grain
    c.save();
    c.globalAlpha = 0.05;
    for (var n = 0; n < 420; n++) {
      c.fillStyle = Math.random() > .5 ? "#ffffff" : "#000000";
      c.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
    c.restore();
  }

  function hexA(hex, a) {
    var h = hex.replace("#", "");
    var r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16);
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }

  function setScene(i, now) {
    if (i === scene) return;
    if (scene >= 0) {
      snapCx.drawImage(cv, 0, 0);
      fadeFrom = scene; fade = 0;
    } else { fade = 1; }
    scene = i; sceneT0 = now;
  }

  function loop(now) {
    var sc = SCENES[Math.max(0, scene) % SCENES.length];
    if (fade < 1 && fadeFrom >= 0) {
      fade = Math.min(1, fade + 0.012);
      cx.clearRect(0, 0, W, H);
      cx.drawImage(snap, 0, 0);
      cx.globalAlpha = fade;
      paint(cx, sc, now - sceneT0);
      cx.globalAlpha = 1;
      if (fade >= 1) fadeFrom = -1;
    } else {
      paint(cx, sc, now - sceneT0);
    }
    requestAnimationFrame(loop);
  }

  /* ---------------- bokeh lights in the comment band ---------------- */
  function buildBokeh() {
    var cols = ["#38d6ff", "#ff5fd2", "#ffc247", "#9b8bff", "#25d366", "#ff7a2f"];
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 13; i++) {
      var d = document.createElement("i");
      var size = 10 + Math.random() * 38;
      d.style.width = size + "px"; d.style.height = size + "px";
      d.style.left = (Math.random() * 96) + "%";
      d.style.bottom = (Math.random() * 70) + "%";
      d.style.background = cols[i % cols.length];
      d.style.opacity = 0.09 + Math.random() * 0.14;
      d.style.animationDuration = (7 + Math.random() * 9).toFixed(1) + "s";
      d.style.animationDelay = (-Math.random() * 12).toFixed(1) + "s";
      frag.appendChild(d);
    }
    el.bokeh.appendChild(frag);
  }

  /* ---------------- audio ---------------- */
  var audio = { q: new Audio(), a: new Audio(), s: new Audio() };
  Object.keys(audio).forEach(function (k) {
    audio[k].preload = "auto";
    audio[k].addEventListener("error", function () { /* handled by timeout */ });
  });

  function estDur(text) {
    if (!text) return 3;
    return Math.max(2.5, Math.min(28, text.length / 13));
  }

  function clipDur(name, text) {
    var d = MAN.clips && MAN.clips[name];
    if (typeof d === "number" && d > 0) return d;
    return estDur(text);
  }

  /* packed audio: window.__AUD[key] = data URI, window.__AUD_PART[key] = part file */
  var partsLoading = {};
  function loadPart(file) {
    if (!partsLoading[file]) {
      partsLoading[file] = new Promise(function (res) {
        var sc = document.createElement("script");
        sc.src = file;
        sc.onload = function () { res(true); };
        sc.onerror = function () { res(false); };
        document.head.appendChild(sc);
      });
    }
    return partsLoading[file];
  }
  function clipKey(url) {
    var m = url.match(/audio\/q\/(.+)_(q|a)\.mp3$/);
    if (m) return m[1] + "_" + m[2];
    m = url.match(/audio\/sh\/(.+)\.mp3$/);
    if (m) return m[1];
    return null;
  }
  function resolveSrc(url) {
    var key = clipKey(url);
    if (!key) return Promise.resolve(url);
    var AUD = window.__AUD || {};
    if (AUD[key]) return Promise.resolve(AUD[key]);
    var PART = window.__AUD_PART || {};
    if (PART[key]) {
      return loadPart(PART[key]).then(function () {
        return (window.__AUD && window.__AUD[key]) ? window.__AUD[key] : url;
      });
    }
    return Promise.resolve(url);
  }

  function playFile(url, fallbackSec) {
    return new Promise(function (res) {
      if (CLOCK) { setTimeout(res, fallbackSec * 1000 * SPEED); return; }
      var a = audio.q;
      // rotate elements so a new clip never waits on the old one
      if (url.indexOf("_q") >= 0 || url.indexOf("/q/") >= 0) a = audio.q;
      else if (url.indexOf("/sh/") >= 0) a = audio.s;
      else a = audio.a;

      var done = false;
      function finish() {
        if (done) return; done = true;
        a.removeEventListener("ended", finish);
        a.removeEventListener("error", onErr);
        clearTimeout(guard);
        res();
      }
      function onErr() { finish(); }
      var guard = setTimeout(finish, Math.max(1200, (fallbackSec + 2.5) * 1000));
      a.addEventListener("ended", finish, { once: true });
      a.addEventListener("error", onErr, { once: true });
      resolveSrc(url).then(function (src) {
        if (done) return;
        try {
          a.pause(); a.currentTime = 0;
          a.src = src;
          var pr = a.play();
          if (pr && pr.catch) pr.catch(function () { /* autoplay blocked: fall back to the clock */ });
        } catch (e) { finish(); }
      });
    });
  }

  /* ---------------- burst ---------------- */
  var bc = el.burst.getContext("2d");
  var parts = [];
  function sizeBurst() { el.burst.width = W; el.burst.height = H; }
  sizeBurst();
  function burst(kind) {
    var cols = kind === "ok" ? ["#25d366", "#8dffb8", "#ffffff", "#ffd76a"] : ["#ff4d5e", "#ff9d5c", "#ffffff"];
    for (var i = 0; i < 90; i++) {
      var ang = Math.random() * 6.2832, sp = 6 + Math.random() * 16;
      parts.push({ x: W / 2, y: H * 0.34, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 4,
        life: 1, c: cols[Math.floor(Math.random() * cols.length)], r: 2 + Math.random() * 5 });
    }
  }
  function burstLoop() {
    if (!parts.length) { bc.clearRect(0, 0, W, H); return; }
    bc.clearRect(0, 0, W, H);
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.vx *= 0.995; p.life -= 0.012;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      bc.globalAlpha = Math.max(0, p.life);
      bc.fillStyle = p.c;
      bc.beginPath(); bc.arc(p.x, p.y, p.r * p.life, 0, 6.2832); bc.fill();
    }
    bc.globalAlpha = 1;
    requestAnimationFrame(burstLoop);
  }

  /* ---------------- timer ring ---------------- */
  var RING_LEN = 2 * Math.PI * 42;
  el.ringProg.style.strokeDasharray = RING_LEN;
  el.ringProg.style.strokeDashoffset = 0;

  var timerState = { raf: 0, end: 0, on: false };
  function startTimer(sec) {
    return new Promise(function (res) {
      var dur = sec * 1000;
      var t0 = performance.now();
      timerState.on = true;
      el.ring.classList.remove("hide");
      el.tnum.textContent = String(Math.ceil(sec));
      function step(now) {
        var p = Math.min(1, (now - t0) / dur);
        el.ringProg.style.strokeDashoffset = RING_LEN * p;
        el.tnum.textContent = String(Math.max(0, Math.ceil(sec * (1 - p))));
        if (p >= 1) { timerState.on = false; el.ring.classList.add("hide"); res(); return; }
        timerState.raf = requestAnimationFrame(step);
      }
      timerState.raf = requestAnimationFrame(step);
    });
  }

  /* ---------------- item rendering ---------------- */
  function clearMarks() {
    el.opts.forEach(function (li) {
      li.classList.remove("correct", "wrong", "dim");
    });
    el.explain.classList.remove("on");
    el.explain.textContent = "";
    el.cta.classList.remove("on");
    el.ctaLine.classList.remove("on");
  }

  function showItem(it) {
    el.qtext.textContent = it.q || "";
    var opts = it.o || [];
    el.opts.forEach(function (li, i) {
      li.querySelector(".txt").textContent = opts[i] != null ? opts[i] : "";
      li.style.display = opts[i] != null ? "" : "none";
    });
    el.ring.classList.add("hide");
    el.tnum.textContent = String(GUESS_SEC);
    el.ringProg.style.strokeDashoffset = 0;
  }

  function reveal(it) {
    var ans = typeof it.a === "number" ? it.a : -1;
    el.opts.forEach(function (li, i) {
      if (i === ans) li.classList.add("correct");
      else li.classList.add("wrong");
    });
    if (it.ex) { el.explain.textContent = it.ex; el.explain.classList.add("on"); }
    burst("ok");
    requestAnimationFrame(burstLoop);
  }

  /* ---------------- main loop ---------------- */
  var idx = 0, running = false, cycles = [], itemStart = 0, totalStart = 0;

  function qUrl(id) { return "audio/q/" + id + "_q.mp3"; }
  function aUrl(id) { return "audio/q/" + id + "_a.mp3"; }
  function sUrl(n) { return "audio/sh/" + n + ".mp3"; }

  async function runItem(it, i) {
    itemStart = performance.now();
    var scIdx = Math.floor(i / (BANK.bgstep || 12)) % SCENES.length;
    setScene(scIdx, performance.now());

    clearMarks();
    showItem(it);
    el.prog.textContent = (i + 1) + " / " + ITEMS.length;
    el.foot.textContent = (i + 1) + " / " + ITEMS.length;

    // 1) question + options voiced
    await playFile(qUrl(it.id), clipDur(it.id + "_q", it.q + " " + (it.o || []).join(" ")));

    // 2) guess window starts only now
    await startTimer(GUESS_SEC * SPEED);

    // 3) reveal + answer / reaction / explanation voiced
    reveal(it);
    await playFile(aUrl(it.id), clipDur(it.id + "_a", (it.ex || "") + " " + (it.o || [])[it.a]));

    await wait(900);

    // 4) CTA every 4th
    if ((i + 1) % 4 === 0) {
      el.cta.classList.add("on");
      await playFile(sUrl("cta"), (MAN.shared && MAN.shared.cta) || 8);
      el.cta.classList.remove("on");
      await wait(300);
    }

    // 5) answers-in-comments line every 5th
    if ((i + 1) % 5 === 0) {
      el.ctaLine.classList.add("on");
      await playFile(sUrl("comments"), (MAN.shared && MAN.shared.comments) || 5);
      el.ctaLine.classList.remove("on");
      await wait(250);
    }

    var cyc = (performance.now() - itemStart) / 1000;
    cycles.push(cyc);
    if (SELFTEST) el.report.textContent = "items=" + cycles.length +
      " last=" + cyc.toFixed(2) + " avg=" + avg(cycles).toFixed(2) +
      " total=" + sum(cycles).toFixed(1);
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms * SPEED); }); }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function avg(a) { return a.length ? sum(a) / a.length : 0; }

  async function run() {
    if (running) return;
    running = true;
    if ((MAN.shared && MAN.shared.welcome) || (window.__AUD_PART && window.__AUD_PART.welcome)) {
      await playFile(sUrl("welcome"), (MAN.shared && MAN.shared.welcome) || 8);
      await wait(500);
    }
    idx = loadPos();
    totalStart = performance.now();
    var n = LIMIT > 0 ? Math.min(LIMIT, idx + LIMIT) : ITEMS.length;
    for (var i = idx; i < n; i++) {
      savePos(i);
      await runItem(ITEMS[i], i);
    }
    savePos(0);
    if ((MAN.shared && MAN.shared.outro) || (window.__AUD_PART && window.__AUD_PART.outro)) {
      el.qtext.textContent = "";
      el.opts.forEach(function (li) { li.style.display = "none"; });
      el.explain.textContent = BANK.outro || "ధన్యవాదాలు! మళ్లీ కలుద్దాం.";
      el.explain.classList.add("on");
      el.prog.textContent = "ముగిసింది";
      await playFile(sUrl("outro"), (MAN.shared && MAN.shared.outro) || 6);
    }
    running = false;
    if (SELFTEST) {
      var res = {
        items: cycles.length,
        avgSec: +avg(cycles).toFixed(2),
        totalSec: +sum(cycles).toFixed(1),
        perHour: cycles.length ? Math.round(cycles.length / (sum(cycles) / 3600)) : 0,
        itemsFor3h: cycles.length ? Math.round(3 * 3600 / avg(cycles)) : 0,
        bankSize: ITEMS.length
      };
      el.report.textContent = JSON.stringify(res);
      document.title = "RESULT " + JSON.stringify(res);
    }
  }

  /* ---------------- boot ---------------- */
  function boot() {
    buildBokeh();
    el.brand.textContent = BANK.title || "క్విజ్";
    el.topic.textContent = BANK.topic || "ప్రశ్నలు";
    el.startTitle.textContent = BANK.title || "క్విజ్";
    if (BANK.subtitle) el.startSub.textContent = BANK.subtitle;
    setScene(0, performance.now());
    el.prog.textContent = "1 / " + ITEMS.length;
    el.foot.textContent = "1 / " + ITEMS.length;
    requestAnimationFrame(loop);

    if (!ITEMS.length) {
      el.startSub.textContent = "బ్యాంక్ లోడ్ కాలేదు";
      return;
    }
    if (AUTO || SELFTEST) {
      el.start.classList.add("gone");
      setTimeout(run, 300);
    }
  }

  el.startBtn.addEventListener("click", function () {
    el.start.classList.add("gone");
    run();
  });
  document.addEventListener("keydown", function (e) {
    if (e.code === "Space" && !running) { el.start.classList.add("gone"); run(); }
  });

  boot();
})();
