const repo = 'WinkJie/WinkJie.github.io';
const branch = 'master';
const folder = 'SubMerge/WuMeng/pic/live';
const path = folder + '/manifest.json';
const managed = /^\.\/pic\/live\/[a-f0-9]{32}\.(jpg|png|gif|webp|mp4|webm)$/;
const formats = {jpeg:'jpg',png:'png',gif:'gif',webp:'webp',mp4:'mp4',webm:'webm'};

const reply = (value, status=200) => new Response(JSON.stringify(value), {
  status, headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}
});

export default async function onRequest({request, env}) {
  if (request.method !== 'POST') return reply({message:'请求方式不支持。'},405);
  if (!env?.WUMENG_GITHUB_TOKEN) return reply({message:'服务端尚未配置保存功能。'},503);
  if (Number(request.headers.get('Content-Length')) > 23*1024*1024) return reply({message:'媒体过大。'},413);

  let githubStep = '';
  async function github(route, method='GET', data) {
    githubStep = method + ' ' + route.split('?')[0];
    const response = await fetch('https://api.github.com/repos/' + repo + route, {
      method, headers:{Authorization:'Bearer '+env.WUMENG_GITHUB_TOKEN,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'WuMeng-EdgeOne','X-GitHub-Api-Version':'2022-11-28'},
      body:data === undefined ? undefined : JSON.stringify(data)
    });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }

  try {
    const body = await request.text();
    if (body.length > 23*1024*1024) return reply({message:'媒体过大。'},413);
    let input;
    try { input = JSON.parse(body); } catch { return reply({message:'数据格式错误。'},400); }
    if (!input || !Array.isArray(input.items) || input.items.length > 16 || !/^[a-f0-9]{40}$/.test(input.revision)) {
      return reply({message:'挂饰数据无效。'},400);
    }
    const head = (await github('/git/ref/heads/'+branch)).object.sha;
    if (head !== input.revision) return reply({message:'仓库刚有更新，请刷新后重试。'},409);

    const allowed = new Map();
    try {
      const manifest = await github('/contents/'+path+'?ref='+head);
      const decoded = new TextDecoder().decode(Uint8Array.from(atob(manifest.content), c=>c.charCodeAt(0)));
      for (const item of JSON.parse(decoded).items) allowed.set(item.src,item);
    } catch (error) {
      if (error.message !== '404') throw error;
      const defaults = await github('/contents/SubMerge/WuMeng/WuMeng.html?ref='+head);
      const html = new TextDecoder().decode(Uint8Array.from(atob(defaults.content), c=>c.charCodeAt(0)));
      const seed = /<script id="media-data" type="application\/json">([^<]+)<\/script>/.exec(html);
      if (!seed) return reply({message:'仓库里的页面缺少默认挂饰。'},409);
      for (const item of JSON.parse(seed[1]).items) allowed.set(item.src,item);
    }

    const changes = [];
    const items = [];
    const uploads = [];
    for (const item of input.items) {
      if (!item || typeof item.src !== 'string' || typeof item.name !== 'string' || item.name.length > 256) return reply({message:'媒体格式无效。'},400);
      if (allowed.has(item.src)) {
        items.push(allowed.get(item.src));
        continue;
      }
      const match = /^data:(image|video)\/([a-z0-9]+);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(item.src);
      if (!match || !formats[match[2]] || (match[1]==='video') !== ['mp4','webm'].includes(match[2])) return reply({message:'媒体格式无效。'},400);
      const filename=crypto.randomUUID().replace(/-/g,'')+'.'+formats[match[2]];
      uploads.push({filename, content:match[3]});
      items.push({name:item.name,kind:match[1],src:'./pic/live/'+filename});
    }
    for (const upload of uploads) {
      const blob=await github('/git/blobs','POST',{encoding:'base64',content:upload.content});
      changes.push({path:folder+'/'+upload.filename,mode:'100644',type:'blob',sha:blob.sha});
    }
    const retained=new Set(items.map(item=>item.src));
    for(const source of allowed.keys()){
      if(managed.test(source)&&!retained.has(source)) changes.push({path:folder+'/'+source.split('/').pop(),mode:'100644',type:'blob',sha:null});
    }
    changes.push({path,mode:'100644',type:'blob',content:JSON.stringify({items})});
    const base=await github('/git/commits/'+head);
    const tree=await github('/git/trees','POST',{base_tree:base.tree.sha,tree:changes});
    const commit=await github('/git/commits','POST',{message:'Update WuMeng Christmas tree',tree:tree.sha,parents:[head]});
    await github('/git/refs/heads/'+branch,'PATCH',{sha:commit.sha,force:false});
    return reply({items,revision:commit.sha});
  } catch(error) {
    if (['409','422'].includes(error.message)) return reply({message:'提交冲突，请刷新后重试。'},409);
    const status = /^\d{3}$/.test(error.message) ? error.message : '';
    const detail = status ? 'HTTP ' + status + ' · ' + githubStep : '请求或响应处理异常 · ' + githubStep;
    const hint = status === '401' ? '检查令牌是否有效。'
      : status === '403' || status === '404' ? '检查令牌是否授权 WinkJie.github.io 仓库的 Contents 读写权限，以及 master 分支规则。'
      : '';
    return reply({message:'GitHub 保存失败（'+detail+'）。'+hint},502);
  }
}