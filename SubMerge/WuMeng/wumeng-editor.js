'use strict';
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
const extensions = {jpeg:'jpg', png:'png', gif:'gif', webp:'webp', mp4:'mp4', webm:'webm'};
const managedPath = /^\.\/pic\/live\/[a-f0-9]{32}\.(jpg|png|gif|webp|mp4|webm)$/;
let revision;
let token;

async function github(path, method = 'GET', body, allowMissing = false) {
  const headers = {Accept:'application/vnd.github+json'};
  if (token && busy) headers.Authorization = 'Bearer ' + token;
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

async function saveGallery(nextEntries) {
  if (!revision) throw new Error('请刷新页面，先读取网站上的最新挂饰。');
  if (!token) token = window.prompt('请输入此 GitHub 仓库的令牌，需要 Contents 读写权限')?.trim();
  if (!token) throw new Error('已取消保存。');
  report('正在保存到 GitHub…');
  try {
    const parent = await loadHead();
    const current = await readGallery(parent);
    if (JSON.stringify(current) !== JSON.stringify(entries)) {
      entries = current;
      revision = parent;
      buildCards();
      viewer.close();
      throw new Error('网页内容刚有更新，已载入最新版，请重新操作。');
    }
    const changes = [];
    const items = [];
    for (const item of nextEntries) {
      if (!item.src.startsWith('data:')) {
        items.push(item);
        continue;
      }
      const match = /^data:(?:image|video)\/([a-z0-9]+);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(item.src);
      if (!match || !extensions[match[1]]) throw new Error('媒体格式无法上传。');
      const filename = crypto.randomUUID().replace(/-/g, '') + '.' + extensions[match[1]];
      const blob = await github('/git/blobs', 'POST', {encoding:'base64', content:match[2]});
      changes.push({path:folder + '/' + filename, mode:'100644', type:'blob', sha:blob.sha});
      items.push({name:item.name, kind:item.kind, src:'./pic/live/' + filename});
    }
    const retained = new Set(items.map(item => item.src));
    for (const item of current) {
      if (managedPath.test(item.src) && !retained.has(item.src)) {
        changes.push({path:folder + '/' + item.src.split('/').pop(), mode:'100644', type:'blob', sha:null});
      }
    }
    changes.push({path:manifestPath, mode:'100644', type:'blob', content:JSON.stringify({items})});
    const base = await github('/git/commits/' + parent);
    const tree = await github('/git/trees', 'POST', {base_tree:base.tree.sha, tree:changes});
    const commit = await github('/git/commits', 'POST', {
      message:'Update WuMeng Christmas tree', tree:tree.sha, parents:[parent]
    });
    await github('/git/refs/heads/' + branch, 'PATCH', {sha:commit.sha, force:false});
    entries = items;
    revision = commit.sha;
    buildCards();
    report('已保存。访客刷新当前网址即可看到更新。');
  } catch (error) {
    if (/^GitHub (401|403)/.test(error.message)) token = undefined;
    throw error;
  }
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