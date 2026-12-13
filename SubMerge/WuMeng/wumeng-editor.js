'use strict';
const byId = id => document.getElementById(id);
const originalDocument = document.documentElement.outerHTML;
const mediaData = JSON.parse(byId('media-data').textContent);
const published = mediaData.published || new URLSearchParams(location.search).has("share");
const layer = byId('ornaments');
const viewer = byId('viewer');
const preview = byId('preview');
const files = byId('files');
const status = byId('status');
const add = byId('add');
const publish = byId('export');
const remove = byId('remove');
const soundtrack = byId('soundtrack');
const music = byId('music');
const limit = 16;
const maxBytes = 16 * 1024 * 1024;
let entries = new URLSearchParams(location.search).has("share") ? [] : mediaData.items;
let viewIndex = 0;
let busy = false;
let database;
let cards = [];
let draftStored = false;

function report(message) {
  status.textContent = message;
}

function updateControls() {
  add.hidden = publish.hidden = remove.hidden = published;
  shareButton.hidden = published || !location.protocol.startsWith("http");
  shareButton.disabled = busy || entries.length === 0;
  add.disabled = busy || entries.length >= limit;
  publish.disabled = busy || entries.length === 0;
  remove.disabled = busy;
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

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('wumeng-christmas', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('draft');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function draftTransaction(mode, operation) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('draft', mode);
    const request = operation(transaction.objectStore('draft'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

async function saveDraft(nextEntries) {
  if (database) {
    await draftTransaction('readwrite', store => store.put(nextEntries, location.pathname));
    draftStored = true;
  }
  entries = nextEntries;
  buildCards();
  report(draftStored ? '已保存到本机。发给别人时请生成分享链接。' : '请导出分享页保存本次编辑。');
}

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
    await saveDraft([...entries, ...await Promise.all(incoming.map(readMedia))]);
  } catch {
    report('保存失败，请检查浏览器剩余存储空间。');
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
      image.src = item.poster || item.src;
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
  media.src = item.src;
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
    await saveDraft(entries.filter((_, index) => index !== viewIndex));
    viewer.close();
  } catch {
    report('删除未保存，请重试。');
  } finally {
    busy = false;
    updateControls();
  }
};

publish.onclick = () => {
  const exported = new DOMParser().parseFromString(originalDocument, 'text/html');
  exported.getElementById('media-data').textContent =
    JSON.stringify({published:true, items:entries}).replace(/</g, '\\u003c');
  const file = new Blob(['<!doctype html>\n', exported.documentElement.outerHTML], {type:'text/html;charset=utf-8'});
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'WuMeng-share.html';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  report('已导出。把分享页上传到 WuMeng 目录，再发送页面网址。');
};

const shareButton = byId('share-online');
const shareLink = byId('share-link');
const shareId = new URLSearchParams(location.search).get('share');
const shareApi = new URL('/api/wumeng-share', location.href);

shareButton.onclick = async () => {
  const key = window.prompt('请输入 EdgeOne 发布口令');
  if (!key) return;
  busy = true;
  updateControls();
  shareLink.hidden = true;
  report('正在上传照片和视频…');
  try {
    const response = await fetch(shareApi, {
      method: 'POST',
      headers: {'Content-Type':'application/json', 'X-Publish-Key':key},
      body: JSON.stringify({items:entries})
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.id) {
      throw new Error(result.message || '分享接口不可用，请检查 EdgeOne 部署。');
    }
    const link = new URL(location.href);
    link.searchParams.set('share', result.id);
    link.hash = '';
    shareLink.value = link.href;
    shareLink.hidden = false;
    shareLink.select();
    const copied = await navigator.clipboard?.writeText(link.href).then(() => true, () => false);
    report(copied ? '链接已复制。朋友打开后就能看到这次发布的内容。' : '请复制下方的链接发给朋友。');
  } catch (error) {
    report(error.message);
  } finally {
    busy = false;
    updateControls();
  }
};

async function loadSharedTree() {
  shareApi.searchParams.set('id', shareId);
  try {
    const response = await fetch(shareApi);
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(result.items)) {
      throw new Error(result.message || '分享内容读取失败。');
    }
    entries = result.items;
  } catch (error) {
    report(error.message);
  }
  buildCards();
}

async function initialize() {
  if (shareId !== null) { updateControls(); return loadSharedTree(); }
  if (!published) {
    busy = true;
    updateControls();
    try {
      database = await openDatabase();
      const saved = await draftTransaction('readonly', store => store.get(location.pathname));
      if (Array.isArray(saved)) {
        entries = saved;
        draftStored = true;
      }
    } catch {
      report('本机存储不可用。请用导出分享页保存编辑。');
    } finally {
      busy = false;
    }
  }
  buildCards();
}
initialize();