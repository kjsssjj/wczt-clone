import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
const net=[]; p.on('response', r=>{ const u=r.url(); if(u.includes('/tu/')||u.includes('/api/')) net.push(r.status()+' '+r.request().method()+' '+u.replace('https://wcz.zb-j.com','').slice(0,90)+' '+r.headers()['content-type']+' '+(r.headers()['content-length']||'')); });
const errs=[]; p.on('pageerror', e=>errs.push(String(e).slice(0,240))); p.on('console', m=>{ if(m.type()==='error') errs.push('C:'+m.text().slice(0,200)); });
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(4000);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({force:true}).catch(()=>{});
await p.click('button:has-text("登 录")');
await p.waitForTimeout(2500);
await p.click('button:has-text("确 定")').catch(()=>{});
await p.waitForTimeout(6000);
// click first template tile
const t = await p.$('text=银行扫码转出');
console.log('group found', !!t);
if (t) await t.click();
await p.waitForTimeout(2500);
const cards = await p.$$eval('[class*=template-item],[class*=item]', els=>els.slice(0,5).map(e=>e.className+'|'+e.innerText.slice(0,30)));
console.log('cards', JSON.stringify(cards).slice(0,400));
// click first img tile
const img = await p.$('.item img, [class*=list] img');
if (img) { await img.click(); }
await p.waitForTimeout(7000);
console.log('URL', p.url());
console.log('TEXT', (await p.innerText('body')).slice(0,300).replace(/\n+/g,' | '));
console.log('NET', [...new Set(net)].slice(-12).join('\n'));
console.log('ERRS', errs.slice(-6).join('\n'));
await p.screenshot({ path: '/opt/wczt-clone/audit/e2e_4_tpl.png' });
await b.close();
