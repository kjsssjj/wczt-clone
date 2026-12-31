import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(4000);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({force:true}).catch(()=>{});
await p.click('button:has-text("登 录")');
await p.waitForTimeout(6000);
await p.click('.home-tile');
for (const w of [5000, 10000, 15000]) { await p.waitForTimeout(w);
  const t=await p.innerText('body');
  console.log('T+'+w, 'len', t.length, 'has收款户名', t.includes('收款户名'), 'loading', t.includes('正在加载'), '|', t.slice(0,120).replace(/\n+/g,' '));
}
await p.screenshot({ path: '/opt/wczt-clone/audit/e2e_9.png' });
await b.close();
