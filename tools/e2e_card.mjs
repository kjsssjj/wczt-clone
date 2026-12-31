import fs from 'fs';
import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
p.on('pageerror', e=>console.log('PAGEERR', e.message.slice(0,150)));
p.on('response', r=>{ const u=r.url(); if(u.includes('e526')||u.includes('recharge')) console.log('RES', r.status(), u.replace('https://wcz.zb-j.com','').slice(0,80)); });
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(4000);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({force:true}).catch(()=>{});
await p.click('button:has-text("登 录")');
await p.waitForTimeout(7000);
const btn = await p.$('button:has-text("卡密充值"), a:has-text("卡密充值"), :text("卡密充值")');
console.log('btn found', !!btn);
if (btn) { await btn.click(); await p.waitForTimeout(2500);
  console.log('URL after click', p.url());
  console.log('TEXT', (await p.innerText('body')).slice(0,300).replace(/\n+/g,' | '));
  const inp = await p.$('input[type=text], textarea, input:not([type])');
  if (inp) { console.log('has input placeholder', await inp.getAttribute('placeholder')); }
}
await b.close();
