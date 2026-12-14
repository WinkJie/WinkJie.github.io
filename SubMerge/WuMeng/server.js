'use strict';
/**
 * 圣诞树相册 —— 本地媒体服务器（零依赖，仅用 Node 内置模块）
 *
 * 职责：
 *   1. 静态托管本目录（WuMeng.html / wumeng-*.js / pic/** / assets/**）
 *   2. GET  /api/wumeng-cos  -> { items, revision }
 *   3. POST /api/wumeng-cos  <- { items, revision }，把 data:URL 落盘到 pic/live/
 *      并回收不再引用的旧媒体文件，返回最新的 { items, revision }
 *
 * 运行： node server.js        （监听 PORT 环境变量，默认 3000，绑定 0.0.0.0）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PIC_DIR = path.join(ROOT, 'pic');
const LIVE_DIR = path.join(PIC_DIR, 'live');
const MANIFEST_PATH = path.join(LIVE_DIR, 'manifest.json');
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const MAX_ITEMS = 16;
const MAX_FILE_BYTES = 16 * 1024 * 1024;          // 单个媒体 16MB
const MAX_BODY_BYTES = 96 * 1024 * 1024;          // base64 膨胀后的请求体上限
const DATA_URL_RE = /^data:([^;,]+);base64,([A-Za-z0-9+/=\r\n]+)$/;
const MANAGED_NAME_RE = /^[a-f0-9]{32}\.(jpg|png|gif|webp|mp4|webm)$/;

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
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
    // 首次运行：用 pic 根目录里已有的图片/视频做初始清单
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
        if (/_thumb\./.test(name)) continue; // 缩略图不单独挂
        items.push({ src: './pic/' + name, name, kind: 'image' });
      }
    }
  } catch (_) { /* pic 目录不存在则返回空 */ }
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
      if (size > MAX_BODY_BYTES) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** 把一个 data:URL 落盘，返回可访问的相对路径；非 data:URL 原样返回 */
function persistMedia(src) {
  if (typeof src !== 'string') return src;
  const match = DATA_URL_RE.exec(src);
  if (!match) return src; // 已经是 ./pic/... 这类路径
  const mime = match[1].toLowerCase();
  const ext = EXT_BY_MIME[mime];
  if (!ext) throw new Error('不支持的媒体格式：' + mime);
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) throw new Error('媒体内容为空');
  if (buffer.length > MAX_FILE_BYTES) throw new Error('单个媒体超过 16MB');
  fs.mkdirSync(LIVE_DIR, { recursive: true });
  const fileName = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(LIVE_DIR, fileName), buffer);
  return './pic/live/' + fileName;
}

/** 计算仍在被引用的托管文件名 */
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

/** 删除不再被引用的旧托管文件（回收站式清理，只删 pic/live 下我们生成的文件） */
function collectGarbage(oldItems, newItems) {
  const keep = referencedLiveFiles(newItems);
  const old = referencedLiveFiles(oldItems);
  for (const name of old) {
    if (keep.has(name)) continue;
    try { fs.unlinkSync(path.join(LIVE_DIR, name)); } catch (_) { /* 忽略 */ }
  }
}

/* ------------------------------ 静态服务 ------------------------------ */

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/WuMeng.html';
  // 去掉开头的 '/'，解析到 ROOT 内
  const target = path.resolve(ROOT, '.' + (rel.startsWith('/') ? rel : '/' + rel));
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  let stat;
  try { stat = fs.statSync(target); }
  catch (_) { res.writeHead(404); res.end('Not Found'); return; }
  if (stat.isDirectory()) { res.writeHead(404); res.end('Not Found'); return; }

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
        res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size });
        res.end(); return;
      }
      end = Math.min(end, stat.size - 1);
      res.writeHead(206, {
        'Content-Type': type,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Cache-Control': 'public, max-age=3600'
      });
      if (isHead) { res.end(); return; }
      fs.createReadStream(target, { start, end }).pipe(res);
      return;
    }
  }

  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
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

    if (pathname === '/api/wumeng-cos') {
      if (req.method === 'GET') {
        sendJson(res, 200, readManifest());
        return;
      }
      if (req.method === 'POST') {
        const raw = await readBody(req);
        let payload;
        try { payload = JSON.parse(raw); }
        catch (_) { sendJson(res, 400, { message: '请求数据不是合法 JSON' }); return; }
        if (!payload || !Array.isArray(payload.items)) {
          sendJson(res, 400, { message: '缺少 items 列表' });
          return;
        }
        if (payload.items.length > MAX_ITEMS) {
          sendJson(res, 400, { message: '挂饰数量超过上限' });
          return;
        }

        const current = readManifest();
        // 落盘每一个 data:URL，并校验条目
        const nextItems = [];
        for (const item of payload.items) {
          if (!item || !item.kind || (item.kind !== 'image' && item.kind !== 'video')) {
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

    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, pathname);
      return;
    }
    res.writeHead(405); res.end('Method Not Allowed');
  } catch (error) {
    console.error('[错误]', error);
    if (!res.headersSent) sendJson(res, 500, { message: error.message || '服务器内部错误' });
    else res.end();
  }
});

fs.mkdirSync(LIVE_DIR, { recursive: true });
readManifest(); // 确保 manifest 存在
server.listen(PORT, HOST, () => {
  console.log(`圣诞树相册服务已启动: http://localhost:${PORT}`);
  console.log(`静态目录: ${ROOT}`);
  console.log(`媒体清单: ${MANIFEST_PATH}`);
  console.log(`本机 IP 访问: http://<你的局域网IP>:${PORT}`);
});
