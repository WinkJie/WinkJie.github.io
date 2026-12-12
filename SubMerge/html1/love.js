'use strict';

const byId = id => document.getElementById(id);
const canvas = byId('space');
const context = canvas.getContext('2d');
const TAU = Math.PI * 2;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const gift = window.gift;
byId('title').textContent = gift.title;
byId('to').textContent = gift.recipient;
byId('greeting').textContent = '这片星空，有我们的名字';

const stars = Array.from({length: 520}, () => ({
  x: Math.random() - .5,
  y: Math.random() - .5,
  depth: Math.random(),
  phase: Math.random() * TAU,
  brightness: Math.random() ** 2
}));
const heart = Array.from({length: 1450}, (_, index) => {
  const angle = index / 1450 * TAU;
  const inner = index % 5 === 0 ? .35 + Math.random() * .64 : .88 + Math.random() * .15;
  return {
    x: 16 * Math.sin(angle) ** 3 / 32 * inner,
    y: -(13 * Math.cos(angle) - 5 * Math.cos(2 * angle) - 2 * Math.cos(3 * angle) - Math.cos(4 * angle)) / 32 * inner,
    orbit: Math.random() * TAU,
    distance: .55 + Math.random() * .95,
    tint: index % 4
  };
});
const heartColors = ['#ff8dbb', '#ffd8e8', '#f3a4ee', '#f7e3fb'];
const nebula = byId('nebula');
const aim = { x: 0, y: 0 };
const camera = { x: 0, y: 0 };
if (!reduceMotion) {
  window.addEventListener('pointermove', event => {
    aim.x = event.clientX / width - .5;
    aim.y = event.clientY / height - .5;
  });
}
let width, height, scale;
function resize() {
  width = innerWidth;
  height = innerHeight;
  const ratio = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  scale = Math.min(width, height);

}
window.addEventListener('resize', resize);
resize();

const album = byId('album');
const picture = byId('picture');
const memoryButton = byId('memories');
const photos = new Array(12);
let current = 0;
function showPhoto(start, direction) {
  for (let step = 0; step < photos.length; step++) {
    const index = (start + step * direction + photos.length) % photos.length;
    if (!photos[index]) continue;
    current = index;
    picture.src = photos[index];
    picture.alt = '回忆照片 ' + (index + 1);
    byId('counter').textContent = (photos.slice(0, index + 1).filter(Boolean).length) + ' / ' + photos.filter(Boolean).length;
    return;
  }
}
const customPaths = window.treePhotos || [];
const samples = window.samplePhotos || [];
function loadPhoto(path) {
  return new Promise(resolve => {
    if (!path) return resolve('');
    const image = new Image();
    image.onload = () => resolve(path);
    image.onerror = () => resolve('');
    image.src = path;
  });
}
const loadAlbum = Promise.all(photos.fill('').map(async (_, i) => {
  const custom = await loadPhoto(customPaths[i]);
  photos[i] = custom || (i < 3 ? await loadPhoto(samples[i]) : '');
})).then(() => { memoryButton.hidden = !photos.some(Boolean); });
memoryButton.addEventListener('click', () => { showPhoto(current, 1); album.showModal(); });
byId('previous').onclick = () => showPhoto((current + 11) % 12, -1);
byId('next').onclick = () => showPhoto((current + 1) % 12, 1);
album.addEventListener('click', event => { if (event.target === album) album.close(); });

const signal = byId('signal');
const snapshot = byId('snapshot');
const beacons = [...document.querySelectorAll('.beacon')];
const positions = [[.23,.58], [.51,.26], [.77,.62]];
let received = 0;
let selected = -1;
let revealedAt;
let previousLength = -1;
const text = Array.from(gift.ending);
function updateMap() {
  byId('progress').textContent = '已收到 ' + received + ' / 3';
  for (const [i, star] of beacons.entries()) {
    star.disabled = i > received;
    star.classList.toggle('is-kept', i < received);
  }
}
byId('ignite').onclick = () => {
  byId('arrival').hidden = true;
  byId('map').hidden = false;
  updateMap();
  beacons[0].focus();
};
for (const [i, star] of beacons.entries()) {
  star.onclick = () => {
    selected = i;
    const {title, text: fragment} = gift.letters[i];
    byId('subject').textContent = title;
    byId('fragment').textContent = fragment;
    snapshot.hidden = !photos[i];
    if (photos[i]) snapshot.src = photos[i];
    signal.returnValue = '';
    signal.showModal();
  };
}
byId('accept').value = 'received';
signal.addEventListener('close', () => {
  if (signal.returnValue !== 'received') return;
  if (selected === received) received++;
  updateMap();
  if (received === 3) {
    byId('map').hidden = true;
    revealedAt = performance.now();
  } else {
    beacons[received].focus();
  }
});
byId('replay').onclick = () => location.reload();

