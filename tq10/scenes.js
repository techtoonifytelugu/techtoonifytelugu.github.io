/* film4h scene stills: 320 images, 16 per part, loaded on demand so the title
   screen and question 1 never wait for the whole set. A missing or slow part
   leaves the previous scene on screen instead of a blank box. */
window.SCENES = new Array(320);
(function () {
  var PER = 16, TOTAL = 320, PARTS = Math.ceil(TOTAL / PER);
  var loading = {};
  function partFile(n) { return "../film4h/scenes-part-" + ("00" + n).slice(-3) + ".js?v=5"; }
  window.loadScenePart = function (n) {
    if (!(n >= 1 && n <= PARTS)) return Promise.resolve(false);
    var f = partFile(n);
    if (!loading[f]) {
      loading[f] = new Promise(function (res) {
        var sc = document.createElement("script");
        sc.src = f;
        sc.async = true;
        sc.onload = function () { res(true); };
        sc.onerror = function () { loading[f] = null; res(false); };
        document.head.appendChild(sc);
      });
    }
    return loading[f] || Promise.resolve(false);
  };
  window.sceneUrl = function (i) {
    var u = window.SCENES[i];
    return (typeof u === "string" && u.indexOf("data:") === 0) ? u : null;
  };
  window.wantScene = function (i, cb) {
    var u = window.sceneUrl(i);
    if (u) { cb(u); return; }
    window.loadScenePart(Math.floor(i / PER) + 1).then(function () { cb(window.sceneUrl(i)); });
  };
  window.prefetchScene = function (i) {
    var n = Math.floor(i / PER) + 1;
    window.loadScenePart(n);
    window.loadScenePart(n + 1);
  };
  /* the part holding question 1's scene starts loading with the page */
  window.loadScenePart(1);
})();
