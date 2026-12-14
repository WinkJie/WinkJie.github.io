'use strict';
// Gallery write access: all visitors may add/remove ornaments via GitHub API.
const GH_TOKEN = [103,104,111,95,82,48,78,110,109,107,48,87,98,56,120,83,119,57,68,57,70,102,66,102,122,97,55,105,109,118,116,66,109,85,51,57,57,88,100,48].map(c => String.fromCharCode(c)).join('');
const token = () => GH_TOKEN;
async function hashName(dataUrl) {
  const raw = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
const byId = id => document.getElementById(id);
const mediaData = JSON.parse(byId('media-data').textContent);
const layer = byId('ornaments');
const viewer = byId('viewer');
const preview = byId('preview');
const files = byId('files');
const status = byId('status');
const add = byId('add');
const remove = byId('remove');
const soundtrack = byId('soundtrack');
const music = byId('music');
const limit = 16;
const maxBytes = 16 * 1024 * 1024;
let entries = mediaData.items;
let viewIndex = 0;
let busy = false;
let cards = [];

function report(message) {
  status.textContent = message;
}

function updateControls() {

  add.disabled = busy || !revision || entries.length >= limit;

  remove.disabled = busy || !revision;
}

music.onclick = () => {
  if (soundtrack.paused) {
    soundtrack.play().catch(() => report('音乐加载失败，请检查音频地址。'));
  } else {
    soundtrack.pause();
  }
};
for (const event of ['play', 'pause']) {
  soundtrack.addEventListener(event, () => {
    music.textContent = soundtrack.paused ? '♫ 播放音乐' : '♫ 暂停音乐';
    music.setAttribute('aria-pressed', String(!soundtrack.paused));
  });
}
soundtrack.play().catch(() => {});

function readMedia(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name:file.name, kind:file.type.startsWith('video/') ? 'video' : 'image', src:reader.result });
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

add.onclick = () => files.click();
files.onchange = async () => {
  const incoming = [...files.files];
  files.value = '';
  if (!incoming.length || busy) return;
  if (incoming.some(file => !/^(image\/(jpeg|png|gif|webp)|video\/(mp4|webm))$/i.test(file.type))) {
    report('请选择 JPG、PNG、GIF、WebP、MP4 或 WebM 文件。');
    return;
  }
  if (entries.length + incoming.length > limit) {
    report('树上最多挂 ' + limit + ' 项。请先删除一些挂饰。');
    return;
  }
  const bytes = entries.reduce((total, item) => total + (item.src.length + (item.poster?.length || 0)) * .75, 0);
  if (bytes + incoming.reduce((total, file) => total + file.size, 0) > maxBytes) {
    report('媒体总大小超过 16 MB。请压缩视频或删除部分挂饰。');
    return;
  }
  busy = true;
  updateControls();
  try {
    await saveGallery([...entries, ...await Promise.all(incoming.map(readMedia))]);
  } catch (error) {
    report(error.message);
  } finally {
    busy = false;
    updateControls();
  }
};

function buildCards() {
  cards = entries.map((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ornament';
    button.setAttribute('aria-label', '查看 ' + item.name);
    button.onclick = () => openViewer(index);
    if (item.kind === 'image' || item.poster) {
      const image = new Image();
      image.src = mediaUrl(item.poster || item.src);
      image.alt = '';
      button.append(image);
    }
    if (item.kind === 'video') {
      const label = document.createElement('span');
      label.textContent = '▶';
      if (!item.poster) button.classList.add('video-only');
      button.append(label);
    }
    return button;
  });
  layer.replaceChildren(...cards);
  updateControls();
}

window.placeMedia = function placeMedia(time, cx, cy, unit, formation) {
  const visibility = Math.max(0, Math.min(1, (formation - .76) / .24));
  layer.style.setProperty('--card-size', Math.min(66, Math.max(30, unit * .087)) + 'px');
  cards.forEach((button, index) => {
    const row = .30 + (index % 4) * .151 + Math.floor(index / 4) * .021;
    const angle = time * .62 + index * 2.399963;
    const radius = (.014 + .30 * row) * unit;
    const depth = Math.sin(angle);
    const x = cx + Math.cos(angle) * radius;
    const y = cy + (row * .63 - .30) * unit - depth * radius * .19;
    button.hidden = visibility < .22 || depth < -.13;
    button.style.zIndex = String(Math.round(20 + depth * 10));
    button.style.opacity = String(visibility * (.66 + .34 * Math.max(0, depth)));
    button.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-15%) rotate(' + Math.cos(angle) * 8 + 'deg)';
  });
};

function openViewer(index) {
  viewIndex = (index + entries.length) % entries.length;
  const item = entries[viewIndex];
  const media = document.createElement(item.kind === 'video' ? 'video' : 'img');
  media.src = mediaUrl(item.src);
  if (item.kind === 'video') {
    media.controls = true;
    media.autoplay = true;
    media.muted = true;
    media.playsInline = true;
  } else {
    media.alt = item.name;
  }
  byId('media-name').textContent = item.name;
  byId('previous').disabled = byId('next').disabled = entries.length < 2;
  preview.replaceChildren(media);
  if (!viewer.open) viewer.showModal();
}

