/* lq2 background.
   Plain URL: the verified photo background (engine's own per-item swap).
   ?bg=rot:  rotating cinematic scene set - random photo every 5-10 s, 1 s crossfade,
             slow zoom/parallax, graded. Layers sit at z-index 0 inside #wrap and the
             grade is an in-flow sibling, so nothing can ever paint above the quiz UI.
   ?bg=classic: same as the plain URL. */
(function(){
  var qs=new URLSearchParams(location.search);
  var mode=(qs.get('bg')||'').toLowerCase();
  /* rotation is the default look; ?bg=classic keeps the old single-photo background */
  if(mode==='classic'||mode==='off'||mode==='0') return;

  function boot(){
    var wrap=document.getElementById('wrap'); if(!wrap) return;
    var st=document.createElement('style');
    st.textContent=[
      '#photoA,#photoB{opacity:0 !important}',
      '.rotlayer{position:absolute;inset:0;background-size:cover;background-position:center;z-index:0;opacity:0;transition:opacity 1s ease;will-change:opacity,transform;filter:saturate(1.34) contrast(1.22) brightness(1.04)}',
      '.rotlayer.on{opacity:1}',
      '#rotGlow{position:absolute;inset:0;z-index:0;pointer-events:none;mix-blend-mode:screen;opacity:.55;background:radial-gradient(62% 42% at 62% 22%, rgba(255,214,150,.50), rgba(0,0,0,0) 72%),radial-gradient(48% 32% at 20% 60%, rgba(120,205,255,.26), rgba(0,0,0,0) 76%)}',
      '#rotGrade{position:absolute;inset:0;z-index:0;pointer-events:none;background:'+
        'radial-gradient(118% 88% at 50% 42%, rgba(0,0,0,0) 34%, rgba(2,10,20,.58) 100%),'+
        'linear-gradient(180deg, rgba(4,12,22,.58) 0%, rgba(4,12,22,.06) 28%, rgba(0,0,0,0) 50%, rgba(2,8,14,.50) 72%, rgba(1,4,9,.84) 100%),'+
        'radial-gradient(88% 62% at 6% 92%, rgba(0,150,200,.34), rgba(0,0,0,0) 70%),'+
        'radial-gradient(78% 56% at 94% 6%, rgba(255,158,74,.30), rgba(0,0,0,0) 72%)}',
      '@keyframes rotzoomA{from{transform:scale(1.03) translate3d(0,0,0)}to{transform:scale(1.16) translate3d(-1.6%,-1.2%,0)}}',
      '@keyframes rotzoomB{from{transform:scale(1.14) translate3d(1.4%,1%,0)}to{transform:scale(1.02) translate3d(0,0,0)}}',
      '@keyframes rotzoomC{from{transform:scale(1.05) translate3d(-1%,1.4%,0)}to{transform:scale(1.18) translate3d(1%,-1%,0)}}'
    ].join('\n');
    document.head.appendChild(st);

    var A=document.createElement('div'),B=document.createElement('div'),G=document.createElement('div'),H=document.createElement('div');
    A.className='rotlayer on'; B.className='rotlayer'; G.id='rotGrade'; H.id='rotGlow';
    var anchor=document.getElementById('photoB');
    if(anchor&&anchor.parentNode===wrap){
      wrap.insertBefore(A,anchor.nextSibling);
      wrap.insertBefore(B,A.nextSibling);
      wrap.insertBefore(H,B.nextSibling);
      wrap.insertBefore(G,H.nextSibling);
    } else { wrap.appendChild(A); wrap.appendChild(B); wrap.appendChild(H); wrap.appendChild(G); }

    /* the rotation set is the numbered jpgs in this folder: 01.jpg, 02.jpg, ...
       Drop a new numbered file in and it is picked up on the next load, no code change.
       The bottom watermark strip is already cropped off every file. */
    var photos=[],probe=1,MAXBG=40,pending=MAXBG;
    function done(){ if(pending>0) return; if(!photos.length){ photos=(window.DATA&&DATA.bgs)?DATA.bgs.slice():['photo-gandikota.jpg']; }
      photos.sort(); show(pick()); tick(); window.__rotPhotos=photos.length; }
    for(;probe<=MAXBG;probe++){
      (function(n){
        var im=new Image(),url=(n<10?'0':'')+n+'.jpg';
        im.onload=function(){ if(im.naturalWidth>0){ photos.push(url); } pending--; done(); };
        im.onerror=function(){ pending--; done(); };
        im.src=url;
      })(probe);
    }
    /* rich cinematic grade: more colour and contrast, teal shadows, warm highlights.
       Tune the whole set from these numbers. */
    var GRADES=[
      'contrast(1.30) saturate(1.42) brightness(1.04)',
      'contrast(1.34) saturate(1.34) brightness(1.02) hue-rotate(4deg)',
      'contrast(1.26) saturate(1.50) brightness(1.06) hue-rotate(-5deg)',
      'contrast(1.32) saturate(1.38) brightness(1.03) sepia(.08)'
    ];
    var ZOOMS=['rotzoomA 22s ease-in-out infinite alternate',
               'rotzoomB 26s ease-in-out infinite alternate',
               'rotzoomC 19s ease-in-out infinite alternate'];
    var cur=-1,gi=0,zi=0,on=A,off=B;
    function pick(){ if(photos.length<2) return 0; var n; do{ n=Math.floor(Math.random()*photos.length); }while(n===cur); return n; }
    function show(i){
      var layer=off,other=on;
      layer.style.backgroundImage='url("'+photos[i]+'")';
      layer.style.filter=GRADES[gi%GRADES.length]; gi++;
      layer.style.animation=ZOOMS[zi%ZOOMS.length]; zi++;
      layer.classList.add('on'); other.classList.remove('on');
      on=layer; off=other; cur=i;
    }
    function tick(){ var d=5000+Math.floor(Math.random()*5001); setTimeout(function(){ show(pick()); tick(); },d); }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();
