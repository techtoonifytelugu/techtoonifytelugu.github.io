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
  var CLOCK = QS.get("clock") === "1" || QS.get("selftest") === "1";
  var SELFTEST = QS.get("selftest") === "1";
  var AUTO = QS.get("auto") === "1";
  var START_AT = parseInt(QS.get("start") || "0", 10) || 0;
  var LIMIT = parseInt(QS.get("n") || "0", 10) || 0;
  var GUESS_SEC = parseFloat(QS.get("guess") || "0") || 20;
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
    prog: $("#prog"), qtext: $("#qtext"), qemoji: $("#qemoji"), ring: $("#ring"), ringProg: $("#ringProg"),
    tnum: $("#tnum"), opts: Array.prototype.slice.call(document.querySelectorAll("#opts li")),
    explain: $("#explain"), cta: $("#cta"), ctaLine: $("#ctaline"),
    foot: $("#foot"), start: $("#start"), startBtn: $("#startBtn"),
    startTitle: $("#startTitle"), startSub: $("#startSub"), bokeh: $("#bokeh"),
    report: $("#report"),
    bubu: $("#bubu"), bubuImg: $("#bubuImg"), bubuLine: $("#bubuLine"), bubuPick: $("#bubuPick")
  };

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
    if (hasClip(key)) return playFile("audio/sh/" + key + ".mp3", sec);
    return wait(sec * 1000);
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
    return playFile("audio/sh/" + key + ".mp3", d);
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

  function fitStage() {
    var st = document.getElementById("stage");
    if (!st) return;
    st.style.overflow = "hidden";
    var em = el.qemoji;
    var emOn = !!(em && em.textContent);
    if (em) { em.style.display = emOn ? "block" : "none"; }
    if (document.body) { document.body.classList.toggle("emojiq", emOn); }
    var baseQ = 3.85, baseO = 3.0;
    function setText(k) {
      el.qtext.style.fontSize = (baseQ * k).toFixed(2) + "cqh";
      el.opts.forEach(function (x) { x.style.fontSize = (baseO * k).toFixed(2) + "cqh"; });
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
    el.ring.classList.add("hide");
    el.tnum.textContent = String(GUESS_SEC);
    el.ringProg.style.strokeDashoffset = 0;
    fitStage();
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


  /* ---------------- welcome interstitial: every 4th question, after the answer ---------------- */
  var WELCOME_TEXT = "\u0c2e\u0c40\u0c30\u0c41 \u0c32\u0c48\u0c35\u0c4d \u0c15\u0c3f \u0c15\u0c4a\u0c24\u0c4d\u0c24\u0c17\u0c3e \u0c35\u0c1a\u0c4d\u0c1a\u0c3e\u0c30\u0c3e? \u0c05\u0c2f\u0c3f\u0c24\u0c47 \u0c2e\u0c40 \u0c05\u0c02\u0c26\u0c30\u0c3f\u0c15\u0c40 \u0c39\u0c3e\u0c30\u0c4d\u0c1f\u0c4d \u0c2b\u0c41\u0c32\u0c4d \u0c35\u0c46\u0c32\u0c4d\u0c15\u0c2e\u0c4d! \u0c2e\u0c40 \u0c35\u0c3f\u0c32\u0c41\u0c35\u0c48\u0c28 \u0c1c\u0c35\u0c3e\u0c2c\u0c41\u0c32\u0c28\u0c41 \u0c15\u0c3e\u0c2e\u0c46\u0c02\u0c1f\u0c4d\u0c38\u0c4d \u0c32\u0c4b \u0c1a\u0c46\u0c2a\u0c4d\u0c2a\u0c02\u0c21\u0c3f. \u0c2e\u0c40\u0c30\u0c41 \u0c15\u0c42\u0c21\u0c3e \u0c08 \u0c15\u0c4d\u0c35\u0c3f\u0c1c\u0c4d \u0c32\u0c4b \u0c2a\u0c3e\u0c32\u0c4d\u0c17\u0c4a\u0c28\u0c02\u0c21\u0c3f.";
  var WELCOME_SEC = 9.1;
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
    var top = 0.604 * fh;
    if (optsBottom > top - gap) top = optsBottom + gap;
    var bottom = Math.min(top + 0.168 * fh, 0.772 * fh);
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
  var idx = 0, running = false, cycles = [], itemStart = 0, totalStart = 0;

  function qUrl(id) { return "audio/q/" + id + "_q.mp3"; }
  function aUrl(id) { return "audio/q/" + id + "_a.mp3"; }
  function sUrl(n) { return "audio/sh/" + n + ".mp3"; }

  async function runItem(it, i, lastItem) {
    itemStart = performance.now();
    setScene(i, it);

    clearMarks();
    preloadFaces();
    showItem(it);
    if (window.__agNext) window.__agNext();
    el.prog.textContent = (i + 1) + " / " + ITEMS.length;
    el.foot.textContent = (i + 1) + " / " + ITEMS.length;

    // 1) question + options voiced
    await playFile(qUrl(it.id), clipDur(it.id + "_q", it.q + " " + (it.o || []).join(" ")));

    // 2) the 20 s guess window starts only after the question clip ends
    await startTimer(GUESS_SEC * SPEED);
    await wait(400);
    reveal(it);
    await playFile(aUrl(it.id), clipDur(it.id + "_a", (it.ex || "") + " " + (it.o || [])[it.a]));

    await wait(300);

    // 3b) welcome for viewers who just joined: after every 4th answer, never on the last item
    if ((i + 1) % 4 === 0 && !lastItem) {
      await showWelcome();
    }

    // 4) CTA every 3rd
    if ((i + 1) % 3 === 0) {
      el.cta.classList.add("on");
      await holdOrPlay("cta", (MAN.shared && MAN.shared.cta) || 5);
      el.cta.classList.remove("on");
      await wait(300);
    }

    // 5) answers-in-comments line every 5th
    if ((i + 1) % 6 === 0) {
      el.ctaLine.classList.add("on");
      await holdOrPlay("comments", (MAN.shared && MAN.shared.comments) || 4);
      el.ctaLine.classList.remove("on");
      await wait(250);
    }

    // 6) 10 s breath before the next question
    if (!lastItem) { await wait(GAP_SEC * 1000); }

    var cyc = (performance.now() - itemStart) / 1000;
    cycles.push(cyc);
    if (SELFTEST) el.report.textContent = "items=" + cycles.length +
      " last=" + cyc.toFixed(2) + " avg=" + avg(cycles).toFixed(2) +
      " total=" + sum(cycles).toFixed(1);
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms * SPEED); }); }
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
    if (idx === 0) {
      await countdown(10);
      if (hasClip("welcome2a")) { await playFile(sUrl("welcome2a"), 14); await wait(250); }
      if (hasClip("welcome2b")) { await playFile(sUrl("welcome2b"), 6); await wait(3000); }
      if ((MAN.shared && MAN.shared.start) || (window.__AUD_PART && window.__AUD_PART.start) || (window.__AUD && window.__AUD.start)) {
        await playFile(sUrl("start"), 3);
      }
      await wait(700);
    }
    totalStart = performance.now();
    var n = LIMIT > 0 ? Math.min(LIMIT, idx + LIMIT) : ITEMS.length;
    for (var i = idx; i < n; i++) {
      savePos(i);
      await runItem(ITEMS[i], i, i === n - 1);
    }
    savePos(0);
    if ((MAN.shared && MAN.shared.outro) || (window.__AUD_PART && window.__AUD_PART.outro) || (window.__AUD && window.__AUD.outro)) {
      el.qtext.textContent = "";
      el.opts.forEach(function (li) { li.style.display = "none"; });
      el.explain.textContent = BANK.outro || "ధన్యవాదాలు! మళ్లీ కలుద్దాం.";
      el.explain.classList.add("on");
      el.prog.textContent = "ముగిసింది";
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

/* shared voice clips inlined so load order cannot swap them */
window.__AUD = window.__AUD || {};
window.__AUD["cta"]="data:audio/ogg;base64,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";
window.__AUD["comments"]="data:audio/ogg;base64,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";
window.__AUD["welcome2a"]="data:audio/ogg;base64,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";
window.__AUD["welcome2b"]="data:audio/ogg;base64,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";
window.__AUD["start"]="data:audio/ogg;base64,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";
window.__AUD["outro"]="data:audio/ogg;base64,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";
window.__AUD["welcomejoin"]="data:audio/ogg;base64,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";

/* ===== auto-playing mini games in the bottom band ===== */
(function () {
  var CSS = '#stage{bottom:41cqh}' +
    '#explain{top:60.4cqh;max-height:16.8cqh}' +
    '#cta{top:90.2cqh}' +
    '#ctaline{top:90.2cqh}' +
    '#agwrap{position:absolute;left:4cqw;right:4cqw;top:60.4cqh;height:16.8cqh;z-index:3;' +
    'transition:opacity .3s ease;' +
    'border-radius:2cqh;overflow:hidden;background:rgba(6,12,26,.82);' +
    'border:1px solid rgba(255,255,255,.12);box-shadow:0 1.6cqh 4cqh rgba(0,0,0,.5)}' +
    '#agwrap canvas{display:block;width:100%;height:100%}' +
    '#agtag{position:absolute;left:2.4cqw;top:1.1cqh;font-size:1.5cqh;font-weight:800;' +
    'letter-spacing:.06em;color:rgba(255,255,255,.62);text-transform:uppercase;' +
    'pointer-events:none;text-shadow:0 1px 4px rgba(0,0,0,.8)}';
  var st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  var st2 = document.createElement('style');
  st2.textContent = '#agscore{position:absolute;right:2.4cqw;top:1.1cqh;font-size:1.7cqh;font-weight:900;letter-spacing:.04em;color:#ffd54a;pointer-events:none;text-shadow:0 1px 6px rgba(0,0,0,.85);font-variant-numeric:tabular-nums}';
  document.head.appendChild(st2);

  function ready() {
    var frame = document.getElementById('frame');
    if (!frame || document.getElementById('agwrap')) return !!document.getElementById('agwrap');
    var wrap = document.createElement('div');
    wrap.id = 'agwrap';
    var cv = document.createElement('canvas');
    var tag = document.createElement('div');
    tag.id = 'agtag';
    var sc = document.createElement('div');
    sc.id = 'agscore';
    wrap.appendChild(cv);
    wrap.appendChild(tag);
    wrap.appendChild(sc);
    frame.appendChild(wrap);
    start(cv, tag, sc);
    /* the quiz calls this at the top of every question: a fresh random game, never a repeat */
    window.__agNext = function () { if (!cvEl) return; load(pick()); };
    return true;
  }

  var GAMES = [
    { name: 'Rocket Run', weight: 8, init: initRocket, step: stepRocket, draw: drawRocket, score: function (s) { return String(s.passed || 0); } },
    { name: 'Brick Breaker', weight: 3, init: initBrick, step: stepBrick, draw: drawBrick, score: function (s) { return String(s.score || 0); } },
    { name: 'Pong', weight: 3, init: initPong, step: stepPong, draw: drawPong, score: function (s) { return s.sl + ' : ' + s.sr; } },
    { name: 'Snake', weight: 3, init: initSnake, step: stepSnake, draw: drawSnake, score: function (s) { return 'x' + (s.body.length - 2); } },
    { name: 'Car Dodge', weight: 3, init: initDodge, step: stepDodge, draw: drawDodge, score: function (s) { return Math.floor(s.t) + 's'; } }
  ];
  var SWITCH_MS = 45000;
  var bag = [], cur = null, curIdx = -1, t0 = 0, last = 0, W = 0, H = 0, ctx = null, tagEl = null, cvEl = null, scoreEl = null;

  /* weighted bag: Rocket Run holds 8 of the 20 slots (40%), the other four share the rest */
  function refill() {
    bag = [];
    for (var i = 0; i < GAMES.length; i++) {
      var n = GAMES[i].weight || 1;
      for (var k = 0; k < n; k++) bag.push(i);
    }
    for (var a = bag.length - 1; a > 0; a--) {
      var j = Math.floor(Math.random() * (a + 1));
      var t = bag[a]; bag[a] = bag[j]; bag[j] = t;
    }
    if (bag.length > 1 && bag[0] === curIdx) { var s = bag[0]; bag[0] = bag[1]; bag[1] = s; }
  }

  function pick() {
    if (!bag.length) refill();
    var i = bag.shift();
    /* never the same game twice in a row, whatever the weighted bag hands out */
    if (i === curIdx) {
      var sw = -1;
      for (var k = 0; k < bag.length; k++) { if (bag[k] !== curIdx) { sw = k; break; } }
      if (sw >= 0) {
        var alt = bag[sw];
        bag[sw] = i;
        i = alt;
      } else {
        i = (curIdx + 1 + Math.floor(Math.random() * (GAMES.length - 1))) % GAMES.length;
      }
    }
    return i;
  }

  function load(idx) {
    curIdx = idx;
    cur = GAMES[idx];
    cur.state = {};
    if (cur.init) cur.init(cur.state, W, H);
    if (tagEl) tagEl.textContent = cur.name;
    if (scoreEl) { scoreEl.style.transform = ''; scoreEl.style.opacity = ''; }
    t0 = performance.now();
  }

  function start(cv, tag, sc) {
    cvEl = cv; tagEl = tag; scoreEl = sc;
    ctx = cv.getContext('2d');
    size();
    window.addEventListener('resize', size);
    bag = [];
    curIdx = -1;
    load(pick());
    last = performance.now();
    requestAnimationFrame(loop);
  }

  function size() {
    if (!cvEl) return;
    var r = cvEl.getBoundingClientRect();
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(160, Math.round(r.width));
    H = Math.max(70, Math.round(r.height));
    cvEl.width = Math.round(W * dpr);
    cvEl.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (cur) { cur.state = {}; if (cur.init) cur.init(cur.state, W, H); }
  }

  function loop(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    try {
      cur.step(cur.state, dt, W, H);
      ctx.clearRect(0, 0, W, H);
      cur.draw(ctx, cur.state, W, H);
      if (scoreEl) scoreEl.textContent = cur.score ? cur.score(cur.state) : '';
    } catch (e) { load(pick()); }
    requestAnimationFrame(loop);
  }

  /* ---------- brick breaker ---------- */
  function initBrick(s, w, h) {
    s.cols = 7 + Math.floor(Math.random() * 5);
    s.rows = 2 + Math.floor(Math.random() * 3);
    s.padW = Math.max(40, w * (0.13 + Math.random() * 0.09));
    s.padH = 5 + Math.random() * 3; s.padY = h - 9;
    s.padX = w / 2;
    s.ball = { x: w / 2, y: h * (0.5 + Math.random() * 0.2),
      vx: (Math.random() < 0.5 ? -1 : 1) * w * (0.28 + Math.random() * 0.16),
      vy: -h * (0.45 + Math.random() * 0.25), r: 3.4 + Math.random() * 1.4 };
    s.bricks = []; s.score = 0;
    var hue0 = Math.floor(Math.random() * 360), dstep = 40 + Math.random() * 60;
    var bw = (w - 16) / s.cols, bh = (h * 0.42) / s.rows;
    for (var r = 0; r < s.rows; r++) for (var c = 0; c < s.cols; c++) {
      s.bricks.push({ x: 8 + c * bw, y: 8 + r * bh, w: bw - 3, h: bh - 3, on: true,
        hue: (hue0 + r * dstep) % 360 });
    }
  }
  function stepBrick(s, dt, w, h) {
    var b = s.ball;
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); }
    if (b.x > w - b.r) { b.x = w - b.r; b.vx = -Math.abs(b.vx); }
    if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); }
    var target = b.x;
    s.padX += Math.max(-w * 0.9 * dt, Math.min(w * 0.9 * dt, target - s.padX));
    if (b.y > s.padY - 8 && b.y < s.padY + 10 && Math.abs(b.x - s.padX) < s.padW / 2 + 5 && b.vy > 0) {
      b.vy = -Math.abs(b.vy); b.y = s.padY - 9;
      b.vx += (b.x - s.padX) * 2.2;
    }
    for (var i = 0; i < s.bricks.length; i++) {
      var k = s.bricks[i];
      if (!k.on) continue;
      if (b.x > k.x && b.x < k.x + k.w && b.y > k.y && b.y < k.y + k.h) {
        k.on = false; s.score++; b.vy = -b.vy;
        if (s.bricks.every(function (z) { return !z.on; })) { initBrick(s, w, h); }
        break;
      }
    }
    if (b.y > h + 20) { initBrick(s, w, h); }
  }
  function drawBrick(c, s, w, h) {
    c.fillStyle = '#0b1224'; c.fillRect(0, 0, w, h);
    for (var i = 0; i < s.bricks.length; i++) {
      var k = s.bricks[i];
      if (!k.on) continue;
      c.fillStyle = 'hsl(' + k.hue + ',85%,58%)';
      c.fillRect(k.x, k.y, k.w, k.h);
    }
    c.fillStyle = '#ffd54a';
    c.fillRect(s.padX - s.padW / 2, s.padY, s.padW, s.padH);
    c.beginPath(); c.arc(s.ball.x, s.ball.y, s.ball.r, 0, 6.3);
    c.fillStyle = '#fff'; c.fill();
  }

  /* ---------- pong ---------- */
  function initPong(s, w, h) {
    s.pw = 5 + Math.random() * 3; s.ph = Math.max(20, h * (0.24 + Math.random() * 0.2));
    s.l = h / 2; s.r = h / 2;
    s.ball = { x: w / 2, y: h / 2, vx: (Math.random() < 0.5 ? -1 : 1) * w * (0.34 + Math.random() * 0.18), vy: (Math.random() - 0.5) * h * (0.4 + Math.random() * 0.35), r: 4.5 };
    s.sl = 0; s.sr = 0;
  }
  function stepPong(s, dt, w, h) {
    var b = s.ball;
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); }
    if (b.y > h - b.r) { b.y = h - b.r; b.vy = -Math.abs(b.vy); }
    s.l += Math.max(-h * 1.5 * dt, Math.min(h * 1.5 * dt, b.y - s.l));
    s.r += Math.max(-h * 1.5 * dt, Math.min(h * 1.5 * dt, b.y - s.r));
    if (b.x < 10 + s.pw && Math.abs(b.y - s.l) < s.ph / 2 + 4 && b.vx < 0) { b.vx = Math.abs(b.vx) * 1.03; b.x = 10 + s.pw; }
    if (b.x > w - 10 - s.pw && Math.abs(b.y - s.r) < s.ph / 2 + 4 && b.vx > 0) { b.vx = -Math.abs(b.vx) * 1.03; b.x = w - 10 - s.pw; }
    if (b.x < -20) { s.sr++; initPong(s, w, h); }
    if (b.x > w + 20) { s.sl++; initPong(s, w, h); }
  }
  function drawPong(c, s, w, h) {
    c.fillStyle = '#0b1224'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.setLineDash([5, 6]); c.beginPath();
    c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#38d6ff'; c.fillRect(10, s.l - s.ph / 2, s.pw, s.ph);
    c.fillStyle = '#ff5fd2'; c.fillRect(w - 10 - s.pw, s.r - s.ph / 2, s.pw, s.ph);
    c.beginPath(); c.arc(s.ball.x, s.ball.y, s.ball.r, 0, 6.3); c.fillStyle = '#fff'; c.fill();
    c.font = 'bold ' + Math.round(h * 0.22) + 'px system-ui'; c.fillStyle = 'rgba(255,255,255,.35)';
    c.fillText(String(s.sl), w / 2 - 26, h * 0.3); c.fillText(String(s.sr), w / 2 + 16, h * 0.3);
  }

  /* ---------- snake ---------- */
  function initSnake(s, w, h) {
    s.cell = Math.max(6, Math.round(h / (9 + Math.random() * 4)));
    s.cols = Math.floor(w / s.cell); s.rows = Math.floor(h / s.cell);
    s.body = [{ x: 2, y: Math.floor(s.rows / 2) }, { x: 1, y: Math.floor(s.rows / 2) }];
    s.dir = { x: 1, y: 0 };
    s.food = { x: Math.floor(s.cols / 2), y: Math.floor(s.rows / 2) };
    s.acc = 0; s.every = 0.08 + Math.random() * 0.07;
  }
  function stepSnake(s, dt, w, h) {
    s.acc += dt;
    if (s.acc < s.every) return;
    s.acc = 0;
    var hd = s.body[0], f = s.food, dx = 0, dy = 0;
    if (f.x !== hd.x) dx = f.x > hd.x ? 1 : -1;
    if (f.y !== hd.y) dy = f.y > hd.y ? 1 : -1;
    if (dx && dy) { if (Math.random() < 0.5) dy = 0; else dx = 0; }
    if (dx === -s.dir.x && dy === -s.dir.y) { dx = s.dir.x; dy = s.dir.y; }
    var nx = hd.x + dx, ny = hd.y + dy;
    var hit = nx < 0 || ny < 0 || nx >= s.cols || ny >= s.rows ||
      s.body.some(function (b, i) { return i < s.body.length - 1 && b.x === nx && b.y === ny; });
    if (hit) { initSnake(s, w, h); return; }
    s.dir = { x: dx, y: dy };
    s.body.unshift({ x: nx, y: ny });
    if (nx === f.x && ny === f.y) {
      var ok = false, tries = 0;
      while (!ok && tries++ < 80) {
        var fx = Math.floor(Math.random() * s.cols), fy = Math.floor(Math.random() * s.rows);
        ok = !s.body.some(function (b) { return b.x === fx && b.y === fy; });
        if (ok) s.food = { x: fx, y: fy };
      }
    } else s.body.pop();
  }
  function drawSnake(c, s, w, h) {
    c.fillStyle = '#0b1224'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ff5fd2';
    c.fillRect(s.food.x * s.cell + 1, s.food.y * s.cell + 1, s.cell - 2, s.cell - 2);
    for (var i = s.body.length - 1; i >= 0; i--) {
      var b = s.body[i];
      c.fillStyle = i === 0 ? '#8dff6a' : 'hsl(140,70%,' + Math.max(30, 62 - i * 1.6) + '%)';
      c.fillRect(b.x * s.cell + 1, b.y * s.cell + 1, s.cell - 2, s.cell - 2);
    }
  }

  /* ---------- car dodge ---------- */
  function initDodge(s, w, h) {
    s.carW = 14 + Math.random() * 4; s.carH = 22 + Math.random() * 5; s.x = w / 2;
    s.blocks = []; s.spawn = 0; s.spd = h * (0.45 + Math.random() * 0.28); s.t = 0;
  }
  function stepDodge(s, dt, w, h) {
    s.t += dt; s.spawn -= dt;
    if (s.spawn <= 0) {
      s.spawn = 0.55 + Math.random() * 0.35;
      var lanes = Math.max(3, Math.floor(w / 44));
      var lane = Math.floor(Math.random() * lanes);
      s.blocks.push({ x: (lane + 0.5) * (w / lanes), y: -20, w: 16, h: 22 });
    }
    for (var i = s.blocks.length - 1; i >= 0; i--) {
      var b = s.blocks[i];
      b.y += s.spd * dt;
      if (b.y > h + 30) s.blocks.splice(i, 1);
    }
    var near = null;
    for (var j = 0; j < s.blocks.length; j++) {
      var o = s.blocks[j];
      if (o.y > h * 0.35 && (!near || o.y > near.y)) near = o;
    }
    var tx = near ? (near.x > w / 2 ? near.x - 46 : near.x + 46) : w / 2;
    tx = Math.max(s.carW, Math.min(w - s.carW, tx));
    s.x += Math.max(-w * 1.1 * dt, Math.min(w * 1.1 * dt, tx - s.x));
    for (var m = 0; m < s.blocks.length; m++) {
      var q = s.blocks[m];
      if (Math.abs(q.x - s.x) < (q.w + s.carW) / 2 - 2 && q.y + q.h > h - s.carH - 4 && q.y < h - 4) {
        initDodge(s, w, h); return;
      }
    }
  }
  function drawDodge(c, s, w, h) {
    c.fillStyle = '#0b1224'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,.10)';
    var off = (s.t * 90) % 40;
    for (var y = -40 + off; y < h; y += 40) c.fillRect(w / 2 - 1, y, 2, 20);
    for (var i = 0; i < s.blocks.length; i++) {
      var b = s.blocks[i];
      c.fillStyle = '#ff6a5a'; c.fillRect(b.x - b.w / 2, b.y, b.w, b.h);
    }
    c.fillStyle = '#38d6ff';
    c.fillRect(s.x - s.carW / 2, h - s.carH - 4, s.carW, s.carH);
  }


  /* ---------- rocket run ---------- */
  var R_TRAIL = 18, R_PART_MAX = 72;

  function rhash(n) {
    var x = Math.sin(n * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  }

  function initRocket(s, w, h) {
    s.w = w; s.h = h;
    s.r = Math.max(3.2, h * 0.042);
    s.x = Math.round(w * (0.16 + Math.random() * 0.22));
    s.y = h * 0.5;
    s.vy = 0;
    s.t = 0;
    s.passed = 0;
    s.gapH = Math.max(20, h * (0.34 + Math.random() * 0.12));
    s.speed = w * (0.42 + Math.random() * 0.2);
    s.gateSpacing = Math.max(w * 0.42, 84);
    s.gateAcc = s.gateSpacing * 0.7 / s.speed;
    s.gates = [];
    s.gateSeen = 0;
    s.dead = 0;
    s.flash = 0;
    s.pop = 0;
    s.parts = [];
    s.trail = [];
    for (var i = 0; i < R_TRAIL; i++) s.trail.push({ x: 0, y: 0, on: false });
    s.trailI = 0;
    s.stars = [];
    for (var j = 0; j < 46; j++) {
      s.stars.push({
        x: rhash(j * 1.7) * w,
        y: rhash(j * 3.3 + 9) * h * 0.88,
        r: rhash(j * 5.1 + 2) < 0.72 ? 1 : 1.6,
        p: rhash(j * 7.9 + 5) * 6.283,
        sp: 0.05 + rhash(j * 2.3 + 4) * 0.10
      });
    }
    s.sky = ctx.createLinearGradient(0, 0, 0, h);
    s.sky.addColorStop(0, '#04060f');
    s.sky.addColorStop(0.42, '#0a1124');
    s.sky.addColorStop(1, '#03040a');
    s.neb = ctx.createRadialGradient(w * 0.6, h * 0.14, 0, w * 0.6, h * 0.14, w * 0.6);
    s.neb.addColorStop(0, 'rgba(56,124,255,.22)');
    s.neb.addColorStop(0.45, 'rgba(128,64,224,.10)');
    s.neb.addColorStop(1, 'rgba(0,0,0,0)');
    /* a gate already in view, so a fresh start or respawn never looks frozen */
    s.gates.push({ x: s.w * (0.6 + Math.random() * 0.2), gy: h * 0.5, aim: h * 0.5, hit: false, passed: false, hue: Math.random() < 0.5 ? 186 : 300 });
    s.gateSeen = 1;
  }

  function rpart(s, x, y, vx, vy, life, size, hue) {
    if (s.parts.length >= R_PART_MAX) s.parts.shift();
    s.parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, sz: size, hue: hue });
  }

  function spawnGate(s) {
    var h = s.h, gh = s.gapH;
    var lo = gh * 0.5 + 5, hi = h - gh * 0.5 - 5;
    if (hi < lo) hi = lo;
    var gy = lo + Math.random() * (hi - lo);
    var aim;
    if (s.gateSeen > 1 && Math.random() < 0.07) {
      /* mis-aimed gate: the steer cannot reach the gap, so it clips a bar */
      var d = gh * 0.5 + s.r + 3 + Math.random() * gh * 0.22;
      aim = gy + (Math.random() < 0.5 ? -d : d);
    } else {
      aim = gy + (Math.random() - 0.5) * Math.max(2, gh * 0.5 - s.r - 8);
    }
    s.gates.push({ x: s.w + 16, gy: gy, aim: aim, hit: false, passed: false, hue: (s.gateSeen % 2) ? 186 : 300 });
    s.gateSeen++;
  }

  function crashRocket(s, w, h) {
    s.dead = 0.62;
    s.flash = 1;
    for (var i = 0; i < 26; i++) {
      var a = Math.random() * 6.283;
      var v = h * (0.6 + Math.random() * 1.7);
      rpart(s, s.x, s.y, Math.cos(a) * v * 0.8, Math.sin(a) * v,
        0.3 + Math.random() * 0.55, 1.2 + Math.random() * 2.2,
        i % 3 === 0 ? 42 : (i % 3 === 1 ? 190 : 0));
    }
    s.vy = 0;
  }

  function stepRocket(s, dt, w, h) {
    if (w !== s.w || h !== s.h) { initRocket(s, w, h); return; }
    s.t += dt;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 2.2);
    if (s.pop > 0) s.pop = Math.max(0, s.pop - dt * 3.4);

    for (var p = s.parts.length - 1; p >= 0; p--) {
      var q = s.parts[p];
      q.life -= dt;
      if (q.life <= 0) { s.parts.splice(p, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt;
      q.vy += h * 0.35 * dt;
      q.vx *= 0.985;
    }

    if (s.dead > 0) {
      s.dead -= dt;
      if (s.dead <= 0) initRocket(s, w, h);
      return;
    }

    s.gateAcc -= dt;
    if (s.gateAcc <= 0) { s.gateAcc += s.gateSpacing / s.speed; spawnGate(s); }

    var sp = s.speed;
    for (var i = s.gates.length - 1; i >= 0; i--) {
      var g = s.gates[i];
      g.x -= sp * dt;
      if (g.x < -26) { s.gates.splice(i, 1); continue; }
      if (!g.passed && g.x < s.x - s.r) {
        g.passed = true; s.passed++; s.pop = 1;
        for (var k = 0; k < 7; k++) {
          var a = (Math.random() - 0.5) * 1.9;
          var v = h * (0.5 + Math.random() * 0.9);
          rpart(s, g.x, s.y + (Math.random() - 0.5) * s.gapH * 0.45,
            Math.cos(a) * v * 0.35 - sp * 0.25, Math.sin(a) * v,
            0.32 + Math.random() * 0.34, 1 + Math.random() * 1.6, g.hue);
        }
      }
      if (!g.hit && Math.abs(g.x - s.x) < s.r + 3 &&
        Math.abs(s.y - g.gy) > s.gapH * 0.5 - s.r * 0.55) {
        g.hit = true;
        crashRocket(s, w, h);
        return;
      }
    }

    var gate = null;
    for (var m = 0; m < s.gates.length; m++) {
      if (s.gates[m].x > s.x - s.r) { gate = s.gates[m]; break; }
    }
    var target = gate ? gate.aim : h * 0.5;
    target = Math.max(s.r + 6, Math.min(h - s.r - 6, target));
    var maxV = h * 1.25;
    var want = (target - s.y) * 6.0;
    if (want > maxV) want = maxV; else if (want < -maxV) want = -maxV;
    s.vy += (want - s.vy) * Math.min(1, dt * 10);
    s.y += s.vy * dt;
    if (s.y < s.r + 2) { s.y = s.r + 2; s.vy = Math.abs(s.vy) * 0.3; }
    if (s.y > h - s.r - 2) { s.y = h - s.r - 2; s.vy = -Math.abs(s.vy) * 0.3; }

    var tp = s.trail[s.trailI];
    tp.x = s.x; tp.y = s.y; tp.on = true;
    s.trailI = (s.trailI + 1) % R_TRAIL;
  }

  function rcity(c, s, w, h, par, baseY, body, rim, segW, seed, hmin, hmax, win) {
    var span = segW * 512;
    var off = ((s.t * s.speed * par) % span + span) % span;
    var i0 = Math.floor(off / segW);
    var n = Math.ceil(w / segW) + 2;
    for (var k = 0; k <= n; k++) {
      var idx = i0 + k;
      var x = idx * segW - off;
      var bw = segW * (0.62 + rhash(idx * 3.7 + seed) * 0.34);
      var bh = h * (hmin + rhash(idx * 7.1 + seed) * (hmax - hmin));
      c.fillStyle = body;
      c.fillRect(x, baseY - bh, bw, bh + (h - baseY));
      c.fillStyle = rim;
      c.fillRect(x, baseY - bh, bw, 1);
      if (win) {
        var rows = Math.min(4, Math.floor(bh / 7));
        var cols = Math.min(3, Math.floor(bw / 6));
        for (var r2 = 0; r2 < rows; r2++) {
          for (var c2 = 0; c2 < cols; c2++) {
            if (rhash(idx * 11.3 + r2 * 4.1 + c2 * 1.7 + seed) > 0.62) {
              c.fillStyle = 'rgba(255,214,120,.45)';
              c.fillRect(x + 2 + c2 * 6, baseY - bh + 3 + r2 * 7, 2, 2);
            }
          }
        }
      }
    }
  }

  function drawRocket(c, s, w, h) {
    c.fillStyle = s.sky; c.fillRect(0, 0, w, h);
    c.fillStyle = s.neb; c.fillRect(0, 0, w, h);

    /* stars */
    for (var i = 0; i < s.stars.length; i++) {
      var st = s.stars[i];
      var sx = st.x - (s.t * s.speed * st.sp) % w;
      if (sx < 0) sx += w;
      var tw = 0.45 + 0.55 * Math.abs(Math.sin(s.t * 1.7 + st.p));
      c.fillStyle = 'rgba(190,225,255,' + (0.30 + tw * 0.55).toFixed(3) + ')';
      c.fillRect(sx, st.y, st.r, st.r);
    }

    /* parallax skyline: far, then near */
    rcity(c, s, w, h, 0.10, h * 0.90, 'rgba(14,26,54,.95)', 'rgba(90,170,255,.30)', 30, 1.3, 0.22, 0.62, false);
    rcity(c, s, w, h, 0.26, h * 1.02, 'rgba(6,11,26,.98)', 'rgba(140,110,255,.34)', 46, 7.7, 0.14, 0.44, true);

    /* horizon glow + foreground speed streaks */
    var hg = c.createLinearGradient(0, h * 0.80, 0, h);
    hg.addColorStop(0, 'rgba(40,90,200,0)');
    hg.addColorStop(1, 'rgba(30,70,170,.22)');
    c.fillStyle = hg; c.fillRect(0, h * 0.80, w, h * 0.20);
    for (var q = 0; q < 7; q++) {
      var sx2 = w - ((s.t * s.speed * (1.1 + q * 0.09) + q * 97) % (w + 90));
      var sy2 = h * (0.14 + rhash(q * 2.1) * 0.70);
      c.fillStyle = 'rgba(130,200,255,.09)';
      c.fillRect(sx2, sy2, 16 + rhash(q * 4.3) * 26, 1);
    }

    /* gates: light bars, brightest at the gap edge and fading into the dark */
    for (var gi = 0; gi < s.gates.length; gi++) {
      var g = s.gates[gi];
      var topEnd = Math.max(0, g.gy - s.gapH * 0.5);
      var botStart = Math.min(h, g.gy + s.gapH * 0.5);
      var bH = Math.max(0, h - botStart);
      var seg, f0, f1, near;
      for (seg = 0; seg < 4; seg++) {
        f0 = seg / 4; f1 = (seg + 1) / 4;
        near = seg === 3;
        if (near) { c.save(); c.shadowColor = 'hsla(' + g.hue + ',100%,62%,.85)'; c.shadowBlur = 8; }
        c.fillStyle = 'hsla(' + g.hue + ',95%,60%,' + (0.34 + 0.58 * f1).toFixed(3) + ')';
        c.fillRect(g.x - 2.5, topEnd * f0, 5, topEnd * (f1 - f0));
        if (near) c.restore();
        near = seg === 0;
        if (near) { c.save(); c.shadowColor = 'hsla(' + g.hue + ',100%,62%,.85)'; c.shadowBlur = 8; }
        c.fillStyle = 'hsla(' + g.hue + ',95%,60%,' + (0.92 - 0.58 * f1).toFixed(3) + ')';
        c.fillRect(g.x - 2.5, botStart + bH * f0, 5, bH * (f1 - f0));
        if (near) c.restore();
      }
      c.fillStyle = 'rgba(255,255,255,.60)';
      c.fillRect(g.x - 0.8, topEnd * 0.42, 1.6, topEnd * 0.58);
      c.fillRect(g.x - 0.8, botStart, 1.6, bH * 0.58);
      c.fillStyle = 'hsla(' + g.hue + ',100%,72%,.09)';
      c.fillRect(g.x - 2.5, topEnd, 5, s.gapH);
      c.fillStyle = 'rgba(255,255,255,.85)';
      c.fillRect(g.x - 3.5, topEnd - 1, 7, 2);
      c.fillRect(g.x - 3.5, botStart - 1, 7, 2);
    }

    /* exhaust trail (behind the ship) */
    for (var ti = 0; ti < R_TRAIL; ti++) {
      var tl = s.trail[ti];
      if (!tl.on) continue;
      var age = ((s.trailI - 1 - ti + R_TRAIL * 2) % R_TRAIL) / R_TRAIL;
      var kk = 1 - age;
      var al = kk * kk * 0.5;
      if (al <= 0.015) continue;
      var rr = s.r * (0.14 + kk * 0.40);
      c.fillStyle = 'rgba(' + Math.round(120 + 120 * (1 - kk)) + ',' + Math.round(205 + 40 * kk) + ',255,' + al.toFixed(3) + ')';
      c.beginPath();
      c.arc(tl.x - s.r * 1.45, tl.y, Math.max(0.4, rr), 0, 6.283);
      c.fill();
    }

    /* the ship */
    if (s.dead <= 0) {
      var r = s.r;
      var ang = Math.max(-0.45, Math.min(0.45, Math.atan2(s.vy * 0.6, s.speed)));
      var yb = s.y + Math.sin(s.t * 2.4) * 1.3;
      var fl = 0.8 + Math.sin(s.t * 43) * 0.2;
      c.save();
      c.translate(s.x, yb);
      c.fillStyle = 'rgba(70,190,255,.22)';
      c.beginPath();
      c.moveTo(-r * 0.9, -r * 0.42);
      c.lineTo(-r * (3.4 + fl * 1.5), 0);
      c.lineTo(-r * 0.9, r * 0.42);
      c.closePath(); c.fill();
      c.fillStyle = 'rgba(190,245,255,.55)';
      c.beginPath();
      c.moveTo(-r * 0.9, -r * 0.20);
      c.lineTo(-r * (1.9 + fl * 0.8), 0);
      c.lineTo(-r * 0.9, r * 0.20);
      c.closePath(); c.fill();
      c.rotate(ang);
      c.shadowColor = 'rgba(90,215,255,.9)';
      c.shadowBlur = r * 0.6;
      c.fillStyle = '#f2fbff';
      c.beginPath();
      c.moveTo(r * 2.0, 0);
      c.lineTo(r * 0.1, -r * 0.62);
      c.lineTo(-r * 1.0, -r * 0.40);
      c.lineTo(-r * 1.0, r * 0.40);
      c.lineTo(r * 0.1, r * 0.62);
      c.closePath(); c.fill();
      c.shadowBlur = 0;
      c.fillStyle = 'rgba(79,216,255,.85)';
      c.beginPath(); c.moveTo(-r * 0.95, -r * 0.38); c.lineTo(-r * 1.75, -r * 0.85); c.lineTo(-r * 1.65, -r * 0.05); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(-r * 0.95, r * 0.38); c.lineTo(-r * 1.75, r * 0.85); c.lineTo(-r * 1.65, r * 0.05); c.closePath(); c.fill();
      c.fillStyle = 'rgba(16,52,104,.9)';
      c.beginPath(); c.ellipse(r * 0.72, 0, r * 0.30, r * 0.22, 0, 0, 6.283); c.fill();
      c.fillStyle = 'rgba(150,235,255,.55)';
      c.beginPath(); c.ellipse(r * 0.78, -r * 0.06, r * 0.12, r * 0.08, 0, 0, 6.283); c.fill();
      c.restore();
    }

    /* particles */
    for (var pi = 0; pi < s.parts.length; pi++) {
      var pt = s.parts[pi];
      var pl = Math.max(0, pt.life / pt.max);
      c.fillStyle = 'hsla(' + pt.hue + ',100%,' + (62 + pl * 25) + '%,' + (pl * 0.95).toFixed(3) + ')';
      c.fillRect(pt.x - pt.sz / 2, pt.y - pt.sz / 2, pt.sz, pt.sz);
    }

    /* crash flash */
    if (s.flash > 0) {
      c.fillStyle = 'rgba(255,120,90,' + (s.flash * 0.30).toFixed(3) + ')';
      c.fillRect(0, 0, w, h);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(ready, 400); });
  } else setTimeout(ready, 400);
})();

/* end of the run: hide the emptied question card and centre the thanks card in the stage */
(function () {
  var DONE = "\u0c2e\u0c41\u0c17\u0c3f\u0c38\u0c3f\u0c02\u0c26\u0c3f";
  function endState() {
    if (document.getElementById("endfix")) { return; }
    var st = document.createElement("style");
    st.id = "endfix";
    st.textContent =
      "#qcard{display:none!important}#opts{display:none!important}" +
      "#explain{top:35cqh!important;left:7cqw!important;right:7cqw!important;text-align:center;" +
      "font-size:3.0cqh!important;line-height:1.45;padding:4.4cqh 5cqw!important;max-height:none!important;" +
      "border-radius:2.2cqh;border-left:1px solid rgba(255,255,255,.16)!important;" +
      "border-top:.9cqw solid var(--gold)!important}";
    document.head.appendChild(st);
  }
  function arm() {
    var prog = document.getElementById("prog");
    if (!prog) { return; }
    var check = function () { if ((prog.textContent || "").indexOf(DONE) >= 0) { endState(); } };
    try { new MutationObserver(check).observe(prog, { childList: true, characterData: true, subtree: true }); } catch (e) {}
    check();
  }
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", arm); } else { arm(); }
})();
