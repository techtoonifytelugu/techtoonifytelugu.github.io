/* lq2 background.
   Plain URL: the verified photo background (engine's own per-item swap).
   ?bg=rot:  rotating cinematic scene set - random photo every 5-10 s, 1 s crossfade,
             slow zoom/parallax, graded. Layers sit at z-index 0 inside #wrap and the
             grade is an in-flow sibling, so nothing can ever paint above the quiz UI.
   ?bg=classic: same as the plain URL. */
(function(){
  var qs=new URLSearchParams(location.search);
  var mode=(qs.get('bg')||'').toLowerCase();
  if(mode!=='rot') return;

  function boot(){
    var wrap=document.getElementById('wrap'); if(!wrap) return;
    var st=document.createElement('style');
    st.textContent=[
      '#photoA,#photoB{opacity:0 !important}',
      '.rotlayer{position:absolute;inset:0;background-size:cover;background-position:center;z-index:0;opacity:0;transition:opacity 1s ease;will-change:opacity,transform}',
      '.rotlayer.on{opacity:1}',
      '#rotGrade{position:absolute;inset:0;z-index:0;pointer-events:none;background:'+
        'radial-gradient(115% 85% at 50% 42%, rgba(0,0,0,0) 38%, rgba(2,8,16,.62) 100%),'+
        'linear-gradient(180deg, rgba(3,10,18,.62) 0%, rgba(3,10,18,.10) 30%, rgba(0,0,0,0) 52%, rgba(2,7,13,.55) 74%, rgba(1,4,9,.86) 100%),'+
        'radial-gradient(80% 55% at 12% 88%, rgba(0,120,160,.20), rgba(0,0,0,0) 70%),'+
        'radial-gradient(70% 50% at 88% 12%, rgba(255,168,92,.16), rgba(0,0,0,0) 72%)}',
      '@keyframes rotzoomA{from{transform:scale(1.03) translate3d(0,0,0)}to{transform:scale(1.16) translate3d(-1.6%,-1.2%,0)}}',
      '@keyframes rotzoomB{from{transform:scale(1.14) translate3d(1.4%,1%,0)}to{transform:scale(1.02) translate3d(0,0,0)}}',
      '@keyframes rotzoomC{from{transform:scale(1.05) translate3d(-1%,1.4%,0)}to{transform:scale(1.18) translate3d(1%,-1%,0)}}'
    ].join('\n');
    document.head.appendChild(st);

    var A=document.createElement('div'),B=document.createElement('div'),G=document.createElement('div');
    A.className='rotlayer on'; B.className='rotlayer'; G.id='rotGrade';
    var anchor=document.getElementById('photoB');
    if(anchor&&anchor.parentNode===wrap){
      wrap.insertBefore(A,anchor.nextSibling);
      wrap.insertBefore(B,A.nextSibling);
      wrap.insertBefore(G,B.nextSibling);
    } else { wrap.appendChild(A); wrap.appendChild(B); wrap.appendChild(G); }

    var photos=(window.DATA&&DATA.bgs&&DATA.bgs.length)?DATA.bgs.slice()
      :['photo-gandikota.jpg','photo-araku.jpg','photo-araku-hills.jpg'];
    var GRADES=[
      'contrast(1.16) saturate(1.20) brightness(.90) hue-rotate(-6deg)',
      'contrast(1.22) saturate(.95) brightness(.84) hue-rotate(9deg) sepia(.07)',
      'contrast(1.12) saturate(1.02) brightness(.78) hue-rotate(-14deg)',
      'contrast(1.18) saturate(1.10) brightness(.93) sepia(.12)'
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
    show(pick()); tick();
    window.__rotPhotos=photos.length;
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();
