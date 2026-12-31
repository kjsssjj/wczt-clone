// refresh_fixtures.mjs — 克隆端 server/fixtures 接口快照与源站最新响应比对，差异项备份后覆盖
// 用法：node refresh_fixtures.mjs [--apply]   （--apply 才写文件）
// 只读 GET；带 api_harvest 会话 bearer 调 https://api.wcztnew.com；/api/public/* 走站点域 https://wcztnew.com
// 比较前归一化 "timestamp":<数字>（易变噪声）。不刷新：_tu_menu_pcMenuVersion（安全红线：必须空 menuVersionText）、
// _tu_auth_session-check（登录态）
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const AH = '/root/scan/wczt-8.5.5/tools/api_harvest/';
const { httpReq } = require(AH + 'api.js');
const { loadSession } = require(AH + 'session.js');
const APPLY = process.argv.includes('--apply');
const FIX = '/opt/wczt-clone/server/fixtures';
const BAK = path.join(FIX, '.bak');
const SKIP = new Set(['_tu_menu_pcMenuVersion.json', '_tu_auth_session-check.json']);
const norm = (s) => s.replace(/"timestamp":\d+/g, '"timestamp":0').replace(/"serverTime":\d+/g, '"serverTime":0');
const sess = loadSession();
const headers = { Authorization: 'Bearer ' + sess.bearer };
const files = fs.readdirSync(FIX).filter((f) => f.endsWith('.json') && !SKIP.has(f));
const out = { at: new Date().toISOString(), apply: APPLY, checked: 0, same: 0, diff: [], na: [], failed: [] };
for (const f of files) {
  const ep = '/' + f.replace(/\.json$/, '').replace(/^_/, '').replace(/_/g, '/');
  const url = ep.startsWith('/api/public/') ? 'https://wcztnew.com' + ep : ep;
  let r;
  try { r = await httpReq('GET', url, { headers }); } catch (e) { out.failed.push([f, String(e.message || e).slice(0, 80)]); continue; }
  out.checked++;
  const live = JSON.stringify(r.data);
  const cur = JSON.stringify(JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8')));
  if (live.includes('"code":404') || live.includes('Not Found') || /^"\s*<(!DOCTYPE|html)/i.test(live.trim())) { out.na.push({ file: f, ep, note: '源站无此 API（404 或回落 SPA HTML），本地夹具保持不动' }); continue; }
  if (norm(live) === norm(cur)) { out.same++; continue; }
  let i = 0; const A = norm(live), B = norm(cur);
  while (i < A.length && i < B.length && A[i] === B[i]) i++;
  out.diff.push({ file: f, ep, at: i, liveLen: A.length, curLen: B.length, liveSnip: A.slice(i, i + 110), curSnip: B.slice(i, i + 110) });
  if (APPLY) {
    fs.mkdirSync(BAK, { recursive: true });
    fs.copyFileSync(path.join(FIX, f), path.join(BAK, f.replace(/\.json$/, '') + '.' + Date.now() + '.json'));
    fs.writeFileSync(path.join(FIX, f), live);
  }
}
fs.writeFileSync('/opt/wczt-clone/audit/compare/fixtures_refresh.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify({ checked: out.checked, same: out.same, diff: out.diff.length, na: out.na.length, failed: out.failed.length, apply: APPLY }));
for (const d of out.diff) console.log('DIFF', d.file, JSON.stringify(d).slice(0, 420));
for (const d of out.na) console.log('NA', d.file, d.ep);
