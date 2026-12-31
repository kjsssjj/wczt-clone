import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
const cdp = await p.context().newCDPSession(p);
await cdp.send('Network.enable');
await cdp.send('Debugger.enable');
await cdp.send('Debugger.setAsyncCallStackDepth', { maxDepth: 40 });
cdp.on('Network.requestWillBeSent', e => {
  if (!e.request.url.includes('getVersionImagesBin')) return;
  if ((e.initiator.type || '') === 'preflight') return;
  let st = e.initiator && e.initiator.stack; let lvl = 0;
  while (st && lvl < 8) {
    console.log(' -- stack level', lvl, 'frames:', st.callFrames.length);
    st.callFrames.slice(0, 8).forEach(f => console.log('   ', f.functionName || '(anon)', f.url.split('/').pop(), f.lineNumber + ':' + f.columnNumber));
    st = st.parent; lvl++;
  }
});
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForSelector('input[placeholder="请输入账号"]', { timeout: 30000 });
await p.waitForTimeout(1500);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({ force: true }).catch(() => {});
await p.click('button:has-text("登 录")');
await p.waitForTimeout(12000);
await b.close();
