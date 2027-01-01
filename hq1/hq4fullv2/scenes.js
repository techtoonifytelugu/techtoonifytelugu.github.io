/* trending scene stills: four graded photographs, one palette each, cycling across the run */
window.SCENES = ["../bgs/bg1.jpg","../bgs/bg2.jpg","../bgs/bg3.jpg","../bgs/bg4.jpg","../bgs/bg5.jpg"];
window.sceneUrl = function (i) { return window.SCENES[i] || null; };
window.wantScene = function (i, cb) { cb(window.sceneUrl(i)); };
window.prefetchScene = function (i) {
  var n = (i + 1) % window.SCENES.length, im = new Image(); im.src = window.SCENES[n];
};
window.prefetchScene(0);
