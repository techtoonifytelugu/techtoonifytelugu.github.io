// Self-running programme engine (glow, v5 skip rules). DATA = {items:[...]}; audio durations in DUR (seconds).
(function(){
const $=s=>document.querySelector(s);
const stage=$('#stage');
let ac=null;
function actx(){ if(!ac) ac=new (window.AudioContext||window.webkitAudioContext)(); return ac;}
function beep(f,d,v){try{const a=actx(),o=a.createOscillator(),g=a.createGain();o.frequency.value=f;o.type='sine';g.gain.value=v||0.15;o.connect(g);g.connect(a.destination);o.start();g.gain.exponentialRampToValueAtTime(0.0001,a.currentTime+d);o.stop(a.currentTime+d);}catch(e){}}
function tick(){beep(1000,0.05,0.06);setTimeout(()=>beep(760,0.05,0.045),160);}
function hb(){ try{ window.__hb=Date.now(); }catch(_){} }
/* stall guard: heartbeat is stamped by every tick of real work. Nothing in normal
   playback is silent for 90 s. Reload at most twice in ten minutes, then stop. */
let guardId=null;
function startGuard(){
  if(guardId!==null) return;
  try{ window.__hb=Date.now(); }catch(_){}
  guardId=setInterval(function(){
    try{
      if(!window.__started) return;
      if(Date.now()-window.__hb < 90000) return;
      var now=Date.now(), arr=[];
      try{ arr=JSON.parse(localStorage.getItem('tbgReloads')||'[]'); }catch(_){ arr=[]; }
      arr=arr.filter(function(t){ return now-t < 600000; });
      if(arr.length>=2){ return; }
      arr.push(now);
      try{ localStorage.setItem('tbgReloads',JSON.stringify(arr)); }catch(_){}
      location.reload();
    }catch(_){}
  },5000);
}
let cur=null,paused=false,idx=0,running=false,gen=0;
window.DZMS=7000;
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
async function wait(ms,g){ // pausable wait, deadline-based: counts real elapsed time, so a busy renderer cannot stretch it
  let left=ms; while(left>0){ hb(); if(g!==gen) throw 'x'; if(paused){await sleep(100);continue;} const s=Math.min(100,left); const d0=(window.performance&&performance.now)?performance.now():Date.now(); await sleep(s); left-=((window.performance&&performance.now)?performance.now():Date.now())-d0;}
}
const DUR=DATA.dur||{};
// v5 anti-hang (ported): resolves 'ok' when the clip played, 'fail' when it never did (missing, broken, stalled,
// or longer than its own length + 4 s), 'abort' when the programme moved on. Pause time does not count.

/* Load packaged narration in small groups, each fetched once when needed. */
let primedAudio=null, stopClip=null;
const audioLoads=new Map();
function AUDURL(id){ return window.__AUD?.[id]; }
function needAudio(id){
  if(AUDURL(id)) return Promise.resolve();
  const part=window.__AUD_PART?.[id];
  if(!part) return Promise.resolve();
  if(!audioLoads.has(part)){
    audioLoads.set(part,new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      const timer=setTimeout(()=>{script.remove();reject(Error('Audio download timed out'));},18000);
      script.src=part;
      script.onload=()=>{clearTimeout(timer);script.remove();resolve();};
      script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('Audio download failed'));};
      document.head.append(script);
    }).catch(e=>{audioLoads.delete(part);throw e;}));
  }
  return audioLoads.get(part);
}
function optId(it){ const id=it.qid?'o-'+it.qid:null; return id&&(AUDURL(id)||window.__AUD_PART?.[id])?id:null; }
function __prefetch(x){
  if(!x) return;
  const ids=[x.aq,x.gs,x.aa,x.audio,x.voice,optId(x)];
  if(x.kind==='letters') ids.push('lt-intro','lt-ans-'+String(x.n).split('/')[0]);
  for(const id of ids) if(id) needAudio(id).catch(()=>{});
}
async function play(id,g){
  if(!id) return 'ok';
  if(!AUDURL(id)){
    try{await needAudio(id);}catch(e){console.warn('Could not load quiz audio',id);return 'fail';}
    if(!AUDURL(id)){console.warn('Quiz audio is missing',id);return 'fail';}
  }
  return new Promise(res=>{
    if(g!==gen){res('abort');return;}
    if(stopClip) stopClip('abort');
    var a=primedAudio||new Audio();
    a.onended=a.onerror=a.onstalled=a.onabort=null;
    a.src=AUDURL(id);
    try{a.currentTime=0;}catch(e){}
    cur=a; let iv=null, over=false;
    let lastT=-1, lastMove=Date.now(), run=0, last=Date.now();
    const finish=why=>{ if(over) return; over=true; if(stopClip===finish) stopClip=null; a.onended=a.onerror=a.onstalled=a.onabort=null; hb(); if(iv){clearInterval(iv);iv=null;} try{a.pause();}catch(e){} if(why==='fail'&&!id.startsWith('o-')){ window.__failRun=(window.__failRun||0)+1; if(window.__failRun>=3) window.__audioBlocked=true; } else if(why==='ok'){ window.__failRun=0; } res(why); };
    const exp=DUR[id], optional=id.startsWith('o-');
    const budget=()=>{const seconds=exp||(Number.isFinite(a.duration)?a.duration:0);return Math.max(6000,Math.min(seconds?seconds*1000+4000:optional?35000:12000,90000));};
    stopClip=finish;
    a.onended=()=>{if(a.ended) finish('ok');}; a.onerror=()=>finish('fail');
    iv=setInterval(()=>{ hb(); const n=Date.now(), dt=n-last; last=n;
      if(g!==gen){ finish('abort'); return; }
      if(paused){ if(!a.paused) a.pause(); lastMove=n; return; }
      if(a.paused&&!a.ended) a.play().catch(()=>{});
      run+=dt; if(run>budget()){ finish('fail'); return; }
      if(a.currentTime!==lastT){ lastT=a.currentTime; lastMove=n; } else if(n-lastMove>3000){ finish('fail'); }
    },100);
    document.dispatchEvent(new CustomEvent('quiz:voice',{detail:{id,media:a}}));
    hb(); let p; try{p=a.play();}catch(e){ if(e&&e.name==='NotAllowedError') window.__audioBlocked=true; finish('fail');return;} if(p&&p.catch) p.catch(function(e){ if(e&&e.name==='NotAllowedError') window.__audioBlocked=true; finish('fail'); });
  });
}
function tick(){beep(1000,0.05,0.09);}
function ting(){}
async function timer(sec,g,label){
  const ring=document.querySelector('.ring');
  const bar=$('#timerfill'),num=$('#timernum');
  if(ring){
    const c=ring.querySelector('.rc'),rn=ring.querySelector('.rn'),L=283;
    for(let s=sec;s>0;s--){ hb(); rn.textContent=s; c.style.strokeDashoffset=String(L*(1-s/sec)); ring.style.setProperty('--f',(s/sec).toFixed(3)); if(s<=5){ tick(); ting(); } await wait(1000,g);} 
    rn.textContent='0'; c.style.strokeDashoffset=String(L);
  } else {
    $('#timer').style.visibility='visible';
    for(let s=sec;s>0;s--){ hb(); num.textContent=s; bar.style.width=(s/sec*100)+'%'; if(s<=5){ tick(); ting(); } await wait(1000,g);} 
    num.textContent='0'; bar.style.width='0%'; $('#timer').style.visibility='hidden';
  }
}
function burst(){const w=document.getElementById('wrap');const cols=['#ffd23f','#3bceac','#ff5d8f','#7dff9a','#b388ff','#ffffff','#ffb347'];
  const mk=(sx,sy,dx,dy,n)=>{for(let i=0;i<n;i++){const e=document.createElement('div');const sz=6+Math.random()*8;
    e.style.cssText='position:absolute;z-index:50;pointer-events:none;width:'+sz+'px;height:'+(sz*1.5)+'px;left:'+sx+'%;top:'+sy+'%;background:'+cols[i%7]+';border-radius:2px;box-shadow:0 0 8px '+cols[i%7];
    w.appendChild(e);const tx=dx*(.5+Math.random()*.9)+(Math.random()-.5)*10,ty=dy*(.4+Math.random()*.8)+(Math.random()-.5)*10;
    try{const an=e.animate([{transform:'translate(0,0) rotate(0deg)',opacity:1},{transform:'translate('+(tx*w.clientWidth/100)+'px,'+(ty*w.clientHeight/100)+'px) rotate('+(300+Math.random()*500)+'deg)',opacity:1,offset:.45},{transform:'translate('+(tx*1.2*w.clientWidth/100)+'px,'+((ty+45)*w.clientHeight/100)+'px) rotate(900deg)',opacity:0}],{duration:1500+Math.random()*900,easing:'cubic-bezier(.2,.7,.3,1)'});an.onfinish=()=>e.remove();}catch(_){e.remove();}}};
  mk(-2,45,55,-12,26); mk(102,45,-55,-12,26); mk(50,-2,0,40,26);}