function drawConstellation(age) {
  const segments = Math.min(2, Math.max(0, received - 1));
  context.strokeStyle = '#ffaddc';
  context.shadowColor = '#fa66c6';
  context.shadowBlur = 10;
  for (let i = 0; i < segments; i++) {
    const [x, y] = positions[i];
    const [nextX, nextY] = positions[i + 1];
    context.globalAlpha = age < 0 ? .66 : Math.max(0, .85 - age * .4);
    context.beginPath();
    context.moveTo(x * width, y * height);
    context.lineTo(nextX * width, nextY * height);
    context.stroke();
  }
  context.shadowBlur = 0;
}

function render(now) {
  const time = reduceMotion ? 0 : now / 1000;
  const age = revealedAt === undefined ? -1 : (now - revealedAt) / 1000;
  const phase = age < 0 ? 0 : reduceMotion ? 1 : Math.min(1, age / 3.1);
  const shape = phase * phase * (3 - 2 * phase);
  camera.x += (aim.x - camera.x) * .055;
  camera.y += (aim.y - camera.y) * .055;
  nebula.style.setProperty('--shift-x', (camera.x * -30 + Math.sin(time * .12) * 4) + 'px');
  nebula.style.setProperty('--shift-y', camera.y * -25 + 'px');
  context.clearRect(0, 0, width, height);
  const cx = width / 2, cy = height * .48;
  for (const star of stars) {
    const depth = .24 + ((star.depth + 1 - (time * .034) % 1) % 1);
    const x = cx + star.x * width / depth - camera.x * 66 / depth;
    const y = cy + star.y * height / depth - camera.y * 52 / depth;
    const rim = Math.min(1, Math.hypot((x - cx) / width, (y - cy) / height) * 2.8);
    context.globalAlpha = rim * (.2 + star.brightness * .66) * (.75 + .25 * Math.cos(time + star.phase));
    context.fillStyle = star.brightness > .87 ? '#ffd3e6' : '#c5cff7';
    const size = Math.min(2.5, (.5 + star.brightness) / depth);
    context.fillRect(x, y, size, size);
  }
  if (!reduceMotion && time % 12 < 1.25) {
    const sweep = time % 12;
    const x = width * (.84 - sweep * .27);
    const y = height * (.12 + sweep * .11);
    const tail = context.createLinearGradient(x, y, x + scale * .13, y - scale * .057);
    tail.addColorStop(0, '#ffe8f4');
    tail.addColorStop(1, '#ffe8f400');
    context.globalAlpha = Math.sin(sweep / 1.25 * Math.PI);
    context.strokeStyle = tail;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + scale * .13, y - scale * .057);
    context.stroke();
  }
  drawConstellation(age);
  if (age >= 0) {
    const heartCenter = height * .29;
    const heartSize = Math.min(width * .67, height * .345);
    const beat = 1 + Math.sin(time * 2.3) * .028;
    for (const point of heart) {
      const orbit = point.orbit + time * .37;
      const driftX = Math.cos(orbit) * point.distance * scale * .61;
      const driftY = Math.sin(orbit) * point.distance * scale * .33;
      const x = cx + driftX * (1 - shape) + point.x * heartSize * beat * shape;
      const y = heartCenter + driftY * (1 - shape) + point.y * heartSize * beat * shape;
      const size = point.tint === 1 ? 1.6 : 1;
      context.globalAlpha = (.48 + .4 * Math.sin(orbit) ** 2) * (.35 + .65 * shape);
      context.fillStyle = heartColors[point.tint];
      context.fillRect(x, y, size, size);
    }
    if (age > 2.65 || reduceMotion) {
      byId('finale').hidden = false;
      const count = reduceMotion ? text.length : Math.min(text.length, Math.floor((age - 2.65) * 29));
      if (count !== previousLength) {
        byId('message').textContent = text.slice(0, count).join('');
        if (count === text.length) byId('signature').textContent = gift.signature;
        previousLength = count;
      }
    }
  }
  context.globalAlpha = 1;
  requestAnimationFrame(render);
}
requestAnimationFrame(render);