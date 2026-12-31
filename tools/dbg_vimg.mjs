import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
import { createRequire } from 'module';
const require = createRequire('/opt/wczt-clone/server/');
const sm2 = require('sm-crypto').sm2;
const PRIV = 'df7613cc4590e9eb435d922396cdf48863c1d61ba2bb2cfe21ca127eb6daa728';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
p.on('request', r => {
  if (!r.url().includes('getVersionImagesBin')) return;
  const d = (r.postData() || '');
  let body = {}; try { body = JSON.parse(d); } catch {}
  const raw = body.data ? sm2.doDecrypt(Buffer.from(body.data, 'base64').toString('hex'), PRIV, 1) : '';
  console.log('URL', r.url(), '| body keys', Object.keys(body), '| data len', (body.data || '').length);
  console.log('DECRYPTED:', raw.slice(0, 600));
});
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(3500);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({ force: true }).catch(() => {});
await p.click('button:has-text("登 录")');
await p.waitForTimeout(11000);
await p.click('.home-tile').catch(() => {});
await p.waitForTimeout(8000);
await b.close();