/* v17 option autofit: shrink the option font until every option box holds its text on one line */
function fitOpts(){ try{ var w=document.querySelector('.opts'); if(!w) return; var of=1; w.style.setProperty('--of','1');
  for(var i=0;i<30;i++){ var els=[].slice.call(w.querySelectorAll('.opt')); if(els.length<2) return;
    var hs=els.map(function(e){ return e.getBoundingClientRect().height; });
    var mx=Math.max.apply(null,hs), mn=Math.min.apply(null,hs);
    if(mx-mn<=2) return; of*=0.95; w.style.setProperty('--of',of.toFixed(3)); } }catch(e){} }
function fit(){const st=stage;const qb=st.querySelector('.qbox');if(!qb)return;let k=1;st.style.setProperty('--k',1);const tall=()=>qb.getBoundingClientRect().height>st.clientHeight-4;for(let i=0;i<60&&tall()&&k>0.35;i++){k*=0.97;st.style.setProperty('--k',k.toFixed(3));}}
const NQ=DATA.nq||DATA.items.filter(x=>x.kind==='quiz'||x.kind==='reveal').length;
const R={};

/* v30: a comment prompt sits under the options for the whole guess window, and a short
   new-viewer re-hook appears over the question screen every five minutes. Both are plain
   overlays: neither one touches the timer, the narration or the item order. */
function chatLetters(o){ var n=Math.max(2,Math.min(4,(o&&o.length)||4)); return 'ABCD'.slice(0,n).split('').join(' / '); }
function chatAsk(o){
  return '<div class="chatask"><div class="capill"><b class="caletters">'+chatLetters(o)+'</b>'
    +'<span class="cadash">\u2014</span><span class="catext">\u0c15\u0c3e\u0c2e\u0c46\u0c28\u0c4d\u0c1f\u0c4d \u0c1a\u0c47\u0c2f\u0c02\u0c21\u0c3f</span></div></div>';
}
function askDone(){ try{ document.querySelectorAll('.chatask').forEach(function(e){ e.remove(); }); }catch(e){} }
var rehookHideTimer=null;
function rehookShow(){
  try{
    var el=document.getElementById('rehook'); if(!el) return;
    el.classList.add('on');
    if(rehookHideTimer) clearTimeout(rehookHideTimer);
    rehookHideTimer=setTimeout(rehookHide,12000);
  }catch(e){}
}
function rehookHide(){
  if(rehookHideTimer){ clearTimeout(rehookHideTimer); rehookHideTimer=null; }
  try{ var el=document.getElementById('rehook'); if(el) el.classList.remove('on'); }catch(e){}
}
/* v30b: the new-viewer re-hook is spoken now, so it plays in the gap between two items,
   never over a question, its options or its timer, and at most once every five minutes. */
var REHOOK_EVERY=300000;
async function maybeRehook(g){
  var last=window.__lastRehook||0;
  if(!last){ window.__lastRehook=Date.now(); return; }
  if(Date.now()-last<REHOOK_EVERY) return;
  var next=DATA.items[idx];
  if(next&&next.kind==='card'&&idx===DATA.items.length-1) return;
  window.__lastRehook=Date.now();
  rehookShow();
  try{ await play('hook-rehook',g); }catch(e){ if(e==='x') throw e; }
  rehookHide();
}
function stopRehook(){ rehookHide(); }
try{ window.__rehookShow=rehookShow; window.__rehookHide=rehookHide; }catch(e){}

/* v10 host persona: stored guess per question, running score, composed number clips */
var __hs={r:0,w:0};
function playBg(id){ if(!id) return; try{ var a=new Audio(AUDURL(id)); a.play().catch(function(){}); }catch(e){} }
function hsInit(at){ __hs={r:0,w:0}; if(!DATA.persona) return;
  for(var i=0;i<at;i++){ var x=DATA.items[i]; if((x.kind==='quiz'||x.kind==='tf'||x.kind==='img') && x.hg!==undefined){ if(x.hr) __hs.r++; else __hs.w++; } } }
function hsAdd(it){ if(it.hg===undefined) return; if(it.hr) __hs.r++; else __hs.w++; }
function numClips(n){ n=Math.max(0,Math.min(999,n|0)); var out=[];
  if(n===0) return ['num-0'];
  var h=Math.floor(n/100)*100, r=n%100;
  if(h) out.push('num-'+h);
  if(r){ if(r<20) out.push('num-'+r); else { out.push('num-'+(Math.floor(r/10)*10)); if(r%10) out.push('num-'+(r%10)); } }
  return out; }
async function playNums(n,g){ var ids=numClips(n); for(var i=0;i<ids.length;i++) await play(ids[i],g); }
R.hs=async(it,g)=>{ if(!DATA.persona){ stage.innerHTML=''; return; } setScene(it.bg||'p'); document.body.classList.remove('hasq','paper','letters'); $('#tag').textContent='';
  stage.innerHTML='<div class="hscard"><div class="hst">\u0c28\u0c3e \u0c38\u0c4d\u0c15\u0c4b\u0c30\u0c41</div>'
    +'<div class="hsrow"><span class="hsok">'+__hs.r+'</span><span class="hslab">\u0c15\u0c30\u0c46\u0c15\u0c4d\u0c1f\u0c4d</span></div>'
    +'<div class="hsrow"><span class="hsno">'+__hs.w+'</span><span class="hslab">\u0c24\u0c2a\u0c4d\u0c2a\u0c41</span></div></div>';
  await play('hs-lead',g); await playNums(__hs.r,g); await play('hs-mid1',g);
  await playNums(__hs.w,g); await play('hs-mid2',g); await play('hs-ask',g); await wait(1200,g); };
R.tf=async(it,g)=>{ var x=Object.assign({},it); x.o=['\u0c12\u0c2a\u0c4d\u0c2a\u0c41','\u0c24\u0c2a\u0c4d\u0c2a\u0c41']; x.tagq='\u0c12\u0c2a\u0c4d\u0c2a\u0c41 \u0c32\u0c47\u0c26\u0c3e \u0c24\u0c2a\u0c4d\u0c2a\u0c41';
  if(it.paper) return R.paperQ(x,g); return R.quiz(x,g); };
R.img=async(it,g)=>{
  setScene(it.bg||'q'); document.body.classList.add('hasq');
  $('#tag').textContent='\u0c07\u0c26\u0c3f \u0c0f\u0c2e\u0c3f\u0c1f\u0c3f? \u2022 '+it.n;
  stage.innerHTML='<div class="qbox imgbox"><div class="imgph" style="background-image:url(\''+it.img+'\')"></div>'
    +'<div class="qtop"><div class="qtext imgq"><span class="qtx">'+(it.q||'\u0c07\u0c26\u0c3f \u0c0f\u0c2e\u0c3f\u0c1f\u0c3f?')+'</span>'
    +'<div class="ring rg" style="--h:45"><svg viewBox="0 0 100 100"><circle class="rb" cx="50" cy="50" r="45"/><circle class="rc" cx="50" cy="50" r="45"/></svg><div class="orbfill"></div><div class="rn">'+(it.t||30)+'</div></div></div></div>'
    +'<div class="imgopts">'+it.o.map(function(x,i){return '<div class="opt" id="o'+i+'"><b>'+'ABCD'[i]+'</b> <span class="ov">'+x+'</span></div>';}).join('')+'</div>'+chatAsk(it.o)+'</div>';
  fit();
  var qr=await play(it.aq,g); if(qr==='fail'){ console.warn('image item skipped, question clip did not play'); stage.innerHTML=''; $('#tag').textContent=''; document.body.classList.remove('hasq'); return; }
  const option=optId(it); if(option) await play(option,g);
  if(it.gs) await play(it.gs,g);
  
  await timer(it.t||30,g);
  reveal(it.a);
  if(it.ex){var d=document.createElement('div');d.className='expl';d.textContent=it.ex;stage.querySelector('.qbox').appendChild(d);} fit();
  var ar=await play(it.aa,g); if(ar==='fail') return;
  if(it.hg!==undefined && DATA.persona){ hsAdd(it); await play(it.hr?'hs-ok':'hs-no',g); } else if(it.po) await play(it.po,g);
  await wait(1500,g); };
