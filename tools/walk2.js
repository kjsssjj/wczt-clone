// walk2.js — 第二批：分类、模板详情、搜索、收藏/最近/单图、设置
const http = require('http');
const fs = require('fs');
const PORT = 9424;
const OUT = '/opt/wczt-clone/net/walk_steps2.jsonl';
const get = p => new Promise((r, j) => http.get({ host: '127.0.0.1', port: PORT, path: p }, x => { let b = ''; x.on('data', d => b += d); x.on('end', () => r(b)); }).on('error', j));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const t = JSON.parse(await get('/json/list')).find(x => x.type === 'page' && x.url.includes('wcztnew'));
  const ws = new WebSocket(t.webSocketDebuggerUrl); let id = 0; const P = new Map();
  const send = (m, p = {}) => new Promise(r => { const k = ++id; P.set(k, r); ws.send(JSON.stringify({ id: k, method: m, params: p })); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && P.has(m.id)) { P.get(m.id)(m); P.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 150); return r.result?.result?.value; };
  const step = async (label, expr, wait = 4000) => {
    const r = await ev(expr); await sleep(wait);
    const snap = await ev('({href:location.href, text:(document.body.innerText||"").replace(/\\s+/g," ").slice(0,200)})');
    fs.appendFileSync(OUT, JSON.stringify({ label, r: typeof r === 'string' ? r.slice(0, 150) : r, snap }) + '\n');
    console.log(label, '->', (snap?.href || '').slice(0, 90), '|', (snap?.text || '').slice(0, 70));
  };
  // 点 ant-btn 按钮（含内部 span 文本匹配）
  const clickBtn = txt => `(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.innerText||'').trim()===${JSON.stringify(txt)});if(!b)return 'nobtn';b.click();return 'ok'})()`;
  const clickTile = i => `(()=>{const ts=[...document.querySelectorAll('.home-tile')];if(!ts[${i}])return 'notile';ts[${i}].click();return 'ok '+ts.length})()`;
  await step('hash_home', 'location.hash="#/home"', 3500);
  await step('click_cat_bank', clickBtn('国内银行'), 5000);
  await step('click_tile0', clickTile(0), 6000);
  await step('back_home', 'location.hash="#/home"', 3500);
  await step('click_fav', clickBtn('我的收藏'), 4000);
  await step('click_recent', clickBtn('最近使用'), 4000);
  await step('click_single_fav', '(()=>{const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("单图收藏"));if(!b)return "no";b.click();return "ok"})()', 4000);
  await step('click_settings', '(()=>{const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("系统设置"));if(!b)return "no";b.click();return "ok"})()', 3000);
  await step('close_modal', 'document.querySelector(".ant-modal-close")?.click()||"no"', 1500);
  await step('home2', 'location.hash="#/home"', 3000);
  // 搜索
  await step('search_type', `(()=>{const i=document.querySelector('input[type=search]')||document.querySelector('input');if(!i)return 'noinput';const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;s.call(i,'银行');i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,bubbles:true}));i.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:13,bubbles:true}));return 'typed'})()`, 5000);
  await step('home3', 'location.hash="#/home"', 3000);
  console.log('DONE'); process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
