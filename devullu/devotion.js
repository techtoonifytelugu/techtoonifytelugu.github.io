(function(){
var cv=document.getElementById('cricket-action');if(!cv)return;var c=cv.getContext('2d'),W=960,H=400;
var P=[],S=[];var rnd=Math.random;
for(var i=0;i<26;i++)P.push({x:rnd()*W,y:rnd()*H,r:5+rnd()*7,v:14+rnd()*22,sw:rnd()*6.28,sp:.6+rnd()*1.2,rot:rnd()*6.28,col:['#ff9d1c','#ffc533','#ff6a13','#ffd86b'][i%4]});
for(var j=0;j<40;j++)S.push({x:rnd()*W,y:rnd()*H,v:10+rnd()*25,r:1+rnd()*2,ph:rnd()*6.28});
function petal(x,y,r,rot){c.save();c.translate(x,y);c.rotate(rot);c.beginPath();c.moveTo(0,-r);c.quadraticCurveTo(r*.9,0,0,r);c.quadraticCurveTo(-r*.9,0,0,-r);c.fill();c.restore();}
function mandala(cx,cy,R,t){
 for(var L=0;L<4;L++){var n=8+L*4,rr=R*(1-L*.2),dir=L%2?-1:1;
  for(var k=0;k<n;k++){var a=dir*t*(.12+L*.04)+k*6.2832/n;c.save();c.translate(cx,cy);c.rotate(a);
   c.beginPath();c.moveTo(0,-rr*.25);c.quadraticCurveTo(rr*.22,-rr*.62,0,-rr);c.quadraticCurveTo(-rr*.22,-rr*.62,0,-rr*.25);
   c.fillStyle='rgba('+(255-L*10)+','+(170+L*18)+','+(40+L*20)+','+(.16+.05*L)+')';c.fill();c.strokeStyle='rgba(255,224,140,.75)';c.lineWidth=1.6;c.stroke();c.restore();}}
 var g=c.createRadialGradient(cx,cy,2,cx,cy,R*.3);g.addColorStop(0,'rgba(255,245,200,.95)');g.addColorStop(1,'rgba(255,170,40,0)');c.fillStyle=g;c.beginPath();c.arc(cx,cy,R*.3,0,6.2832);c.fill();
 c.strokeStyle='rgba(255,224,140,.6)';c.lineWidth=2;for(var q=1;q<=3;q++){c.beginPath();c.arc(cx,cy,R*(.3+q*.24)*1.0,0,6.2832);c.setLineDash([4,10]);c.lineDashOffset=-t*8*q;c.stroke();}c.setLineDash([]);}
function diya(x,y,t,s){
 c.save();c.translate(x,y);
 var fl=1+.12*Math.sin(t*9+x)+.06*Math.sin(t*17+x*2);
 var g=c.createRadialGradient(0,-22*s,2,0,-22*s,70*s*fl);g.addColorStop(0,'rgba(255,200,90,.65)');g.addColorStop(1,'rgba(255,120,20,0)');c.fillStyle=g;c.beginPath();c.arc(0,-22*s,70*s*fl,0,6.2832);c.fill();
 c.beginPath();c.moveTo(-34*s,-8*s);c.quadraticCurveTo(0,28*s,34*s,-8*s);c.quadraticCurveTo(0,-2*s,-34*s,-8*s);c.fillStyle='#b9741f';c.fill();c.strokeStyle='#ffd27a';c.lineWidth=2;c.stroke();
 c.save();c.translate(0,-10*s);c.scale(1,fl);c.beginPath();c.moveTo(0,-34*s);c.quadraticCurveTo(15*s,-14*s,0,0);c.quadraticCurveTo(-15*s,-14*s,0,-34*s);
 var fg=c.createLinearGradient(0,-34*s,0,0);fg.addColorStop(0,'#fff6c8');fg.addColorStop(.5,'#ffb52e');fg.addColorStop(1,'#ff6a13');c.fillStyle=fg;c.fill();c.restore();c.restore();}
var T0=performance.now(),last=0;
function frame(now){
 requestAnimationFrame(frame);if(now-last<33)return;last=now;var t=(now-T0)/1000;
 var bg=c.createLinearGradient(0,0,0,H);bg.addColorStop(0,'#2a0b2e');bg.addColorStop(.55,'#4a1608');bg.addColorStop(1,'#1d0805');c.fillStyle=bg;c.fillRect(0,0,W,H);
 S.forEach(function(s){var a=.35+.35*Math.sin(t*2+s.ph);c.fillStyle='rgba(255,230,160,'+a+')';var y=(s.y-t*s.v)%H;if(y<0)y+=H;c.beginPath();c.arc(s.x,y,s.r,0,6.2832);c.fill();});
 mandala(W/2,H*.5,165,t);
 [110,300,660,850].forEach(function(x,i){diya(x,H-48+Math.sin(t*1.5+i)*0,t+i,1)});
 [W/2-130,W/2+130].forEach(function(x,i){diya(x,H-30,t+i*2,.8)});
 P.forEach(function(p){var y=(p.y+t*p.v)%(H+20)-10,x=p.x+Math.sin(t*p.sp+p.sw)*28;c.fillStyle=p.col;c.globalAlpha=.85;petal(x,y,p.r,p.rot+t*p.sp);c.globalAlpha=1;});
 var vg=c.createLinearGradient(0,0,0,H);vg.addColorStop(0,'rgba(0,0,0,.25)');vg.addColorStop(.2,'rgba(0,0,0,0)');vg.addColorStop(.85,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.35)');c.fillStyle=vg;c.fillRect(0,0,W,H);
}
requestAnimationFrame(frame);
})();