R.quiz=async(it,g)=>{ if(it.paper) return R.paperQ(it,g);
  setScene(it.bg||'q'); $('#tag').textContent=(it.tagq||'\u0c15\u0c4d\u0c35\u0c3f\u0c1c\u0c4d')+' \u2022 '+it.n+'/'+NQ; document.body.classList.add('hasq'); document.body.classList.toggle('emojirow',!!it.emoji);
  const sty=['rg','orb','rg'][Math.floor((it.n-1)/10)%3], hue=[45,170,330,130,280,20][Math.floor((it.n-1)/10)%6];
  stage.innerHTML=`<div class="qbox"><div class="qtop"><div class="qtext"><span class="qtx">${it.q}</span><div class="ring ${sty}" style="--h:${hue}"><svg viewBox="0 0 100 100"><circle class="rb" cx="50" cy="50" r="45"/><circle class="rc" cx="50" cy="50" r="45"/></svg><div class="orbfill"></div><div class="rn">${it.t||30}</div></div></div></div>${it.emoji?`<div class="emoclue">${it.emoji}</div>`:""}<div class="opts">${it.o.map((x,i)=>`<div class="opt" id="o${i}"><b>${'ABCD'[i]}</b> ${x}</div>`).join('')}</div>${chatAsk(it.o)}</div>`; fit(); fitOpts();
  const qr=await play(it.aq,g); if(qr==='fail'){ console.warn('item skipped, question clip did not play'); stage.innerHTML=''; $('#tag').textContent=''; document.body.classList.remove('hasq'); return; }
  const option=optId(it); if(option) await play(option,g);
  if(it.gs) await play(it.gs,g);  await timer(it.t||15,g);
  reveal(it.a);

  if(it.ex){const d=document.createElement('div');d.className='expl';d.textContent=it.ex;stage.querySelector('.qbox').appendChild(d);} fit();
  const ar=await play(it.aa,g); if(ar==='fail') return; if(it.hg!==undefined && DATA.persona){ hsAdd(it); await play(it.hr?'hs-ok':'hs-no',g); } else if(it.po) await play(it.po,g); await wait(1500,g);
};

/* v11 reveal card: a single-answer puzzle item. Question card, ring, then the answer.
   Renders no option grid and reuses the quiz card, ring and reveal styling, so the
   channel name, the bottom strip, the controls and the counter keep their places. */
R.reveal=async(it,g)=>{
  setScene(it.bg||'q'); $('#tag').textContent=(it.tagq||'\u0c2a\u0c1c\u0c3f\u0c32\u0c4d')+' \u2022 '+it.n+'/'+NQ;
  document.body.classList.add('hasq');
  const sty=['rg','orb','rg'][Math.floor((it.n-1)/10)%3], hue=[45,170,330,130,280,20][Math.floor((it.n-1)/10)%6];
  stage.innerHTML=`<div class="qbox"><div class="qtop"><div class="qtext"><span class="qtx">${it.q}</span><div class="ring ${sty}" style="--h:${hue}"><svg viewBox="0 0 100 100"><circle class="rb" cx="50" cy="50" r="45"/><circle class="rc" cx="50" cy="50" r="45"/></svg><div class="orbfill"></div><div class="rn">${it.t||20}</div></div></div></div><div class="opts revwrap"><div class="opt rev-ans" id="ra"><span class="ov revph">\u0c38\u0c2e\u0c3e\u0c27\u0c3e\u0c28\u0c02</span></div></div></div>`;
  fit();
  const qr=await play(it.aq,g); if(qr==='fail'){ console.warn('item skipped, question clip did not play'); stage.innerHTML=''; $('#tag').textContent=''; document.body.classList.remove('hasq'); return; }
  await timer(it.t||20,g);
  const rg=document.querySelector('.ring'); if(rg) rg.classList.add('tdone');
  const ra=document.getElementById('ra');
  if(ra){ ra.classList.add('ok'); const sp=ra.querySelector('.ov'); if(sp){ sp.classList.remove('revph'); sp.textContent=it.ans||''; } }
  if(it.ex){ const d=document.createElement('div'); d.className='expl'; d.textContent=it.ex; const qb=stage.querySelector('.qbox'); if(qb) qb.appendChild(d); }
  fit();
  const ar=await play(it.aa,g); if(ar==='fail') return; await wait(1500,g);
};

/* v7 paper segment: the reference question box (photo, cream card, ribbon, badge timer) */
const PAPER_PHOTOS=DATA.bgs;
/* v10: the scene photographs are decoded on first need and the next one is decoded
   during the gap, so switching photographs never waits on a decode. Nothing here
   runs unless a paper item is actually reached. */
const _photoWarm=Object.create(null);
function warmPhoto(url){
  if(!url||_photoWarm[url]||typeof Image==='undefined') return;
  const im=new Image(); im.decoding='async'; im.src=url; _photoWarm[url]=im;
  if(im.decode) im.decode().catch(function(){});
}
function photoShow(url){
  const a=document.getElementById('photoA'), b=document.getElementById('photoB');
  if(!a||!b) return;
  warmPhoto(url);
  const onA=a.classList.contains('on');
  const nxt=onA?b:a, cur=onA?a:b;
  nxt.style.backgroundImage='url("'+url+'")';
  nxt.classList.add('on'); cur.classList.remove('on');
  const i=PAPER_PHOTOS.indexOf(url);
  if(i>=0) warmPhoto(PAPER_PHOTOS[(i+1)%PAPER_PHOTOS.length]);
}
async function timerP(sec,g){
  const num=document.querySelector('.pb-num'), arc=document.querySelector('.pb-arc'), L=283;
  for(let s=sec;s>0;s--){ hb(); if(num) num.textContent=s; if(arc) arc.style.strokeDashoffset=String(L*(1-s/sec)); tick(); if(s<=5) ting(); await wait(1000,g); }
  if(num) num.textContent='0'; if(arc) arc.style.strokeDashoffset=String(L);
}
R.paperQ=async(it,g)=>{
  setScene('q'); document.body.classList.add('hasq','paper'); $('#tag').textContent='';
  const k=Math.max(1,(it.pn||1));
  const pool=PAPER_PHOTOS.length;
  photoShow(PAPER_PHOTOS[((k-1)*(pool-1))%pool]);
  const tt=(k-1)%4;
  document.body.classList.remove('t0','t1','t2','t3');
  document.body.classList.add('t'+tt);
  const L=(it.q||'').length, pf=L<=42?'4.3vh':(L<=70?'3.8vh':'3.3vh');
  stage.style.setProperty('--pf',pf);
  const lvl=Math.ceil(k/25), pts=(k-1)*10;
  stage.innerHTML='<div class="qbox pwrap">'
    +'<div class="ppills"><span>\u0c38\u0c4d\u0c25\u0c3e\u0c2f\u0c3f '+lvl+'</span><span>\u0c2a\u0c3e\u0c2f\u0c3f\u0c02\u0c1f\u0c4d\u0c32\u0c41 '+pts+'</span></div>'
    +'<div class="pcardwrap"><div class="pcard"><div class="pribbon">\u0c2a\u0c4d\u0c30\u0c36\u0c4d\u0c28 '+k+'</div><div class="ptext">'+it.q+'</div></div>'
    +'<div class="pbadge"><svg class="pb-svg" viewBox="0 0 100 100"><circle class="pb-bg" cx="50" cy="50" r="45"/><circle class="pb-arc" cx="50" cy="50" r="45"/></svg><div class="pb-num">'+(it.t||30)+'</div></div></div>'
    +'<div class="popts">'+it.o.map((x,i)=>'<div class="opt" id="o'+i+'"><b>'+'ABCD'[i]+'</b> <span class="ov">'+x+'</span></div>').join('')+'</div>'
    +chatAsk(it.o)
    +'</div>';
  fit();
  const qr=await play(it.aq,g); if(qr==='fail'){ console.warn('paper item skipped, question clip did not play'); return; }
  const option=optId(it); if(option) await play(option,g);
  if(it.gs) await play(it.gs,g);
  
  await timerP(it.t||30,g);
  reveal(it.a);
  if(it.ex){const d=document.createElement('div');d.className='expl';d.textContent=it.ex;const pc=stage.querySelector('.pcard');if(pc)pc.appendChild(d);} fit();
  const ar=await play(it.aa,g); if(ar==='fail') return; if(it.hg!==undefined && DATA.persona){ hsAdd(it); await play(it.hr?'hs-ok':'hs-no',g); } else if(it.po) await play(it.po,g);
  const pc2=stage.querySelector('.pcard'), po2=stage.querySelector('.popts');
  if(pc2) pc2.classList.add('out'); if(po2) po2.classList.add('out');
  await wait(380,g);
};

