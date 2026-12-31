// 浏览器端验证：登录后前端是否真的调用了 cache-access/checkVersion/7e15，且无报错
import fs from 'fs';
import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
const hits = {};
p.on('response', async r => {
  const u = r.url();
  const m = ['cache-access', 'checkVersion', '7e1543c072a74a06b7b900994ed26b33', 'getVersionImagesBin', 'versionImagesList'].find(k => u.includes(k));
  if (m) { let t = ''; try { t = await r.text(); } catch {} hits[u.replace('https://wcz.zb-j.com', '')] = { status: r.status(), len: t.length, head: t.slice(0, 160) }; }
});
let errs = [];
p.on('pageerror', e => errs.push('PAGEERR ' + e.message.slice(0, 100)));
p.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errs.push('CERR ' + m.text().slice(0, 100)); });
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(3500);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({ force: true }).catch(() => {});
await p.click('button:has-text("登 录")');
await p.waitForTimeout(8000);
// 打开一个模板页，触发 7e15 / 模板相关调用
await p.click('.home-tile').catch(() => {});
await p.waitForTimeout(9000);
console.log('HITS', JSON.stringify(hits, null, 1));
console.log('ERRS', errs.length, errs.join(' | '));
await b.close();
