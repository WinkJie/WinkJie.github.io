const encoder = new TextEncoder();
const manifestKey = 'wumeng/manifest.json';
const initialManifest = {"items":[{"src":"./pic/1239594.jpg","name":"1239594.jpg","kind":"image"},{"src":"./pic/298322939f85428780f50a38a4f4023c.jpg","name":"298322939f85428780f50a38a4f4023c.jpg","kind":"image"},{"poster":"./pic/298322939f85428780f50a38a4f4023c_thumb.jpg","src":"./pic/298322939f85428780f50a38a4f4023c.mp4","name":"298322939f85428780f50a38a4f4023c.mp4","kind":"video"},{"src":"./pic/730d8f0ea33f6fd153b7b7a8c642793f.jpg","name":"730d8f0ea33f6fd153b7b7a8c642793f.jpg","kind":"image"},{"poster":"./pic/730d8f0ea33f6fd153b7b7a8c642793f_thumb.jpg","src":"./pic/730d8f0ea33f6fd153b7b7a8c642793f.mp4","name":"730d8f0ea33f6fd153b7b7a8c642793f.mp4","kind":"video"},{"src":"./pic/7acabbc938a973d1cc06370d0296c94f.jpg","name":"7acabbc938a973d1cc06370d0296c94f.jpg","kind":"image"},{"poster":"./pic/7acabbc938a973d1cc06370d0296c94f_thumb.jpg","src":"./pic/7acabbc938a973d1cc06370d0296c94f.mp4","name":"7acabbc938a973d1cc06370d0296c94f.mp4","kind":"video"},{"src":"./pic/7b3c89e4c95a8722f52241814d4aa48b.jpg","name":"7b3c89e4c95a8722f52241814d4aa48b.jpg","kind":"image"},{"poster":"./pic/7b3c89e4c95a8722f52241814d4aa48b_thumb.jpg","src":"./pic/7b3c89e4c95a8722f52241814d4aa48b.mp4","name":"7b3c89e4c95a8722f52241814d4aa48b.mp4","kind":"video"},{"src":"./pic/964b310fd28c62008ee8e224cb0e0af9_thumb.jpg","name":"964b310fd28c62008ee8e224cb0e0af9_thumb.jpg","kind":"image"},{"src":"./pic/f5cb38739d426fa64e821eaa0bd43cf8_thumb.jpg","name":"f5cb38739d426fa64e821eaa0bd43cf8_thumb.jpg","kind":"image"}],"revision":"initial"};
const mediaKey = /^wumeng\/media\/[a-f0-9-]{36}\.(jpg|png|gif|webp|mp4|webm)$/;
const formats = {jpeg:'jpg',png:'png',gif:'gif',webp:'webp',mp4:'mp4',webm:'webm'};
const maxUpload = 23 * 1024 * 1024;
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const escape = text => encodeURIComponent(text).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}
});

async function hmac(key, text) {
  const imported = await crypto.subtle.importKey('raw', encoder.encode(key), {name:'HMAC',hash:'SHA-1'}, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', imported, encoder.encode(text)));
}

async function cosRequest(env, method, key, {body, headers = {}} = {}) {
  const host = env.WUMENG_COS_BUCKET + '.cos.' + env.WUMENG_COS_REGION + '.myqcloud.com';
  const pathname = '/' + key.split('/').map(escape).join('/');
  const second = Math.floor(Date.now() / 1000);
  const time = (second - 30) + ';' + (second + 300);
  const canonical = method.toLowerCase() + '\n' + pathname + '\n\nhost=' + host + '\n';
  const digest = hex(await crypto.subtle.digest('SHA-1', encoder.encode(canonical)));
  const signKey = await hmac(env.WUMENG_COS_SECRET_KEY, time);
  const signature = await hmac(signKey, 'sha1\n' + time + '\n' + digest + '\n');
  const authorization = 'q-sign-algorithm=sha1&q-ak=' + env.WUMENG_COS_SECRET_ID +
    '&q-sign-time=' + time + '&q-key-time=' + time +
    '&q-header-list=host&q-url-param-list=&q-signature=' + signature;
  return fetch('https://' + host + pathname, {
    method, body, headers:{...headers, Authorization:authorization}
  });
}

function decodeBase64(value) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  const bytes = new Uint8Array((value.length / 4) * 3 - padding);
  for (let i = 0, j = 0; i < value.length; i += 4) {
    const group = (alphabet.indexOf(value[i]) << 18) | (alphabet.indexOf(value[i + 1]) << 12) |
      (Math.max(0, alphabet.indexOf(value[i + 2])) << 6) | Math.max(0, alphabet.indexOf(value[i + 3]));
    bytes[j++] = group >> 16;
    if (j < bytes.length) bytes[j++] = group >> 8;
    if (j < bytes.length) bytes[j++] = group;
  }
  return bytes;
}