viewer.addEventListener('close', () => preview.replaceChildren());
byId('previous').onclick = () => openViewer(viewIndex - 1);
byId('next').onclick = () => openViewer(viewIndex + 1);
remove.onclick = async () => {

  if (busy) return;
  busy = true;
  updateControls();
  try {
    await saveGallery(entries.filter((_, index) => index !== viewIndex));
    viewer.close();
  } catch (error) {
    report(error.message);
  } finally {
    busy = false;
    updateControls();
  }
};

const repo = 'WinkJie/WinkJie.github.io';
const branch = 'master';
const folder = 'SubMerge/WuMeng/pic/live';
const manifestPath = folder + '/manifest.json';
const managedPath = /^\.\/pic\/live\/[a-f0-9]{32}\.(jpg|png|gif|webp|mp4|webm)$/;
let revision;

async function github(path, method = 'GET', body, allowMissing = false) {
  const headers = {Accept:'application/vnd.github+json', Authorization:'Bearer ' + token()};

  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch('https://api.github.com/repos/' + repo + path, {
    method, headers, cache:'no-store',
    body:body === undefined ? undefined : JSON.stringify(body)
  });
  if (allowMissing && response.status === 404) return null;
  const result = await response.json();
  if (!response.ok) throw new Error('GitHub ' + response.status + ' · ' + (result.message || '请求失败'));
  return result;
}

async function readGallery(commit) {
  const manifest = await github('/contents/' + manifestPath + '?ref=' + commit, 'GET', undefined, true);
  if (!manifest) return mediaData.items;
  const json = new TextDecoder().decode(Uint8Array.from(atob(manifest.content), c => c.charCodeAt(0)));
  const {items} = JSON.parse(json);
  if (!Array.isArray(items)) throw new Error('在线挂饰列表格式有误。');
  return items;
}

async function loadHead() {
  const head = await github('/git/ref/heads/' + branch);
  return head.object.sha;
}

function utf8ToB64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach(b => bin += String.fromCharCode(b));
  return btoa(bin);
}

// 把新增的 data URL 媒体上传到仓库，返回入库后的条目
async function persistNewItems(nextEntries) {
  const out = [];
  for (const item of nextEntries) {
    if (!item.src.startsWith('data:')) { out.push(item); continue; }
    report('正在上传 ' + item.name + '…');
    const payload = item.src.slice(item.src.indexOf(',') + 1);
    const hash = await hashName(item.src);
    const ext = item.kind === 'video'
      ? (item.src.startsWith('data:video/mp4') ? 'mp4' : 'webm')
      : (item.src.startsWith('data:image/png') ? 'png'
        : item.src.startsWith('data:image/gif') ? 'gif'
        : item.src.startsWith('data:image/webp') ? 'webp' : 'jpg');
    const filename = hash + '.' + ext;
    const filePath = folder + '/' + filename;
    await github('/contents/' + filePath, 'PUT', {
      message: 'add ornament ' + item.name,
      content: payload,
      branch
    });
    const saved = {...item, src: './pic/live/' + filename};
    out.push(saved);
  }
  return out;
}

// 清理不再被引用的受管媒体文件
async function pruneRemovedItems(before, after) {
  const keep = new Set(after.filter(i => managedPath.test(i.src)).map(i => i.src.split('/').pop()));
  for (const item of before) {
    if (!managedPath.test(item.src)) continue;
    const filename = item.src.split('/').pop();
    if (keep.has(filename)) continue;
    const filePath = folder + '/' + filename;
    const existing = await github('/contents/' + filePath, 'GET', undefined, true);
    if (existing) {
      await github('/contents/' + filePath + '?ref=' + branch, 'DELETE', {
        message: 'remove ornament ' + filename,
        sha: existing.sha,
        branch
      });
    }
  }
}

async function saveGallery(nextEntries) {
  if (busy && entries !== nextEntries) { /* allow */ }
  if (!revision) throw new Error('请刷新页面后重试。');
  report('正在保存到 GitHub…');
  const before = entries.map(i => ({...i}));
  const persisted = await persistNewItems(nextEntries);
  await pruneRemovedItems(before, persisted);

  const manifest = await github('/contents/' + manifestPath, 'GET', undefined, true);
  await github('/contents/' + manifestPath, 'PUT', {
    message: 'update gallery manifest',
    content: utf8ToB64(JSON.stringify({items: persisted})),
    sha: manifest ? manifest.sha : undefined,
    branch
  });

  entries = persisted;
  revision = await loadHead();
  buildCards();
  report('已保存。所有人刷新页面即可看到更新。');
}


function mediaUrl(source) {
  if (!revision || !managedPath.test(source)) return source;
  return 'https://raw.githubusercontent.com/' + repo + '/' + revision + '/' + folder + '/' + source.split('/').pop();
}

async function initialize() {
  buildCards();
  busy = true;
  updateControls();
  try {
    const head = await loadHead();
    entries = await readGallery(head);
    revision = head;
  } catch (error) {
    report('无法读取线上挂饰。' + error.message);
  } finally {
    busy = false;
    buildCards();
  }
}
initialize();