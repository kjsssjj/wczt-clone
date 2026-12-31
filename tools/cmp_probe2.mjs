import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 813 } });
const p = await ctx.newPage();
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(4000);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({force:true}).catch(()=>{});
await p.click('button:has-text("登 录")'); await p.waitForTimeout(9000);
for (const rel of ['dingzhi4/page1','gongshang/page1']) {
  await p.goto('https://wcz.zb-j.com/#/images/pages/'+rel, { waitUntil:'domcontentloaded', timeout:60000 });
  await p.reload({ waitUntil:'domcontentloaded', timeout:60000 });
  await p.waitForSelector('#showImage', { timeout: 20000 }).catch(()=>{});
  await p.waitForTimeout(9000);
  const info = await p.evaluate(()=>{ const s=document.getElementById('showImage'); if(!s) return {nope:true}; const cs=getComputedStyle(s); return {children:s.children.length, textLen:(s.innerText||'').length, textContentLen:(s.textContent||'').length, disp:cs.display, vis:cs.visibility, w:s.clientWidth, h:s.clientHeight, html:s.outerHTML.slice(0,600), bodyHas: (document.body.innerText||'').includes('交易'), canvases:document.querySelectorAll('canvas').length, imgs:s.querySelectorAll('img').length}; });
  console.log(rel, JSON.stringify(info).slice(0,700));
}
await b.close();
