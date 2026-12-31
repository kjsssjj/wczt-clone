import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.on('response', async r=>{ const u=r.url(); if(/\.js(\?|$)/.test(u)){ try{ const t=await r.text(); if(t.includes('api.wcztnew.com')) console.log('HAS-HOST', u.replace('https://wcz.zb-j.com',''), t.length); }catch{} } });
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(5000);
console.log('scripts', (await p.$$eval('script', s=>s.map(x=>x.src||'inline'))).join(' | '));
await b.close();
