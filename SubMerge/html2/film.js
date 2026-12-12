'use strict';

const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const nebula = document.querySelector('#nebula');
const dedication = document.querySelector('#dedication');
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
const particles = Array.from({length: 5500}, (_, i) => {
  const angle = i * 2.399963;
  const radius = .69 + Math.random() * .72;
  const a = Math.random() * TAU;
  const fill = Math.random() ** .36;
  return {
    angle, radius, band: (Math.random() - .5) * .16,
    x: 16 * Math.sin(a) ** 3 / 32 * fill,
    y: -(13 * Math.cos(a) - 5 * Math.cos(2*a) - 2 * Math.cos(3*a) - Math.cos(4*a)) / 32 * fill,
    z: (Math.random() - .5) * .27 * (1 - fill * .5),
    size: .58 + Math.random() ** 6 * 2.2,
    tone: i % 5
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

function drawPlanet(cx, cy, radius, alpha) {
  const surface = ctx.createLinearGradient(cx-radius, cy-radius, cx+radius, cy+radius);
  surface.addColorStop(0, '#bf91bd');
  surface.addColorStop(.38, '#33234c');
  surface.addColorStop(.8, '#080817');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = surface;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#c0a4ee96';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.globalAlpha = alpha * .55;
  flare(2, cx - radius*.68, cy - radius*.68, radius*.48);
}

function drawOrbit(t, cx, cy, visible, convergence, heart, finale) {
  const orbitSize = unit * .37;
  const heartSize = unit * .55;
  const turn = Math.sin(t * .62) * .68;
  const tilt = .24 + Math.sin(t * .42) * .12;
  const beat = 1 + Math.sin(t * 2.9) * .032;
  const spin = Math.cos(turn), side = Math.sin(turn);
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const a = p.angle + t * (i % 2 ? .56 : -.42);
    const r = p.radius * (1 - convergence * .48);
    const ringX = Math.cos(a) * r;
    const ringY = Math.sin(a) * r * .37 + p.band;
    const px = (ringX * Math.cos(tilt) - ringY * Math.sin(tilt)) * orbitSize;
    const py = (ringX * Math.sin(tilt) + ringY * Math.cos(tilt)) * orbitSize;
    const hx = (p.x * spin + p.z * side) * heartSize * beat;
    const hy = p.y * heartSize * beat;
    const x = cx + px * (1 - heart) + hx * heart;
    const y = cy + py * (1 - heart) + hy * heart - finale * unit * .035;
    const sparkle = .47 + .53 * Math.sin(p.angle + t * 1.9) ** 2;
    ctx.globalAlpha = visible * sparkle * (.46 + .4 * Math.sin(a) ** 2 + .1 * heart);
    ctx.fillStyle = palette[p.tone];
    const size = p.size * (1 + heart * .24);
    ctx.fillRect(x, y, size, size);
    if (i % 22 === 0) flare(p.tone, x, y, size * 5.8);
  }
}

function drawRibbons(t, cx, cy, opacity) {
  if (opacity < .01) return;
  ctx.lineWidth = 1.35;
  for (let strand = 0; strand < 2; strand++) {
    const lead = t * 1.75 + strand * Math.PI;
    for (let i = 0; i < 95; i++) {
      const u = i / 95;
      const a = lead - u * 4.6;
      const r = unit * (.28 + u * .21);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r * .42 + Math.cos(a) * r * .21;
      ctx.globalAlpha = opacity * (1 - u) ** 1.6;
      ctx.fillStyle = palette[strand * 3];
      ctx.fillRect(x, y, 1.5, 1.5);
      if (i % 4 === 0) flare(strand * 3, x, y, 9 * (1 - u) + 2);
    }
  }
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let start;
function render(now) {
  start ??= now;
  const elapsed = (now - start) / 1000;
  const t = reduced ? 15 : elapsed % 23;
  const visibility = fade(0, .8, t) * (1 - fade(20, 23, t));
  const approach = fade(0, 5.3, t);
  const rings = fade(3.1, 5.8, t);
  const heart = fade(9.2, 13.2, t);
  const finale = fade(13, 15, t);
  const cx = width * .5 + (1 - heart) * Math.sin(t * .38) * unit * .056;
  const cy = height * .44;
  const speed = Math.sin(approach * Math.PI) * .9;
  const travel = reduced ? 0 : t * .025 + approach * .65;
  nebula.style.transform = 'translate3d(' + Math.sin(t * .29) * 2 + '%,0,0) scale(' + (1 + approach * .13) + ')';
  ctx.clearRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'screen';
  drawStars(t, cx, cy, travel, speed);
  ctx.globalCompositeOperation = 'source-over';
  drawPlanet(cx, cy, unit * (.078 + approach * .083), rings * (1 - fade(8.1, 10.8, t)) * visibility);
  ctx.globalCompositeOperation = 'screen';
  drawOrbit(t, cx, cy, rings * visibility, fade(8, 11, t), heart, finale);
  drawRibbons(t, cx, cy, fade(6.4, 8, t) * (1 - fade(11.4, 14, t)) * visibility);
  ctx.globalAlpha = .94 * Math.sin(fade(9.1, 12.2, t) * Math.PI);
  flare(0, cx, cy, unit * .28);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  dedication.style.opacity = String(finale * visibility);
  if (!reduced) requestAnimationFrame(render);
}
requestAnimationFrame(render);
if (reduced) addEventListener('resize', () => requestAnimationFrame(render));
