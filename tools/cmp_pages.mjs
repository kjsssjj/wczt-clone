// 克隆站页型模板渲染 → 截图 + #showImage 文本，供与原站采集快照对比
import fs from 'fs'; import path from 'path';
import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const OUT = '/opt/wczt-clone/audit/compare/pages';
fs.mkdirSync(OUT, { recursive: true });
const PAGES = '/root/scan/wczt-8.5.5/collect/pages';
let metas = fs.readdirSync(PAGES).filter(f=>f.endsWith('.meta.json')).map(f=>JSON.parse(fs.readFileSync(path.join(PAGES,f),'utf8'))).filter(m=>m.code&&m.route).sort((a,b)=>a.code.localeCompare(b.code));
const arg = k => { const i = process.argv.indexOf('--'+k); return i>0?process.argv[i+1]:null; };
const limit = parseInt(arg('limit')||'0',10); if (limit>0) metas = metas.slice(0, limit);
const codes = arg('codes'); if (codes) metas = metas.filter(m=>codes.split(',').includes(m.code));
const resFile = arg('out') || path.join(OUT,'clone_render.jsonl');
const skipDone = fs.existsSync(resFile) ? new Set(fs.readFileSync(resFile,'utf8').split('\n').filter(Boolean).map(l=>{try{return JSON.parse(l).code}catch(e){return null}}).filter(Boolean)) : new Set();
metas = metas.filter(m=>!skipDone.has(m.code));
console.log('TODO', metas.length);
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 813 } });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
let errs=[]; p.on('pageerror', e=>errs.push(e.message.slice(0,80)));
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(4000);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({force:true}).catch(()=>{});
await p.click('button:has-text("登 录")');
await p.waitForTimeout(9000);
await p.goto('https://wcz.zb-j.com/#/home', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(6000);
for (let i=0;i<metas.length;i++){
  const m = metas[i]; errs=[];
  const rel = m.route.replace('/images/pages/','');
  const t0=Date.now();
  // 与源站采集一致：从首页 SPA 路由跳转（保留 store 的 fontTypes=2 拆字字体状态）
  await p.evaluate(r => { location.hash = '#/images/pages/' + r; }, rel);
  await p.waitForSelector('#showImage', { timeout: 20000 }).catch(()=>{});
  const waitReady = async () => {
    let st=null, sig='', stable=0; const tReady=Date.now();
    for (let k=0;k<30;k++){
      await p.waitForTimeout(600);
      st = await p.evaluate(()=>{ const s=document.getElementById('showImage'); if(!s) return null; const t=s.innerText||''; return {n:s.querySelectorAll('.editable-content').length, len:t.length, imgs:s.querySelectorAll('img').length, init: /正在初始化|资源正在准备/.test(document.body.innerText||''), txt:t.replace(/\s+/g,' ').trim().slice(0,12000)}; });
      if(!st) continue;
      const s2 = st.n+'|'+st.len+'|'+st.imgs;
      if (st.init) { stable=0; continue; }
      if (s2===sig && !st.init && st.len>0 && (Date.now()-tReady)>1500) { stable++; if (stable>=2) break; } else { stable=0; sig=s2; }
    }
    return st;
  };
  let st = await waitReady();
  if (!st || !st.len) {  // SPA 跳转偶发不渲染 → 硬刷新重试（会丢 fontTypes=2，仅作兜底）
    await p.goto('https://wcz.zb-j.com/#/images/pages/'+rel, { waitUntil:'domcontentloaded', timeout:60000 }).catch(()=>{});
    await p.evaluate(()=>{ try{ localStorage.setItem('configFontTypesIndex','2'); }catch(e){} });
    await p.reload({ waitUntil:'domcontentloaded', timeout:60000 }).catch(()=>{});
    const st2 = await waitReady(); if (st2 && st2.len) st = st2;
  }
  const file = path.join(OUT, m.code+'.png');
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(data,'base64'));
  fs.appendFileSync(resFile, JSON.stringify({ code: m.code, route: m.route, ms: Date.now()-t0, ok: !!st, n: st?st.n:-1, len: st?st.len:-1, imgs: st?st.imgs:-1, text: st?st.txt:'', errs: errs.slice(0,2), shot: file })+'\n');
  if ((i+1)%20===0) console.log('done', i+1, '/', metas.length);
}
console.log('ALLDONE', metas.length);
await b.close();
