/* ===== band tally: how many correct answers have landed on each letter =====
   The page answers every question itself, so the only thing it can honestly count is
   where the correct option sits. Viewers guess along and watch the A/B/C/D pattern.

   The tally is derived, not accumulated: it is recomputed from the bank for every
   question the run has already reached, plus the one on screen once its reveal is up.
   That makes it survive a reload (it always agrees with the 1 / N counter, which
   resumes from the saved position) and it cannot miss a question on a fast stretch,
   because it is recomputed on every DOM change rather than sampled on a timer. */
(function () {
  var wrap, box, vals, items;
  var lastPaint = '';

  var COLS = ['#ffb347', '#9be15d', '#ffe066', '#ff7a59'];
  var LET = ['A', 'B', 'C', 'D'];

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
      '#bandtally b{color:#fff;font-size:1.55cqh}';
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

  function paint() {
    if (!vals) return;
    var prog = document.getElementById('prog');
    if (!prog) return;
    var m = /(\d+)\s*\/\s*(\d+)/.exec(prog.textContent || '');
    if (!m) return;
    var n = parseInt(m[1], 10);
    if (!n) return;
    var t = counts(n);
    var key = t.join(',');
    if (key === lastPaint) return;
    lastPaint = key;
    for (var i = 0; i < 4; i++) vals[i].textContent = String(t[i]);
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
      mo.observe(document.getElementById('frame') || document.body, { subtree: true, childList: true, characterData: true });
    } catch (e) {}
    /* safety net only: the observer above does the real work */
    setInterval(paint, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 60); });
  else setTimeout(boot, 60);
})();
