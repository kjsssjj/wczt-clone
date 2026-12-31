import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1600, height: 950 } });
const p = await ctx.newPage();
let errs=[]; p.on('pageerror', e=>errs.push(e.message.slice(0,90)));
ctx.on('page', pg=>console.log('NEWPAGE', pg.url()));
p.on('response', r=>{ if(r.status()>=400) console.log('HTTP', r.status(), r.url().slice(-60)); });
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(4000);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({force:true}).catch(()=>{});
await p.click('button:has-text("登 录")');
await p.waitForTimeout(9000);
for (const label of ['公告','模板迁移/导入','我的收藏','最近使用','单图收藏','系统设置','多开窗口','图查询']) {
  errs=[]; const before = p.url();
  const els = await p.$$(`text=${label}`);
  let clicked=false;
  for (const e of els) { if (await e.isVisible()) { await e.click({force:true, timeout:5000}).catch(()=>{}); clicked=true; break; } }
  await p.waitForTimeout(2500);
  const modal = await p.evaluate(()=>Array.from(document.querySelectorAll('.ant-modal,.ant-drawer,.ant-message,.ant-notification')).map(e=>e.innerText.replace(/\s+/g,' ').slice(0,120)).join(' || '));
  console.log('['+label+']', clicked?'clicked':'NOTFOUND', 'url', p.url()===before?'same':p.url().slice(-40), '| modal:', modal.slice(0,150), '| err:', errs.slice(0,2).join(';'));
  for (const c of await p.$$('.ant-modal-close')) { await c.click({force:true}).catch(()=>{}); }
  await p.keyboard.press('Escape'); await p.waitForTimeout(800);
}
await b.close();
