import fs from 'fs';
import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const out = process.env.OUT || '/tmp/rerender';
const codes = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox','--allow-file-access-from-files'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 813 }, javaScriptEnabled: false });
const p = await ctx.newPage();
for (const code of codes) {
  let h = fs.readFileSync(`/root/scan/wczt-8.5.5/collect/pages/${code}.html`, 'utf8');
  h = h.replace(/<head([^>]*)>/i, '<head$1><base href="https://wcztnew.com/">');
  const tmp = `/tmp/rerender_${code}.html`;
  fs.writeFileSync(tmp, h);
  await p.goto('file://' + tmp, { waitUntil: 'load', timeout: 60000 }).catch(e => console.log('goto err', code, e.message));
  await p.waitForTimeout(2500);
  const stats = await p.evaluate(() => { const im = [...document.images]; return { n: im.length, ok: im.filter(i => i.complete && i.naturalWidth > 0).length }; });
  await p.screenshot({ path: `${out}/${code}.png` });
  console.log(code, JSON.stringify(stats));
}
await b.close();
