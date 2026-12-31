// 有头浏览器（Xvfb :99，实测环境）验证「保存图片 / 复制图片」是否真的能出图
// 用法：node tools/headful_save.mjs  （需 Chrome 已带 --remote-debugging-port=9422 运行）
// 说明：只读探针 + 一次真实点击，下载落到 /tmp/dl_headful，不写任何凭据到磁盘
const PORT = process.env.CDP_PORT || '9422';
const BASE = 'https://wcz.zb-j.com';
const DL = process.env.DL_DIR || '/tmp/dl_headful';
const fs = await import('node:fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(DL, { recursive: true });

const tgt = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(tgt.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
};
const cdp = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id;
  pending.set(i, (d) => (d.error ? rej(new Error(method + ': ' + JSON.stringify(d.error))) : res(d.result)));
  ws.send(JSON.stringify({ id: i, method, params }));
});
const js = async (expr) => {
  const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('js: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails));
  return r.result.value;
};
const click = async (x, y, wait = 0.6) => {
  for (const type of ['mousePressed', 'mouseReleased'])
    await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  await sleep(wait * 1000);
};
const center = (expr) => js(`(()=>{const e=${expr};if(!e)return null;const q=e.getBoundingClientRect();return [Math.round(q.x+q.width/2),Math.round(q.y+q.height/2)]})()`);

await cdp('Page.enable');
await cdp('Runtime.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await cdp('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL, eventsEnabled: true });
const dlEvents = [];
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (d.method && d.method.startsWith('Browser.download')) dlEvents.push(d);
});
await cdp('Page.navigate', { url: BASE + '/#/login' });
await sleep(6000);

// 登录（克隆端本地夹具，任意账号口令可登录）
if (await js('location.hash') === '#/login') {
  const a = await center("[...document.querySelectorAll('input')].find(i=>i.placeholder==='请输入账号')");
  const p = await center("[...document.querySelectorAll('input')].find(i=>i.placeholder==='请输入密码')");
  await click(a[0], a[1], 0.3);
  await cdp('Input.insertText', { text: 'admin' });
  await click(p[0], p[1], 0.3);
  await cdp('Input.insertText', { text: '12345678' });
  const b = await center("[...document.querySelectorAll('button')].find(x=>x.innerText.replace(/\\s/g,'')==='登录'&&x.getBoundingClientRect().y>300)");
  await click(b[0], b[1], 3);
}
console.log('after login hash =', await js('location.hash'));

// 进编辑器
await js("location.hash='#/images/pages/baseTool?imagesId=8ZfarDel'");
await sleep(9000);
console.log('hasImage =', await js("!!document.getElementById('showImage')"));
console.log('imgs =', await js(`JSON.stringify([...document.querySelectorAll('#showImage img')].map(i=>[i.complete,i.naturalWidth,i.naturalHeight]))`));
const env = await js(`(()=>{const c=document.createElement('canvas');c.width=8;c.height=8;const x=c.getContext('2d');x.fillStyle='#0f0';x.fillRect(0,0,8,8);const i=new Image();i.src=c.toDataURL();const t=performance.now();return i.decode().then(()=>'decode OK '+(performance.now()-t).toFixed(0)+'ms').catch(e=>'decode ERR '+e)})()`);
console.log('decode test (headful) =', env);

// 真实点击「保存图片」
const saveBtn = await center("[...document.querySelectorAll('button')].find(x=>/保存图片/.test(x.innerText))");
console.log('saveBtn at', saveBtn);
if (saveBtn) {
  await click(saveBtn[0], saveBtn[1], 1);
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    const toast = await js("[...document.querySelectorAll('.ant-message-notice')].map(x=>x.innerText).join('|')");
    const files = fs.readdirSync(DL);
    const loading = await js("!!document.querySelector('.ant-btn-loading, .ant-spin-spinning')");
    if (files.length && !loading) { console.log('t=' + (i + 1) + 's toast=' + toast + ' files=' + JSON.stringify(files)); break; }
    if (toast && !loading) { console.log('t=' + (i + 1) + 's toast=' + toast + ' files=' + JSON.stringify(files)); break; }
    if (i === 39) console.log('timeout toast=' + toast + ' loading=' + loading + ' files=' + JSON.stringify(files));
  }
}
console.log('download events =', JSON.stringify(dlEvents.map(e => [e.method, e.params?.suggestedFilename || e.params?.state || ''])));
for (const f of fs.readdirSync(DL)) {
  const p = DL + '/' + f;
  console.log('file', f, fs.statSync(p).size, 'bytes');
}
await cdp('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync('/tmp/dl_headful/after_save.png', Buffer.from(r.data, 'base64')));
console.log('screenshot /tmp/dl_headful/after_save.png');
// 收尾：关闭本次新建的标签页
await fetch(`http://127.0.0.1:${PORT}/json/close/${tgt.id}`).catch(() => {});
ws.close();
