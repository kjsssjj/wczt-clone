import fs from 'fs';
import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
const OUT='/opt/wczt-clone/audit/compare/live'; fs.mkdirSync(OUT,{recursive:true});
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args:['--no-sandbox'] });
async function shot(url, label, login){
  const ctx = await b.newContext({ viewport:{width:1440,height:813} });
  const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p);
  let errs=[]; p.on('pageerror',e=>errs.push(e.message.slice(0,80)));
  let bad=[]; p.on('response', r=>{ if(r.status()>=400) bad.push(r.status()+' '+r.url().slice(-50)); });
  let reqs=new Set(); p.on('request', r=>{ const u=r.url(); if(/\/tu\/|\/api\//.test(u)) reqs.add(r.method()+' '+u.split('?')[0].replace(/^https?:\/\/[^/]+/,'')); });
  await p.goto(url, { waitUntil:'domcontentloaded', timeout:90000 });
  await p.waitForTimeout(5000);
  if (login) {
    await p.fill('input[placeholder="请输入账号"]','admin');
    await p.fill('input[placeholder="请输入密码"]','12345678');
    for (const c of await p.$$('input[type=checkbox]')) await c.check({force:true}).catch(()=>{});
    await p.click('button:has-text("登 录")'); await p.waitForTimeout(9000);
  }
  await p.waitForTimeout(3000);
  const { data } = await cdp.send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(`${OUT}/${label}.png`, Buffer.from(data,'base64'));
  const txt = (await p.innerText('body')).replace(/\s+/g,' ').slice(0,3000);
  console.log(label, '| url', p.url(), '| tiles', await p.$$eval('.home-tile', e=>e.length).catch(()=>-1), '| imgs ok', await p.$$eval('img', a=>a.filter(i=>i.naturalWidth>0).length).catch(()=>-1), '/', await p.$$eval('img',a=>a.length).catch(()=>-1), '| err', errs.length, '| 4xx', bad.length, '| api', [...reqs].length);
  console.log(label, 'TXT', txt.slice(0,200));
  fs.writeFileSync(`${OUT}/${label}.json`, JSON.stringify({url:p.url(), text:txt, errs, bad, reqs:[...reqs]}, null, 1));
  await ctx.close();
}
await shot('https://wcztnew.com/#/login', 'login_orig', false);
await shot('https://wcz.zb-j.com/#/login', 'login_clone', false);
await shot('https://wcz.zb-j.com/#/login', 'home_clone', true);
await b.close();
