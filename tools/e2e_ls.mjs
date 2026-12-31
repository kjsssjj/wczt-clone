import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('https://wcz.zb-j.com/#/login', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(5000);
console.log(await p.evaluate(()=>Object.fromEntries(Object.keys(localStorage).filter(k=>localStorage[k].length<4000).map(k=>[k, localStorage[k].slice(0,300)]))));
console.log('HOST-IN-LS', await p.evaluate(()=>Object.keys(localStorage).filter(k=>localStorage[k].includes('wcztnew'))));
console.log('HOST-IN-WIN', await p.evaluate(()=>Object.keys(window).filter(k=>{try{return typeof window[k]==='string'&&window[k].includes('wcztnew')}catch{return false}})));
await b.close();
