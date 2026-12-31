import fs from 'fs';
import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1600, height: 950 } });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
const shot = async (f)=>{const {data}=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(f,Buffer.from(data,'base64'));};
ctx.on('page', pg=>console.log('NEWPAGE', pg.url()));
p.on('response', r=>{ const u=r.url(); if(u.includes('recharge')||u.includes('e526')||u.includes('card')) console.log('RES', r.status(), r.request().method(), u.replace('https://wcz.zb-j.com','').slice(0,80)); });
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(4000);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({force:true}).catch(()=>{});
await p.click('button:has-text("登 录")');
await p.waitForTimeout(9000);
for (const e of await p.$$('span:has-text("卡密充值")')) { if (await e.isVisible()) { await e.click(); break; } }
await p.waitForTimeout(4000);
console.log('URL', p.url());
console.log('MODAL', await p.evaluate(()=>Array.from(document.querySelectorAll('.ant-modal,.ant-modal-title,.ant-modal-body')).map(e=>e.innerText.slice(0,120)).join('||')));
console.log('TEXT', (await p.innerText('body')).slice(0,400).replace(/\n+/g,' | '));
await shot('/opt/wczt-clone/audit/final_recharge.png');
const inp = await p.$('.ant-modal input');
if (inp) { await inp.fill('TEST-CODE-1234'); p.on('request', r=>{ if(r.method()!=='GET') console.log('POSTREQ', r.url().slice(-70), (r.postData()||'').slice(0,200)); }); p.on('requestfailed', r=>console.log('REQFAIL', r.url().slice(-60), r.failure()?.errorText)); p.on('console', m=>{ if(m.type()==='error') console.log('CERR', m.text().slice(0,150)); }); await p.click('.ant-modal button:has-text("确 定")'); await p.waitForTimeout(4000);
  console.log('AFTER SUBMIT', await p.evaluate(()=>Array.from(document.querySelectorAll('.ant-message,.ant-modal')).map(e=>e.innerText.slice(0,100)).join('||')));
}
await b.close();
