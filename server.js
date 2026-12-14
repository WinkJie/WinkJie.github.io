'use strict';
/**
 * 全站门户服务器 —— 零依赖 Node HTTP 服务
 *
 * 1. 静态托管整个项目目录：所有 HTML / 图片 / 视频 / 音频均可公网访问
 * 2. GET  /api/files         -> 扫描项目下全部 .html，按目录分组
 * 3. GET  /api/wumeng-cos    -> 圣诞树相册清单 { items, revision }
 * 4. POST /api/wumeng-cos    <- 增删挂饰，data:URL 落盘到 SubMerge/WuMeng/pic/live
 *
 * 运行：node server.js   （监听 PORT 环境变量，默认 3000，绑定 0.0.0.0）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const WUMENG_DIR = path.join(ROOT, 'SubMerge', 'WuMeng');
const PIC_DIR = path.join(WUMENG_DIR, 'pic');
const LIVE_DIR = path.join(PIC_DIR, 'live');
const MANIFEST_PATH = path.join(LIVE_DIR, 'manifest.json');
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const MAX_ITEMS = 16;
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const MAX_BODY_BYTES = 96 * 1024 * 1024;
const DATA_URL_RE = /^data:([^;,]+);base64,([A-Za-z0-9+/=\r\n]+)$/;
const MANAGED_NAME_RE = /^[a-f0-9]{32}\.(jpg|png|gif|webp|mp4|webm)$/;
const SKIP_DIRS = new Set(['node_modules', '.git', '.github', '.idea', '.workbuddy', 'build', 'dist']);

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject',
  '.pdf': 'application/pdf', '.zip': 'application/zip'
};
const EXT_BY_MIME = {
  'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png',
  'image/gif': 'gif', 'image/webp': 'webp',
  'video/mp4': 'mp4', 'video/webm': 'webm'
};

/* ------------------------------ 工具函数 ------------------------------ */
function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store'
  });
  res.end(body);
}
function newRevision() {
  return String(Date.now()) + '-' + crypto.randomBytes(4).toString('hex');
}
function readManifest() {
  try {
    const data = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    if (!Array.isArray(data.items)) throw new Error('items 不是数组');
    return { items: data.items, revision: data.revision || newRevision() };
  } catch (_) {
    const seed = seedFromPic();
    const fresh = { items: seed, revision: newRevision() };
    writeManifest(fresh);
    return fresh;
  }
}
function seedFromPic() {
  const items = [];
  try {
    for (const name of fs.readdirSync(PIC_DIR)) {
      const ext = path.extname(name).toLowerCase().slice(1);
      if (ext === 'jpg' || ext === 'png' || ext === 'gif' || ext === 'webp') {
        if (/_thumb\./.test(name)) continue;
        items.push({ src: './pic/' + name, name, kind: 'image' });
      }
    }
  } catch (_) {}
  return items.slice(0, MAX_ITEMS);
}
function writeManifest(data) {
  fs.mkdirSync(LIVE_DIR, { recursive: true });
  const tmp = MANIFEST_PATH + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, MANIFEST_PATH);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function persistMedia(src) {
  if (typeof src !== 'string') return src;
  const match = DATA_URL_RE.exec(src);
  if (!match) return src;
  const ext = EXT_BY_MIME[match[1].toLowerCase()];
  if (!ext) throw new Error('不支持的媒体格式：' + match[1]);
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) throw new Error('媒体内容为空');
  if (buffer.length > MAX_FILE_BYTES) throw new Error('单个媒体超过 16MB');
  fs.mkdirSync(LIVE_DIR, { recursive: true });
  const fileName = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(LIVE_DIR, fileName), buffer);
  return './pic/live/' + fileName;
}
function referencedLiveFiles(items) {
  const keep = new Set();
  for (const item of items) {
    for (const key of ['src', 'poster']) {
      const value = item && item[key];
      if (typeof value !== 'string') continue;
      const name = path.basename(value);
      if (MANAGED_NAME_RE.test(name)) keep.add(name);
    }
  }
  return keep;
}
function collectGarbage(oldItems, newItems) {
  const keep = referencedLiveFiles(newItems);
  for (const name of referencedLiveFiles(oldItems)) {
    if (keep.has(name)) continue;
    try { fs.unlinkSync(path.join(LIVE_DIR, name)); } catch (_) {}
  }
}

