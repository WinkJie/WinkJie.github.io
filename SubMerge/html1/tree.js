'use strict';
const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d', { alpha: false });
const TAU = Math.PI * 2;
const random = Math.random;
const lerp = (a, b, t) => a + (b - a) * t;
function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function sprite(color) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 64;
  const brush = tile.getContext('2d');
  const grad = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#fff7ee');
  grad.addColorStop(.12, color + 'ff');
  grad.addColorStop(.38, color + '60');
  grad.addColorStop(1, color + '00');
  brush.fillStyle = grad;
  brush.fillRect(0, 0, 64, 64);
  return tile;
}
const lights = ['#ffa4ca', '#efd0ff', '#ffce82', '#8ab5ff', '#e985ff'].map(sprite);
const petal = document.createElement('canvas');
petal.width = petal.height = 144;
const ink = petal.getContext('2d');
ink.scale(3, 3);
const fill = ink.createLinearGradient(7, 9, 35, 40);
fill.addColorStop(0, '#ffe6f4');
fill.addColorStop(.45, '#f68ebc');
fill.addColorStop(1, '#862666');
ink.fillStyle = fill;
ink.beginPath();
ink.moveTo(23, 42);
ink.bezierCurveTo(17, 33, 2, 26, 8, 12);
ink.bezierCurveTo(13, 1, 23, 4, 27, 11);
ink.bezierCurveTo(34, 4, 44, 13, 40, 24);
ink.bezierCurveTo(37, 33, 28, 36, 23, 42);
ink.fill();

const stars = Array.from({ length: 950 }, () => ({
  x: random(), y: random(), phase: random() * TAU, size: .4 + random() ** 4 * 2.8
}));
const particles = Array.from({ length: 6800 }, (_, i) => {
  const ring = i < 780;
  const t = ring ? i / 780 : random() ** .73;
  const theta = ring ? t * TAU * 5.1 : random() * TAU;
  const radius = (.006 + .405 * t) * (ring ? 1.02 : .19 + random() ** .58 * .81);
  return {
    x: Math.cos(theta) * radius, y: (t - .48) * 1.05, z: Math.sin(theta) * radius,
    disk: (i % 2 ? .86 : .64) + (random() - .5) * .115, arm: (i % 4) * Math.PI / 2 + (random() - .5) * .78,
    drift: (random() - .5) * .29, phase: random() * TAU, delay: random() * 2.4,
    size: .6 + random() ** 3.2 * 3.3,
    color: ring || i % 3 === 0 ? 1 : 0,
    isPetal: !ring && i % 7 === 0
  };
});
const layer = document.getElementById('photos');
const dialog = document.getElementById('viewer');
const preview = document.getElementById('preview');
const photos = (window.treePhotos || []).slice(0, 12).map((path, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ornament';
  button.hidden = true;
  button.setAttribute('aria-label', '查看第 ' + (i + 1) + ' 张照片');
  const image = new Image();
  image.alt = '';
  const fallbacks = window.samplePhotos || [];
  if (fallbacks.length) {
    image.addEventListener('error', () => {
      image.src = fallbacks[i % fallbacks.length];
    }, { once: true });
  }
  if (path) image.src = path;
  button.append(image);
  button.addEventListener('click', () => {
    preview.src = image.src;
    dialog.showModal();
  });
  layer.append(button);
  const y = .30 + (i % 4) * .16 + Math.floor(i / 4) * .065;
  return { image, button, y, angle: i * 2.4 + .2, tilt: i % 2 ? .13 : -.13 };
});
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});

let width, height, scale, pixelRatio;
function resize() {
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  pixelRatio = Math.min(Math.max(2, window.devicePixelRatio || 1), Math.max(1, 4096 / Math.max(width, height)));
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  ctx.setTransform(canvas.width / Math.max(1, width), 0, 0, canvas.height / Math.max(1, height), 0, 0);
  scale = Math.min(width * .99, height * .78);
  layer.style.setProperty('--photo-width', Math.max(25, scale * .081) + 'px');
}
window.addEventListener('resize', resize);
resize();