R.paperCard=async(it,g)=>{
  setScene('q'); document.body.classList.add('paper'); $('#tag').textContent='';
  photoShow(PAPER_PHOTOS[Math.floor(Math.random()*PAPER_PHOTOS.length)]);
  stage.innerHTML='<div class="qbox pwrap"><div class="pcardwrap nobadge"><div class="pcard big">'
    +(it.title?'<div class="ptitle">'+it.title+'</div>':'')
    +'<div class="ptext big">'+it.text+'</div></div></div></div>';
  await showCard(it,g,1200);
};

/* v9 అక్షరాల ఆట: four puzzles on one card, one 30 s timer per puzzle running one after another.
   When all four finish, the timers clear and the answer appears beside each row. */
function lfTime(s){ var m=Math.floor(s/60), r=s%60; return m+':'+(r<10?'0':'')+r; }
R.letters=async(it,g)=>{
  setScene('p'); document.body.classList.add('hasq','letters');
  $('#tag').textContent='';
  var T=it.t||30, rows='';
  for(var i=0;i<it.puzzles.length;i++){
    var p=it.puzzles[i], tiles='';
    for(var j=0;j<p.tiles.length;j++) tiles+='<i>'+p.tiles[j]+'</i>';
    rows+='<div class="lrow" id="lrow'+i+'"><div class="lnum">'+(i+1)+'</div><div class="ltiles">'+tiles+'</div>'
      +'<div class="lmeta"><span class="ltime" id="lt'+i+'">\u23f1 సమయం '+lfTime(T)+'</span>'
      +'<span class="lask">పదం కనుక్కోండి</span>'
      +'<span class="lansv" id="la'+i+'">'+p.a+'</span></div></div>';
  }
  stage.innerHTML='<div class="lcard"><div class="lhead"><span class="ltitle">అక్షరాల ఆట</span>'
    +'<span class="lsub">అక్షరాలు కలిపి పదం చేయండి</span><span class="lcount">'+(letterPositions.indexOf(idx)+1)+'/'+letterPositions.length+'</span></div>'+rows+'</div>';
  await play('lt-intro',g);
  for(var i=0;i<it.puzzles.length;i++){
    var row=document.getElementById('lrow'+i), el=document.getElementById('lt'+i);
    row.classList.add('act');
    for(var s=T;s>0;s--){ hb(); el.textContent='\u23f1 సమయం '+lfTime(s); if(s<=5&&typeof ting==='function') ting(); await wait(1000,g); }
    el.textContent='\u23f1 సమయం 0:00';
    row.classList.remove('act');
  }
  document.body.classList.add('lreveal');
  for(var i=0;i<it.puzzles.length;i++){ var a=document.getElementById('la'+i); if(a) a.classList.add('on'); }
  var cn=(it.n||'1/14').split('/')[0];
  await play('lt-ans-'+cn,g);
  await wait(1500,g);
};

async function showCard(it,g,tail){
  // Keep the text still and visible, for the larger of the reading floor or audio plus tail.
  const now=performance.now();
  const minimum=Math.max(it.minVisibleMs||0, it.kind==='card'?(it.hold||8)*1000:0);
  const audioNow=performance.now();
  await play(it.audio,g);
  await wait(Math.max(tail,minimum-(performance.now()-now)),g);
}
R.card=async(it,g)=>{ if(it.paper) return R.paperCard(it,g); if(it===DATA.items[DATA.items.length-1]) return R.closing(it,g); setScene('p'); document.body.classList.add('endscene'); $('#tag').textContent=''; document.body.classList.remove('hasq');
  var big=it.cls==='big';
  stage.innerHTML=`<div class="ccard ${it.cls||''}"><div class="cicon">${it.icon||''}</div>${it.title?`<div class="ctitle">${it.title}</div>`:''}<div class="ctext">${it.text}</div></div>`;
  await showCard(it,g,0); };
/* v30 closing card: the bank is finished, so the thank-you, the subscribe line and a still
   photograph stay on screen. The programme does not loop back to question 1. */
R.closing=async(it,g)=>{
  window.__closingShown=1;
  try{ document.body.classList.remove('hasq','paper','letters','lreveal','emojirow'); }catch(e){}
  document.body.classList.add('closing','endscene');
  $('#tag').textContent='';
  try{ if(DATA.bgs&&DATA.bgs.length&&window.DZBG) window.DZBG(DATA.bgs[DATA.bgs.length-1]); }catch(e){}
  stage.innerHTML='<div class="closecard">'
    +'<div class="clt">\u0c27\u0c28\u0c4d\u0c2f\u0c35\u0c3e\u0c26\u0c3e\u0c32\u0c41!</div>'
    +'<div class="cls">\u0c08\u0c30\u0c4b\u0c1c\u0c41 \u0c1a\u0c3f\u0c35\u0c30\u0c3f \u0c35\u0c30\u0c15\u0c41 \u0c06\u0c21\u0c3f\u0c28\u0c02\u0c26\u0c41\u0c15\u0c41 \u0c25\u0c3e\u0c02\u0c15\u0c4d\u0c38\u0c4d</div>'
    +'<div class="clsub"><b>\u0c38\u0c2c\u0c4d\u0c38\u0c4d\u0c15\u0c4d\u0c30\u0c48\u0c2c\u0c4d \u0c1a\u0c47\u0c2f\u0c02\u0c21\u0c3f</b><span>\u0c2c\u0c46\u0c32\u0c4d \u0c10\u0c15\u0c28\u0c4d \u0c28\u0c4a\u0c15\u0c4d\u0c15\u0c02\u0c21\u0c3f</span></div>'
    +'<div class="clask">\u0c2e\u0c40 \u0c38\u0c4d\u0c15\u0c4b\u0c30\u0c41 \u0c15\u0c3e\u0c2e\u0c46\u0c28\u0c4d\u0c1f\u0c4d\u200c\u0c32\u0c4b \u0c1a\u0c46\u0c2a\u0c4d\u0c2a\u0c02\u0c21\u0c3f</div>'
    +'</div>';
  if(it&&it.audio) await play(it.audio,g);
  await wait(2000,g);
};
R.say=async(it,g)=>{ if(it.paper) return R.paperCard(it,g); setScene('p'); $('#tag').textContent=''; stage.innerHTML=`<div class="say">${it.text}</div>`; await showCard(it,g,800); };

function optsHtml(o,sm){return `<div class="opts ${sm?'sm':''}">${o.map((x,i)=>`<div class="opt" id="o${i}"><b>${'ABCD'[i]}</b> <span class="ov">${x}</span></div>`).join('')}</div>`;}
function reveal(a){ hb(); askDone();
  var __rg=document.querySelector('.ring'); if(__rg) __rg.classList.add('tdone');
  document.querySelectorAll('.opt').forEach(function(e,i){ e.classList.add(i===a?'ok':'no'); });
  var ok=document.querySelector('.opt.ok'); if(!ok) return;
  /* v6: the correct box grows only into space it actually has, so it can never reach the
     timer ring, the stage edge, the question box or the bottom panel. Rows whose box already
     spans the full stage width grow vertically instead of horizontally. */
  ok.style.transform='scale(1)';
  var r=ok.getBoundingClientRect(), st=stage.getBoundingClientRect();
  var ring=document.querySelector('.opts .ring'), rg=ring?ring.getBoundingClientRect():null;
  var PAD=6;
  var roomL=r.left-st.left-PAD, roomR=(rg?rg.left:st.right)-r.right-PAD;
  var roomT=r.top-st.top-PAD, roomB=st.bottom-r.bottom-PAD;
  var roomH=Math.max(0,Math.min(roomL,roomR)), roomV=Math.max(0,Math.min(roomT,roomB));
  var sx=Math.min(1.07, 1+2*roomH/Math.max(1,r.width));
  var sy=Math.min(1.10, 1+2*roomV/Math.max(1,r.height));
  var tf = (sx>=1.03) ? 'scale('+Math.min(sx,sy).toFixed(3)+')'
                      : 'scale('+Math.max(1,sx).toFixed(3)+','+sy.toFixed(3)+')';
  ok.style.transform=tf;
}

