import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
await p.addInitScript(() => {
  const o = XMLHttpRequest.prototype.open;
  window.__stk = [];
  XMLHttpRequest.prototype.open = function (m, u) {
    if (String(u).includes('getVersionImagesBin')) { try { window.__stk.push(new Error().stack); } catch (e) {} }
    return o.apply(this, arguments);
  };
});
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForSelector('input[placeholder="请输入账号"]', { timeout: 30000 });
await p.waitForTimeout(1200);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({ force: true }).catch(() => {});
await p.click('button:has-text("登 录")');
await p.waitForTimeout(12000);
const stk = await p.evaluate(() => window.__stk || []);
console.log('STACKS', stk.length);
stk.slice(0, 2).forEach(s => console.log(s));
await b.close();