function haze(x, y, radius, color) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, '#00000000');
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}
function light(image, x, y, diameter) {
  ctx.drawImage(image, x - diameter / 2, y - diameter / 2, diameter, diameter);
}
function hangPhotos(time, rotation, visibility) {
  for (const {image, button, y, angle, tilt} of photos) {
    const r = .045 + y * .35;
    const depth = Math.sin(angle + rotation) * r;
    button.hidden = !image.naturalWidth || depth < -.04 || time < 4.4 || visibility < .08;
    if (button.hidden) continue;
    const perspective = 2.3 / (2.3 - depth);
    const x = width / 2 + Math.cos(angle + rotation) * r * scale * perspective;
    const top = height * .48 + ((y - .48) * 1.05 - depth * .14) * scale * perspective;
    button.style.left = x + 'px';
    button.style.top = top + 'px';
    button.style.opacity = smooth(-.04, .08, depth) * smooth(4.4, 5.3, time) * visibility;
    button.style.zIndex = Math.round((1 + depth) * 1000);
    button.style.transform = 'translateX(-50%) rotate(' +
      (tilt + Math.sin(time * 1.4 + angle) * .035) + 'rad) scale(' + perspective + ')';
  }
}

function drawRibbon(cx, cy, rotation, visibility) {
  ctx.globalAlpha = visibility * .72;
  ctx.strokeStyle = '#ffe1ef';
  ctx.shadowColor = '#ff89c5';
  ctx.shadowBlur = scale * .013;
  ctx.lineWidth = Math.max(.85, scale * .0034);
  ctx.beginPath();
  for (let i = 0; i <= 260; i++) {
    const t = i / 260;
    const angle = t * TAU * 3.2 - rotation;
    const radius = scale * (.014 + t * .345);
    ctx.lineTo(cx + Math.cos(angle) * radius, cy + (t - .48) * 1.05 * scale + Math.sin(angle) * radius * .16);
  }
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i <= 110; i++) {
    const a = i / 110 * TAU;
    const x = 16 * Math.sin(a) ** 3;
    const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
    ctx.lineTo(cx + x * scale * .0026, Math.max(cy - scale * .56, scale * .086) - y * scale * .0026);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}