function grid(cells,cols,cls){return `<div class="grid ${cls||''}" style="grid-template-columns:repeat(${cols},1fr)">${cells.map((c,i)=>`<div class="cell" id="c${i}">${c}</div>`).join('')}</div>`;}
R.mem=async(it,g)=>{ setScene('m'); $('#tag').textContent='జ్ఞాపకశక్తి పరీక్ష';
  stage.innerHTML=`<div class="say sm">${'👀'}</div>`+grid(it.grid,it.cols,'big');
  await play('g-mem-look',g); await wait(it.look*1000,g);
  stage.innerHTML=`<div class="say sm">⏳</div>`+grid(it.grid.map(()=>'❔'),it.cols,'big'); await wait(it.hide*1000,g);
  const g2=it.grid.slice(); g2[it.hole]= it.mode==='miss' ? '❓' : it.repl;
  stage.innerHTML=`<div class="say sm">${it.mode==='miss'?'ఏ బొమ్మ మాయమైంది?':'కొత్తగా వచ్చిన బొమ్మ ఏది?'}</div>`+grid(g2,it.cols,'big')+optsHtml(it.opts,1);
  await play(it.mode==='miss'?'g-mem-miss':'g-mem-change',g); await timer(it.t||12,g);
  reveal(it.a); document.getElementById('c'+it.hole).classList.add('hl'); await play('g-mem-ans',g); await wait(1200,g); };
R.num=async(it,g)=>{ setScene('m'); $('#tag').textContent='సంఖ్యల జ్ఞాపకం';
  stage.innerHTML=`<div class="bignum">${it.digits.join('  ')}</div>`; await play('g-num-look',g); await wait(it.look*1000,g);
  stage.innerHTML=`<div class="bignum">❔ ❔ ❔ ❔ ❔</div>`+optsHtml(it.opts,1); await play('g-num-ask'+it.pos,g); await timer(it.t||10,g);
  reveal(it.a); stage.querySelector('.bignum').textContent=it.digits.join('  '); await play('g-ans',g); await wait(1200,g); };
R.cnt=async(it,g)=>{ setScene('b'); $('#tag').textContent='లెక్కపెట్టండి';
  stage.innerHTML=`<div class="scatter">${it.items.map(p=>`<span style="left:${p[0]}%;top:${p[1]}%;font-size:${p[2]}vh">${p[3]}</span>`).join('')}</div>`+optsHtml(it.opts,1);
  await play('g-cnt-'+it.obj,g); await timer(it.t||20,g); reveal(it.a); await play('g-ans',g); await wait(1200,g); };
R.odd=async(it,g)=>{ setScene('b'); $('#tag').textContent='భిన్నమైనది ఏది?';
  stage.innerHTML=grid(it.grid,it.cols,'big'); await play('g-odd',g); await timer(it.t||15,g);
  document.getElementById('c'+it.hole).classList.add('hl'); await play('g-ans',g); await wait(1500,g); };
R.seq=async(it,g)=>{ setScene('b'); $('#tag').textContent='తర్వాత ఏది?';
  stage.innerHTML=`<div class="bignum emo">${it.seq.join(' ')} ❓</div>`+optsHtml(it.opts,1); await play(it.voice||'g-seq',g); await timer(it.t||15,g); reveal(it.a); await play('g-ans',g); await wait(1200,g); };
R.nseq=async(it,g)=>{ setScene('b'); $('#tag').textContent=it.tag||'సంఖ్యల పజిల్';
  stage.innerHTML=`<div class="bignum">${it.text}</div>`+optsHtml(it.opts,1); await play(it.voice,g); await timer(it.t||20,g); reveal(it.a); await play('g-ans',g); await wait(1200,g); };
R.word=async(it,g)=>{ setScene('w'); $('#tag').textContent='పదాల వేట • '+it.topic;
  stage.innerHTML=grid(it.cells,it.n,'wg')+`<div class="wlist">${it.words.map((w,i)=>`<span id="w${i}" class="wchip">?????</span>`).join('')}</div>`;
  await play(it.voice,g); await timer(it.t||30,g); await play('g-wreveal',g);
  for(let i=0;i<it.words.length;i++){ it.pos[i].forEach(k=>document.getElementById('c'+k).classList.add('hl')); document.getElementById('w'+i).textContent=it.words[i]; await wait(1800,g);} await wait(1000,g); };
R.blk=async(it,g)=>{ setScene(it.scene||'p'); $('#tag').textContent=''; stage.innerHTML=`<div class="say">${it.text}</div>`; await play(it.audio,g); await wait(500,g); };
/* v12 video interlude: a real <video> segment, held for its measured length */
R.vid=async(it,g)=>{
  /* v12 video interlude. Plays the segment as real video; if the file is missing or will not
     start, it gives up in under two seconds and the programme carries on with the next question. */
  var v=null, ok=false;
  try{ v=document.getElementById('vidplayer'); }catch(e){}
  if(v){
    try{
      ok=await new Promise(function(res){
        var done=false, t=setTimeout(function(){ if(!done){done=true;res(false);} },1800);
        function yes(){ if(!done){done=true;clearTimeout(t);res(true);} }
        v.addEventListener('canplay',yes,{once:true});
        v.addEventListener('playing',yes,{once:true});
        v.addEventListener('error',function(){ if(!done){done=true;clearTimeout(t);res(false);} },{once:true});
        try{ v.src='vid/'+it.src; v.currentTime=0; var p=v.play(); if(p&&p.catch) p.catch(function(){}); }
        catch(e){ if(!done){done=true;clearTimeout(t);res(false);} }
      });
    }catch(e){ ok=false; }
  }
  if(!ok){ try{ if(v){ v.pause(); v.removeAttribute('src'); if(v.load) v.load(); } }catch(e){} return; }
  try{ document.body.classList.add('vid'); }catch(e){}
  try{ await wait((it.dur||20)*1000, g); }finally{
    try{ if(v){ v.pause(); v.removeAttribute('src'); if(v.load) v.load(); } }catch(e){}
    try{ document.body.classList.remove('vid'); }catch(e){}
  }
};
function setScene(k){ document.body.classList.remove('hasq','paper','letters','lreveal','emojirow','endscene','closing'); document.body.dataset.scene=k; }
/* v23: if the browser will not play audio, stop the programme cleanly and put the
   tap-to-start button back on screen, instead of running on in silence (the old
   path returned from run() and left the stall guard to reload the page). */
