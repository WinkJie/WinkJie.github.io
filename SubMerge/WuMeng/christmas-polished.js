'use strict';

const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d', {alpha: false});
const note = document.querySelector('#note');
const TAU = Math.PI * 2;
const colors = ['#fff4cc', '#ffbd77', '#f790a5', '#83f4c9', '#b4ffe6'];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mix = (a,b,t) => a + (b-a)*t;
function smooth(from,to,value) {
  const t = Math.max(0,Math.min(1,(value-from)/(to-from)));
  return t*t*(3-2*t);
}
const stars = Array.from({length: 640}, () => ({
  x:Math.random(), y:Math.random(), depth:Math.random(),
  size:.4+Math.random()**4*2.5, phase:Math.random()*TAU
}));
const dust = Array.from({length: 7300}, (_,i) => {
  const row = Math.random();
  const level = Math.floor(row*10);
  const branch = .53+.47*(row*10-level);
  const angle = i*2.399963;
  const a = Math.random()*TAU;
  const heartDepth = .52+Math.random()**.55*.48;
  return {
    angle, row, radius:(.008+.32*row)*branch*(.45+Math.random()*.55),
    orbit:.47+Math.random()*.39, size:.65+Math.random()**5*2.05,
    tint:i%9<5 ? 3+i%2 : i%3,
    hx:Math.sin(a)**3*.28*heartDepth,
    hy:-(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))*.015*heartDepth,
    hz:(Math.random()-.5)*.19
  };
});
const sprites = colors.map(color => {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 64;
  const brush = tile.getContext('2d');
  const light = brush.createRadialGradient(32,32,0,32,32,32);
  light.addColorStop(0,'#fffaf0');
  light.addColorStop(.17,color);
  light.addColorStop(.38,color+'66');
  light.addColorStop(1,color+'00');
  brush.fillStyle = light;
  brush.fillRect(0,0,64,64);
  return tile;
});
function glow(tint,x,y,r) {
  ctx.drawImage(sprites[tint],x-r,y-r,r*2,r*2);
}

