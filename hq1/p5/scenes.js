/* trending scene stills: graded photographs, one palette each, cycling across the run */
window.SCENES = ["../bgs/bg1.jpg","../bgs/bg2.jpg","../bgs/bg3.jpg","../bgs/bg4.jpg","../bgs/bg5.jpg","../bgs/bg6.jpg","../bgs/bg7.jpg","../bgs/bg8.jpg","../bgs/bg9.jpg","../bgs/bg10.jpg"];
/* the stage takes its photo list from BANK.bgs; point it at the real files */
try { if (window.BANK) window.BANK.bgs = window.SCENES.slice(); } catch (e) {}
window.sceneUrl = function (i) { return window.SCENES[i] || null; };
window.wantScene = function (i, cb) { cb(window.sceneUrl(i)); };
window.prefetchScene = function (i) {
 var n = (i + 1) % window.SCENES.length, im = new Image(); im.src = window.SCENES[n];
};
window.prefetchScene(0);