function drawOrbitRings(cx, cy, time, opacity, zoom) {
  const angle = -.13 + time * .073;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.scale(zoom, zoom * .54);
  for (const radius of [.63, .66, .84, .87]) {
    ctx.globalAlpha = opacity * .54;
    ctx.strokeStyle = '#ff91c7';
    ctx.shadowColor = '#ed399c';
    ctx.shadowBlur = scale * .009;
    ctx.lineWidth = Math.max(.7, scale * .00185);
    ctx.beginPath();
    ctx.arc(0, 0, scale * radius, 0, TAU);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffc3e4';
    for (let i = 0; i < 140; i++) {
      const theta = i / 140 * TAU + time * (radius < .7 ? .2 : -.27);
      const distance = scale * (radius + .014);
      const x = distance * Math.cos(theta);
      const y = distance * Math.sin(theta);
      ctx.fillRect(x, y, i % 5 === 0 ? 4 : 1, i % 5 === 0 ? 5 : 2);
    }
  }
  ctx.restore();
}
function drawApproach(cx, cy, time, opacity) {
  if (opacity <= 0) return;
  ctx.strokeStyle = '#fda2d0';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 95; i++) {
    const a = i * 2.39996;
    const offset = (time * 1.45 + i * .017) % 1;
    const distance = offset ** 2 * scale * 1.45;
    ctx.globalAlpha = opacity * (.08 + offset * .23);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * distance * .29, cy + Math.sin(a) * distance * .39);
    ctx.quadraticCurveTo(cx + Math.cos(a + .15) * distance, cy + Math.sin(a + .15) * distance * .61,
      cx + Math.cos(a + .34) * distance * 1.9, cy + Math.sin(a + .34) * distance);
    ctx.stroke();
  }
}
let heldAngle = 0;
let drag = null;
canvas.style.cursor = 'grab';
canvas.style.touchAction = 'none';

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || drag || start === undefined) return;
  const time = (performance.now() - start) / 1000;
  if (time < 4.4) return;
  drag = { id: event.pointerId, x: event.clientX, time };
  canvas.setPointerCapture(event.pointerId);
  canvas.style.cursor = 'grabbing';
});
canvas.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  heldAngle += (event.clientX - drag.x) * .009;
  drag.x = event.clientX;
});
canvas.addEventListener('lostpointercapture', event => {
  if (drag?.id !== event.pointerId) return;
  heldAngle -= ((performance.now() - start) / 1000 - drag.time) * .3;
  drag = null;
  canvas.style.cursor = 'grab';
});
let start;
function drawDeepSpace(time, formed) {
  const shortSide = Math.min(width, height);
  const centerX = width * .5;
  const centerY = height * .47;
  ctx.fillStyle = '#020105';
  ctx.fillRect(0, 0, width, height);
  haze(width * (.18 + .047 * Math.sin(time * .18)), height * .22, shortSide * .59, '#42194c74');
  haze(width * (.81 + .042 * Math.cos(time * .14)), height * .55, shortSide * .64, '#19184481');
  haze(centerX, centerY, shortSide * .42, '#020106e8');

  const focalLength = shortSide * .47;
  for (let i = 0; i < stars.length; i++) {
    const star = stars[i];
    const depth = .23 + (star.phase / TAU + 1 - (time * (.028 + .04 * (1 - formed))) % 1) % 1;
    const parallax = focalLength / depth;
    const x = centerX + (star.x - .5) * parallax * 3.7 + Math.sin(time * .14) * 13 / depth;
    const y = centerY + (star.y - .5) * parallax * 2.7 + Math.cos(time * .11) * 9 / depth;
    const distance = Math.hypot(x - centerX, (y - centerY) * 1.24) / shortSide;
    const opacity = smooth(.06, .24, distance) * smooth(.23, .36, depth) *
      (1 - smooth(1.10, 1.23, depth));
    if (opacity <= .01 || x < -8 || x > width + 8 || y < -8 || y > height + 8) continue;
    const size = Math.min(2.6, Math.max(.65, star.size * .54 / depth));
    ctx.globalAlpha = opacity * (.24 + .42 * (.5 + .5 * Math.sin(time * 1.1 + star.phase)));
    ctx.fillStyle = i % 3 === 0 ? '#b9c6ff' : '#ffe4fa';
    if (i % 23 === 0 && depth < .59) light(lights[1], x, y, size * 4.5);
    ctx.fillRect(x - size * .5, y - size * .5, size, size);
  }
  ctx.globalAlpha = 1;
}