function stopGuard(){ try{ window.__started=false; }catch(_){} stopRehook(); if(guardId!==null){clearInterval(guardId);guardId=null;} }
// Keep using the key old releases already wrote, so interrupted streams can be recovered.
function readSavedIndex(){
  /* plain URL always starts at question 1; resume only behind an explicit ?resume=1 */
  try{ if(new URLSearchParams(location.search).get('resume')!=='1') return null; }catch(_){}
  try{const v=localStorage.getItem('tbgIdx'); const i=v!==null&&/^\d+$/.test(v)?Number(v):-1;
    return Number.isSafeInteger(i)&&i>=0&&i<DATA.items.length?i:null;
  }catch(_){return null;}
}
let pendingAuto=null;
function saveIndex(i){try{localStorage.setItem('tbgIdx',String(i));}catch(_){}}
function clearSavedIndex(){try{localStorage.removeItem('tbgIdx');localStorage.removeItem('tbgResume');}catch(_){}}
const isQuestion=it=>['quiz','tf','img','reveal'].includes(it.kind);
const questionPositions=[],letterPositions=[];
DATA.items.forEach((item,i)=>{if(isQuestion(item))questionPositions.push(i);else if(item.kind==='letters')letterPositions.push(i);});
function questionNumber(i){return DATA.items.slice(0,i+1).filter(isQuestion).length;}
function resumeDescription(i){
  const item=DATA.items[i];
  if(isQuestion(item)) return 'Question '+questionNumber(i)+' / '+NQ;
  if(item.kind==='letters'){
    const n=DATA.items.slice(0,i+1).filter(x=>x.kind==='letters').length;
    const all=DATA.items.filter(x=>x.kind==='letters').length;
    return 'Letters round '+n+' / '+all+' · after question '+questionNumber(i);
  }
  if(item.kind==='card'&&i===DATA.items.length-1) return 'Closing after question '+questionNumber(i)+' / '+NQ;
  return 'Item '+(i+1)+' / '+DATA.items.length;
}
function showTap(){
  stopGuard(); running=false;
  const i=pendingAuto??readSavedIndex(), resume=i!==null;
  const soundOnly=pendingAuto!==null;
  $('#tapstart').classList.toggle('sound-only',soundOnly);
  $('#sound-hint').hidden=!soundOnly;
  $('#resume-item').textContent=resume?resumeDescription(i):'';
  $('#tapstart').classList.toggle('resume',resume);
  $('#tapstart').classList.remove('hide','wait');
  $('#ctrl').classList.remove('dim');
  if(resume) __prefetch(DATA.items[i]);
}
async function run(){ const g=++gen; running=true; hsInit(idx); $('#cd').textContent=''; window.__closingShown=0; try{
  window.__started=true; startGuard();
  if(!window.__lastRehook) window.__lastRehook=Date.now();
  if(window.__hookPending){ window.__hookPending=0;
    if(!stage.textContent.trim()) stage.innerHTML='<div class="say">\u0c2a\u0c4d\u0c30\u0c3e\u0c30\u0c02\u0c2d\u0c2e\u0c35\u0c41\u0c24\u0c4b\u0c02\u0c26\u0c3f\u2026</div>';
    try{ await play('hook-open',g); }catch(e){ if(e==='x') throw e; }
    if(g!==gen) return; if(window.__audioBlocked){ showTap(); return; } } for(;idx<DATA.items.length;idx++){ hb(); if(window.__audioBlocked){ showTap(); return; } try{ await maybeRehook(g); }catch(e){ if(e==='x') throw e; } if(g!==gen) return; updateHud(); if(!window.DBG)saveIndex(idx); window.__lastAdv=Date.now(); const it=DATA.items[idx]; try{ if(DATA.bgs&&DATA.bgs.length&&window.DZBG){ var bi=Math.floor(idx/DATA.bgstep)%DATA.bgs.length; if(window.__bgi!==bi){ window.__bgi=bi; window.DZBG(DATA.bgs[bi]); } } }catch(e){} try{ __prefetch(DATA.items[idx+1]); }catch(e){} try{ await R[it.kind](it,g);}catch(e){ if(e==='x') throw e; console.error('item '+idx+' skipped',e);} if(g!==gen) return; if(window.__audioBlocked){showTap();return;}} 
  stopGuard(); running=false; if(!window.DBG) clearSavedIndex();
  if(window.__closingShown) return;
  await R.closing({},g);
 }catch(e){ if(e!=='x') console.error(e);} }
function updateHud(){ $('#hud').textContent=questionNumber(idx)+'/'+NQ; }
/* v23: the first tap is the user gesture browsers require before they will play audio.
   Unlock playback inside the click itself, clear any earlier blocked state, hide the
   overlay, then run the programme. */
const SILENT='data:audio/wav;base64,UklGRpwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YXgAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIA=';
function unlockAudio(){
  try{ var c=actx(); if(c&&c.state==='suspended'&&c.resume) c.resume(); }catch(e){}
  try{ var u=primedAudio=new Audio(SILENT); var pr=u.play(); if(pr&&pr.catch) pr.catch(function(){}); }catch(e){}
}
async function start(resume=false,jump=null){
  var ov=document.getElementById('tapstart'); if(!ov||ov.classList.contains('hide')) return;
  ov.classList.add('hide');
  paused=false;
  window.__audioBlocked=false; window.__failRun=0;
  unlockAudio();
  const saved=jump!==null?jump:resume?(pendingAuto??readSavedIndex()):null;
  pendingAuto=null;
  if(saved!==null){idx=saved;window.__hookPending=1;run();return;}
  clearSavedIndex(); idx=0;
  const g=++gen; stage.innerHTML='<div class="say">ప్రారంభమవుతోంది…</div>'; setScene('p'); $('#tag').textContent='';
  try{ for(let s=10;s>0;s--){ hb(); $('#cd').textContent=s; tick(); await wait(1000,g);} $('#cd').textContent=''; if(DATA.intro){ document.getElementById('cd').textContent=''; await R.card(DATA.intro,g);} else await play(DATA.welcome,g);}catch(e){$('#cd').textContent='';showTap();return;}
  if(g!==gen) return; gen=g-1; window.__hookPending=1; run(); }