/* ------------------------------ HTML 扫描 ------------------------------ */
function scanHtml(dir, base, out, depth) {
  if (depth > 6) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
  for (const e of entries) {
    if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
    const full = path.join(dir, e.name);
    const rel = (base ? base + '/' : '') + e.name;
    if (e.isDirectory()) scanHtml(full, rel, out, depth + 1);
    else if (e.isFile() && /\.html?$/i.test(e.name)) out.push(rel.replace(/\\/g, '/'));
  }
}
function listHtmlFiles() {
  const out = [];
  scanHtml(ROOT, '', out, 0);
  return out.sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

/* ------------------------------ 静态服务 ------------------------------ */
function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/portal.html';
  let target = path.resolve(ROOT, '.' + (rel.startsWith('/') ? rel : '/' + rel));
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  let stat;
  try { stat = fs.statSync(target); }
  catch (_) { res.writeHead(404); res.end('Not Found'); return; }
  if (stat.isDirectory()) {
    const idx = path.join(target, 'index.html');
    if (fs.existsSync(idx)) target = idx;
    else { res.writeHead(404); res.end('Not Found'); return; }
    stat = fs.statSync(target);
  }
  const ext = path.extname(target).toLowerCase();
  const type = MIME_BY_EXT[ext] || 'application/octet-stream';
  const range = req.headers.range;
  const isHead = req.method === 'HEAD';

  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    if (m) {
      const start = m[1] ? parseInt(m[1], 10) : 0;
      let end = m[2] ? parseInt(m[2], 10) : stat.size - 1;
      if (Number.isNaN(start) || start >= stat.size || end < start) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size }); res.end(); return;
      }
      end = Math.min(end, stat.size - 1);
      res.writeHead(206, {
        'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1,
        'Cache-Control': 'public, max-age=3600'
      });
      if (isHead) { res.end(); return; }
      fs.createReadStream(target, { start, end }).pipe(res);
      return;
    }
  }
  res.writeHead(200, {
    'Content-Type': type, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
  });
  if (isHead) { res.end(); return; }
  fs.createReadStream(target).pipe(res);
}

/* ------------------------------ 请求路由 ------------------------------ */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    const pathname = url.pathname;

    if (pathname === '/api/files') {
      sendJson(res, 200, { files: listHtmlFiles(), total: listHtmlFiles().length });
      return;
    }

    if (pathname === '/api/wumeng-cos') {
      if (req.method === 'GET') { sendJson(res, 200, readManifest()); return; }
      if (req.method === 'POST') {
        const raw = await readBody(req);
        let payload;
        try { payload = JSON.parse(raw); }
        catch (_) { sendJson(res, 400, { message: '请求数据不是合法 JSON' }); return; }
        if (!payload || !Array.isArray(payload.items)) {
          sendJson(res, 400, { message: '缺少 items 列表' }); return;
        }
        if (payload.items.length > MAX_ITEMS) {
          sendJson(res, 400, { message: '挂饰数量超过上限' }); return;
        }
        const current = readManifest();
        const nextItems = [];
        for (const item of payload.items) {
          if (!item || (item.kind !== 'image' && item.kind !== 'video')) {
            throw new Error('存在无效的挂饰条目');
          }
          const copy = {
            kind: item.kind,
            name: typeof item.name === 'string' ? item.name.slice(0, 200) : '媒体',
            src: persistMedia(item.src)
          };
          if (item.poster) copy.poster = persistMedia(item.poster);
          nextItems.push(copy);
        }
        const updated = { items: nextItems, revision: newRevision() };
        writeManifest(updated);
        collectGarbage(current.items, nextItems);
        console.log(`[保存] ${nextItems.length} 项 -> revision ${updated.revision}`);
        sendJson(res, 200, updated);
        return;
      }
      res.writeHead(405, { Allow: 'GET, POST' }); res.end('Method Not Allowed'); return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') { serveStatic(req, res, pathname); return; }
    res.writeHead(405); res.end('Method Not Allowed');
  } catch (error) {
    console.error('[错误]', error);
    if (!res.headersSent) sendJson(res, 500, { message: error.message || '服务器内部错误' });
    else res.end();
  }
});

fs.mkdirSync(LIVE_DIR, { recursive: true });
readManifest();
server.listen(PORT, HOST, () => {
  console.log(`全站门户服务已启动: http://localhost:${PORT}`);
  console.log(`静态根目录: ${ROOT}`);
  console.log(`HTML 清单: /api/files`);
});
