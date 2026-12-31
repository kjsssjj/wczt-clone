// cmp_text.mjs — 克隆端逐页抓 #showImage 全文（不截图，仅文本），用于与原站 html 做 DOM 文本相似度
import fs from 'fs'; import path from 'path';
import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const OUT = '/opt/wczt-clone/audit/compare/pages';
const PAGES = '/root/scan/wczt-8.5.5/collect/pages';
let metas = fs.readdirSync(PAGES).filter(f => f.endsWith('.meta.json')).map(f => JSON.parse(fs.readFileSync(path.join(PAGES, f), 'utf8'))).filter(m => m.code && m.route).sort((a, b) => a.code.localeCompare(b.code));
const resFile = path.join(OUT, 'clone_text.jsonl');
const skipDone = fs.existsSync(resFile) ? new Set(fs.readFileSync(resFile, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l).code } catch (e) { return null } }).filter(Boolean)) : new Set();
metas = metas.filter(m => !skipDone.has(m.code));
console.log('TODO', metas.length);
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 813 } });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(4000);
await p.fill('input[placeholder="请输入账号"]', 'admin');
await p.fill('input[placeholder="请输入密码"]', '12345678');
for (const c of await p.$$('input[type=checkbox]')) await c.check({ force: true }).catch(() => { });
await p.click('button:has-text("登 录")');
await p.waitForTimeout(9000);
for (let i = 0; i < metas.length; i++) {
  const m = metas[i];
  const rel = m.route.replace('/images/pages/', '');
  const t0 = Date.now();
  await p.goto('https://wcz.zb-j.com/#/images/pages/' + rel, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForSelector('#showImage', { timeout: 20000 }).catch(() => { });
  let st = null, sig = '', stable = 0; const tReady = Date.now();
  for (let k = 0; k < 30; k++) {
    await p.waitForTimeout(400);
    st = await p.evaluate(() => { const s = document.getElementById('showImage'); if (!s) return null; const t = s.innerText || ''; return { n: s.querySelectorAll('.editable-content').length, len: t.length, imgs: s.querySelectorAll('img').length, init: /正在初始化|资源正在准备/.test(document.body.innerText || ''), txt: t.replace(/\s+/g, ' ').trim() }; });
    if (!st) continue;
    const s2 = st.n + '|' + st.len + '|' + st.imgs;
    if (st.init) { stable = 0; continue; }
    if (s2 === sig && !st.init && st.len > 0 && (Date.now() - tReady) > 1200) { stable++; if (stable >= 2) break; } else { stable = 0; sig = s2; }
  }
  fs.appendFileSync(resFile, JSON.stringify({ code: m.code, ms: Date.now() - t0, n: st ? st.n : -1, len: st ? st.len : -1, imgs: st ? st.imgs : -1, text: st ? st.txt : '' }) + '\n');
  if ((i + 1) % 25 === 0) console.log('done', i + 1, '/', metas.length);
}
console.log('ALLDONE', metas.length);
await b.close();
