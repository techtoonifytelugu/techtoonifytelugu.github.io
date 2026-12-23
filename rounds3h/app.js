/* rounds3h — 6-round Telugu quiz player */
(function () {
  'use strict';

  var QUIZ = window.QUIZ || { id: 'rounds3h', rounds: [] };
  var DUR = window.AUDIO_DUR || {};
  var AIDX = window.AUDIO_INDEX || {};

  var LS_KEY = 'rounds3h:' + QUIZ.id;

  var params = new URLSearchParams(location.search);
  var FRESH = params.has('fresh');
  var AUTO = params.has('auto');
  var RATE = Math.max(1, Math.min(60, parseFloat(params.get('rate') || '1') || 1));
  var MUTE = params.has('mute');
  var SHOW_EX = params.get('ex') !== '0';

  // ---- timing constants -------------------------------------------------
  var TARGET = 41000;      // target ms per question (q voice + countdown + a voice + beat)
  var BEAT = 650;          // short beat after the answer voice
  var MIN_CD = 4000;
  var MAX_CD = 26000;
  var INTRO_MS = 4000;     // round intro card
  var BREAK_MS = 7000;     // round break card
  var LEAD = 260;          // gap between text on screen and voice start

  // ---- flatten ----------------------------------------------------------
  var flat = [];
  var roundStarts = [];
  QUIZ.rounds.forEach(function (rd, ri) {
    roundStarts[ri] = flat.length;
    rd.questions.forEach(function (q, qi) {
      flat.push({ r: ri, qi: qi, q: q.q, o: q.o, a: q.a, ex: q.ex });
    });
  });

  function pad3(n) { return ('00' + n).slice(-3); }
  function keyOf(i, kind) { return pad3(i) + '_' + kind; }

  function durOf(key, kind) {
    var d = DUR[key];
    if (typeof d === 'number' && d > 0) return Math.round(d * 1000);
    return kind === 'q' ? 13000 : 8000;
  }

  flat.forEach(function (item, i) {
    item.qk = keyOf(i, 'q');
    item.ak = keyOf(i, 'a');
    item.qd = durOf(item.qk, 'q');
    item.ad = durOf(item.ak, 'a');
    item.cd = Math.max(MIN_CD, Math.min(MAX_CD, TARGET - item.qd - item.ad - BEAT));
  });

  var REVEAL_HOLD = 240;

  function totalMs() {
    var t = 0;
    flat.forEach(function (it) { t += it.qd + it.cd + it.ad + BEAT + LEAD + REVEAL_HOLD; });
    t += QUIZ.rounds.length * INTRO_MS;
    t += Math.max(0, QUIZ.rounds.length - 1) * BREAK_MS;
    return t;
  }

  // ---- dom --------------------------------------------------------------
  var stage = document.getElementById('stage');
  var bgA = document.getElementById('bgA'), bgB = document.getElementById('bgB');
  var roundName = document.getElementById('roundName');
  var counter = document.getElementById('counter');
  var pfill = document.getElementById('pfill');
  var qtext = document.getElementById('qtext');
  var optsEl = document.getElementById('opts');
  var ringwrap = document.getElementById('ringwrap');
  var ringfg = document.getElementById('ringfg');
  var ringnum = document.getElementById('ringnum');
  var exband = document.getElementById('exband');
  var extext = document.getElementById('extext');
  var overlay = document.getElementById('overlay');
  var tapEl = document.getElementById('tap');

  var RING_LEN = 2 * Math.PI * 61;

  function fitStage() {
    var s = Math.min(window.innerWidth / 1080, window.innerHeight / 1920);
    stage.style.transform = 'translate(-50%,-50%) scale(' + s + ')';
  }
  window.addEventListener('resize', fitStage);
  fitStage();

  // ---- audio engine -----------------------------------------------------
  var loadedParts = {};
  var partLoading = {};
  var curAudio = null;
  var unlocked = false;

  function loadPart(p) {
    if (loadedParts[p]) return Promise.resolve();
    if (partLoading[p]) return partLoading[p];
    partLoading[p] = new Promise(function (res) {
      var s = document.createElement('script');
      s.src = 'audio-part-' + pad3(p) + '.js';
      s.async = true;
      s.onload = function () { loadedParts[p] = true; res(); };
      s.onerror = function () { loadedParts[p] = true; res(); }; // missing part -> silent fallback
      document.head.appendChild(s);
    });
    return partLoading[p];
  }

  function unlockAudio() {
    unlocked = true;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { var ac = new AC(); if (ac.resume) ac.resume(); }
    } catch (e) {}
  }

  function waitTap() {
    return new Promise(function (res) {
      tapEl.classList.remove('hide');
      document.getElementById('tapbtn').onclick = function () {
        tapEl.classList.add('hide');
        unlockAudio();
        res();
      };
    });
  }

  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, Math.max(0, ms / RATE)); });
  }

  function playClip(key, fallbackMs) {
    if (MUTE) return sleep(fallbackMs);
    var p = AIDX[key];
    if (p === undefined || p === null) return sleep(fallbackMs);

    return loadPart(p).then(function () {
      var parts = window.__AUDIO_PARTS || [];
      var uri = parts[p] && parts[p][key];
      if (!uri) return sleep(fallbackMs);
      return new Promise(function (res) {
        var el = new Audio(uri);
        el.preload = 'auto';
        el.volume = 1;
        if (RATE > 1 && el.playbackRate !== undefined) el.playbackRate = RATE;
        curAudio = el;
        var done = false;
        var finish = function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          el.onended = null;
          el.onerror = null;
          try { el.pause(); } catch (e) {}
          res();
        };
        var ms = (DUR[key] ? DUR[key] * 1000 : fallbackMs) + 1200;
        var timer = setTimeout(finish, ms / RATE);
        el.onended = finish;
        el.onerror = finish;
        var pr = el.play();
        if (pr && pr.catch) {
          pr.catch(function () {
            // autoplay blocked: ask for one tap, then retry this clip
            el.pause();
            waitTap().then(function () {
              el.play().catch(finish);
              el.onended = finish;
            });
          });
        }
        // prefetch the next part in the background
        if (AIDX[key] !== undefined) loadPart(p + 1);
      });
    });
  }

  // ---- background -------------------------------------------------------
  var bgCur = 0;
  function setRound(ri) {
    var src = 'bg/round' + (ri + 1) + '.jpg';
    var incoming = bgCur === 0 ? bgB : bgA;
    var outgoing = bgCur === 0 ? bgA : bgB;
    incoming.style.backgroundImage = 'url("' + src + '")';
    incoming.classList.remove('kb', 'kb2');
    void incoming.offsetWidth;
    incoming.classList.add('on', bgCur === 0 ? 'kb2' : 'kb');
    outgoing.classList.remove('on');
    bgCur = bgCur === 0 ? 1 : 0;
  }

  // ---- progress ---------------------------------------------------------
  function saveProgress(i) {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ i: i, t: Date.now() })); } catch (e) {}
  }
  function readProgress() {
    try {
      var v = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (v && typeof v.i === 'number' && v.i >= 0 && v.i < flat.length) return v.i;
    } catch (e) {}
    return 0;
  }
  function clearProgress() {
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
  }

  // ---- render -----------------------------------------------------------
  var LETTERS = ['A', 'B', 'C', 'D'];

  var lastRendered = -1;

  function renderQuestion(i) {
    var it = flat[i];
    lastRendered = i;
    var rd = QUIZ.rounds[it.r];

    roundName.textContent = rd.name;
    counter.textContent = (it.qi + 1) + ' / ' + rd.questions.length;
    pfill.style.width = (((i + 1) / flat.length) * 100).toFixed(2) + '%';

    qtext.textContent = it.q;
    qtext.style.fontSize = '';
    // shrink the question font until it fits its card (max 4 lines)
    var card = document.getElementById('qcard');
    var size = 56;
    qtext.style.fontSize = size + 'px';
    while (qtext.scrollHeight > card.clientHeight - 52 && size > 34) {
      size -= 2;
      qtext.style.fontSize = size + 'px';
    }

    optsEl.innerHTML = '';
    it.o.forEach(function (text, k) {
      var d = document.createElement('div');
      d.className = 'opt';
      d.setAttribute('data-k', String(k));
      d.innerHTML = '<span class="badge">' + LETTERS[k] + '</span>' +
                    '<span class="txt"></span>' +
                    '<span class="mark"></span>';
      d.querySelector('.txt').textContent = text;
      optsEl.appendChild(d);
      // shrink long option text so it stays on two lines max
      var txt = d.querySelector('.txt');
      var s = 38;
      txt.style.fontSize = s + 'px';
      while (txt.scrollWidth > txt.clientWidth + 2 && s > 26) {
        s -= 1;
        txt.style.fontSize = s + 'px';
      }
    });

    ringwrap.classList.remove('done', 'hot', 'gone');
    exband.classList.remove('on');
    extext.textContent = '';
    ringnum.textContent = Math.ceil(it.cd / 1000);
    ringfg.style.strokeDashoffset = '0';
  }

  function reveal(i) {
    var it = flat[i];
    Array.prototype.forEach.call(optsEl.children, function (el, k) {
      el.classList.add(k === it.a ? 'correct' : 'wrong');
      el.querySelector('.mark').textContent = k === it.a ? '✓' : '✗';
    });
    ringwrap.classList.add('done');
    if (SHOW_EX && it.ex) {
      ringwrap.classList.add('gone');
      extext.textContent = it.ex;
      exband.classList.add('on');
      var s = 33;
      extext.style.fontSize = s + 'px';
      while (exband.scrollHeight > 300 && s > 24) { s -= 1; extext.style.fontSize = s + 'px'; }
    }
  }

  // ---- countdown --------------------------------------------------------
  function countdown(ms) {
    return new Promise(function (res) {
      var total = ms / RATE;
      var start = performance.now();
      function frame(now) {
        var left = Math.max(0, total - (now - start));
        var frac = total > 0 ? left / total : 0;
        ringfg.style.strokeDashoffset = String(RING_LEN * (1 - frac));
        var secs = Math.ceil(left / 1000);
        if (ringnum.textContent !== String(secs)) ringnum.textContent = String(secs);
        ringwrap.classList.toggle('hot', secs <= 3);
        if (left <= 0) return res();
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
  }

  // ---- overlay cards ----------------------------------------------------
  function showOverlay(html, ms) {
    overlay.innerHTML = '<div class="inner">' + html + '</div>';
    stage.classList.add('veiled');
    overlay.classList.remove('hide');
    if (ms) return sleep(ms);
    return Promise.resolve();
  }
  function hideOverlay() { overlay.classList.add('hide'); stage.classList.remove('veiled'); }

  function showStart() {
    var rows = QUIZ.rounds.map(function (rd, i) {
      var num = rd.name.split('—')[0].replace('రౌండ్', '').trim();
      var topic = rd.name.indexOf('—') >= 0 ? rd.name.split('—')[1].trim() : rd.name;
      return '<div class="rrow"><div class="rn">' + num + '</div>' +
             '<div class="rt">' + topic + '</div>' +
             '<div class="rc">' + rd.questions.length + ' ప్రశ్నలు</div></div>';
    }).join('');
    var mins = Math.round(totalMs() / 60000);
    showOverlay(
      '<div class="start-kicker">మెగా క్విజ్</div>' +
      '<div class="start-title">6 రౌండ్లు • 258 ప్రశ్నలు</div>' +
      '<div class="start-sub">' + QUIZ.rounds.length + ' రౌండ్లు • సుమారు ' + mins + ' నిమిషాలు</div>' +
      '<div class="rlist">' + rows + '</div>' +
      '<button class="startbtn" id="startbtn">ప్రారంభించండి ▶</button>'
    );
    document.getElementById('startbtn').onclick = function () {
      unlockAudio();
      hideOverlay();
      play(0);
    };
  }

  function showIntro(ri, ms) {
    var rd = QUIZ.rounds[ri];
    var parts = rd.name.split('—');
    var num = (parts[0] || '').replace('రౌండ్', '').trim();
    var topic = parts.length > 1 ? parts.slice(1).join('—').trim() : rd.name;
    return showOverlay(
      '<div class="intro-num">రౌండ్ ' + num + '</div>' +
      '<div class="intro-title">' + topic + '</div>' +
      '<div class="intro-line"></div>' +
      '<div class="intro-count">' + rd.questions.length + ' ప్రశ్నలు</div>',
      ms
    );
  }

  function showBreak(ri, ms) {
    var parts = QUIZ.rounds[ri].name.split('—');
    var num = (parts[0] || '').replace('రౌండ్', '').trim();
    return showOverlay(
      '<div class="brk-top">రౌండ్ ' + num + ' ముగిసింది!</div>' +
      '<div class="brk-line"></div>' +
      '<div class="brk-txt">మీ స్కోరు <b>కామెంట్ లో</b> రాయండి.<br>తర్వాతి రౌండ్ కోసం <b>వైట్</b> చేయండి.</div>' +
      '<div class="brk-sub">సబ్స్క్రైబ్ చేయండి - షేర్ చేయండి</div>',
      ms
    );
  }

  function showEnd() {
    showOverlay(
      '<div class="end-title">క్విజ్ పూర్తయింది!</div>' +
      '<div class="end-sub">మీ స్కోరు కామెంట్ లో రాయండి.<br>సబ్స్క్రైబ్ చేయండి - షేర్ చేయండి</div>'
    );
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
  }

  // ---- flow -------------------------------------------------------------
  var running = false;
  var runToken = 0;

  async function play(from) {
    var token = ++runToken;
    running = true;
    var i = from;

    while (i < flat.length && token === runToken) {
      var it = flat[i];
      if (it.qi === 0) {
        setRound(it.r);
        await showIntro(it.r, INTRO_MS);
        if (token !== runToken) return;
        hideOverlay();
      }
      await sleep(120);
      if (token !== runToken) return;

      renderQuestion(i);
      saveProgress(i);
      await sleep(LEAD);
      if (token !== runToken) return;

      await playClip(it.qk, it.qd);
      if (token !== runToken) return;

      await countdown(it.cd);
      if (token !== runToken) return;

      reveal(i);
      await sleep(REVEAL_HOLD);
      if (token !== runToken) return;

      await playClip(it.ak, it.ad);
      if (token !== runToken) return;

      await sleep(BEAT);
      if (token !== runToken) return;

      var lastOfRound = it.qi === QUIZ.rounds[it.r].questions.length - 1;
      if (lastOfRound && it.r < QUIZ.rounds.length - 1) {
        await showBreak(it.r, BREAK_MS);
        if (token !== runToken) return;
        hideOverlay();
      }
      i++;
    }

    if (token === runToken) { running = false; showEnd(); }
  }

  function stop() { runToken++; running = false; }

  // ---- boot -------------------------------------------------------------
  function boot() {
    if (FRESH) clearProgress();
    var saved = readProgress();

    if (AUTO || saved > 0) {
      var startAt = saved;
      var go = function () {
        if (startAt > 0) {
          showOverlay('<div class="intro-num">కొనసాగుతోంది…</div>' +
                      '<div class="intro-count">ప్రశ్న ' + (startAt + 1) + '</div>', 1400)
            .then(function () { hideOverlay(); play(startAt); });
        } else {
          hideOverlay();
          play(0);
        }
      };
      if (AUTO && !(navigator.userActivation && navigator.userActivation.hasBeenActive)) {
        // may need one tap for sound; start anyway and let play() ask if blocked
        go();
      } else {
        go();
      }
    } else {
      showStart();
    }
  }

  // ---- debug / test hooks ----------------------------------------------
  window.__quiz = {
    totalMs: totalMs,
    totalText: function () {
      var t = Math.round(totalMs() / 1000);
      return Math.floor(t / 3600) + 'h ' + Math.floor((t % 3600) / 60) + 'm ' + (t % 60) + 's';
    },
    state: function () {
      return { rounds: QUIZ.rounds.length, questions: flat.length, rate: RATE, auto: AUTO, fresh: FRESH };
    },
    start: function () { hideOverlay(); unlockAudio(); play(0); },
    jump: function (i) { stop(); hideOverlay(); play(i); },
    revealNow: function (i) { reveal(i); },
    breakCard: function (r) { stop(); showBreak(r, 0); },
    introCard: function (r) { stop(); hideOverlay(); setRound(r); showIntro(r, 0); },
    pose: function (i, doReveal) { stop(); hideOverlay(); setRound(flat[i].r); renderQuestion(i); if (doReveal) reveal(i); },
    currentIndex: function () { return lastRendered; },
    startScreen: function () { stop(); showStart(); },
    endCard: function () { stop(); showEnd(); },
    save: function (i) { saveProgress(i); },
    exRect: function () {
      var r = exband.getBoundingClientRect(), st = stage.getBoundingClientRect(), k = st.width / 1080;
      return { on: exband.classList.contains('on'), top: Math.round((r.top - st.top) / k), bottom: Math.round((r.bottom - st.top) / k) };
    },
    bottomClear: function () {
      var r = optsEl.getBoundingClientRect();
      var s = stage.getBoundingClientRect();
      var scale = s.width / 1080;
      return Math.round((s.bottom - r.bottom) / scale);
    }
  };

  boot();
})();
