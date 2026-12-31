import fs from 'fs';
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
const out = await p.evaluate(async () => {
  const raw = localStorage.getItem('c9008d17682b448aaefbcb518c293a49');
  const r = { hasToken: !!raw, lsKeys: Object.keys(localStorage) };
  // 克隆端会话校验：用前端拿到的 token 调 session-check（同源）
  try {
    const tk = raw ? (JSON.parse(raw).accessToken || raw) : '';
    const resp = await fetch('/tu/auth/session-check', { headers: { Authorization: 'Bearer ' + tk } });
    r.sessionCheck = { status: resp.status, body: (await resp.text()).slice(0, 200) };
  } catch (e) { r.sessionCheck = { err: String(e) }; }
  // 缓存保护接口
  const c = await fetch('/tu/menu/cache-access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  r.cacheAccess = { status: c.status, body: (await c.text()).slice(0, 200) };
  const v = await fetch('/tu/appTuPageApp/checkVersion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  r.checkVersion = { status: v.status, body: (await v.text()).slice(0, 200) };
  const t = await fetch('/tu/menu/all');
  r.menuAll = { status: t.status, body: (await t.text()).slice(0, 200) };
  return r;
});
out.hasToken = out.hasToken; delete out.lsKeys;
fs.writeFileSync('/opt/wczt-clone/audit/compare/api_auth.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out).slice(0, 900));
await b.close();
