/* trending scene stills: 14 new cinematic sunset/moonrise backgrounds, all local, no reuse from earlier lives */
window.SCENES = [
"bgs/tq01.jpg","bgs/tq02.jpg","bgs/tq03.jpg","bgs/tq04.jpg","bgs/tq05.jpg","bgs/tq06.jpg","bgs/tq07.jpg","bgs/tq08.jpg","bgs/tq09.jpg","bgs/tq10.jpg","bgs/tq11.jpg","bgs/tq12.jpg","bgs/tq13.jpg","bgs/tq14.jpg"
];
window.sceneUrl = function (i) { return window.SCENES[i] || null; };
window.wantScene = function (i, cb) { cb(window.sceneUrl(i)); };
window.prefetchScene = function (i) {
  var n = (i + 1) % window.SCENES.length, im = new Image(); im.src = window.SCENES[n];
};
window.prefetchScene(0);
