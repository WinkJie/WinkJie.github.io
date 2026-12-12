'use strict';

const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const nebula = document.querySelector('#nebula');
const photosLayer = document.querySelector('#photos');
const TAU = Math.PI * 2;
const clamp = x => Math.min(1, Math.max(0, x));
function fade(a, b, t) {
  const x = clamp((t - a) / (b - a));
  return x * x * (3 - 2 * x);
}
const palette = ['#ffd1e6', '#ff82be', '#f6c5ff', '#a9cfff', '#fff2d2'];

function glow(color) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 80;
  const g = sprite.getContext('2d');
  const gradient = g.createRadialGradient(40, 40, 0, 40, 40, 40);
  gradient.addColorStop(0, '#fff6f5');
  gradient.addColorStop(.13, color + 'ed');
  gradient.addColorStop(.35, color + '55');
  gradient.addColorStop(1, color + '00');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 80, 80);
  return sprite;
}
const glows = palette.map(glow);
function flare(index, x, y, radius) {
  ctx.drawImage(glows[index], x - radius, y - radius, radius * 2, radius * 2);
}

const stars = Array.from({length: 1250}, () => ({
  x: Math.random() * 2 - 1, y: Math.random() * 2 - 1,
  depth: Math.random(), size: .45 + Math.random() ** 5 * 2.2,
  tone: Math.floor(Math.random() * palette.length)
}));
const particles = Array.from({length: 6800}, (_, i) => {
  const branch = i % 11;
  const row = Math.random();
  const y = (branch + row) / 11;
  const radius = (.025 + .46 * y) * (.48 + .52 * row ** 1.8);
  const angle = i * 2.399963;
  return {
    y, radius: radius * (.32 + Math.random() ** .35 * .7), angle,
    orbit: .59 + (i % 2) * .24 + Math.random() * .048,
    size: .53 + Math.random() ** 5 * 2.15, tone: i % 5
  };
});

let width, height, unit;
function resize() {
  width = innerWidth;
  height = innerHeight;
  unit = Math.min(width, height);
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);
resize();

function drawStars(t, cx, cy, travel, speed) {
  for (const star of stars) {
    const depth = .19 + ((star.depth - travel) % 1 + 1) % 1;
    const x = cx + star.x * width * .52 / depth;
    const y = cy + star.y * height * .54 / depth;
    if (x < -35 || x > width + 35 || y < -35 || y > height + 35) continue;
    const alpha = fade(.19, .32, depth) * (1 - fade(1.06, 1.19, depth));
    const size = star.size / Math.sqrt(depth);
    ctx.globalAlpha = alpha * (.36 + .35 * Math.sin(star.depth * 210 + t * 1.6) ** 2);
    ctx.fillStyle = palette[star.tone];
    ctx.fillRect(x, y, size, size);
    if (size > 2) flare(star.tone, x, y, size * 6);
    if (speed > .08 && size > .95) {
      ctx.globalAlpha *= speed * .68;
      ctx.strokeStyle = palette[star.tone];
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (x - cx) * speed * .09, y + (y - cy) * speed * .09);
      ctx.stroke();
    }
  }
}



const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const dialog = document.querySelector('#viewer');
const preview = document.querySelector('#preview');
const slots = (window.treePhotos || []).slice(0, 12).map((path, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ornament';
  button.hidden = true;
  button.setAttribute('aria-label', '查看第 ' + (i + 1) + ' 张照片');
  const image = new Image();
  image.alt = '';
  if (!path) return null;
  const samples = window.samplePhotos || [];
  if (samples.length) {
    image.addEventListener('error', () => { image.src = samples[i % samples.length]; }, {once:true});
  }
  image.src = path;
  button.append(image);
  button.onclick = () => {
    preview.src = image.src;
    dialog.showModal();
  };
  photosLayer.append(button);
  return {button, image, y:.31 + Math.floor(i / 3) * .16 + (i % 3) * .018, angle:i * 2.399963};
}).filter(Boolean);
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

let spin = 0;
let drag;
let started;
let last;
canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || drag || (!reduced && performance.now() - (started ?? performance.now()) < 6500)) return;
  drag = {id:event.pointerId, x:event.clientX};
  canvas.setPointerCapture(event.pointerId);
  canvas.style.cursor = 'grabbing';
});
canvas.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  spin += (event.clientX - drag.x) * .009;
  drag.x = event.clientX;
});
canvas.addEventListener('lostpointercapture', () => {
  drag = null;
  canvas.style.cursor = 'grab';
});

function project(cylinder, cx, top, scale, theta) {
  const depth = Math.sin(theta) * cylinder.radius;
  const perspective = 2.6 / (2.6 - depth);
  return {
    x: cx + Math.cos(theta) * cylinder.radius * scale * perspective,
    y: top + (cylinder.y * 1.16 - depth * .22) * scale * perspective,
    depth, perspective
  };
}