let width,height,unit;
const sky = document.createElement('canvas');
function resize() {
  width = innerWidth;
  height = innerHeight;
  unit = Math.min(width,height);
  const ratio = Math.min(2,devicePixelRatio || 1);
  canvas.width = Math.round(width*ratio);
  canvas.height = Math.round(height*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  sky.width = width;
  sky.height = height;
  const brush = sky.getContext('2d');
  brush.fillStyle = '#030b12';
  brush.fillRect(0,0,width,height);
  for (const [x,y,r,color] of [[.13,.19,.67,'#123f5080'],[.85,.33,.75,'#124b3f70'],[.48,.99,.71,'#123b3b88']]) {
    const haze = brush.createRadialGradient(x*width,y*height,0,x*width,y*height,r*unit);
    haze.addColorStop(0,color);
    haze.addColorStop(1,'#030b1200');
    brush.fillStyle = haze;
    brush.fillRect(0,0,width,height);
  }
}
addEventListener('resize',resize);
resize();

function drawSky(time) {
  ctx.drawImage(sky,0,0);
  ctx.globalCompositeOperation = 'screen';
  for (let curtain=0;curtain<27;curtain++) {
    const fraction = curtain/26;
    ctx.globalAlpha = .018+Math.sin(fraction*Math.PI)*.061;
    ctx.strokeStyle = curtain<13 ? '#42f3bb' : '#71aaff';
    ctx.lineWidth = 1+unit*.0026;
    ctx.beginPath();
    for(let i=0;i<=76;i++) {
      const x=i/76;
      const fold=Math.sin(x*7.2-time*.32)+.37*Math.sin(x*16+time*.31);
      const y=height*(.18+.16*x+.097*fold+fraction*(.09+.05*Math.sin(x*9+time*.2)));
      ctx.lineTo(x*width,y);
    }
    ctx.stroke();
  }
  for (const star of stars) {
    const travel=(star.y+time*(.004+star.depth*.024))%1;
    const x=star.x*width+Math.sin(time*.45+star.phase)*star.depth*15;
    const y=travel*height;
    ctx.globalAlpha=(.24+.53*star.depth)*(.75+.25*Math.sin(time*1.5+star.phase));
    ctx.fillStyle=star.depth>.8?'#fff1c8':'#bdffec';
    ctx.fillRect(x,y,star.size,star.size);
    if(star.size>2) glow(0,x,y,star.size*3.9);
  }
  ctx.globalAlpha=1;
}

function drawComets(t,cx,cy) {
  const opacity=smooth(0,.5,t)*(1-smooth(3.5,4.6,t));
  if(opacity<=0) return;
  for(let side=0;side<2;side++) {
    const direction=side===0?-1:1;
    for(let i=100;i>=0;i--) {
      const trail=i/100;
      const f=smooth(.3,3.4,t-trail*1.1);
      const x=cx+direction*width*.57*(1-f);
      const y=cy+direction*unit*(.23*(1-f)+.21*Math.sin(f*Math.PI));
      ctx.globalAlpha=opacity*(1-trail)**1.5;
      ctx.fillStyle=colors[side===0?1:2];
      ctx.fillRect(x,y,2+2*(1-trail),2);
      if(i%5===0)glow(side===0?1:2,x,y,6+15*(1-trail)**2);
    }
  }
  ctx.globalAlpha=1;
}

function drawTree(t,cx,cy,formation,heart) {
  const spin=t*.62;
  const pulse=1+.024*Math.sin(t*3.1);
  const lean=Math.sin(t*.7)*.28;
  for (let i=0;i<dust.length;i++) {
    const p=dust[i];
    const angle=p.angle+spin;
    const depth=Math.sin(angle)*p.radius;
    const perspective=2/(2-depth);
    const orbitAngle=p.angle+t*(i%2?.83:-.69);
    const f=formation**(1+(i%6)*.11);
    const treeX=Math.cos(angle)*p.radius*perspective;
    const treeY=(p.row*.63-.30-depth*.19)*perspective;
    const ringX=Math.cos(orbitAngle)*p.orbit;
    const ringY=Math.sin(orbitAngle)*p.orbit*.38;
    const heartX=(p.hx*Math.cos(lean)+p.hz*Math.sin(lean))*pulse;
    const heartY=(p.hy-.015)*pulse;
    const x=cx+mix(mix(ringX,treeX,f),heartX,heart)*unit;
    const y=cy+mix(mix(ringY,treeY,f),heartY,heart)*unit;
    const tint=heart>.56 ? i%3 : p.tint;
    ctx.globalAlpha=(.50+.43*Math.sin(t*2+p.angle)**2)*smooth(2.3,4.5,t);
    ctx.fillStyle=colors[tint];
    ctx.fillRect(x,y,p.size,p.size);
    if(i%24===0) glow(tint,x,y,p.size*5.4);
  }
}

function drawOrnaments(t, cx, cy, opacity) {
  if (opacity <= 0) return;
  for (let i = 0; i < 48; i++) {
    const layer = .16 + i / 48 * .8;
    const angle = i * 2.399963 + t * .62;
    const radius = (.012 + .31 * layer) * unit;
    const depth = Math.sin(angle);
    const x = cx + Math.cos(angle) * radius;
    const y = cy + (layer * .63 - .30) * unit - depth * radius * .19;
    const pulse = .6 + .4 * Math.sin(t * 1.9 + i) ** 2;
    ctx.globalAlpha = opacity * pulse * (.65 + .32 * depth);
    glow(i % 2 ? 2 : 0, x, y, 6 + 6 * pulse);
    ctx.fillStyle = i % 2 ? '#ffb4ca' : '#fff2cc';
    ctx.beginPath();
    ctx.arc(x, y, 1.1 + 1.4 * pulse, 0, TAU);
    ctx.fill();
  }
}

function drawGarlands(t,cx,cy,opacity) {
  if(opacity<.01) return;
  for (let strand=0;strand<2;strand++) {
    for(let i=0;i<=420;i++) {
      const u=i/420;
      const theta=u*TAU*3.4+t*.62+strand*Math.PI;
      const r=(.012+.33*u)*unit;
      const x=cx+Math.cos(theta)*r;
      const y=cy+(u*.64-.30)*unit-Math.sin(theta)*r*.21;
      const wave=(.5+.5*Math.sin(u*32-t*4+strand))**5;
      ctx.globalAlpha=opacity*(.42+.51*wave);
      ctx.fillStyle=colors[strand];
      ctx.fillRect(x,y,1.3+wave*1.8,1.3+wave*1.8);
      if(i%7===0)glow(strand,x,y,4+wave*7);
    }
  }
  const y=cy-unit*.323;
  ctx.globalAlpha=opacity;
  glow(0,cx,y,unit*.095);
  ctx.fillStyle='#fff6df';
  ctx.beginPath();
  for(let i=0;i<10;i++){
    const a=i*TAU/10-Math.PI/2;
    const r=unit*(i%2?.013:.033);
    ctx.lineTo(cx+Math.cos(a)*r,y+Math.sin(a)*r);
  }
  ctx.closePath();
  ctx.fill();
}

let start;
function render(now) {
  start ??= now;
  const t=reducedMotion ? 19 : (now-start)/1000%25;
  const cx=width*.5, cy=height*.48;
  const heart=smooth(13.2,16.6,t);
  drawSky(t);
  drawComets(t,cx,cy);
  drawTree(t,cx,cy,smooth(3.5,7.6,t),heart);
  const treeLights = smooth(6.1,8.8,t)*(1-smooth(12.8,14.7,t));
  drawGarlands(t,cx,cy,treeLights);
  drawOrnaments(t,cx,cy,treeLights);
  ctx.globalAlpha=.88*Math.sin(smooth(2.8,4.2,t)*Math.PI);
  glow(0,cx,cy,unit*.25);
  if(t>22){
    ctx.globalCompositeOperation='source-over';
    ctx.globalAlpha=smooth(22,25,t);
    ctx.drawImage(sky,0,0);
  }
  ctx.globalCompositeOperation='source-over';
  ctx.globalAlpha=1;
  note.style.opacity=smooth(16.2,18,t)*(1-smooth(22,24.6,t));
  if(!reducedMotion) requestAnimationFrame(render);
}
requestAnimationFrame(render);
if(reducedMotion) addEventListener('resize',()=>requestAnimationFrame(render));
