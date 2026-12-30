/* ===== band tally: how many correct answers have landed on each letter =====
   The page answers every question itself, so the only thing it can honestly count is
   where the correct option sits. Viewers guess along and watch the A/B/C/D pattern.
   The tally resets when a run starts again (counter goes back to 1 / N). */
(function () {
  var wrap, box, vals;
  var seen = {}, lastN = 0, tally = [0, 0, 0, 0];
  var COLS = ['#ffb347', '#9be15d', '#ffe066', '#ff7a59'];
  var LET = ['A', 'B', 'C', 'D'];

  function build() {
    wrap = document.getElementById('agwrap');
    if (!wrap || document.getElementById('bandtally')) return !!wrap;
    var st = document.createElement('style');
    st.textContent =
      '#bandtally{position:absolute;top:4%;right:1.2%;z-index:4;display:flex;gap:.55cqw;pointer-events:none}' +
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

  function paint() {
    if (!vals) return;
    for (var i = 0; i < 4; i++) vals[i].textContent = String(tally[i]);
  }

  function reset() { seen = {}; tally = [0, 0, 0, 0]; paint(); }

  function tick() {
    if (!document.getElementById('bandtally')) build();
    var prog = document.getElementById('prog');
    if (!prog || !vals) return;
    var m = /(\d+)\s*\/\s*(\d+)/.exec(prog.textContent || '');
    if (!m) return;
    var n = parseInt(m[1], 10);
    if (!n) return;
    if (n < lastN) reset();
    lastN = n;
    if (!document.querySelector('#opts li.correct')) return;
    if (seen[n]) return;
    var it = window.BANK && window.BANK.items && window.BANK.items[n - 1];
    if (!it || typeof it.a !== 'number') return;
    seen[n] = 1;
    tally[it.a]++;
    paint();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(build, 60); });
  else setTimeout(build, 60);
  setInterval(tick, 400);
})();