function validateMedia(item) {
  if (typeof item?.name !== 'string' || item.name.length > 256 || typeof item.src !== 'string') return null;
  const match = /^data:(image|video)\/([a-z0-9]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(item.src);
  if (!match || match[3].length % 4 !== 0 || !formats[match[2]] || (match[1] === 'video') !== ['mp4','webm'].includes(match[2])) return null;
  return {kind:match[1], extension:formats[match[2]], type:match[1]+'/'+match[2], data:match[3]};
}

export default async function onRequest({request, env}) {
  if (!env?.WUMENG_COS_BUCKET || !env?.WUMENG_COS_REGION || !env?.WUMENG_COS_SECRET_ID || !env?.WUMENG_COS_SECRET_KEY) {
    return json({message:'EdgeOne 尚未配置 COS。'},503);
  }
  const key = new URL(request.url).searchParams.get('media');
  let stage = '读取 COS 清单';
  try {
    if (request.method === 'GET' && key !== null) {
      if (!mediaKey.test(key)) return json({message:'媒体地址无效。'},400);
      stage = '读取 COS 文件';
      const range = request.headers.get('Range');
      const media = await cosRequest(env, 'GET', key, {headers:range ? {Range:range} : {}});
      if (!media.ok && media.status !== 416) return json({message:'媒体读取失败。'},media.status);
      const headers = new Headers({'Cache-Control':'public, max-age=3600'});
      for (const name of ['Content-Type','Content-Length','Accept-Ranges','Content-Range']) {
        const value = media.headers.get(name);
        if (value) headers.set(name,value);
      }
      return new Response(media.body,{status:media.status,headers});
    }
    if (!['GET','POST'].includes(request.method)) return json({message:'请求方式不支持。'},405);
    const stored = await cosRequest(env, 'GET', manifestKey);
    if (!stored.ok && stored.status !== 404) return json({message:'COS 清单读取失败（HTTP '+stored.status+'）。'},502);
    const manifest = stored.status === 404 ? initialManifest : await stored.json();
    if (request.method === 'GET') return json(manifest);
    if (Number(request.headers.get('Content-Length')) > maxUpload) return json({message:'上传内容过大。'},413);
    const body = await request.text();
    if (body.length > maxUpload) return json({message:'上传内容过大。'},413);
    let input;
    try { input = JSON.parse(body); } catch { return json({message:'上传数据无效。'},400); }
    if (!Array.isArray(input?.items) || input.items.length > 16) return json({message:'挂饰数据无效。'},400);
    if (input.revision !== manifest.revision) return json({message:'相册已更新，请刷新后重试。'},409);
    const existing = new Map(manifest.items.map(item => [item.src,item]));
    const items = [];
    const uploads = [];
    for (const item of input.items) {
      if (existing.has(item?.src)) { items.push(existing.get(item.src)); continue; }
      const media = validateMedia(item);
      if (!media) return json({message:'媒体格式无效。'},400);
      const objectKey = 'wumeng/media/' + crypto.randomUUID() + '.' + media.extension;
      uploads.push({objectKey, media});
      items.push({name:item.name,kind:media.kind,src:'/api/wumeng-cos?media='+encodeURIComponent(objectKey)});
    }
    stage = '上传 COS 文件';
    for (const {objectKey,media} of uploads) {
      const bytes = decodeBase64(media.data);
      const response = await cosRequest(env, 'PUT', objectKey, {body:bytes,headers:{'Content-Type':media.type}});
      if (!response.ok) return json({message:'COS 上传失败（HTTP '+response.status+'）。'},502);
    }
    stage = '保存 COS 清单';
    const next = {items, revision:crypto.randomUUID()};
    const etag = stored.headers.get('ETag');
    if (stored.ok && !etag) return json({message:'COS 未返回清单版本。'},502);
    const result = await cosRequest(env, 'PUT', manifestKey, {
      body:JSON.stringify(next), headers:{'Content-Type':'application/json',...(etag ? {'If-Match':etag} : {'x-cos-forbid-overwrite':'true'})}
    });
    if (result.status === 412 || result.status === 409) return json({message:'相册已更新，请刷新后重试。'},409);
    if (!result.ok) return json({message:'COS 清单保存失败（HTTP '+result.status+'）。'},502);
    const retained = new Set(items.map(item => item.src));
    for (const item of manifest.items) {
      if (retained.has(item.src) || !item.src.startsWith('/api/wumeng-cos?media=')) continue;
      const removed = new URL(item.src, request.url).searchParams.get('media');
      if (!mediaKey.test(removed)) continue;
      try {
        const response = await cosRequest(env, 'DELETE', removed);
        if (!response.ok) console.warn('COS cleanup HTTP', response.status);
      } catch (error) { console.warn('COS cleanup failed', error.name); }
    }
    return json(next);
  } catch (error) {
    return json({message:stage+'失败（'+error.name+'）。'},502);
  }
}