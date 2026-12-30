/* trending scene stills: four graded photographs, one palette each, cycling across the run */
window.SCENES = [
"../tq11/bgs/photo1.jpg","../tq11/bgs/photo2.jpg","../tq11/bgs/photo3.jpg","../tq11/bgs/photo4.jpg"
];
window.sceneUrl = function (i) { return window.SCENES[i] || null; };
window.wantScene = function (i, cb) { cb(window.sceneUrl(i)); };
window.prefetchScene = function (i) {
  var n = (i + 1) % window.SCENES.length, im = new Image(); im.src = window.SCENES[n];
};
window.prefetchScene(0);
