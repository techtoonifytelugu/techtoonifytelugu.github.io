/* ===== band counters: score, streak, trophies =====
   The page answers every question itself, so these are counted from what it knows:
   score    - questions revealed so far in this run
   streak   - consecutive reveals whose correct answer was the same letter as the one before
   trophies - the best streak so far in this run (the record it is chasing)
   They reset when a run starts again (counter goes back to 1 / N). */
(function () {
  var wrap, box, els;
  var seen = {}, lastN = 0, score = 0, streak = 0, best = 0, prevLetter = null;

  function build() {
    wrap = document.getElementById('agwrap');
    if (!wrap || document.getElementById('bandscore')) return !!wrap;
    var st = document.createElement('style');
    st.textContent =
      '#bandscore{position:absolute;top:4%;right:1.2%;z-index:4;display:flex;gap:.9cqw;pointer-events:none}' +
      '#bandscore span{display:inline-flex;align-items:center;gap:.5cqw;padding:.35cqh 1.5cqw;border-radius:999px;' +
      'background:rgba(6,10,20,.62);border:.22cqw solid rgba(255,209,102,.42);color:#fff;' +
      'font:800 1.55cqh/1 "Noto Sans Telugu",system-ui,sans-serif;font-variant-numeric:tabular-nums;' +
      'box-shadow:0 .3cqh .8cqh rgba(0,0,0,.45)}' +
      '#bandscore b{color:#ffd166;font-size:1.7cqh}' +
      '#bandscore i{font-style:normal;font-size:1.5cqh;line-height:1}';
    document.head.appendChild(st);
    box = document.createElement('div');
    box.id = 'bandscore';
    ['\u2705', '\uD83D\uDD25', '\uD83C\uDFC6'].forEach(function (ic) {
      var s = document.createElement('span');
      var i = document.createElement('i'); i.textContent = ic;
      var b = document.createElement('b'); b.textContent = '0';
      s.appendChild(i); s.appendChild(b); box.appendChild(s);
    });
    wrap.appendChild(box);
    els = box.querySelectorAll('b');
    return true;
  }

  function bankLetter(n) {
    var it = window.BANK && window.BANK.items && window.BANK.items[n - 1];
    if (!it) return null;
    return { a: it.a, d: it.d };
  }

  function paint() {
    if (!els) return;
    els[0].textContent = String(score);
    els[1].textContent = String(streak);
    els[2].textContent = String(best);
  }

  function reset() {
    seen = {}; score = 0; streak = 0; best = 0; prevLetter = null; paint();
  }

  function tick() {
    if (!wrap || !document.getElementById('bandscore')) build();
    var prog = document.getElementById('prog');
    if (!prog || !els) return;
    var m = /(\d+)\s*\/\s*(\d+)/.exec(prog.textContent || '');
    if (!m) return;
    var n = parseInt(m[1], 10);
    if (!n) return;
    if (n < lastN) reset();
    lastN = n;
    /* a reveal is on screen when one option carries the correct mark */
    if (!document.querySelector('#opts li.correct')) return;
    if (seen[n]) return;
    var it = bankLetter(n);
    if (!it) return;
    seen[n] = 1;
    score++;
    if (prevLetter !== null && it.a === prevLetter) streak++; else streak = 1;
    prevLetter = it.a;
    if (streak > best) best = streak;
    paint();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(build, 60); });
  else setTimeout(build, 60);
  setInterval(tick, 400);
})();
