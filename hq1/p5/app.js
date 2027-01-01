/* Quiz live engine - original implementation.
   Flow per item: question card + options appear -> question clip (question + all 4 options)
   -> 15 s guess timer starts only after that clip ends -> reveal (correct/wrong) + explanation
   -> answer clip (answer + reaction + explanation) -> welcome line every 4th question
   -> CTA every 3rd, answers-in-comments line every 6th. */

(function () {
  "use strict";
  var DBG = new URLSearchParams(location.search).get("debug") === "1";
  function say(m){ if(!DBG) return; var r=document.getElementById("report"); if(r) r.textContent = m; }
  window.addEventListener("error", function(e){ say("ERR " + e.message + " @line " + e.lineno); });
  window.addEventListener("unhandledrejection", function(e){ say("REJ " + (e.reason && e.reason.message ? e.reason.message : e.reason)); });

  var QS = new URLSearchParams(location.search);
  var RELOAD_AT = parseInt(QS.get("reloadat") || "70", 10) || 70;
  var RELOAD_KEY = "qz3h:reloaded:" + ((window.BANK && window.BANK.id) || "p5");
  var CLOCK = QS.get("clock") === "1" || QS.get("selftest") === "1";
  var SELFTEST = QS.get("selftest") === "1";
  var AUTO = false;
  var START_AT = 0;
  var LIMIT = 60;
  var GUESS_SEC = parseFloat(QS.get("guess") || "0") || 20;
  try { document.documentElement.setAttribute("data-guess", String(GUESS_SEC)); } catch (e) {}
  var AB = "../";
  var GAP_SEC = parseFloat(QS.get("gap") || "0") || 10;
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
    prog: $("#prog"), scene: $("#scene"), qtext: $("#qtext"), qemoji: $("#qemoji"), ring: $("#ring"), ringProg: $("#ringProg"),
    tnum: $("#tnum"), opts: Array.prototype.slice.call(document.querySelectorAll("#opts li")),
    explain: $("#explain"), cta: $("#cta"), ctaLine: $("#ctaline"),
    foot: $("#foot"), start: $("#start"), startBtn: $("#startBtn"),
    startTitle: $("#startTitle"), startSub: $("#startSub"), bokeh: $("#bokeh"),
    report: $("#report"),
    bubu: $("#bubu"), bubuImg: $("#bubuImg"), bubuLine: $("#bubuLine"), bubuPick: $("#bubuPick")
  };
  /* the countdown ring lives at the top-right of the screen, not in the question's text column,
     so the question gets the card's full width */
  try {
    var __fr = document.getElementById("frame");
    var __ring = document.getElementById("ring");
    if (__fr && __ring && __ring.parentNode !== __fr) __fr.appendChild(__ring);
  } catch (e) {}


  /* ---------------- progress ---------------- */
  var KEY = "qz3h:" + (BANK.id || "bank") + ":pos";
  var KEY_T = KEY + ":t";
  var RESUME_MS = 45 * 60 * 1000;
  /* resume only inside a session: a normal open starts at item 1, a reload while the
     page is still live picks up where it was. ?fresh=1 always starts at item 1. */
  function loadPos() {
    if (QS.get("fresh") === "1") {
      try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_T); } catch (e) {}
      return START_AT || 0;
    }
    if (START_AT) { return START_AT; }
    var v = 0, t = 0;
    try {
      v = parseInt(localStorage.getItem(KEY) || "0", 10) || 0;
      t = parseInt(localStorage.getItem(KEY_T) || "0", 10) || 0;
    } catch (e) { v = 0; t = 0; }
    if (!v || !t || (Date.now() - t) > RESUME_MS || v >= ITEMS.length) {
      try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_T); } catch (e) {}
      return 0;
    }
    return v;
  }
  function savePos(i) { try { localStorage.setItem(KEY, String(i)); localStorage.setItem(KEY_T, String(Date.now())); } catch (e) {} }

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
  function setScene(i, it) {
    if (!BGS.length) return;
    var n = BGS.length;
    var next = (it && typeof it.bg === "number") ? (((it.bg % n) + n) % n) : (((i % n) + n) % n);
    if (next === bgIdx) return;
    bgIdx = next;
    /* the palette rides with the scene: same moment, cross-faded by CSS transitions */
    try {
      var fr = document.getElementById("frame") || document.body;
      fr.setAttribute("data-theme", String(next % 4));
    } catch (e) {}
    var f = BGS[next];
    var probe = new Image();
    probe.onload = function () {
      back.style.transition = "none";
      back.src = f;
      window.__kbN = (window.__kbN || 0) + 1;
      back.classList.toggle("kbb", window.__kbN % 2 === 0);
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
  function hasClip(key) {
    return !!((window.__AUD && window.__AUD[key]) || (window.__AUD_PART && window.__AUD_PART[key]));
  }
  /* shared voice lines are optional: play them when they exist, otherwise just hold the beat */
  function holdOrPlay(key, sec) {
    if (hasClip(key)) return playFile(AB + "audio/sh/" + key + ".mp3", sec);
    return wait(sec * 1000);
  }

  /* p4-only narration clips live beside this page; the shared hq1 bank/audio is untouched. */
  function playPageClip(key) {
    var sec = (MAN.pageClips && MAN.pageClips[key]) || 12;
    return playFile(AB + key + ".mp3?v=2", sec);
  }
  function clipKey(url) {
    var m = url.match(/audio\/q\/(.+)_(q|a)\.mp3(?:\?.*)?$/);
    if (m) return m[1] + "_" + m[2];
    m = url.match(/audio\/sh\/(.+)\.mp3(?:\?.*)?$/);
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
      // one fresh element per clip: rotating a couple of shared elements let a new clip abort the
      // one already playing (the abort fires 'error', which resolved this promise before the clip
      // had even started), so the run advanced while its own audio was still queued - that is how
      // a gap beat ended up in the next question's slot
      var a = new Audio();
      a.preload = "auto";

      var done = false, guard = null;
      function finish() {
        if (done) return; done = true;
        a.removeEventListener("ended", finish);
        a.removeEventListener("error", onErr);
        if (guard) clearTimeout(guard);
        clearTimeout(hardStop);
        res();
      }
      function onErr() { finish(); }
      /* the fallback clock only starts once the clip is actually playing: arming it earlier
         let the run move to the next question before the clip had started, so a promo or an
         answer line landed in the following question's slot */
      function armGuard() {
        if (guard || done) return;
        guard = setTimeout(finish, Math.max(1200, (fallbackSec + 2.5) * 1000));
      }
      var hardStop = setTimeout(finish, Math.max(6000, (fallbackSec + 12) * 1000));
      a.addEventListener("ended", finish, { once: true });
      a.addEventListener("error", onErr, { once: true });
      resolveSrc(url).then(function (src) {
        if (done) return;
        try {
          a.pause(); a.currentTime = 0;
          a.src = src;
          var pr = a.play();
          if (pr && pr.catch) pr.catch(function () { /* autoplay blocked: fall back to the clock */ });
          armGuard();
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
  /* the fit must follow the webfont and any viewport change, or the measured size
     is the fallback font's and the Telugu text reflows past the card afterwards */
  (function () {
    var t = null;
    function refit() {
      if (t) clearTimeout(t);
      t = setTimeout(function () { try { fitStage(); } catch (e) {} }, 120);
    }
    window.addEventListener("resize", refit);
    window.addEventListener("orientationchange", refit);
    if (document.fonts) {
      try { document.fonts.ready.then(function () { try { fitStage(); } catch (e) {} }); } catch (e) {}
      try { document.fonts.addEventListener("loadingdone", refit); } catch (e) {}
    }
    setTimeout(function () { try { fitStage(); } catch (e) {} }, 600);
  })();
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
      el.ring.classList.remove("idle");
      el.tnum.textContent = String(Math.ceil(sec));
      function step() {
        /* measured from performance.now(), not the animation-frame timestamp: a frame
           timestamp that predates t0 makes p negative and the ring would read past 20 */
        var p = (performance.now() - t0) / dur;
        if (!(p >= 0)) p = 0;
        if (p > 1) p = 1;
        el.ringProg.style.strokeDashoffset = RING_LEN * p;
        var left = Math.ceil(sec * (1 - p));
        if (left < 0) left = 0;
        if (left > sec) left = sec;
        el.tnum.textContent = String(left);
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
    return playFile(AB + "audio/sh/" + key + ".mp3", d);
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
  }


  /* ---- auto-fit the question type to the longest question in the bank ----
     One size for every question: the largest that keeps even the longest question
     inside the card on four lines, with padding left on all four sides. */
  function fitQuestionGlobal() {
    var q = el.qtext, card = document.getElementById("qcard"), fr = document.getElementById("frame");
    if (!q || !card || !fr) return;
    var fh = fr.clientHeight || 640;
    var avail = q.clientWidth;
    if (!avail) return;
    var items = (window.BANK && BANK.items) || [];
    if (!items.length) return;
    var probe = document.createElement("div");
    var cs = getComputedStyle(q);
    probe.style.cssText = "position:absolute;left:-9999px;top:0;visibility:hidden;pointer-events:none;text-align:center;" +
      "font-family:" + cs.fontFamily + ";font-weight:" + cs.fontWeight + ";letter-spacing:" + cs.letterSpacing +
      ";line-height:" + cs.lineHeight + ";width:" + avail + "px";
    document.body.appendChild(probe);
    var texts = [];
    for (var i = 0; i < items.length; i++) { if (items[i] && items[i].q) texts.push(String(items[i].q)); }
    function worstLines(cqh) {
      probe.style.fontSize = (cqh / 100 * fh).toFixed(2) + "px";
      var worst = 0, widest = 0;
      for (var k = 0; k < texts.length; k++) {
        probe.textContent = texts[k];
        var lines = Math.round(probe.getBoundingClientRect().height / parseFloat(getComputedStyle(probe).lineHeight || 1));
        if (lines > worst) worst = lines;
        var over = probe.scrollWidth - probe.clientWidth;
        if (over > widest) widest = over;
      }
      return { lines: worst, over: widest };
    }
    var pick = 2.2;
    for (var v = 3.4; v >= 2.2; v -= 0.05) {
      var r = worstLines(v);
      if (r.lines <= 5 && r.over <= 1) { pick = v; break; }
    }
    probe.parentNode.removeChild(probe);
    try { fr.style.setProperty("--q-size", pick.toFixed(2) + "cqh"); } catch (e) {}
  }
  window.__fitQuestionGlobal = fitQuestionGlobal;
  /* QA: walk the whole bank and report anything that clips (question ink past its
     box, option text past its row, or the stage taller than its box) */
  window.__auditAll = function () {
    var out = [];
    for (var i = 0; i < ITEMS.length; i++) {
      var r = auditItem(i);
      if (!r) continue;
      var q = el.qtext;
      var qClip = q.scrollHeight - q.clientHeight;
      if ((r.bad && r.bad.length) || r.stageOverflow > 1 || qClip > 1) {
        out.push({ slot: r.slot, qClip: qClip, stage: r.stageOverflow, bad: r.bad });
      }
    }
    return JSON.stringify({ total: ITEMS.length, issues: out });
  };

  /* a long question is allowed four lines; past that the question text steps down so the
     card cannot push the options into the explanation band */
  function capQuestion() {
    var fr = document.getElementById("frame");
    var fh = (fr && fr.clientHeight) || 640;
    var q = el.qtext;
    if (!q) return;
    for (var g = 0; g < 16; g++) {
      var cs = getComputedStyle(q);
      var fs = parseFloat(cs.fontSize) || 20;
      var lh = parseFloat(cs.lineHeight) || fs * 1.28;
      var lines = Math.round(q.getBoundingClientRect().height / lh);
      if (lines <= 5) return;
      var cqh = fs / fh * 100;
      if (cqh <= 2.2) return;
      q.style.fontSize = Math.max(2.2, cqh - 0.15).toFixed(2) + "cqh";
    }
  }

  /* the explanation sits directly under the options whatever height the card took */
  function placeExplain() {
    var ex = el.explain, fr = document.getElementById("frame");
    if (!ex || !fr) return;
    var fh = fr.clientHeight || 640, ftop = fr.getBoundingClientRect().top;
    var bottom = 0;
    el.opts.forEach(function (li) {
      if (li.style.display === "none") return;
      var r = li.getBoundingClientRect();
      if (r.height > 0 && r.bottom - ftop > bottom) bottom = r.bottom - ftop;
    });
    var top = Math.max(0.476 * fh, bottom + 0.012 * fh);
    if (top > 0.74 * fh) top = 0.74 * fh;
    ex.style.top = (top / fh * 100).toFixed(2) + "cqh";
  }

  /* Every option renders in full: two lines where it fits, then the font shrinks,

     and past that the card grows. Nothing is ever ellipsized. */

  /* the widest unbreakable piece of the text, measured in a detached nowrap probe:
     a long single word overflows the pill while the element box and even a Range still
     report the box width, which is how a long answer got clipped */
  function widestToken(tx) {
    var probe = tx.__probe;
    if (!probe) {
      probe = document.createElement("span");
      probe.style.cssText = "position:absolute;left:-9999px;top:-9999px;visibility:hidden;white-space:nowrap";
      document.body.appendChild(probe);
      tx.__probe = probe;
    }
    probe.style.font = getComputedStyle(tx).font;
    var words = String(tx.textContent || "").split(/\s+/), w = 0;
    for (var i = 0; i < words.length; i++) {
      if (!words[i]) continue;
      probe.textContent = words[i];
      var bw = probe.getBoundingClientRect().width;
      if (bw > w) w = bw;
    }
    return w;
  }

  function fitOpts() {

    el.opts.forEach(function (li) {

      if (li.style.display === "none") return;

      var tx = li.querySelector(".txt");

      if (!tx) return;

      var start = parseFloat(li.style.fontSize) || 2.75;

      tx.style.fontSize = "";

      var v = start;

      for (var step = 0; step < 12; step++) {

        tx.style.fontSize = v.toFixed(2) + "cqh";

        var lh = parseFloat(getComputedStyle(tx).lineHeight) || 0;

        /* measure the ink, not the box: a single unbreakable word overflows its box while
           scrollWidth still reports the box width, which let long answers get clipped */
        var fits = widestToken(tx) <= tx.clientWidth * 0.92 && tx.scrollHeight <= lh * 2 + 2;

        if (fits) break;

        if (v <= 1.45) break;

        v = Math.max(1.45, v - 0.16);

      }

    });

  }


  function fitStage() {
    try { fitQuestionGlobal(); } catch (e) {}
    fitStageInner();
    capQuestion();
    placeExplain();
  }

  /* Rows have a cqh min-height and padding that font shrinking cannot beat, so on short
     screens the whole option block is scaled into the room left between the card and the
     stage's bottom edge (which sits above the game band). */
  function scaleOptsToFit(st) {
    var oEl = document.getElementById("opts");
    if (!oEl) return;
    oEl.style.transform = "";
    var oR = oEl.getBoundingClientRect(), sR = st.getBoundingClientRect();
    if (!oR.height) return;
    var avail = sR.bottom - oR.top;
    if (oR.bottom <= sR.bottom + 1) return;
    var k = Math.max(0.6, avail / oR.height);
    oEl.style.transformOrigin = "top center";
    oEl.style.transform = "scale(" + k.toFixed(3) + ")";
  }

  function fitStageInner() {
    var st = document.getElementById("stage");
    if (!st) return;
    st.style.overflow = "hidden";
    var em = el.qemoji;
    var emOn = !!(em && em.textContent);
    if (em) { em.style.display = emOn ? "block" : "none"; }
    if (document.body) { document.body.classList.toggle("emojiq", emOn); }
    var baseQ = 3.5, baseO = 2.75;
    function setText(k) {
      el.qtext.style.fontSize = (baseQ * k).toFixed(2) + "cqh";
      el.opts.forEach(function (x) {
        var ko = Math.max(0.72, k);
        x.style.fontSize = (baseO * ko).toFixed(2) + "cqh";
        var t = x.querySelector(".txt");
        if (t) t.style.fontSize = (baseO * ko).toFixed(2) + "cqh";
      });
    }
    function over() { return st.scrollHeight - st.clientHeight; }
    var i, guard;
    if (!emOn) {
      /* plain items: shrink the text until the stage fits, as before */
      var k0 = 1;
      for (i = 0; i < 12; i++) {
        setText(k0);
        if (over() <= 1) return;
        k0 = k0 * Math.max(0.72, Math.min(0.98, st.clientHeight / Math.max(1, st.scrollHeight)));
      }
      /* last resort on short screens: the rows have a cqh min-height that text
         shrinking cannot beat, so scale the option block into the room that is left */
      scaleOptsToFit(st);
      return;
    }
    /* emoji items: the emoji takes about a fifth of the question area, then it and
       the text share the squeeze so nothing is pushed out of the card */
    var emPx = Math.round(Math.max(28, Math.min(st.clientHeight * 0.20, 72)));
    em.style.fontSize = emPx + "px";
    setText(1);
    guard = 0;
    while (over() > 1 && emPx > 26 && guard++ < 8) {
      emPx = Math.max(26, emPx - Math.max(2, Math.round(emPx * 0.12)));
      em.style.fontSize = emPx + "px";
    }
    var k = 1;
    guard = 0;
    while (over() > 1 && k > 0.55 && guard++ < 18) {
      k = Math.max(0.55, k - 0.03);
      setText(k);
    }
    guard = 0;
    while (over() > 1 && emPx > 16 && guard++ < 8) {
      emPx -= 1;
      em.style.fontSize = emPx + "px";
    }
    scaleOptsToFit(st);
  }

  function showItem(it) {
    if (it && it.cat) el.topic.textContent = it.cat;
    if (el.qemoji) {
      var cue = it && it.c ? String(it.c) : "";
      el.qemoji.textContent = cue;
      el.qemoji.style.display = cue ? "block" : "none";
    }
    el.qtext.textContent = it.q || "";
    var opts = it.o || [];
    el.opts.forEach(function (li, i) {
      li.querySelector(".txt").textContent = opts[i] != null ? opts[i] : "";
      li.style.display = opts[i] != null ? "" : "none";
    });
    fitOpts();
    /* the ring is on screen from the moment the card appears: full, idle, not counting.
       It only starts moving once the question and the four options have been read out. */
    el.ring.classList.remove("hide");
    el.ring.classList.add("idle");
    el.tnum.textContent = String(GUESS_SEC);
    el.ringProg.style.strokeDashoffset = 0;
    fitStage();
  }

  function reveal(it) {
    var ans = typeof it.a === "number" ? it.a : -1;
    el.ring.classList.add("hide");
    placeExplain();
    el.opts.forEach(function (li, i) {
      if (i === ans) li.classList.add("correct");
      else li.classList.add("wrong");
    });
    var exLine = (it.ex || "").trim();
    /* the bank carries the bare category word as the "line" on many items; that is not a line */
    if (exLine && exLine !== "సినిమా") { el.explain.textContent = exLine; el.explain.classList.add("on"); }
    else { el.explain.textContent = ""; el.explain.classList.remove("on"); }
    /* the tick/cross markers take width, so the text has to be fitted again now they are on
       screen: without this a long answer is clipped at the pill edge on the reveal */
    fitOpts();
    placeExplain();
    requestAnimationFrame(function () { fitOpts(); placeExplain(); });
    burst("ok");
    requestAnimationFrame(burstLoop);
  }


  /* ---------------- welcome interstitial: every 4th question, after the answer ---------------- */
  var WELCOME_TEXT = "\u0c2e\u0c40\u0c30\u0c41 \u0c32\u0c48\u0c35\u0c4d \u0c15\u0c3f \u0c15\u0c4a\u0c24\u0c4d\u0c24\u0c17\u0c3e \u0c35\u0c1a\u0c4d\u0c1a\u0c3e\u0c30\u0c3e? \u0c05\u0c2f\u0c3f\u0c24\u0c47 \u0c2e\u0c40 \u0c05\u0c02\u0c26\u0c30\u0c3f\u0c15\u0c40 \u0c39\u0c3e\u0c30\u0c4d\u0c1f\u0c4d \u0c2b\u0c41\u0c32\u0c4d \u0c35\u0c46\u0c32\u0c4d\u0c15\u0c2e\u0c4d! \u0c2e\u0c40 \u0c35\u0c3f\u0c32\u0c41\u0c35\u0c48\u0c28 \u0c1c\u0c35\u0c3e\u0c2c\u0c41\u0c32\u0c28\u0c41 \u0c15\u0c3e\u0c2e\u0c46\u0c02\u0c1f\u0c4d\u0c38\u0c4d \u0c32\u0c4b \u0c1a\u0c46\u0c2a\u0c4d\u0c2a\u0c02\u0c21\u0c3f. \u0c2e\u0c40\u0c30\u0c41 \u0c15\u0c42\u0c21\u0c3e \u0c08 \u0c15\u0c4d\u0c35\u0c3f\u0c1c\u0c4d \u0c32\u0c4b \u0c2a\u0c3e\u0c32\u0c4d\u0c17\u0c4a\u0c28\u0c02\u0c21\u0c3f.";
  var WELCOME_SEC = 9.1;
  /* this pack has no shared voice lines (welcome / CTA / comments), so those beats would be
     silent dead air on stream: run them only when a shared clip actually exists */
  var SHARED_BEATS = !!(MAN.shared && Object.keys(MAN.shared).length);
  var wcard = null, wtext = null;

  function buildWelcome() {
    var st = document.createElement("style");
    st.textContent =
      "#wcard{position:absolute;left:4cqw;right:4cqw;top:60.4cqh;max-height:16.8cqh;z-index:6;" +
      "display:flex;align-items:center;gap:2cqw;" +
      "background:linear-gradient(180deg,rgba(14,24,44,.95),rgba(7,13,27,.95));" +
      "border:1px solid rgba(255,215,106,.45);border-left:.8cqw solid var(--gold);" +
      "border-radius:1.6cqh;padding:.95cqh 2.4cqw;" +
      "box-shadow:0 1.6cqh 4.5cqh rgba(0,0,0,.6),0 0 4cqh rgba(255,183,51,.22),inset 0 0 0 1px rgba(255,255,255,.03);" +
      "backdrop-filter:blur(10px);" +
      "opacity:0;visibility:hidden;transform:translateY(1.2cqh) scale(.99);" +
      "transition:opacity .42s ease,transform .42s ease,visibility 0s linear .42s;" +
      "pointer-events:none;overflow:hidden}" +
      "#wcard.on{opacity:1;visibility:visible;transform:none;" +
      "transition:opacity .36s ease,transform .36s ease,visibility 0s}" +
      "#wcard .wi{font-size:3.6cqh;line-height:1;flex:0 0 auto;" +
      "font-family:\"Segoe UI Emoji\",\"Apple Color Emoji\",\"Noto Color Emoji\",\"Twemoji Mozilla\",sans-serif;" +
      "filter:drop-shadow(0 .4cqh 1.2cqh rgba(0,0,0,.65))}" +
      "#explain.wlhide{opacity:0!important}" +
      "#wcard .wt{flex:1;font-size:1.9cqh;line-height:1.34;font-weight:700;color:#f3f8ff;" +
      "text-shadow:0 .25cqh .9cqh rgba(0,0,0,.85)}";
    document.head.appendChild(st);

    wcard = document.createElement("div");
    wcard.id = "wcard";
    wcard.setAttribute("aria-hidden", "true");
    var ic = document.createElement("span");
    ic.className = "wi";
    ic.textContent = "\ud83e\udd17";
    wtext = document.createElement("span");
    wtext.className = "wt";
    wtext.textContent = WELCOME_TEXT;
    wcard.appendChild(ic);
    wcard.appendChild(wtext);
    document.getElementById("frame").appendChild(wcard);
  }

  /* the card takes the info band under the options (the explanation panel's slot, so the
     question and the options are never covered and nothing moves); its font steps down
     only for the rare question whose options run past that band */
  function fitWelcome() {
    var frame = document.getElementById("frame");
    var fh = frame.clientHeight || 1920;
    var ftop = frame.getBoundingClientRect().top;
    var optsBottom = 0;
    el.opts.forEach(function (li) {
      if (li.style.display === "none") return;
      var r = li.getBoundingClientRect();
      if (r.height > 0 && r.bottom - ftop > optsBottom) optsBottom = r.bottom - ftop;
    });
    var gap = 0.007 * fh;
    var top = 0.476 * fh;
    if (optsBottom > top - gap) top = optsBottom + gap;
    var bottom = Math.min(top + 0.11 * fh, 0.60 * fh);
    var room = bottom - top;
    wcard.style.top = (top / fh * 100).toFixed(2) + "cqh";
    wcard.style.maxHeight = "none";
    var ladder = [2.0, 1.9, 1.8, 1.7, 1.6, 1.5, 1.42];
    var pick = 0;
    for (var i = 0; i < ladder.length; i++) {
      wtext.style.fontSize = ladder[i] + "cqh";
      if (wcard.scrollHeight <= room) { pick = ladder[i]; break; }
    }
    if (!pick) { wtext.style.fontSize = ladder[0] + "cqh"; return false; }
    wtext.style.fontSize = pick + "cqh";
    wcard.style.maxHeight = Math.round(room) + "px";
    return true;
  }

  function showWelcome() {
    if (!wcard) return Promise.resolve();
    if (!hasClip("welcomejoin")) return Promise.resolve();
    var carded = fitWelcome();
    if (carded) { wcard.classList.add("on"); el.explain.classList.add("wlhide"); }
    return playFile(sUrl("welcomejoin"), WELCOME_SEC).then(function () {
      wcard.classList.remove("on");
      el.explain.classList.remove("wlhide");
      return wait(240);
    });
  }

  /* ---------------- main loop ---------------- */
  var idx = 0, running = false, cycles = [], itemStart = 0, totalStart = 0, promo5Pending = false, lastNewYearAt = 0;
  var NEWYEAR_MS = 120000;   /* the new-year line is clock-based: about every 2 minutes */

  /* clips are cached hard by the browser and the CDN, so every url carries the audio
     version: a re-recorded clip must never lose to a copy already on a phone */
  var AUDV = "?v=2";
  /* the h4a/h5a items carry their clips in the older page's pool */
  function audBase(id) { return (id.indexOf("h4a") === 0 || id.indexOf("h5a") === 0) ? AB + "hq4full/audio/q/" : AB + "audio/q/"; }
  function qUrl(id) { return audBase(id) + id + "_q.mp3" + AUDV; }
  function oUrl(id) { return audBase(id) + id + "_o.mp3" + AUDV; }
  function aUrl(id) { return audBase(id) + id + "_a.mp3" + AUDV; }
  function sUrl(n) { return AB + "audio/sh/" + n + ".mp3" + AUDV; }

  function pagePromo6Due(qNumber, total) {
    if (total % 12 === 0 && qNumber === total - 1) return true;
    if (total % 12 === 0 && qNumber === total) return false;
    if (qNumber > 1 && qNumber % 12 === 1) return true;
    return qNumber % 6 === 0 && qNumber % 12 !== 0;
  }

  async function runItem(it, i, lastItem) {
    itemStart = performance.now();
    setScene(i, it);

    clearMarks();
    preloadFaces();
    showItem(it);
    if (window.__agNext) window.__agNext();
    el.prog.textContent = (i + 1) + " / " + ITEMS.length;
    if (el.scene) {
      var bgs = (window.SCENES && window.SCENES.length) ? window.SCENES : (BANK.bgs || []);
      if (bgs.length) {
        var bi = (typeof it.bg === "number" ? it.bg : i) % bgs.length;
        if (el.scene.getAttribute("data-bg") !== String(bi)) {
          el.scene.setAttribute("data-bg", String(bi));
          var su = (window.sceneUrl ? window.sceneUrl(bi) : bgs[bi]);
          if (su) {
            el.scene.src = su;
          } else if (window.wantScene) {
            /* part still in flight: keep the previous scene showing, swap when it lands */
            window.wantScene(bi, function (u) {
              if (u && el.scene.getAttribute("data-bg") === String(bi)) el.scene.src = u;
            });
          }
        }
        if (window.prefetchScene) window.prefetchScene(bi);
      }
    }
    el.foot.textContent = (i + 1) + " / " + ITEMS.length;

    // 1) question + options voiced. The ring is visible and idle through this; if the clip is
    //    missing or fails, a short floor keeps the beat so the run never jumps straight to the timer.
    await Promise.all([
      playFile(qUrl(it.id), clipDur(it.id + "_q", it.q)),
      wait(1200)
    ]);

    // 2) the four options are read in one clip; the guess window waits for it to finish
    await playFile(oUrl(it.id), clipDur(it.id + "_o", (it.o || []).join(" ")));
    await waitAudioEnd(audio.q, (clipDur(it.id + "_o", (it.o || []).join(" ")) + 3) * 1000);

    // 3) the 20 s guess window starts only after the options clip has ended
    await startTimer(GUESS_SEC * SPEED);
    await wait(400);
    reveal(it);
    var aDur = clipDur(it.id + "_a", (it.ex || "") + " " + (it.o || [])[it.a]);
    await playFile(aUrl(it.id), aDur);
    /* if the guard fired before the answer clip really ended, hold until it does, so the
       next question never talks over it */
    await waitAudioEnd(audio.a, (aDur + 3) * 1000);

    await wait(300);

    // Page-local promos run after the reveal/audio and before the next question.
    // When 4 and 6 coincide, move the 6-question line to the next gap. If the
    // final question is a collision, move that last 6-line to the preceding gap.
    var qNumber = i + 1;
    var pageClips = MAN.pageClips || {};
    var promo3Due = qNumber % 3 === 0 && !!pageClips.promo3;
    var promo5Due = qNumber % 5 === 0 && !!pageClips.promo5;
    /* every 15th question both land together: the every-3 line plays now and the
       every-5 line waits for the next gap, so neither one is cut off */
    if (promo3Due && promo5Due) { promo5Pending = true; promo5Due = false; }
    if (promo5Pending && !promo3Due) { promo5Due = true; promo5Pending = false; }
    /* promo4 and promo6 are out of the rotation: they repeated the every-3 and every-5 lines
       word for word, so the page said the same thing twice within a few questions */
    /* the new-year line runs on the clock, not on the question count. It only ever plays in
       this gap, and when it is due it takes the gap: the count-based beats wait for their next
       slot instead of stacking behind it */
    var newYearDue = !!pageClips.newyear && lastNewYearAt && (Date.now() - lastNewYearAt >= NEWYEAR_MS);
    /* the count-based beats get the gap first: with a fast question cycle the clock-based
       wish was due at every third gap and took exactly the slots the every-3 line wanted,
       so it never aired. The wish now takes the next gap that has no promo due. */
    if (promo3Due || promo5Due) {
      if (promo3Due) await playPageClip("promo3");
      if (promo5Due) await playPageClip("promo5");
    } else if (newYearDue) {
      await playPageClip("newyear");
      lastNewYearAt = Date.now();
    }

    /* one-shot self-reload: lets a running live pick up a freshly deployed build without
       anyone touching the page. Fires once, in a gap, at RELOAD_AT (default Q70) and comes
       back on the next question, not on the start screen. Guarded so it can never loop. */
    try {
      if (!lastItem && qNumber >= RELOAD_AT && !sessionStorage.getItem(RELOAD_KEY)) {
        sessionStorage.setItem(RELOAD_KEY, "1");
        savePos(i + 1);
        location.reload();
        await wait(8000);
      }
    } catch (e) {}

    // 10 s breath before the next question
    if (!lastItem) { await wait(GAP_SEC * 1000); }

    var cyc = (performance.now() - itemStart) / 1000;
    cycles.push(cyc);
    if (SELFTEST) el.report.textContent = "items=" + cycles.length +
      " last=" + cyc.toFixed(2) + " avg=" + avg(cycles).toFixed(2) +
      " total=" + sum(cycles).toFixed(1);
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms * SPEED); }); }
  /* hold until a still-playing clip ends, capped so a stuck element cannot stall the run */
  function waitAudioEnd(a, capMs) {
    return new Promise(function (res) {
      if (!a || a.paused || a.ended) return res();
      var done = false;
      var t = setTimeout(fin, capMs);
      function fin() {
        if (done) return; done = true;
        clearTimeout(t);
        try { a.removeEventListener("ended", fin); } catch (e) {}
        res();
      }
      a.addEventListener("ended", fin, { once: true });
    });
  }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function avg(a) { return a.length ? sum(a) / a.length : 0; }

  function countdown(sec) {
    return new Promise(function (done) {
      var d = document.createElement("div");
      d.style.cssText = "position:fixed;left:0;top:0;right:0;bottom:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.78);color:#ffd54a;font:900 clamp(90px,26vh,260px)/1 system-ui,-apple-system,sans-serif;text-shadow:0 0 60px rgba(255,213,74,.6);pointer-events:none";
      document.body.appendChild(d);
      var n = sec;
      d.textContent = String(n);
      var t = setInterval(function () {
        n = n - 1;
        if (n <= 0) {
          clearInterval(t);
          if (d.parentNode) d.parentNode.removeChild(d);
          done();
        } else {
          d.textContent = String(n);
        }
      }, 1000);
    });
  }

  async function run() {
    if (running) return;
    running = true;
    idx = loadPos();
    try { if (idx < RELOAD_AT) sessionStorage.removeItem(RELOAD_KEY); } catch (e) {}
    if (idx === 0 && !SELFTEST) {
      if (MAN.pageClips && MAN.pageClips.welcome) {
        await playPageClip("welcome");
      } else if (hasClip("start")) {
        await playFile(sUrl("start"), 3);
      }
      /* his closing line, on its own beat: a pause after the welcome, the line, then a pause
         before the first question, so it never runs into Q1 */
      if (MAN.pageClips && MAN.pageClips.begin) {
        await wait(500);
        await playPageClip("begin");
        await wait(800);
      }
      lastNewYearAt = Date.now();
    }
    el.start.classList.add("gone");
    hideStartForGood();
    totalStart = performance.now();
    var n = LIMIT > 0 ? Math.min(LIMIT, idx + LIMIT) : ITEMS.length;
    for (var i = idx; i < n; i++) {
      savePos(i);
      await runItem(ITEMS[i], i, i === n - 1);
    }
    savePos(0);
    /* the run ends on a closing card, whether or not this pack carries an outro voice clip:
       the last question's card is cleared and the thanks line takes over, and the run never
       loops back to item 1 */
    el.qtext.textContent = "";
    el.opts.forEach(function (li) { li.style.display = "none"; });
    el.explain.textContent = BANK.outro || "ధన్యవాదాలు! మళ్లీ కలుద్దాం.";
    el.explain.classList.add("on");
    el.prog.textContent = "ముగిసింది";
    el.foot.textContent = "ముగిసింది";
    if ((MAN.shared && MAN.shared.outro) || (window.__AUD_PART && window.__AUD_PART.outro) || (window.__AUD && window.__AUD.outro)) {
      await holdOrPlay("outro", (MAN.shared && MAN.shared.outro) || 6);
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
    buildWelcome();
    buildBokeh();
    el.brand.textContent = BANK.brand || BANK.title || "క్విజ్";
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
      if (SELFTEST) {
        el.start.classList.add("gone");
        hideStartForGood();
      } else {
        var startButton = document.getElementById("startBtn");
        if (startButton) startButton.style.display = "none";
      }
      setTimeout(run, 300);
    }
  }

  /* once the run starts the start screen must be gone from the layer, not just faded:
     a translucent card over a still-composited overlay let its title and button ghost
     through the question panel and the option rows. */
  function hideStartForGood() {
    if (!el.start) return;
    el.start.setAttribute("aria-hidden", "true");
    el.start.style.pointerEvents = "none";
    setTimeout(function () {
      el.start.style.display = "none";
      el.start.style.visibility = "hidden";
      el.start.style.opacity = "0";
    }, 520);
  }

  el.startBtn.addEventListener("click", function () {
    el.start.classList.add("gone");
    hideStartForGood();
    run();
  });
  document.addEventListener("keydown", function (e) {
    if (e.code === "Space" && !running) { el.start.classList.add("gone"); hideStartForGood(); run(); }
  });

  /* ---- QA hook: render one item's options and report overflow ---- */
  function auditItem(i) {
    var it = ITEMS[i];
    if (!it) return null;
    if (el.qemoji) {
      var cue = it && it.c ? String(it.c) : "";
      el.qemoji.textContent = cue;
      el.qemoji.style.display = cue ? "block" : "none";
    }
    el.qtext.textContent = it.q || "";
    var opts = it.o || [];
    el.opts.forEach(function (li, k) {
      var tx = li.querySelector(".txt");
      if (tx) tx.style.fontSize = "";
      li.style.fontSize = "";
      li.style.display = opts[k] != null ? "" : "none";
      if (tx) tx.textContent = opts[k] != null ? opts[k] : "";
    });
    fitOpts();
    fitStage();
    var bad = [];
    el.opts.forEach(function (li, k) {
      if (li.style.display === "none") return;
      var tx = li.querySelector(".txt");
      if (!tx) return;
      var sw = tx.scrollWidth, cw = tx.clientWidth;
      var liSh = li.scrollHeight, liCh = li.clientHeight;
      if (sw > cw + 1 || liSh > liCh + 1) {
        bad.push({k: k, letter: "ABCD".charAt(k), chars: (opts[k] || "").length,
          text: opts[k] || "", sw: sw, cw: cw, liSh: liSh, liCh: liCh,
          font: getComputedStyle(tx).fontSize});
      }
    });
    var st = document.getElementById("stage");
    var stOver = st ? (st.scrollHeight - st.clientHeight) : 0;
    return {slot: i + 1, bad: bad, stageOverflow: stOver};
  }
  window.__optAudit = function (slot) { return auditItem(slot - 1); };
  window.__optAuditAll = function () {
    var fails = [], stageFails = [], n = 0;
    for (var i = 0; i < ITEMS.length; i++) {
      var r = auditItem(i);
      if (!r) continue;
      n++;
      if (r.bad.length) fails.push({slot: r.slot, opts: r.bad});
      if (r.stageOverflow > 1) stageFails.push({slot: r.slot, over: r.stageOverflow});
    }
    var f = document.getElementById("frame");
    return {checked: n, frame: [f.clientWidth, f.clientHeight],
      fails: fails, stageFails: stageFails};
  };
  window.__setFrame = function (w, h) {
    var f = document.getElementById("frame");
    f.style.width = w + "px";
    f.style.height = h + "px";
    void f.offsetWidth;
    return [f.clientWidth, f.clientHeight];
  };

  boot();
  /* after the one-shot reload, come straight back into the run at the saved question:
     no start screen, no click, so a live never shows a Start button mid-stream */
  try {
    if (sessionStorage.getItem(RELOAD_KEY) === "1") {
      var rp = loadPos();
      if (rp > 0) {
        el.start.classList.add("gone");
        hideStartForGood();
        run();
      }
    }
  } catch (e) {}
})();