function renderTree(t, cx, top, scale, formation) {
  const zoom = 1 + fade(.7, 3.2, t) * .83;
  const middle = top + scale * .59;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const phase = p.angle + t * .56;
    const shape = project(p, cx, top, scale, p.angle + spin);
    const blend = formation ** (1 + (i % 7) * .16);
    const x = cx + (Math.cos(phase) * p.orbit * scale * zoom) * (1 - blend) + (shape.x - cx) * blend;
    const y = middle + (Math.sin(phase) * p.orbit * scale * .45 * zoom) * (1 - blend) + (shape.y - middle) * blend;
    const flicker = .58 + .42 * Math.sin(p.angle + t * 2) ** 2;
    ctx.globalAlpha = flicker * (.74 + .24 * shape.depth);
    ctx.fillStyle = palette[p.tone];
    const size = p.size * shape.perspective;
    ctx.fillRect(x,y,size,size);
    if (i % 22 === 0) flare(p.tone,x,y,size*5.7);
    if (i % 39 === 0 && formation < .96) {
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(phase);
      ctx.globalAlpha *= (1 - formation);
      ctx.beginPath();
      ctx.ellipse(0,0,size*4.8,size*2,0,0,TAU);
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawGarlands(t, cx, top, scale, intensity) {
  for (const strand of [0,1]) {
    for (let i = 0; i <= 360; i++) {
      const y = i / 360;
      const theta = y * TAU * 3.25 + spin + strand * Math.PI;
      const p = project({y, radius:.02+.45*y},cx,top,scale,theta);
      const pulse = Math.cos(y * 22 + t * 3 - strand) ** 8;
      ctx.globalAlpha = intensity * (.35 + pulse * .58) * (.7 + p.depth * .45);
      ctx.fillStyle = strand ? '#ffaad6' : '#fff2d2';
      ctx.fillRect(p.x,p.y,1.3 + pulse,1.3 + pulse);
      if (i % 7 === 0) flare(strand ? 1 : 4,p.x,p.y,5 + pulse * 5);
    }
  }
  ctx.globalAlpha = intensity;
  const y = top - scale * .045;
  flare(4,cx,y,scale*.15);
  ctx.fillStyle = '#fff3df';
  ctx.beginPath();
  for(let i=0;i<10;i++){
    const r=scale*(i%2 ? .013 : .037);
    const a=i*TAU/10-Math.PI/2;
    ctx.lineTo(cx+Math.cos(a)*r,y+Math.sin(a)*r);
  }
  ctx.closePath();
  ctx.fill();
}

function placePhotos(t, cx, top, scale) {
  const visibility = fade(7.6,9,t);
  for (const slot of slots) {
    const p = project({y:slot.y,radius:.045+.425*slot.y},cx,top,scale,slot.angle+spin);
    slot.button.hidden = visibility <= 0 || !slot.image.naturalWidth || p.depth < -.035;
    if (slot.button.hidden) continue;
    slot.button.style.left = p.x+'px';
    slot.button.style.top = p.y+'px';
    slot.button.style.width = Math.max(27,scale*.101)+'px';
    slot.button.style.opacity = visibility * fade(-.035,.062,p.depth);
    slot.button.style.zIndex = Math.round(100+p.depth*100);
    slot.button.style.transform = 'translate(-50%,0) rotate('+Math.sin(t*1.3+slot.angle)*8+'deg) scale('+p.perspective+')';
  }
}

const code = document.querySelector('#code');
const title = document.querySelector('#wish-title');
const wish = document.querySelector('#wish-copy');
const copy = [
  [code, 'const christmas = new Constellation();\nchristmas.gather(stardust);\nchristmas.hang(memories);\nchristmas.shine();', 4.8,34],
  [title,'Merry Christmas',8,13],
  [wish,'愿这一夜，星光落进你的窗。\n愿每一份想念，都有地方发亮。',9.4,18]
];
const highlightedCode = Array.from(copy[0][1].matchAll(/[A-Za-z_$][\w$]*|[^\w$]+/g), match => {
  const [text] = match;
  const next = copy[0][1][match.index + text.length];
  const color = text === 'const' || text === 'new' ? '#569cd6'
    : text === 'Constellation' ? '#4ec9b0'
    : /^[a-z]/.test(text) ? (next === '(' ? '#dcdcaa' : '#9cdcfe')
    : null;
  return {text, color};
});
let typed = [-1,-1,-1];
function render(now) {
  started ??= now;
  const t = reduced ? 20 : (now-started)/1000;
  const dt = Math.min(.05,(now-(last??now))/1000);
  last = now;
  if (!drag && !reduced) spin += dt*.41;
  const formation = fade(2.1,7.3,t);
  const landscape = width/height > 1.25;
  const cx = width*(.5-.017*formation*(landscape?1:0));
  const scale = Math.min(width*.9,height*(landscape?.63:.51));
  const top = height*(landscape?.125:.18);
  const cy = top + scale*.55;
  const approach = fade(.7,4.3,t);
  nebula.style.transform = 'translate3d('+Math.sin(t*.16)*2+'%,0,0) scale('+(1+approach*.12)+')';
  ctx.clearRect(0,0,width,height);
  ctx.globalCompositeOperation = 'screen';
  drawStars(t,cx,cy,t*.034+approach*.55,Math.sin(approach*Math.PI)*.94);
  ctx.globalAlpha = (1-formation)*.9;
  flare(0,cx,cy,unit*(.15+.12*Math.sin(approach*Math.PI)));
  renderTree(t,cx,top,scale,formation);
  drawGarlands(t,cx,top,scale,fade(6.4,8.8,t));
  ctx.globalAlpha=1;
  ctx.globalCompositeOperation='source-over';
  placePhotos(t,cx,top,scale);
  for (const [i,[element,content,begin,rate]] of copy.entries()) {
    const count = Math.min(content.length,Math.max(0,Math.floor((t-begin)*rate)));
    if(count===typed[i]) continue;
    if (element === code) {
      const fragment = document.createDocumentFragment();
      let remaining = count;
      for (const token of highlightedCode) {
        if (remaining === 0) break;
        const text = token.text.slice(0, remaining);
        remaining -= text.length;
        if (token.color) {
          const span = document.createElement('span');
          span.style.color = token.color;
          span.textContent = text;
          fragment.append(span);
        } else {
          fragment.append(text);
        }
      }
      element.replaceChildren(fragment);
    } else {
      element.textContent = content.slice(0,count);
    }
    typed[i]=count;
  }
  requestAnimationFrame(render);
}
requestAnimationFrame(render);