$('#start').onclick=()=>start();
$('#resume').onclick=()=>start(true);
$('#start-over').onclick=()=>start();
function bindJump(form,input,positions,label){
  const field=$(input),error=$('#jump-error');
  field.max=String(positions.length); field.placeholder='1–'+positions.length;
  field.addEventListener('input',()=>{error.hidden=true;});
  $(form).addEventListener('submit',event=>{
    event.preventDefault();
    const value=field.valueAsNumber;
    if(!Number.isInteger(value)||value<1||value>positions.length){
      error.textContent='Enter a '+label+' number from 1 to '+positions.length+'.';error.hidden=false;field.focus();return;
    }
    error.hidden=true;start(false,positions[value-1]);
  });
}
bindJump('#jump-question','#jump-q',questionPositions,'question');
bindJump('#jump-letters','#jump-l',letterPositions,'letters round');
function linkPosition(params){
  const names=['q','letter'].filter(k=>params.has(k));
  if(names.length!==1) return null;
  const name=names[0], values=params.getAll(name);
  if(values.length!==1||!/^[1-9]\d*$/.test(values[0])) return null;
  const places=name==='q'?questionPositions:letterPositions;
  return places[Number(values[0])-1]??null;
}
async function tryAutoAt(i){
  const overlay=$('#tapstart');
  overlay.classList.add('hide');
  idx=i; saveIndex(i); updateHud();
  __prefetch(DATA.items[i]);
  const a=primedAudio=new Audio(SILENT);
  let timer;
  try{
    await Promise.race([a.play(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Audio permission check timed out')),2200);})]);
    a.pause();
    paused=false; window.__audioBlocked=false; window.__failRun=0;
    window.__hookPending=1; run();
  }catch(e){
    // A browser can require a gesture for sound. Do not start nor advance this item silently.
    a.pause(); pendingAuto=i; showTap();
  }finally{clearTimeout(timer);}
}
function go(d){ idx=Math.max(0,Math.min(DATA.items.length-1,idx+d)); if(d!==0){gen++; setTimeout(run,50);} }
window.addEventListener('load',()=>{ if(location.search.includes('scene')) document.body.classList.add('scene');
  const __ov=$('#tapstart');
  $('#start').disabled=false;
  /* v23: bind the transport controls before the resume/debug branches return, so they
     keep working after a stall-guard reload */
  $('#pause').onclick=()=>{paused=!paused;$('#pause').textContent=paused?'కొనసాగించు':'పాజ్';};
  $('#reset').onclick=()=>{gen++;clearSavedIndex();location.reload();};
  $('#prev').onclick=()=>{idx=Math.max(0,idx-1);gen++;setTimeout(run,50);};
  $('#next').onclick=()=>{idx=Math.min(DATA.items.length-1,idx+1);gen++;setTimeout(run,50);};
  $('#full').onclick=()=>{document.body.classList.toggle('scene');};
  hb();
  if(location.hash.startsWith('#dbg')){ idx=+location.hash.slice(4)||0; if(__ov) __ov.classList.add('hide'); window.DBG=1; run(); }
  
/* v12 controls: small icon buttons that fade out after a few idle seconds and come
   back on any pointer or key activity, so they are usable but not on screen at rest.
   This only toggles a class on the control strip; nothing else in the player changes. */
(function(){
  var IDLE_MS=4000, t=null, el=null;
  function hide(){ try{ el=el||document.getElementById('ctrl'); if(el) el.classList.add('idle'); }catch(e){} }
  function bump(){ try{ el=el||document.getElementById('ctrl'); if(el){ el.classList.remove('idle'); } if(t) clearTimeout(t); t=setTimeout(hide,IDLE_MS); }catch(e){} }
  try{
    ['mousemove','mousedown','touchstart','keydown','click'].forEach(function(ev){ document.addEventListener(ev,bump,{passive:true}); });
    if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',bump); else bump();
  }catch(e){}
})();

/* v23: no autostart. Browsers refuse to play audio before a user gesture, so the old
   autostart opened a silent run and looked frozen. The tap-to-start overlay is on screen
   from the first paint and the programme begins on the viewer's first tap. */
  (function(){
    var ctrl=$('#ctrl'); if(ctrl) ctrl.classList.remove('dim','hide');
    if(window.DBG) return;
    const params=new URLSearchParams(location.search);
    const target=params.has('menu')?null:(linkPosition(params)??readSavedIndex());
    if(target!==null){tryAutoAt(target);return;}
    showTap();
    if(params.has('scene')&&!params.has('menu')) start();
  })();
});
})();

(function(){
  var kh=document.createElement('div');kh.id='kh';kh.textContent='Keys: Space pause | \u2190 prev | \u2192 next | H hide/show controls | Enter start | Shift+R reset';document.body.appendChild(kh);
  function c(id){var e=document.getElementById(id);if(e)e.click();}
  window.addEventListener('keydown',function(ev){
    if(ev.target?.matches?.('input, textarea, select, summary')) return;
    var k=ev.key;
    if(k==='h'||k==='H'){document.body.classList.toggle('scene');ev.preventDefault();}
    else if(k===' '){c('pause');ev.preventDefault();}
    else if(k==='ArrowLeft'){c('prev');ev.preventDefault();}
    else if(k==='ArrowRight'){c('next');ev.preventDefault();}
    else if(k==='Enter'&&ev.target.tagName!=='BUTTON'){var s=document.querySelector('#tapstart.resume #resume')||document.getElementById('start');if(s&&!s.disabled&&s.offsetWidth){s.click();ev.preventDefault();}}
    else if(k==='R'){c('reset');}
  });
})();

// v4 dreamy backgrounds: 12 scenes, crossfade every ~3.5 min, glowing sparkles
(function(){
  var w=document.getElementById('wrap'); if(!w) return;
  var N=12, cur=-1, a=document.createElement('div'), b=document.createElement('div'); a.className='dz'; b.className='dz';
  w.insertBefore(b,w.firstChild); w.insertBefore(a,w.firstChild);
  var sp=document.createElement('div'); sp.id='spk'; sp.style.display='none';
  for(var j=0;j<24;j++){var gl=document.createElement('b'),z=2+Math.random()*3; gl.className='gl'; gl.style.cssText='left:'+(Math.random()*98)+'%;top:'+(Math.random()*98)+'%;width:'+z+'px;height:'+z+'px;animation-delay:'+(-Math.random()*3)+'s;animation-duration:'+(1.2+Math.random()*2)+'s'; sp.appendChild(gl);}
  var hs=['#ffd36b','#7dffc4','#ff9f6b','#9be7ff','#ff6ba8'];
  for(var j=0;j<6;j++){var ob=document.createElement('p'),z=40+Math.random()*90;ob.className='orbx';ob.style.cssText='left:'+(Math.random()*90)+'%;top:'+(Math.random()*90)+'%;width:'+z+'px;height:'+z+'px;background:radial-gradient(circle,'+hs[j%5]+'aa 0%,'+hs[j%5]+'33 45%,transparent 70%);animation-delay:'+(-Math.random()*9)+'s;animation-duration:'+(7+Math.random()*6)+'s';sp.appendChild(ob);}
  for(var j=0;j<8;j++){var dm=document.createElement('p'),z=12+Math.random()*16;dm.className='dmx'+(j%3==0?' ht':'');dm.style.cssText='left:'+(Math.random()*94)+'%;top:'+(60+Math.random()*40)+'%;width:'+z+'px;height:'+z+'px;background:'+hs[j%5]+';color:'+hs[j%5]+';animation-delay:'+(-Math.random()*8)+'s;animation-duration:'+(6+Math.random()*5)+'s';sp.appendChild(dm);}
  w.insertBefore(sp,a.nextSibling);
  var front=a, back=b, t=0;
  var GR=['linear-gradient(175deg,#101c23 0%,#233a3c 50%,#382e25 100%)',
   'linear-gradient(180deg,#150705 0%,#5e2a17 52%,#c9743f 100%)',
   'linear-gradient(180deg,#1a0d24 0%,#5c2340 45%,#ef9a4e 78%,#f8dca4 100%)',
   'linear-gradient(180deg,#0e0518 0%,#33114f 48%,#7a2a6e 100%)',
   'linear-gradient(180deg,#0a1418 0%,#1d4a4a 52%,#4f7280 100%)',
   'linear-gradient(180deg,#070f0b 0%,#14301f 55%,#2f5c3a 100%)',
   'linear-gradient(180deg,#040a14 0%,#10233f 50%,#3a6a8a 100%)'];
  N=GR.length;
  function nxt(){ cur=(cur+1)%N; back.style.backgroundImage=GR[cur]; back.classList.add('on'); front.classList.remove('on'); var tmp=front; front=back; back=tmp; }
  nxt();
  window.DZNEXT=nxt;
  /* v20: ten photographed backgrounds, rotated on a fixed step through the file */
  let pendingBG='';
  window.DZBG=function(u){
    if(!u||u===pendingBG) return;
    pendingBG=u;
    const image=new Image();
    image.onload=()=>{
      if(pendingBG!==u) return;
      back.style.backgroundImage='url("'+u+'")';
      back.classList.add('on'); front.classList.remove('on');
      var tmp=front; front=back; back=tmp;
    };
    image.src=u;
  };
  if(DATA.bgs?.length) window.DZBG(DATA.bgs[0]);
})();

function blastOpts(){
  document.querySelectorAll('.opt').forEach(function(e){
    var ok=e.classList.contains('ok'), col=ok?['#6dff9c','#1fe06a','#d6ffe4','#ffe36b']:['#ff6b6b','#ff2d3a','#ffd0d0','#ff9a5a'];
    var r=e.getBoundingClientRect(), n=ok?16:9;
    for(var i=0;i<n;i++){
      var p=document.createElement('span'); p.className='bl'; var c=col[i%4], z=4+Math.random()*7;
      p.style.cssText='left:'+(10+Math.random()*80)+'%;top:'+(20+Math.random()*60)+'%;width:'+z+'px;height:'+z+'px;background:'+c+';box-shadow:0 0 8px '+c;
      e.appendChild(p);
      var ang=Math.random()*Math.PI*2, d=(ok?60:44)+Math.random()*(ok?80:50), dx=Math.cos(ang)*d*1.4, dy=Math.sin(ang)*d*.7;
      try{ p.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:'translate('+dx+'px,'+dy+'px) scale(.2)',opacity:0}],{duration:800+Math.random()*500,easing:'cubic-bezier(.1,.7,.3,1)',fill:'forwards'}).onfinish=function(){this.effect.target.remove()}; }catch(x){p.remove();}
    }
  });
}