function render(now) {
  if (start === undefined) start = now;
  const time = (now - start) / 1000;
  const formed = smooth(1.7, 4.2, time);
  const zoom = 1 + smooth(.55, 2.15, time) * 1.2;
  const burst = smooth(8.55, 10.55, time) * (1 - smooth(10.95, 14.4, time));
  const finish = smooth(14.8, 17.0, time);
  const cx = width / 2;
  const cy = height * .48;
  drawDeepSpace(time, formed);
  drawOrbitRings(cx, cy, time, 1 - smooth(.85, 2.2, time), zoom);
  drawApproach(cx, cy, time, smooth(.8, 1.75, time) * (1 - smooth(2.0, 3.25, time)));
  ctx.globalAlpha = .86 * (1 - formed);
  light(lights[0], cx, cy, scale * (.19 + smooth(.8, 2.0, time) * .17));
  light(lights[1], cx, cy, scale * (.12 + formed * .14));

  const rotation = (drag?.time ?? time) * .3 + heldAngle;
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  ctx.globalCompositeOperation = 'screen';
  let particleIndex = 0;
  for (const p of particles) {
    particleIndex++;
    const mix = smooth(1.45 + p.delay * .3, 3.12 + p.delay * .48, time);
    const orbit = p.phase + time * (.69 + p.disk * .5);
    const flat = Math.sin(orbit) * p.disk;
    const wide = Math.cos(orbit) * p.disk;
    const depth = (p.z * cos - p.x * sin) * mix;
    const perspective = 2.3 / (2.3 - depth);
    const x = cx + lerp((wide * .99 + flat * .09) * zoom, (p.x * cos + p.z * sin) * perspective, mix) * scale
      + Math.cos(p.arm + p.phase + time * .29) * p.disk * burst * scale;
    const y = cy + lerp((flat * .52 - wide * .10 + p.drift * .10) * zoom, (p.y - depth * .14) * perspective, mix) * scale
      + Math.sin(p.arm + p.phase + time * .37) * p.disk * burst * scale * .71;
    const flicker = .82 + .18 * Math.sin(time * 1.8 + p.phase);
    ctx.globalAlpha = (.5 + mix * .36 + depth * .35) * flicker;
    if (p.isPetal && (mix < .96 || burst > .09)) {
      const size = (8 + p.size * 6) * scale / 510 * Math.max(1 - mix * .68, burst * 1.9);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(orbit + p.phase);
      ctx.scale(.35 + .65 * Math.abs(Math.cos(time * 1.5 + p.phase)), 1);
      light(petal, 0, 0, size);
      ctx.restore();
    }
    const peak = Math.max(.72, scale / 505) * perspective;
    const core = Math.max(.5, (.42 + p.size * .45) * peak);
    if (particleIndex % 7 === 0) {
      light(lights[p.color], x, y, core * 6.5);
    }
    ctx.fillStyle = p.color === 1 ? '#ffe8f4' : '#ff9ecb';
    ctx.fillRect(x - core / 2, y - core / 2, core, core);
    if (p.size > 3.15 && flicker > .91) {
      ctx.fillStyle = '#fff1f9';
      ctx.fillRect(x - core, y - .2, core * 2, .4);
      ctx.fillRect(x - .2, y - core, .4, core * 2);
    }

  }

  ctx.globalCompositeOperation = 'source-over';
  const starY = cy - scale * .52;
  ctx.globalAlpha = smooth(3.7, 4.9, time) * (1 - burst) * (1 - finish) * (.84 + .15 * Math.sin(time * 2.1));
  light(lights[1], cx, starY, scale * .26);
  ctx.fillStyle = '#fff2fa';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = scale * (i % 2 ? .011 : .030);
    const angle = i * Math.PI / 5 - Math.PI / 2;
    ctx.lineTo(cx + r * Math.cos(angle), starY + r * Math.sin(angle));
  }
  ctx.closePath();
  ctx.fill();
  drawRibbon(cx, cy, rotation, finish * (.91 + .09 * Math.cos(time * .9)));
  revealLetter(time);
  hangPhotos(time, rotation, 1 - smooth(.15, .65, burst));
  requestAnimationFrame(render);
}
const giftCover = document.getElementById('cover');
const openGift = document.getElementById('open');
const letter = document.getElementById('letter');
const gift = window.gift;
document.getElementById('title').textContent = gift.title;
document.getElementById('recipient').textContent = gift.recipient;
const messageCharacters = Array.from(gift.message);
const message = document.getElementById('message');
const signature = document.getElementById('signature');
let typedCharacters = 0;
function revealLetter(time) {
  if (time < 16) return;
  letter.hidden = false;
  const count = Math.min(messageCharacters.length, 1 + Math.floor((time - 16) * 17));
  if (count !== typedCharacters) {
    typedCharacters = count;
    message.textContent = messageCharacters.slice(0, count).join('');
    if (count === messageCharacters.length) signature.textContent = gift.signature;
  }
}
openGift.addEventListener('click', () => {
  giftCover.inert = true;
  giftCover.classList.add('leaving');
  setTimeout(() => { giftCover.hidden = true; }, 850);
  requestAnimationFrame(render);
}, { once: true });