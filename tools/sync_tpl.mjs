// sync_tpl.mjs — 从源站增量同步模板目录与模板内容到克隆站
// 用法：node sync_tpl.mjs [--apply] [--limit N] [--verify N]
//   默认（无 --apply）= 只比对，不改任何本地文件
//   --apply = 拉取新增/变更模板、写 data/tpl、更新 seed.json + data/menu.json
// 需要源站有效会话（api_harvest/.session.json）
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const AH = '/root/scan/wczt-8.5.5/tools/api_harvest/';
const { httpReq, cacheAccess, getTemplate } = require(AH + 'api.js');
const { loadSession } = require(AH + 'session.js');

const CLONE = '/opt/wczt-clone';
const TPL = path.join(CLONE, 'data/tpl');
const SEED = path.join(CLONE, 'web/seed.json');
const MENU = path.join(CLONE, 'data/menu.json');
const OUT = path.join(CLONE, 'audit/compare/tpl_sync.json');
const CAT_KEY = '96eec3e6ed344143bec7a5c13ee76a37';

const APPLY = process.argv.includes('--apply');
const argN = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : d; };
const LIMIT = argN('--limit', 0);

const codeOf = (u) => (u.startsWith('/images/pages/') ? u.slice('/images/pages/'.length).replace(/\//g, '_') : u);

function flatten(nodes, out = []) {
  for (const n of nodes) {
    const it = n.itme || [];
    if (it.length) flatten(it, out);
    else out.push(n);
  }
  return out;
}

function cfgVersion(file) { // 读本地 tpl 的 cfg version（不解析整份 JSON 之外的字段）
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const c0 = Array.isArray(j.cfg) ? j.cfg[0] : null;
    if (!c0) return { ok: false, why: 'no-cfg' };
    try { const o = JSON.parse(c0); return o && typeof o === 'object' && !Array.isArray(o) ? { ok: true, version: o.version || null, size: c0.length } : { ok: false, why: 'non-object-cfg' }; }
    catch { return { ok: false, why: 'cfg-not-json' }; }
  } catch (e) { return { ok: false, why: 'bad-file' }; }
}

const t0 = Date.now();
const sess = loadSession();
const seed = JSON.parse(fs.readFileSync(SEED, 'utf8'));
const locCat = JSON.parse(seed[CAT_KEY]);
const TREE_CACHE = path.join(CLONE, 'audit', 'compare', 'source_menu_tree.json');
let srcCat = null, degraded = null;
const chk = await httpReq('GET', '/tu/auth/session-check', { headers: { Authorization: 'Bearer ' + sess.bearer } });
if (!chk.data || chk.data.success !== true) {
  degraded = 'SESSION_INVALID ' + JSON.stringify(chk.data).slice(0, 100);
} else {
  const allRes = await httpReq('GET', '/tu/menu/all', { headers: { Authorization: 'Bearer ' + sess.bearer } });
  srcCat = allRes.data && allRes.data.data;
  if (!Array.isArray(srcCat) || !srcCat.length) { srcCat = null; degraded = 'BAD_MENU_RESP ' + JSON.stringify(allRes.data).slice(0, 160); }
  else fs.writeFileSync(TREE_CACHE, JSON.stringify({ at: new Date().toISOString(), cat: srcCat }));
}
if (!srcCat) {
  // 源站会话失效时的降级：用最近一次成功抓到的源站目录树快照（无快照则用 seed 基线，仅比本地自洽）
  if (fs.existsSync(TREE_CACHE)) {
    const c = JSON.parse(fs.readFileSync(TREE_CACHE, 'utf8'));
    srcCat = c.cat; degraded += ` | use_cache=${c.at}`;
  } else {
    srcCat = locCat; degraded += ' | use_seed_baseline(仅本地自洽)';
  }
  console.log('DEGRADED', degraded);
}
const srcLeaves = flatten(srcCat);
const locLeaves = flatten(locCat);
const lmap = new Map(locLeaves.filter(l => l.url).map(l => [l.url, l]));

const stats = { at: new Date().toISOString(), degraded, apply: APPLY, source_leaves: srcLeaves.length, local_leaves: locLeaves.length, new: [], changed_version: [], changed_title: [], removed: [], missing_file: [], stale_file: [], special: [], fetched: 0, fetch_failed: [], tplFiles: fs.readdirSync(TPL).filter(f => f.endsWith('.json')).length };
const todo = [];

const seen = new Set();
for (const l of srcLeaves) {
  const u = l.url; if (!u) continue;
  seen.add(u);
  const p = lmap.get(u);
  const code = codeOf(u);
  const f = path.join(TPL, code + '.json');
  if (u.startsWith('/images/pages/')) { stats.path_leaves = (stats.path_leaves || 0) + 1; continue; } // 旧版路径型页面，走 SPA 路由，不在 data/tpl
  if (!p) { stats.new.push({ url: u, code, title: l.title, imagesVersion: l.imagesVersion || null }); todo.push(l); continue; }
  if ((l.imagesVersion || null) !== (p.imagesVersion || null)) { stats.changed_version.push({ url: u, code, from: p.imagesVersion || null, to: l.imagesVersion || null }); todo.push(l); }
  if ((l.title || '') !== (p.title || '')) stats.changed_title.push({ url: u, code, from: p.title, to: l.title });
  if (!fs.existsSync(f)) { stats.missing_file.push(code); todo.push(l); continue; }
  const v = cfgVersion(f);
  if (!v.ok) { stats.special.push({ code, why: v.why }); continue; }
  if (l.imagesVersion && v.version && l.imagesVersion !== v.version) { stats.stale_file.push({ code, want: l.imagesVersion, have: v.version }); todo.push(l); }
}
for (const l of locLeaves) if (l.url && !seen.has(l.url)) stats.removed.push({ url: l.url, code: codeOf(l.url), title: l.title });

// 去重待拉清单
const uniq = new Map(); for (const l of todo) uniq.set(l.url, l);
let jobs = [...uniq.values()];
const FORCE = (() => { const i = process.argv.indexOf('--force'); return i < 0 ? [] : String(process.argv[i + 1] || '').split(',').filter(Boolean); })();
if (FORCE.length) { for (const c of FORCE) { const leaf = srcLeaves.find(l => l.url && codeOf(l.url) === c); if (leaf && !uniq.has(leaf.url)) { uniq.set(leaf.url, leaf); jobs.push(leaf); } } }
stats.todo = jobs.length;

async function fetchOne(lease, leaf) {
  const code = codeOf(leaf.url);
  const started = Date.now();
  const obj = await getTemplate(code, lease.keyId, sess.bearer, lease.privateKey);
  const cfgStr = JSON.stringify(obj);
  let prev = null; try { prev = JSON.parse(fs.readFileSync(path.join(TPL, code + '.json'), 'utf8')); } catch {}
  const rec = { code, route: '/images/pages/baseTool?imagesId=' + encodeURIComponent(code), title: leaf.title ?? (prev && prev.title), folder: (prev && prev.folder) ?? null, url: leaf.url, isPath: (prev && prev.isPath) ?? false, ts: new Date().toISOString(), ms: Date.now() - started, lens: [cfgStr.length], cfg: [cfgStr] };
  return { code, rec, version: obj && obj.version };
}

if (APPLY && jobs.length) {
  if (LIMIT) jobs = jobs.slice(0, LIMIT);
  let lease = await cacheAccess(sess.bearer);
  for (const leaf of jobs) {
    if (!lease || Date.now() - lease.at > lease.validForMillis - 20000) lease = await cacheAccess(sess.bearer);
    try {
      const { code, rec, version } = await fetchOne(lease, leaf);
      const dst = path.join(TPL, code + '.json');
      const tmp = dst + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(rec));
      if (leaf.imagesVersion && version && version !== leaf.imagesVersion) throw new Error('version mismatch ' + version + ' != ' + leaf.imagesVersion);
      fs.renameSync(tmp, dst);
      stats.fetched++;
      console.log('FETCH', code, rec.lens[0]);
    } catch (e) {
      stats.fetch_failed.push({ code: codeOf(leaf.url), err: String(e.message).slice(0, 160) });
      console.log('FAIL', codeOf(leaf.url), String(e.message).slice(0, 160));
      if (/401|过期|会话/.test(String(e.message))) break;
    }
  }
}