/* ---- TBG glow background: swaying light beams + flowing glow lines + glitter ---- */
(function(){
  var w=document.getElementById('wrap'); if(!w) return;
  var c=document.createElement('canvas'); c.id='glow'; c.style.cssText='position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:1';
  var dz=w.querySelector('.dz'); var _d=w.querySelectorAll('.dz'); var _l=_d[_d.length-1]; if(_l) w.insertBefore(c,_l.nextSibling); else w.insertBefore(c,w.firstChild); var x=c.getContext('2d'), W=0,H=0;
  var S=0.5; function size(){ W=w.clientWidth||540; H=w.clientHeight||960; c.width=Math.round(W*S); c.height=Math.round(H*S); }
  size(); window.addEventListener('resize',function(){size(); if(window.__gt!==undefined) draw(window.__gt); if(window.__bt!==undefined) window.__blastAt(window.__bt);});
  var R=function(a,b){return a+Math.random()*(b-a);}, seed=function(i){var s=Math.sin(i*127.1+311.7)*43758.5453; return s-Math.floor(s);};
  var HUES=[172,192,49,112,286]; // indigo, teal-green, gold, rose, violet
  var beams=[],lines=[],gl=[];
  for(var i=0;i<7;i++) beams.push({x:seed(i)*1.2-0.1,sw:0.12+seed(i+9)*0.14,sp:0.18+seed(i+3)*0.22,ph:seed(i+5)*6.28,wd:0.05+seed(i+7)*0.08,h:HUES[i%5],len:0.75+seed(i+11)*0.5});
  for(var i=0;i<5;i++) lines.push({y:0.12+i*0.19,amp:0.03+seed(i+20)*0.05,fr:1.2+seed(i+22)*1.8,sp:0.25+seed(i+24)*0.35,ph:seed(i+26)*6.28,h:HUES[(i+1)%5]});
  for(var i=0;i<110;i++) gl.push({x:seed(i+40),y:seed(i+80),s:1.2+seed(i+120)*3.6,sp:0.5+seed(i+160)*1.6,ph:seed(i+200)*6.28,dr:0.01+seed(i+240)*0.03,h:HUES[i%5],star:seed(i+300)>0.55});
  var SPR={};
  function sprite(h,kind){ h=Math.round(h/20)*20%360; var k=kind+h; if(SPR[k]) return SPR[k]; var z=64,cv=document.createElement('canvas'); cv.width=cv.height=z; var q=cv.getContext('2d'), m=z/2;
    var rg=q.createRadialGradient(m,m,0,m,m,m); rg.addColorStop(0,'hsla('+h+',100%,95%,1)'); rg.addColorStop(0.18,'hsla('+h+',100%,80%,0.85)'); rg.addColorStop(0.5,'hsla('+h+',100%,60%,0.25)'); rg.addColorStop(1,'hsla('+h+',100%,60%,0)'); q.fillStyle=rg; q.fillRect(0,0,z,z);
    if(kind==='s'){ q.fillStyle='hsla('+h+',100%,92%,0.95)'; q.beginPath(); q.moveTo(m,2); q.quadraticCurveTo(m,m,m+4,m); q.quadraticCurveTo(m,m,m,z-2); q.quadraticCurveTo(m,m,m-4,m); q.quadraticCurveTo(m,m,m,2); q.fill(); q.beginPath(); q.moveTo(2,m); q.quadraticCurveTo(m,m,m,m-4); q.quadraticCurveTo(m,m,z-2,m); q.quadraticCurveTo(m,m,m,m+4); q.quadraticCurveTo(m,m,2,m); q.fill(); }
    SPR[k]=cv; return cv; }
  function star(px,py,r,a,h){ x.globalAlpha=a; var d=r*7; x.drawImage(sprite(h,'s'),px-d/2,py-d/2,d,d); }
  var Q=0;
  function draw(t){
    x.setTransform(1,0,0,1,0,0); x.clearRect(0,0,c.width,c.height); x.setTransform(S,0,0,S,0,0); x.globalCompositeOperation='lighter';
    var shift=(t*18)%360;
    // v23: the rays falling from the top stay (her instruction); the horizontal and diagonal
    // travelling glow stays out, and the hue no longer cycles.
    beams.forEach(function(b){
      var ang=Math.sin(t*b.sp+b.ph)*b.sw, ox=(b.x+0.06*Math.sin(t*b.sp*0.7+b.ph))*W, L=H*b.len, ex=ox+Math.tan(ang)*L+ (ang>0?1:-1)*0.1*W, wd=b.wd*W;
      var hh=b.h, g=x.createLinearGradient(ox,0,ex,L);
      g.addColorStop(0,'hsla('+hh+',100%,65%,0.34)'); g.addColorStop(0.5,'hsla('+hh+',100%,60%,0.14)'); g.addColorStop(1,'hsla('+hh+',100%,60%,0)');
      x.globalAlpha=0.55+0.45*Math.sin(t*0.6+b.ph); x.fillStyle=g; x.beginPath(); x.moveTo(ox-wd*0.12,0); x.lineTo(ox+wd*0.12,0); x.lineTo(ex+wd,L); x.lineTo(ex-wd,L); x.closePath(); x.fill();
    });
    // v19: the flowing glow lines and the diagonal streaks are gone from the whole file (the
    // request: nothing that sweeps across the frame). Beams, colour and static sparkles stay.
    // glitter
    gl.forEach(function(s){
      var tw=Math.pow(Math.max(0,Math.sin(t*s.sp*2+s.ph)),3), px=((s.x+Math.sin(t*0.1+s.ph)*0.015)%1)*W, py=((s.y-t*s.dr)%1+1)%1*H, hh=(s.h+shift*0.5)%360;
      if(s.star) star(px,py,s.s*(0.5+tw),0.15+0.85*tw,hh);
      else { x.globalAlpha=0.2+0.8*tw; var dd=s.s*4; x.drawImage(sprite(hh,'d'),px-dd/2,py-dd/2,dd,dd); }
    });
    x.globalAlpha=1;  x.globalCompositeOperation='source-over';
  }

  /* ---- reveal blast: glowing sparkle shower from the top to about mid-screen ---- */
  var bc=document.createElement('canvas'); bc.id='blast'; bc.style.cssText='position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:1';
  w.insertBefore(bc,c.nextSibling); var bx=bc.getContext('2d'), BP=[], BH=[45,45,320,190,285];
  for(var i=0;i<42;i++) BP.push({x:seed(i+500),d:seed(i+600)*2.6,sw:0.012+seed(i+800)*0.03,ph:seed(i+900)*6.28,sf:0.5+seed(i+950)*0.7,s:7+seed(i+1000)*8,h:BH[i%5],st:seed(i+1100)>0.5,life:4.2+seed(i+1200)*1.8,lf:0.8+seed(i+1300)*0.3});
  var bAnim=null;
  function bsize(){ bc.width=Math.round((w.clientWidth||540)*0.5); bc.height=Math.round((w.clientHeight||960)*0.5); }
  function bdraw(tb){ var Wc=bc.width,Hc=bc.height; bx.setTransform(1,0,0,1,0,0); bx.clearRect(0,0,Wc,Hc); bx.globalCompositeOperation='lighter';
    var lim=Hc*0.5, any=false;
    BP.forEach(function(p){ var tt=tb-p.d; if(tt<0||tt>p.life) return; any=true; var k=tt/p.life;
      var y=-14+lim*p.lf*k, px=(p.x+Math.sin(tt*p.sf+p.ph)*p.sw)*Wc;
      var fi=Math.min(1,k/0.18); fi=fi*fi*(3-2*fi); var fo=Math.min(1,(1-k)/0.4); fo=fo*fo*(3-2*fo);
      var tw=0.8+0.2*Math.sin(tt*2.2+p.ph), z=p.s*0.5;
      bx.globalAlpha=fi*fo*0.6*tw;
      if(p.st) bx.drawImage(sprite(p.h,'s'),px-z*1.7,y-z*1.7,z*3.4,z*3.4); else bx.drawImage(sprite(p.h,'d'),px-z*1.3,y-z*1.3,z*2.6,z*2.6);
    });
    bx.globalCompositeOperation='source-over'; bx.globalAlpha=1; return any; }
  bsize(); window.addEventListener('resize',function(){ bsize(); if(window.__bt!==undefined) bdraw(window.__bt); });
  window.GLOWBLAST=function(){};
  window.__blastAt=function(tb){ bsize(); bdraw(tb); };
  var gt=(location.search.match(/gt=([\d.]+)/)||[])[1];
  var bt=(location.search.match(/bt=([\d.]+)/)||[])[1]; if(bt!==undefined){ window.__bt=parseFloat(bt); document.body.classList.add('rv'); window.__blastAt(window.__bt); window.GLOWBLAST=function(){}; }
  if(gt!==undefined){ window.__gt=parseFloat(gt); draw(window.__gt); return; }
  var last=0,acc=0,cnt=0,wt=0,skip=0; (function loop(n){ requestAnimationFrame(loop); if(document.hidden) return; if(document.body.classList.contains('paper')) return; var dt=n-last; if(dt<66) return; last=n;
    if(skip>0){skip--; return;}
    draw(n/1000);
    if(dt<400){acc+=dt;cnt++;} if(cnt>=90){ var avg=acc/cnt; acc=0;cnt=0; if(avg>55&&Q<2) Q++; else if(avg>90) skip=1; }
  })(0);
})();
