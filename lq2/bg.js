/* lq2 nebula background: procedural, no assets.
   Plain URL = nebula. ?bg=classic keeps the old photo look. */
(function(){
  var qs=new URLSearchParams(location.search);
  if((qs.get('bg')||'').toLowerCase()==='classic') return;
  var cv=document.createElement('canvas');
  cv.id='bgfx';
  document.body.insertBefore(cv,document.body.firstChild);
  document.body.classList.add('bgneb');
  var ctx=cv.getContext('2d');
  var w=0,h=0,dpr=1;
  var stars=[],dust=[],neb=[],rays=[];
  function rnd(a,b){return a+Math.random()*(b-a);}
  function build(){
    dpr=Math.min(devicePixelRatio||1,2);
    w=cv.width=Math.round(innerWidth*dpr);
    h=cv.height=Math.round(innerHeight*dpr);
    cv.style.width=innerWidth+'px'; cv.style.height=innerHeight+'px';
    stars=[];dust=[];neb=[];rays=[];
    for(var L=0;L<3;L++){
      var n=[260,170,90][L];
      for(var i=0;i<n;i++) stars.push({x:Math.random(),y:Math.random(),r:rnd(.4,1.5)*(L+1)*.5,ph:rnd(0,6.28),sp:rnd(.0002,.0012)*(L+1),z:(L+1)/3});
    }
    for(var i=0;i<70;i++) dust.push({x:Math.random(),y:Math.random(),r:rnd(.6,2.1),ph:rnd(0,6.28),sp:rnd(.10,.40),hue:rnd(180,320)});
    var hues=[[214,268],[236,196],[286,318],[196,236],[262,206],[226,300]];
    for(var i=0;i<9;i++){
      var hs=hues[i%hues.length];
      neb.push({x:rnd(-.05,1.05),y:rnd(.0,1.0),r:rnd(.42,.85),h1:hs[0],h2:hs[1],
        ph:rnd(0,6.28),sx:rnd(.00004,.00010),sy:rnd(.00003,.00008),a:rnd(.20,.36)});
    }
    for(var i=0;i<3;i++) rays.push({x:rnd(.05,.95),ang:rnd(-.22,.22),wid:rnd(.10,.22),len:rnd(.55,.85),ph:rnd(0,6.28),hue:rnd(206,282),a:rnd(.022,.040)});
  }
  function draw(t){
    ctx.setTransform(1,0,0,1,0,0);
    /* deep space base */
    var g=ctx.createLinearGradient(0,0,w*0.35,h);
    g.addColorStop(0,'#05060f');
    g.addColorStop(.45,'#0a0b1e');
    g.addColorStop(1,'#050411');
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    /* nebula clouds */
    ctx.globalCompositeOperation='lighter';
    for(var i=0;i<neb.length;i++){
      var n=neb[i];
      var cx=(n.x+Math.sin(t*n.sx+n.ph)*.05)*w;
      var cy=(n.y+Math.cos(t*n.sy+n.ph*1.3)*.04)*h;
      var rr=n.r*Math.min(w,h)*(1+.06*Math.sin(t*.00013+n.ph));
      var rg=ctx.createRadialGradient(cx,cy,0,cx,cy,rr);
      rg.addColorStop(0,'hsla('+n.h1+',92%,62%,'+(n.a*(0.85+0.15*Math.sin(t*.00021+n.ph)))+')');
      rg.addColorStop(.45,'hsla('+n.h2+',88%,52%,'+(n.a*.45)+')');
      rg.addColorStop(1,'hsla('+n.h2+',88%,50%,0)');
      ctx.fillStyle=rg;ctx.fillRect(0,0,w,h);
    }
    /* colour counter-glows for depth */
    var g1=ctx.createRadialGradient(w*.18,h*.22,0,w*.18,h*.22,Math.max(w,h)*.55);
    g1.addColorStop(0,'hsla(178,90%,58%,.13)');g1.addColorStop(1,'hsla(178,90%,58%,0)');
    ctx.fillStyle=g1;ctx.fillRect(0,0,w,h);
    var g2=ctx.createRadialGradient(w*.86,h*.78,0,w*.86,h*.78,Math.max(w,h)*.5);
    g2.addColorStop(0,'hsla(28,92%,60%,.09)');g2.addColorStop(1,'hsla(28,92%,60%,0)');
    ctx.fillStyle=g2;ctx.fillRect(0,0,w,h);
    /* volumetric rays */
    for(var i=0;i<rays.length;i++){
      var R=rays[i];
      var a=R.ang+Math.sin(t*.00009+R.ph)*.06;
      var x0=R.x*w, y0=-h*.15;
      var x1=x0+Math.sin(a)*R.len*h*1.4, y1=y0+Math.cos(a)*R.len*h*1.4;
      var wd=R.wid*w;
      var lg=ctx.createLinearGradient(x0,y0,x1,y1);
      lg.addColorStop(0,'hsla('+R.hue+',100%,88%,'+(R.a*2.1)+')');
      lg.addColorStop(.45,'hsla('+R.hue+',100%,80%,'+(R.a*.9)+')');
      lg.addColorStop(1,'hsla('+R.hue+',100%,70%,0)');
      ctx.strokeStyle=lg;
      for(var p=0;p<3;p++){
        ctx.filter='blur('+(p*26+18)+'px)';
        ctx.lineWidth=wd*(p?1.9-p*.45:1.1);
        ctx.globalAlpha=1;
        ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
      }
      ctx.filter='none';
    }
    /* stars, parallax */
    for(var i=0;i<stars.length;i++){
      var s=stars[i];
      var yy=((s.y+t*.000006*s.z)%1+1)%1;
      var xx=(s.x+Math.sin(t*.00002+s.ph)*.004*s.z+1)%1;
      var tw=.45+.55*Math.abs(Math.sin(t*s.sp*2+s.ph));
      ctx.globalAlpha=tw*(.35+.65*s.z);
      ctx.fillStyle='hsl('+(200+Math.floor(s.ph*18))+',85%,'+(88+6*s.z)+'%)';
      ctx.beginPath();ctx.arc(xx*w,yy*h,s.r*dpr*.9,0,6.2832);ctx.fill();
    }
    /* dust */
    for(var i=0;i<dust.length;i++){
      var d=dust[i];
      var yy=((d.y-t*.000035*d.sp)%1+1)%1;
      var xx=d.x+Math.sin(t*.0004*d.sp+d.ph)*.02;
      ctx.globalAlpha=(.18+.42*Math.abs(Math.sin(t*.0011+d.ph)))*.9;
      ctx.fillStyle='hsla('+d.hue+',100%,82%,1)';
      ctx.beginPath();ctx.arc(xx*w,yy*h,d.r*dpr,0,6.2832);ctx.fill();
    }
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    /* vignette: keeps text readable */
    var vg=ctx.createRadialGradient(w*.5,h*.46,Math.min(w,h)*.18,w*.5,h*.5,Math.max(w,h)*.78);
    vg.addColorStop(0,'rgba(0,0,0,0)');
    vg.addColorStop(.62,'rgba(2,3,10,.34)');
    vg.addColorStop(1,'rgba(1,2,8,.86)');
    ctx.fillStyle=vg;ctx.fillRect(0,0,w,h);
    /* top and bottom scrim so the brand and options stay crisp */
    var tg=ctx.createLinearGradient(0,0,0,h*.26);
    tg.addColorStop(0,'rgba(2,3,10,.66)');tg.addColorStop(1,'rgba(2,3,10,0)');
    ctx.fillStyle=tg;ctx.fillRect(0,0,w,h*.26);
    var bg=ctx.createLinearGradient(0,h*.18,0,h);
    bg.addColorStop(0,'rgba(2,3,10,0)');bg.addColorStop(.6,'rgba(2,3,10,.34)');bg.addColorStop(1,'rgba(2,3,10,.80)');
    ctx.fillStyle=bg;ctx.fillRect(0,h*.18,w,h*.82);
  }
  var raf=0,last=0;
  function frame(now){
    raf=0;
    if(document.hidden) return;
    if(!last) last=now;
    if(now-last>33){ last=now; draw(now); }
    raf=requestAnimationFrame(frame);
  }
  function start(){ if(!raf) raf=requestAnimationFrame(frame); }
  function stop(){ if(raf) cancelAnimationFrame(raf); raf=0; }
  addEventListener('resize',function(){ build(); draw(performance.now()); });
  document.addEventListener('visibilitychange',function(){ document.hidden?stop():start(); });
  build(); draw(performance.now()); start();
})();