if (APPLY) {
  // 更新 seed.json 目录 + data/menu.json（仅当有差异）
  const catChanged = JSON.stringify(srcLeaves.map(l => [l.url, l.imagesVersion || null, l.title])) !== JSON.stringify(locLeaves.map(l => [l.url, l.imagesVersion || null, l.title]));
  if (catChanged && !stats.fetch_failed.length) {
    seed[CAT_KEY] = JSON.stringify(srcCat);
    fs.writeFileSync(SEED, JSON.stringify(seed));
    fs.writeFileSync(MENU, JSON.stringify(srcCat));
    stats.catalog_updated = true;
  }
  if (fs.existsSync(MENU) === false) fs.writeFileSync(MENU, JSON.stringify(srcCat));
}

stats.elapsed_ms = Date.now() - t0;
stats.summary = { new: stats.new.length, changed_version: stats.changed_version.length, changed_title: stats.changed_title.length, removed: stats.removed.length, missing_file: stats.missing_file.length, stale_file: stats.stale_file.length, special: stats.special.length, path_leaves: stats.path_leaves || 0, fetched: stats.fetched, fetch_failed: stats.fetch_failed.length };
fs.writeFileSync(APPLY ? OUT : OUT.replace(/\.json$/, '_check.json'), JSON.stringify(stats, null, 1));
console.log('SUMMARY', JSON.stringify(stats.summary), 'todo=' + stats.todo, 'elapsed=' + Math.round(stats.elapsed_ms / 1000) + 's', APPLY ? 'APPLIED' : 'CHECK_ONLY');
process.exit(stats.fetch_failed.length ? 1 : 0);
