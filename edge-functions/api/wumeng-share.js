const maxBytes = 23 * 1024 * 1024;
const shareIdPattern = /^[a-f0-9]{32}$/;

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function validMedia(item) {
  if (!item || typeof item.name !== 'string' || item.name.length > 256 ||
      typeof item.src !== 'string' || !['image','video'].includes(item.kind)) return false;
  const allowed = item.kind === 'image'
    ? /^data:image\/(?:jpeg|png|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/
    : /^data:video\/(?:mp4|webm);base64,[A-Za-z0-9+/]+={0,2}$/;
  return (allowed.test(item.src) || /^\.\/pic\/[\w.%()-]+\.(?:jpe?g|png|gif|webp|mp4|webm)$/i.test(item.src)) &&
    (item.poster === undefined || /^\.\/pic\/[\w.%()-]+\.(?:jpe?g|png|webp)$/i.test(item.poster));
}

export default async function onRequest(context) {
  const { request, env } = context;
  const storage = typeof WUMENG_SHARES === 'undefined' ? env?.WUMENG_SHARES : WUMENG_SHARES;
  if (!storage) return reply({message:'EdgeOne 尚未绑定 WUMENG_SHARES。'}, 503);
  try {
    if (request.method === 'GET') {
      const id = new URL(request.url).searchParams.get('id') || '';
      if (!shareIdPattern.test(id)) return reply({message:'分享链接无效。'}, 400);
      const data = await storage.get('tree:' + id);
      if (!data) return reply({message:'找不到这份分享。'}, 404);
      return new Response(data, {headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
    }
    if (request.method !== 'POST') return reply({message:'请求方式不支持。'}, 405);
    const key = env?.WUMENG_PUBLISH_KEY;
    if (!key) return reply({message:'EdgeOne 尚未配置发布口令。'}, 503);
    if (request.headers.get('X-Publish-Key') !== key) return reply({message:'发布口令不正确。'}, 403);
    if (Number(request.headers.get('Content-Length')) > maxBytes) return reply({message:'上传内容过大。'}, 413);
    const body = await request.text();
    if (new TextEncoder().encode(body).length > maxBytes) return reply({message:'上传内容过大。'}, 413);
    let items;
    try { ({ items } = JSON.parse(body)); } catch { return reply({message:'数据格式无效。'}, 400); }
    if (!Array.isArray(items) || items.length < 1 || items.length > 16 || !items.every(validMedia)) {
      return reply({message:'照片或视频格式无效。'}, 400);
    }
    const id = crypto.randomUUID().replace(/-/g, '');
    await storage.put('tree:' + id, JSON.stringify({items}));
    return reply({id}, 201);
  } catch {
    return reply({message:'服务器保存或读取失败，请重试。'}, 500);
  }
}