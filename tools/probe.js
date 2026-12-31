// probe.js — 探查 home 页侧栏/模板卡片/搜索框的 DOM 结构与点击后路由
const http = require('http');
const PORT = 9424;
const get = p => new Promise((r, j) => http.get({ host: '127.0.0.1', port: PORT, path: p }, x => { let b = ''; x.on('data', d => b += d); x.on('end', () => r(b)); }).on('error', j));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const t = JSON.parse(await get('/json/list')).find(x => x.type === 'page' && x.url.includes('wcztnew'));
  const ws = new WebSocket(t.webSocketDebuggerUrl); let id = 0; const P = new Map();
  const send = (m, p = {}) => new Promise(r => { const k = ++id; P.set(k, r); ws.send(JSON.stringify({ id: k, method: m, params: p })); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && P.has(m.id)) { P.get(m.id)(m); P.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 200); return r.result?.result?.value; };
  console.log('hash', await ev('location.hash'));
  console.log('sidebar', await ev(`JSON.stringify([...document.querySelectorAll('.sidebar *, [class*=side] *, [class*=menu] *')].slice(0,40).map(e=>e.tagName+'.'+(e.className||'').toString().slice(0,40)+' :: '+(e.textContent||'').trim().slice(0,20)))`));
  console.log('cards', await ev(`JSON.stringify([...document.querySelectorAll('img')].slice(0,12).map(e=>({src:e.src.slice(0,90), cls:(e.className||'').toString().slice(0,30), pw:e.parentElement.className.slice(0,40)})))`));
  console.log('inputs', await ev(`JSON.stringify([...document.querySelectorAll('input')].slice(0,8).map(e=>({ph:e.placeholder,cls:(e.className||'').toString().slice(0,30),type:e.type})))`));
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
