/* ===== band scoreboard =====
   Two readouts sit just above the games band, one at each side:

   right (#bandtally) - how many correct answers have landed on each letter. The page answers
   every question itself, so the only thing it can honestly count is where the correct option
   sits; viewers guess along and watch the A/B/C/D pattern.

   left (#bandhud) - three live counters: time on air, pace (seconds per question) and how many
   questions are still to come. All three are measured from the run itself (clock since the run
   started, divided by the questions already answered), never invented, and the clock ticks every
   second so the strip is visibly alive.

   The tally is derived, not accumulated: it is recomputed from the bank for every question the
   run has already reached, plus the one on screen once its reveal is up. That makes it survive a
   reload (it always agrees with the 1 / N counter, which resumes from the saved position) and it
   cannot miss a question on a fast stretch, because it is recomputed on every DOM change rather
   than sampled on a timer. */
(function () {
  var wrap, box, vals, items;
  var hud, hudVals = {}, hudOn = false;
  var lastPaint = '';
  var TKEY = null, t0 = 0, initDone = false;

  var COLS = ['#ffb347', '#9be15d', '#ffe066', '#ff7a59'];
  var LET = ['A', 'B', 'C', 'D'];

  function bankId() {
    return (window.BANK && window.BANK.id) || 'bank';
  }

  function build() {
    /* the tally sits just above the band, not on top of the game: the band belongs to the
       animation, and at phone size the pills covered a fifth of it */
    wrap = document.getElementById('frame') || document.getElementById('agwrap');
    if (!wrap || document.getElementById('bandtally')) return !!wrap;
    var st = document.createElement('style');
    st.textContent =
      '#bandtally{position:absolute;bottom:18.6%;right:4.6%;z-index:6;display:flex;gap:.55cqw;pointer-events:none}' +
      '#bandtally span{display:inline-flex;align-items:baseline;gap:.4cqw;padding:.3cqh 1.1cqw;border-radius:999px;' +
      'background:rgba(6,10,20,.66);border:.2cqw solid rgba(255,209,102,.42);' +
      'font:800 1.5cqh/1 "Noto Sans Telugu",system-ui,sans-serif;font-variant-numeric:tabular-nums;' +
      'box-shadow:0 .3cqh .8cqh rgba(0,0,0,.45)}' +
      '#bandtally i{font-style:normal;font-size:1.5cqh;line-height:1}' +
      '#bandtally b{color:#fff;font-size:1.55cqh}' +
      '#bandhud{position:absolute;bottom:18.6%;left:4.6%;z-index:6;display:none;gap:.55cqw;pointer-events:none}' +
      '#bandhud.on{display:flex}' +
      '#bandhud span{display:inline-flex;align-items:baseline;gap:.45cqw;padding:.3cqh 1.1cqw;border-radius:999px;' +
      'background:rgba(6,10,20,.66);border:.2cqw solid rgba(120,220,255,.40);' +
      'font:800 1.35cqh/1 "Noto Sans Telugu",system-ui,sans-serif;font-variant-numeric:tabular-nums;' +
      'box-shadow:0 .3cqh .8cqh rgba(0,0,0,.45)}' +
      '#bandhud i{font-style:normal;font-size:1.15cqh;line-height:1;color:#8fe3ff;opacity:.95}' +
      '#bandhud b{color:#fff;font-size:1.45cqh}';
    document.head.appendChild(st);

    box = document.createElement('div');
    box.id = 'bandtally';
    vals = [];
    for (var i = 0; i < 4; i++) {
      var s = document.createElement('span');
      var l = document.createElement('i'); l.textContent = LET[i]; l.style.color = COLS[i];
      var b = document.createElement('b'); b.textContent = '0';
      s.appendChild(l); s.appendChild(b); box.appendChild(s);
      vals.push(b);
    }
    wrap.appendChild(box);

    /* the left-hand scoreboard: time on air / pace / questions left */
    hud = document.createElement('div');
    hud.id = 'bandhud';
    [['సమయం', 'hudTime', '0:00'], ['వేగం', 'hudPace', '-'], ['మిగిలినవి', 'hudLeft', '-']].forEach(function (c) {
      var sp = document.createElement('span');
      var lab = document.createElement('i'); lab.textContent = c[0];
      var v = document.createElement('b'); v.textContent = c[2];
      sp.appendChild(lab); sp.appendChild(v); hud.appendChild(sp);
      hudVals[c[1]] = v;
    });
    wrap.appendChild(hud);
    return true;
  }

  function bank() {
    if (!items) items = (window.BANK && window.BANK.items) || null;
    return items;
  }

  /* how many correct answers so far: every question before the current one, plus the
     current one once its correct option is marked */
  function counts(n) {
    var it = bank();
    var t = [0, 0, 0, 0];
    if (!it) return t;
    var upTo = n - 1;                                  /* questions before this one */
    if (document.querySelector('#opts li.correct')) upTo = n;   /* include this one */
    if (upTo > it.length) upTo = it.length;
    for (var i = 0; i < upTo; i++) {
      var a = it[i] && it[i].a;
      if (typeof a === 'number' && a >= 0 && a < 4) t[a]++;
    }
    return t;
  }

  function progNum() {
    var prog = document.getElementById('prog');
    if (!prog) return 0;
    var m = /(\d+)\s*\/\s*(\d+)/.exec(prog.textContent || '');
    return m ? parseInt(m[1], 10) || 0 : 0;
  }

  function paint() {
    if (!vals) return;
    var n = progNum();
    if (!n) return;
    var t = counts(n);
    var key = t.join(',');
    if (key !== lastPaint) {
      lastPaint = key;
      for (var i = 0; i < 4; i++) vals[i].textContent = String(t[i]);
    }
    paintHud(n);
  }

  /* ---- time on air / pace / questions left ---- */
  function fmt(sec) {
    sec = Math.max(0, Math.round(sec));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    function p(x) { return (x < 10 ? '0' : '') + x; }
    return h ? h + ':' + p(m) + ':' + p(s) : m + ':' + p(s);
  }

  function running(n) {
    var start = document.getElementById('start');
    if (start && start.className.indexOf('gone') < 0 && !start.style.display) return false;
    return n >= 1;
  }

  /* a textContent write inside the observed subtree fires the observer again; writing only
     when the value really changed keeps the loop closed */
  function set(node, txt) {
    if (node && node.textContent !== txt) node.textContent = txt;
  }

  function paintHud(n) {
    if (!hud) return;
    var it = bank() || [];
    if (!running(n)) {
      /* before the run starts the counters would be three honest zeros, which reads as broken:
         keep the scoreboard hidden until there is something real to show */
      hud.classList.remove('on');
      hudOn = false;
      return;
    }
    if (!hudOn) { hud.classList.add('on'); hudOn = true; }
    if (!TKEY) TKEY = 'hud:' + bankId() + ':t0';
    if (!t0 && !initDone) {
      initDone = true;
      var stored = 0;
      try { stored = parseInt(localStorage.getItem(TKEY) || '0', 10) || 0; } catch (e) { stored = 0; }
      var age = stored ? (Date.now() - stored) : 0;
      /* a fresh run (item 1, or a stored clock that is stale) starts the clock now; a reload
         in the middle of a run keeps the clock the run already had */
      if (n <= 1 || !stored || age < 0 || age > 12 * 3600 * 1000) {
        t0 = Date.now();
        try { localStorage.setItem(TKEY, String(t0)); } catch (e) {}
      } else { t0 = stored; }
    }
    var el = (Date.now() - t0) / 1000;
    var done = n - 1;
    set(hudVals.hudTime, fmt(el));
    set(hudVals.hudPace, done >= 1 ? Math.round(el / done) + 'సె' : '-');
    set(hudVals.hudLeft, String(Math.max(0, it.length - n)));
  }

  function boot() {
    if (!document.getElementById('bandtally')) build();
    paint();
    /* every reveal, every question change, every resume: recompute from the DOM */
    try {
      var mo = new MutationObserver(function () { paint(); });
      var opts = document.getElementById('opts');
      var prog = document.getElementById('prog');
      if (opts) mo.observe(opts, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true, characterData: true });
      if (prog) mo.observe(prog, { subtree: true, childList: true, characterData: true });
      /* deliberately NOT the whole #frame: the readouts write into it, and observing the
         subtree they write to made every paint schedule another paint (page lock-up) */
    } catch (e) {}
    /* safety net only: the observer above does the real work */
    setInterval(paint, 1500);
    /* the clock has to tick even when nothing else on the page changes */
    setInterval(function () { var n = progNum(); if (n) paintHud(n); }, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 60); });
  else setTimeout(boot, 60);
})();
