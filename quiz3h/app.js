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
    report: $("#report"),
    bubu: $("#bubu"), bubuImg: $("#bubuImg"), bubuLine: $("#bubuLine"), bubuPick: $("#bubuPick")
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

  /* ---------------- photographic backgrounds (one change per item) ---------------- */
  var BGS = BANK.bgs || [];
  var layerA = document.getElementById("bgA");
  var layerB = document.getElementById("bgB");
  var front = layerA, back = layerB, bgIdx = -1, preloaded = {};

  function preload(i) {
    var f = BGS[i % BGS.length];
    if (!f || preloaded[f]) return;
    preloaded[f] = true;
    var im = new Image();
    im.src = f;
  }

  /* swap only after the image has decoded; on failure keep the frame already showing */
  function setScene(i) {
    if (!BGS.length) return;
    var n = BGS.length;
    var next = ((i % n) + n) % n;
    if (next === bgIdx) next = (next + 1) % n;
    bgIdx = next;
    var f = BGS[next];
    var probe = new Image();
    probe.onload = function () {
      back.style.transition = "none";
      back.src = f;
      back.classList.add("on");
      void back.offsetWidth;
      back.style.transition = "";
      front.classList.remove("on");
      var t = front; front = back; back = t;
      preload(next + 1);
      preload(next + 2);
    };
    probe.onerror = function () {
      preloaded[f] = "failed";
    };
    probe.src = f;
  }

  /* ---------------- bottom strip: slow cinematic light show ---------------- */
  var stripCv = document.getElementById("strip");
  var sx = stripCv ? stripCv.getContext("2d") : null;
  var SW = 216, SH = 120;
  var flies = [], ribbons = [], stripT0 = 0, stripLast = 0;
  var HUES = [190, 205, 45, 160, 280];

  function initStrip() {
    if (!sx) return;
    flies = [];
    for (var i = 0; i < 22; i++) {
      flies.push({ x: Math.random() * SW, y: Math.random() * SH,
        r: 0.7 + Math.random() * 1.8, vy: -0.06 - Math.random() * 0.16,
        vx: (Math.random() - 0.5) * 0.12, p: Math.random() * 6.283,
        h: HUES[Math.floor(Math.random() * HUES.length)] });
    }
    ribbons = [];
    for (var j = 0; j < 3; j++) {
      ribbons.push({ amp: 6 + Math.random() * 10, y: SH * (0.25 + j * 0.26),
        sp: 0.00018 + Math.random() * 0.00012, ph: Math.random() * 6.283,
        h: HUES[(j + 2) % HUES.length] });
    }
    stripT0 = performance.now();
  }

  function drawStrip(now) {
    if (!sx) return;
    if (now - stripLast < 45) { requestAnimationFrame(drawStrip); return; }
    stripLast = now;
    var t = now - stripT0;
    sx.clearRect(0, 0, SW, SH);
    for (var i = 0; i < ribbons.length; i++) {
      var rb = ribbons[i];
      var g = sx.createLinearGradient(0, 0, SW, 0);
      g.addColorStop(0, "hsla(" + rb.h + ",85%,62%,0)");
      g.addColorStop(0.5, "hsla(" + rb.h + ",85%,62%,0.30)");
      g.addColorStop(1, "hsla(" + rb.h + ",85%,62%,0)");
      sx.strokeStyle = g; sx.lineWidth = 2.2; sx.beginPath();
      for (var x = 0; x <= SW; x += 6) {
        var y = rb.y + Math.sin(x * 0.045 + t * rb.sp + rb.ph) * rb.amp
              + Math.sin(x * 0.017 - t * rb.sp * 0.6) * rb.amp * 0.5;
        if (x === 0) sx.moveTo(x, y); else sx.lineTo(x, y);
      }
      sx.stroke();
    }
    for (var f = 0; f < flies.length; f++) {
      var p = flies[f];
      p.y += p.vy; p.x += p.vx + Math.sin(t * 0.0006 + p.p) * 0.08;
      if (p.y < -6) { p.y = SH + 6; p.x = Math.random() * SW; }
      if (p.x < -6) p.x = SW + 6; else if (p.x > SW + 6) p.x = -6;
      var tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.003 + p.p));
      var rg = sx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 7);
      rg.addColorStop(0, "hsla(" + p.h + ",95%,70%," + (0.75 * tw) + ")");
      rg.addColorStop(1, "hsla(" + p.h + ",95%,70%,0)");
      sx.fillStyle = rg;
      sx.beginPath(); sx.arc(p.x, p.y, p.r * 7, 0, 6.2832); sx.fill();
    }
    requestAnimationFrame(drawStrip);
  }
  initStrip();
  if (sx) requestAnimationFrame(drawStrip);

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
  function sizeBurst() {
    var fr = document.getElementById("frame");
    el.burst.width = fr.clientWidth || 1080;
    el.burst.height = fr.clientHeight || 1920;
  }
  sizeBurst();
  window.addEventListener("resize", sizeBurst);
  function burst(kind) {
    var cols = kind === "ok" ? ["#25d366", "#8dffb8", "#ffffff", "#ffd76a"] : ["#ff4d5e", "#ff9d5c", "#ffffff"];
    for (var i = 0; i < 90; i++) {
      var ang = Math.random() * 6.2832, sp = 6 + Math.random() * 16;
      parts.push({ x: el.burst.width / 2, y: el.burst.height * 0.34, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 4,
        life: 1, c: cols[Math.floor(Math.random() * cols.length)], r: 2 + Math.random() * 5 });
    }
  }
  function burstLoop() {
    if (!parts.length) { bc.clearRect(0, 0, el.burst.width, el.burst.height); return; }
    bc.clearRect(0, 0, el.burst.width, el.burst.height);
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

  /* ---------------- Bubu ---------------- */
  var LETTERS = ["A", "B", "C", "D"];
  var BUBU_FACE = {
    think: "https://techtoonifytelugu.github.io/myth/bubu4k.png",
    ok: "https://techtoonifytelugu.github.io/myth/bubu4k_happy.png",
    no: "https://techtoonifytelugu.github.io/myth/bubu4k_sad.png"
  };
  var facesPreloaded = false;
  function preloadFaces() {
    if (facesPreloaded) return;
    facesPreloaded = true;
    var a = new Image(); a.src = BUBU_FACE.think;
    setTimeout(function () {
      var b = new Image(); b.src = BUBU_FACE.ok;
      var c = new Image(); c.src = BUBU_FACE.no;
    }, 1500);
  }
  function bubuState(mode, line, pickText) {
    if (!el.bubuImg) return;
    el.bubuImg.src = BUBU_FACE[mode] || BUBU_FACE.think;
    el.bubuImg.classList.toggle("think", mode === "think");
    el.bubuImg.classList.toggle("ok", mode === "ok");
    if (line != null) el.bubuLine.textContent = line;
    if (pickText != null) {
      el.bubuPick.textContent = pickText;
      el.bubuPick.classList.toggle("on", !!pickText);
    }
  }
  function pickOption(it) {
    var n = (it.o || []).length;
    if (!n) return 0;
    if (Math.random() < 0.5) return typeof it.a === "number" ? it.a : 0;
    var others = [];
    for (var i = 0; i < n; i++) if (i !== it.a) others.push(i);
    return others.length ? others[Math.floor(Math.random() * others.length)] : 0;
  }
  function markPick(idx) {
    el.opts.forEach(function (li, i) { li.classList.toggle("pick", i === idx); });
  }
  function playBubu(ok) {
    var key = ok ? "bubu_ok" : "bubu_no";
    var has = (window.__AUD && window.__AUD[key]) || (window.__AUD_PART && window.__AUD_PART[key]);
    if (!has) return Promise.resolve();
    var d = (MAN.clips && MAN.clips[key]) || (MAN.shared && MAN.shared[key]) || 2.2;
    return playFile("audio/sh/" + key + ".opus", d);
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
    el.opts.forEach(function (li) { li.classList.remove("pick"); });
    if (el.bubuPick) { el.bubuPick.textContent = ""; el.bubuPick.classList.remove("on"); }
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
    setScene(i);

    clearMarks();
    preloadFaces();
    showItem(it);
    bubuState("think", "హమ్... ఆలోచిస్తున్నాను", "");
    el.prog.textContent = (i + 1) + " / " + ITEMS.length;
    el.foot.textContent = (i + 1) + " / " + ITEMS.length;

    // 1) question + options voiced
    await playFile(qUrl(it.id), clipDur(it.id + "_q", it.q + " " + (it.o || []).join(" ")));

    // 2) guess window starts only now; Bubu picks somewhere inside it (4-11 s in)
    var pick = pickOption(it);
    var winMs = GUESS_SEC * 1000;
    var pickAt = 4000 + Math.random() * 7000;
    if (pickAt > winMs - 900) pickAt = Math.max(500, winMs - 900);
    var pickShown = false;
    function showPick() {
      if (pickShown) return;
      pickShown = true;
      markPick(pick);
      bubuState("think", "నా పిక్ ఇదే...", "బూబు పిక్: " + LETTERS[pick] + ") " + ((it.o || [])[pick] || ""));
    }
    var pickTimer = setTimeout(showPick, pickAt * SPEED);

    // 3) window ends -> result voice + face, then the answer is revealed
    await startTimer(GUESS_SEC * SPEED);
    clearTimeout(pickTimer);
    showPick();
    await wait(400);
    var bubuRight = pick === (typeof it.a === "number" ? it.a : 0);
    bubuState(bubuRight ? "ok" : "no",
      bubuRight ? "కంగ్రాచ్యులేషన్స్ బూబు!" : "ఈ సారి కాదు బూబు!",
      bubuRight ? "బూబు పిక్: " + LETTERS[pick] + ") " + ((it.o || [])[pick] || "")
                : "సరైన సమాధానం: " + LETTERS[it.a] + ") " + ((it.o || [])[it.a] || ""));
    await playBubu(bubuRight);
    reveal(it);
    await playFile(aUrl(it.id), clipDur(it.id + "_a", (it.ex || "") + " " + (it.o || [])[it.a]));

    await wait(300);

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
    setScene(0);
    el.prog.textContent = "1 / " + ITEMS.length;
    el.foot.textContent = "1 / " + ITEMS.length;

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
