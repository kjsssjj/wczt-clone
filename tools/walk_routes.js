// walk_routes.js — 在已登录的 9424 Chrome（走 mitm 18080）里点一遍原站主要页面，抓 flows
const http = require('http');
const fs = require('fs');
const OUT = '/opt/wczt-clone/net/walk_steps.jsonl';
const PORT = 9424;
const get = p => new Promise((r, j) => http.get({ host: '127.0.0.1', port: PORT, path: p }, x => { let b = ''; x.on('data', d => b += d); x.on('end', () => r(b)); }).on('error', j));
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const t = JSON.parse(await get('/json/list')).find(x => x.type === 'page' && x.url.includes('wcztnew'));
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let id = 0; const P = new Map();
  const send = (m, p = {}) => new Promise(r => { const k = ++id; P.set(k, r); ws.send(JSON.stringify({ id: k, method: m, params: p })); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && P.has(m.id)) { P.get(m.id)(m); P.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 120); return r.result?.result?.value; };
  const step = async (label, expr, wait = 3000) => {
    const r = await ev(expr);
    await sleep(wait);
    const snap = await ev('({href:location.href, text:(document.body.innerText||"").replace(/\\s+/g," ").slice(0,220)})');
    fs.appendFileSync(OUT, JSON.stringify({ label, r: typeof r === 'string' ? r.slice(0, 120) : r, snap }) + '\n');
    console.log(label, '->', snap?.href, '|', (snap?.text || '').slice(0, 80));
  };
  const clickText = txt => `(()=>{const els=[...document.querySelectorAll('a,button,div,span,li')].filter(e=>e.children.length===0&&(e.textContent||'').trim()===${JSON.stringify(txt)});if(!els.length)return 'notfound';els[0].click();return 'clicked '+els[0].tagName})()`;

  await step('home', 'location.hash="#/home"', 3500);
  await step('category_bank', clickText('国内银行'), 3500);
  await step('category_all', clickText('全部模版'), 3500);
  await step('fav', clickText('我的收藏'), 3000);
  await step('recent', clickText('最近使用'), 3000);
  await step('settings', clickText('系统设置'), 2500);
  await step('recharge_dialog', clickText('卡密充值'), 2500);
  await step('close_dialog', 'document.querySelector(".ant-modal-close, .van-popup__close-icon, [class*=close]")?.click()||"none"', 1500);
  await step('route_management', 'location.hash="#/management"', 3000);
  await step('route_myDevTool', 'location.hash="#/myDevTool"', 3000);
  await step('route_myPhone', 'location.hash="#/myPhone"', 3000);
  await step('route_baseTool', 'location.hash="#/images/pages/baseTool"', 3000);
  await step('route_browser', 'location.hash="#/browser"', 3000);
  await step('back_home', 'location.hash="#/home"', 3000);
  console.log('DONE');
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
