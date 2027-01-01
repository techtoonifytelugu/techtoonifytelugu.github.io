/* trending scene stills: four graded photographs, one palette each, cycling across the run */
window.SCENES = ["../bgs/photo1.jpg","../bgs/photo2.jpg","../bgs/photo3.jpg","../bgs/photo4.jpg","../bgs/photo5.jpg","../bgs/photo6.jpg","../bgs/photo7.jpg","../bgs/photo8.jpg","../bgs/photo9.jpg","../bgs/photo10.jpg","../bgs/photo11.jpg","../bgs/photo12.jpg"];
window.sceneUrl = function (i) { return window.SCENES[i] || null; };
window.wantScene = function (i, cb) { cb(window.sceneUrl(i)); };
window.prefetchScene = function (i) {
  var n = (i + 1) % window.SCENES.length, im = new Image(); im.src = window.SCENES[n];
};
window.prefetchScene(0);
