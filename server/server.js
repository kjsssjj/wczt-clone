#!/usr/bin/env node
// wczt-clone 后端（第 3 步）：127.0.0.1:8787
// 无第三方依赖：node:http + node:crypto(HS256) + fixtures + 数据集
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sm2, sm4 } = require('sm-crypto');
const SM2_PRIV = process.env.SM2_PRIV || '';
if (!/^[0-9a-f]{64}$/i.test(SM2_PRIV)) {
  console.error('[wczt-clone] 缺少环境变量 SM2_PRIV（64 位十六进制私钥），请在 /opt/wczt-clone/server/.env 配置');
  process.exit(1);
}
const SM2_PUB = sm2.getPublicKeyFromPrivateKey(SM2_PRIV);
const EXP_MS = Date.parse('2099-12-31T23:59:59+08:00');
const sm2Enc = (obj) => Buffer.from(sm2.doEncrypt(JSON.stringify(obj), FE_SM2_PUB, 1), 'hex').toString('base64');
const sm2Dec = (b64) => { try { return sm2.doDecrypt(Buffer.from(String(b64), 'base64').toString('hex'), SM2_PRIV, 1); } catch { return ''; } };
// 服务端→前端的加密必须用前端内置私钥（Td 用 df7613cc… 解密）对应的公钥，否则前端解不开只能回退明文
const FE_SM2_PUB = sm2.getPublicKeyFromPrivateKey('df7613cc4590e9eb435d922396cdf48863c1d61ba2bb2cfe21ca127eb6daa728');

const PORT = Number(process.env.PORT || 8788);
const FIX = path.join(__dirname, 'fixtures');
const TPL = process.env.WCZT_TPL || (fs.existsSync(path.join(__dirname, '..', 'data', 'tpl'))
  ? path.join(__dirname, '..', 'data', 'tpl')
  : '/root/scan/wczt-8.5.5/collect/tpl');
const SECRET = process.env.JWT_SECRET || '';
if (!SECRET || SECRET === 'wczt-local-secret' || SECRET.length < 32) {
  console.error('[wczt-clone] 缺少环境变量 JWT_SECRET（或过短/仍是默认值），请在 /opt/wczt-clone/server/.env 配置');
  process.exit(1);
}

// ---- 本地持久化（我的页面 / 图库）----
const DATA = process.env.WCZT_DATA || path.join(__dirname, '..', 'data');

// ---- 模板 gzip 缓存 + 原生 SM4（性能）----
const _tplCache = new Map();   // id -> { mtime, size, gz }，LRU 上限 24 条
function tplGz(id, f) {
  const st = fs.statSync(f);
  const hit = _tplCache.get(id);
  if (hit && hit.mtime === st.mtimeMs && hit.size === st.size) return hit.gz;
  const t = JSON.parse(fs.readFileSync(f, 'utf8'));
  const rec = (t.cfg && t.cfg[0]) ? t.cfg[0] : JSON.stringify({ imagesData: (t.cfg || []).join('') });
  const gz = require('zlib').gzipSync(Buffer.from(rec, 'utf8'), { level: 6 });
  if (_tplCache.size >= 24) _tplCache.delete(_tplCache.keys().next().value);
  _tplCache.set(id, { mtime: st.mtimeMs, size: st.size, gz });
  return gz;
}
// sm-crypto 默认 SM4-ECB(PKCS7)；Node 原生 OpenSSL 输出逐字节一致，速度约 12 倍（4MB: 764ms → 64ms）
function sm4Ecb(keyStr, buf) {
  // 前端（ure）用 TextEncoder 编码 SM2 解出的 key 串再转 hex 作 SM4 密钥 → 密钥字节 = key 串的 UTF-8 字节
  const kb = /^[0-9a-f]{32}$/i.test(keyStr) && keyStr.length === 32 && !/^[a-z0-9]{16}$/.test(keyStr) ? Buffer.from(keyStr, 'hex') : Buffer.from(keyStr, 'utf8');
  const c = crypto.createCipheriv('sm4-ecb', kb.length === 16 ? kb : Buffer.from(keyStr.slice(0, 16), 'utf8'), null);
  return Buffer.concat([c.update(buf), c.final()]);
}
const PAGES_FILE = path.join(DATA, 'appPages.json');
const GALLERY_FILE = path.join(DATA, 'gallery.json');
const loadJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
// 原子写：先写同目录临时文件再 rename，避免写入中途崩溃留下半截 JSON（重启后数据仍在）
const saveJson = (f, o) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.' + process.pid + '.' + Date.now() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(o));
  fs.renameSync(tmp, f);
};
const nowStr = () => new Date(Date.now() + 8 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);

// ---- 云端手机栏（iphone17/18 状态栏）服务端渲染：SVG -> PNG（1206x171）----
const { Resvg } = require('@resvg/resvg-js');
const MB_FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
const _mbCache = new Map();
const esc = (s) => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
function renderMobileBar(m) {
  m = m && typeof m === 'object' ? m : {};
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const tone = m.tone === 'white' ? 'white' : 'black';
  const tint = /^#[0-9a-fA-F]{6}$/.test(m.color || '') && String(m.color).toLowerCase() !== '#000000' && tone === 'black' ? m.color : null;
  const ink = tone === 'white' ? '#ffffff' : (tint || '#000000');
  const bg = /^#[0-9a-fA-F]{6}$/.test(m.background || '') ? m.background : 'none';
  const battery = Math.max(0, Math.min(100, num(m.battery, 0)));
  const signal = Math.max(0, Math.min(4, num(m.signal, 0)));
  const wifi = Math.max(0, Math.min(3, num(m.wifi, 0)));
  const net = num(m.network, 0) ? (String(m.networkText || '5G')) : '';
  const time = esc(String(m.time || '00:00').slice(0, 12));
  const showNum = m.batteryNumber !== undefined && Number(m.batteryNumber) !== 0;
  // 4 格信号柱（1300 视口坐标，对齐源站本地状态栏布局）
  let bars = '';
  for (let i = 0; i < 4; i++) {
    const h = 16 + i * 11, x = 903 + i * 21, y = 108 - h;
    bars += `<rect x="${x}" y="${y}" width="14" height="${h}" rx="4" fill="${ink}" opacity="${i < signal ? 1 : 0.3}"/>`;
  }
  // wifi 弧
  const wifiBox = (op) => `<g fill="none" stroke="${ink}" stroke-width="11" stroke-linecap="round" opacity="${op}">` +
    `<path d="M1004 72 A 46 46 0 0 1 1078 72"/><path d="M1016 88 A 30 30 0 0 1 1066 88"/></g>` +
    `<circle cx="1041" cy="103" r="8" fill="${ink}" opacity="${op}"/>`;
  const bw = 86, bh = 46, bx = 1091, by = 64;
  const fillW = Math.round((bw - 8) * battery / 100);
  const bolt = m.charging ? `<path d="M1137 58 l-16 30 h12 l-6 24 20 -32 h-12 z" fill="${ink}"/>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1206" height="171" viewBox="0 0 1300 184.33">` +
    (bg === 'none' ? '' : `<rect x="0" y="0" width="1300" height="184.33" fill="${bg}"/>`) +
    `<text x="166" y="106" font-family="DejaVu Sans" font-size="54" font-weight="600" fill="${ink}">${time}</text>` +
    (net ? `<text x="903" y="52" font-family="DejaVu Sans" font-size="30" font-weight="600" fill="${ink}">${esc(net)}</text>` : '') +
    bars + wifiBox(wifi > 0 ? 1 : 0.3) +
    `<g><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="14" fill="${tone === 'white' ? '#ffffff55' : '#bdbdbd'}"/>` +
    (fillW > 0 ? `<clipPath id="bc"><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="14"/></clipPath>` +
      `<rect x="${bx + 4}" y="${by + 4}" width="${Math.round((bw - 8) * battery / 100)}" height="${bh - 8}" rx="10" fill="#fdd50a" clip-path="url(#bc)"/>` : '') +
    (showNum ? `<text x="${bx + bw / 2}" y="${by + 34}" text-anchor="middle" font-family="DejaVu Sans" font-size="30" font-weight="600" fill="#000">${Math.round(battery)}</text>` : '') +
    bolt +
    `<rect x="${bx + bw + 3}" y="${by + 16}" width="6" height="15" rx="3" fill="${tone === 'white' ? '#ffffffaa' : '#bdbdbd'}"/></g>` +
    `</svg>`;
  return new Resvg(svg, { fitTo: { mode: 'width', value: 1206 }, font: { loadSystemFonts: false, fontFiles: [MB_FONT], defaultFontFamily: 'DejaVu Sans' } }).render().asPng();
}
// ---- 以图搜模板：本地 16×24 RGB 特征近邻检索（索引 = tools/build_visual_index.py 产出）----
const VIS_INDEX_FILE = path.join(DATA, 'visual_index.json');
let _visIndex = null, _visMtime = 0;
function visualSearch(body) {
  if (!fs.existsSync(VIS_INDEX_FILE)) return null;
  const st = fs.statSync(VIS_INDEX_FILE);
  if (!_visIndex || st.mtimeMs !== _visMtime) {
    const raw = loadJson(VIS_INDEX_FILE, []);
    _visIndex = raw.map(r => ({ ...r, vb: Buffer.from(r.v, 'base64') })).filter(r => r.vb.length === 1152);
    _visMtime = st.mtimeMs;
  }
  const vec = Buffer.from(String((body && body.vector) || ''), 'base64');
  if (vec.length !== 1152) return [];
  const aspect = Number(body && body.aspect) > 0 ? Number(body.aspect) : 1;
  const top = [];
  for (const r of _visIndex) {
    let sum = 0;
    const vb = r.vb;
    for (let i = 0; i < 1152; i += 3) {
      const d0 = vb[i] - vec[i], d1 = vb[i + 1] - vec[i + 1], d2 = vb[i + 2] - vec[i + 2];
      sum += d0 * d0 + d1 * d1 + d2 * d2;
    }
    let score = Math.sqrt(sum / 1152);                       // RMSE(0-255)
    const ra = r.aspect || 1;
    score += 25 * Math.abs(Math.log(aspect / ra));           // 长宽比偏离惩罚
    if (top.length < 24 || score < top[top.length - 1].score) {
      top.push({ r, score });
      top.sort((a, b) => a.score - b.score);
      if (top.length > 24) top.pop();
    }
  }
  return top.filter(t => t.score < 60).slice(0, 18).map(t => ({
    menuKey: t.r.menuKey, menuId: t.r.menuId, id: t.r.id, target: t.r.target, version: t.r.version,
    preview: '/tu/menu/visual-thumb/' + t.r.id + '.jpg', score: Math.round(t.score * 10) / 10,
  }));
}
const ADMIN_PWD = process.env.WCZT_ADMIN_PWD || '12345678';
const MENU_SYNC_FILE = path.join(DATA, 'menuSync.json');
// ---- 账号 / 计费 / 卡密 / 短信 / 站内信（本地持久化）----
const ACCOUNTS_FILE = path.join(DATA, 'accounts.json');
const SMS_FILE = path.join(DATA, 'smsCodes.json');
const MAIL_FILE = path.join(DATA, 'appMail.json');
const FREE_LOGINS_PER_DAY = 6;                        // 每日免费登录次数（原站同口径）
const CHARGE_SECONDS_PER_LOGIN = 6 * 3600;           // 超出后每次登录扣 6 小时
// 前端请求体 { data: <base64> } 用页面内置的“原站 SM2 公钥”加密；对应私钥同样硬编码在 main-agency（df7613cc…），
// 因此服务端用该私钥即可解开前端提交的明文 JSON（与原站同等强度的混淆，非真保密）。
const REQ_SM2_PRIV = 'df7613cc4590e9eb435d922396cdf48863c1d61ba2bb2cfe21ca127eb6daa728';
const decReq = (b64) => { try { const s = sm2.doDecrypt(Buffer.from(String(b64), 'base64').toString('hex'), REQ_SM2_PRIV, 1); return s ? JSON.parse(s) : null; } catch { return null; } };
const parseBody = (body) => {
  if (body && typeof body.data === 'string') { const d = decReq(body.data); if (d) return d; }
  return body || {};
};
const fmtTime = (ms) => new Date(Number(ms) + 8 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);
const klDay = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const hashPwd = (pwd) => { const salt = crypto.randomBytes(16).toString('hex'); return 'scrypt$' + salt + '$' + crypto.scryptSync(String(pwd), salt, 32).toString('hex'); };
const verifyPwd = (pwd, stored) => {
  try {
    const [alg, salt, hex] = String(stored || '').split('$');
    if (alg !== 'scrypt' || !salt || !hex) return false;
    return crypto.timingSafeEqual(crypto.scryptSync(String(pwd), salt, 32), Buffer.from(hex, 'hex'));
  } catch { return false; }
};
function loadAccounts() {
  let db = loadJson(ACCOUNTS_FILE, null);
  if (!db || typeof db !== 'object' || !db.users) db = { users: {}, dayCount: {}, cards: {} };
  if (!db.dayCount) db.dayCount = {};
  if (!db.cards) db.cards = {};
  if (!db.users.admin) db.users.admin = { username: 'admin', password: hashPwd(ADMIN_PWD), memberExpiryMs: EXP_MS, loginId: '9063620360607846501', createdAt: nowStr() };
  return db;
}
const saveAccounts = (db) => saveJson(ACCOUNTS_FILE, db);
const cardCodeOf = (b) => {
  if (typeof b === 'string' && b.trim()) return b.trim();
  for (const k of ['token', 'code', 'cardCode', 'cardNo', 'cardKey', 'cardPwd', 'card', 'cdk', 'cdKey', 'key', 'num', 'value']) {
    if (b && typeof b[k] === 'string' && b[k].trim()) return b[k].trim();
  }
  return '';
};
// 简易固定窗口限流：每 IP 每分钟（认证接口 120 次 / 其它 240 次；计数器按 IP 共享，认证阈值需高于普通流量峰值防误伤）
const _rl = new Map();
function rateLimit(ip, isAuth) {
  const t = Date.now(), limit = isAuth ? 120 : 240;
  const e = _rl.get(ip) || { t, n: 0 };
  if (t - e.t > 60000) { e.t = t; e.n = 0; }
  e.n++; _rl.set(ip, e);
  if (_rl.size > 3000) for (const [k, v] of _rl) if (t - v.t > 600000) _rl.delete(k);
  return e.n <= limit;
}
const leases = new Map(); // keyId → {loginId, privateKey, publicKey, cacheKey, expiresAt}
const LEASE_TTL_MS = 114000;
// 登录会话提取（Authorization: Bearer <token>）
const sessionOf = (req) => verifyToken((req.headers.authorization || '').replace(/^Bearer\s+/i, ''));

// ---- 菜单云同步：按账号（loginId）隔离持久化到 data/menuSync.json ----
// 结构 { accounts: { <loginId>: { uname, profile, profileAt, seq, contents:[{id,at,body}] } } }
const loadMenuSync = () => {
  const db = loadJson(MENU_SYNC_FILE, null);
  if (db && typeof db === 'object' && db.accounts && typeof db.accounts === 'object') return db;
  return { accounts: {} }; // 旧版全局单文件结构无账号维度，迁移为按账号存储（旧全局测试数据丢弃）
};
const menuSyncAccount = (db, sess) => {
  const k = String(sess.loginId);
  if (!db.accounts[k]) db.accounts[k] = { uname: sess.uname, profile: null, profileAt: null, seq: 0, contents: [] };
  const a = db.accounts[k];
  if (!Array.isArray(a.contents)) a.contents = [];
  if (typeof a.seq !== 'number') a.seq = a.contents.reduce((mx, c) => Math.max(mx, c.id || 0), 0);
  a.uname = sess.uname;
  return a;
};
const MENU_SYNC_MAX_CONTENTS = 500; // 每账号保留最近 N 条，防止无限增长

// ---- 模板版本索引：imagesVersion -> 模板 code（来自 menu.json），供菜单内容批量下发 ----
let _verIndex = null, _verMtime = -1;
const versionIndex = () => {
  const mf = path.join(DATA, 'menu.json');
  let mt = -1; try { mt = fs.statSync(mf).mtimeMs; } catch {}
  if (_verIndex && mt === _verMtime) return _verIndex;
  const map = new Map();
  const menu = loadJson(mf, []);
  for (const cat of (Array.isArray(menu) ? menu : [])) {
    for (const it of (cat && cat.itme) || []) {
      if (it && it.imagesVersion && it.url) map.set(String(it.imagesVersion), String(it.url));
    }
  }
  _verIndex = map; _verMtime = mt;
  return map;
};
// 按版本取模板首份配置（cfg[0]，含 imagesId/imageVersion/imagesData），与单模板 bin 下发同形态
const resolveTemplateVersions = (versions) => {
  const idx = versionIndex();
  const out = [], seen = new Set();
  for (const v of versions) {
    const ver = String(v);
    if (seen.has(ver)) continue; seen.add(ver);
    const code = idx.get(ver);
    if (!code) continue;
    const f = path.join(TPL, code + '.json');
    let t; try { t = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
    const c0 = t && t.cfg && t.cfg[0];
    if (!c0) continue;
    try { out.push(typeof c0 === 'string' ? JSON.parse(c0) : c0); } catch {}
  }
  return out;
};

const fixture = (name, patch) => {
  const p = path.join(FIX, name);
  if (!fs.existsSync(p)) return null;
  let j = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (patch) j = patch(j) || j;
  return j;
};

function b64u(buf) {
  return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function signToken(payload) {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = b64u(JSON.stringify(payload));
  const s = b64u(crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest());
  return `${h}.${p}.${s}`;
}
function verifyToken(tok) {
  if (!tok || tok.split('.').length !== 3) return null;
  const [h, p, s] = tok.split('.');
  const want = b64u(crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest());
  if (want !== s) return null;
  try { return JSON.parse(Buffer.from(p.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString()); } catch { return null; }
}

// ---- 超级编辑器（原版）会话与网页读取 ----
const SE_SESSIONS = new Map();
function seFromCookie(req) {
  const c = req.headers.cookie || '';
  const m = c.match(/(?:^|;\s*)wcse=([a-f0-9]{48})/);
  if (!m) return null;
  const se = SE_SESSIONS.get(m[1]);
  if (!se || se.exp < Date.now()) { SE_SESSIONS.delete(m[1]); return null; }
  return se;
}
function seHostBlocked(host) {
  const h = String(host || '').toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h === '0.0.0.0' || h === '[::1]' || h.includes(':')) return true;
  return false;
}
async function seReadPublic(rawUrl, kind) {
  const k = ['page', 'style', 'image'].includes(kind) ? kind : null;
  if (!k) return { error: '不支持的资源类型' };
  let u;
  try { u = new URL(String(rawUrl || '')); } catch { return { error: '网页地址无效' }; }
  if (u.protocol !== 'https:') return { error: '仅支持读取 https 网页' };
  if (seHostBlocked(u.hostname)) return { error: '不允许读取该地址' };
  const maxBytes = k === 'image' ? 3 * 1024 * 1024 : k === 'style' ? 1 * 1024 * 1024 : 8 * 1024 * 1024;
  try {
    const r = await fetch(u.href, { redirect: 'follow', signal: AbortSignal.timeout(15000),
      headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept': '*/*' } });
    if (!r.ok) return { error: '目标网页返回 ' + r.status };
    const finalUrl = r.url;
    if (!finalUrl.startsWith('https://')) return { error: '目标地址协议无效' };
    if (seHostBlocked(new URL(finalUrl).hostname)) return { error: '不允许读取该地址' };
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > maxBytes) return { error: '资源过大' };
    const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() || (k === 'image' ? 'image/png' : k === 'style' ? 'text/css' : 'text/html');
    const body = k === 'image' ? buf.toString('base64') : buf.toString('utf8');
    return { url: finalUrl, type, body };
  } catch (e) {
    return { error: '暂时无法读取此网页，请稍后重试或导入 HTML。' };
  }
}

const ok = (data, extra = {}) => JSON.stringify({ success: true, code: 200, msg: '操作成功', data, timestamp: Date.now(), ...extra });
const fail = (code, msg) => JSON.stringify({ success: false, code, msg, data: null, timestamp: Date.now() });

function readBody(req) {
  return new Promise(r => { let b = ''; req.on('data', d => b += d); req.on('end', () => { try { r(b ? JSON.parse(b) : {}); } catch { r({ raw: b }); } }); });
}
const send = (res, code, body, headers = {}) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', ...headers });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  const m = req.method;
  if (m === 'OPTIONS') return send(res, 204, '');
  // ---- 限流（每 IP 每分钟：认证接口 120 次、其余 240 次）----
  const _ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
  if (!rateLimit(_ip, p.startsWith('/tu/auth/'))) return send(res, 429, fail(429, '请求过于频繁，请稍后再试'), { 'retry-after': '60' });

  // ---- 认证 ----
  if (p === '/tu/auth/login/device-status') {
    return send(res, 200, ok({ deviceTrust: true, riskFirst: true }));
  }
  if (p === '/tu/auth/login') {
    const b = parseBody(await readBody(req));
    const uname = String(b.username || '').trim();
    const pwd = String(b.password || '');
    if (!uname || !pwd) return send(res, 200, fail(400, '请输入账号和密码'));
    const db = loadAccounts();
    const acc = db.users[uname];
    if (!acc || !verifyPwd(pwd, acc.password)) return send(res, 200, fail(400, '账号或密码错误'));
    // 每日免费 6 次；超出后走原站确认流程（CONFIRM_REQUIRED → 带 loginConfirmationToken 再次提交才扣 6 小时）
    const day = klDay();
    const dkey = uname + '|' + day;
    const usedToday = db.dayCount[dkey] || 0;
    const needCharge = usedToday >= FREE_LOGINS_PER_DAY;
    const confirmTok = String(b.loginConfirmationToken || '');
    if (needCharge) {
      const conf = confirmTok ? verifyToken(confirmTok) : null;
      const okConf = conf && conf.purpose === 'login-confirm' && conf.uname === uname;
      if (!okConf) {
        const ct = signToken({ purpose: 'login-confirm', uname, exp: Math.floor(Date.now() / 1000) + 180 });
        return send(res, 200, ok({ loginPolicy: { status: 'CONFIRM_REQUIRED', confirmationToken: ct,
          message: '今日免费登录次数（' + FREE_LOGINS_PER_DAY + ' 次）已用完，本次登录将扣除 ' + (CHARGE_SECONDS_PER_LOGIN / 3600) + ' 小时使用时间，当前剩余时长 ' + fmtTime(acc.memberExpiryMs) + '。' } }, { msg: '' }));
      }
      if (acc.memberExpiryMs - CHARGE_SECONDS_PER_LOGIN * 1000 <= Date.now()) {
        return send(res, 200, ok({ loginPolicy: { status: 'EXPIRED', message: '会员使用时间不足 ' + (CHARGE_SECONDS_PER_LOGIN / 3600) + ' 小时，无法登录，请使用卡密充值。' } }, { msg: '' }));
      }
    }
    const deduct = needCharge ? CHARGE_SECONDS_PER_LOGIN : 0;
    acc.memberExpiryMs -= deduct * 1000;
    db.dayCount[dkey] = usedToday + 1;
    if (Object.keys(db.dayCount).length > 500) for (const k of Object.keys(db.dayCount)) if (!k.endsWith('|' + day)) delete db.dayCount[k];
    saveAccounts(db);
    const loginId = String(acc.loginId || '9063620360607846501');
    const token = signToken({ loginType: 'login', loginId, rnStr: 'clone', uname, iat: Math.floor(Date.now() / 1000) });
    return send(res, 200, ok({ token, loginId, loginType: 'login', rnStr: 'clone', loginPolicy: { status: 'SUCCESS', deductedSeconds: deduct }, memberExpiry: fmtTime(acc.memberExpiryMs) }, { msg: '' }));
  }
  if (p === '/tu/auth/session-check') {
    const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    return verifyToken(tok) ? send(res, 200, ok(null)) : send(res, 401, fail(401, '未登录'));
  }
  if (p === '/tu/auth/94108ea821b84bfc92566be989736d2b' || p === '/tu/auth/e526dafab0fc4fd0a9b69ad096f06f94') {
    const b = parseBody(await readBody(req));
    const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const sess = verifyToken(tok);
    const db = loadAccounts();
    const uname = String((sess && sess.uname) || b.username || '').trim();
    const acc = uname && db.users[uname];
    if (!acc) return send(res, 200, fail(401, '请先登录后再使用卡密'));
    const code = cardCodeOf(b);
    if (!code) return send(res, 200, fail(400, '请输入卡密'));
    const card = db.cards[code];
    if (!card) return send(res, 200, fail(400, '卡密不存在'));
    if (card.used) return send(res, 200, fail(400, '卡密已被使用'));
    acc.memberExpiryMs = Math.max(Date.now(), Number(acc.memberExpiryMs) || 0) + Number(card.seconds || 0) * 1000;
    card.used = true; card.usedAt = nowStr(); card.usedBy = uname;
    saveAccounts(db);
    return send(res, 200, ok({ memberExpiry: fmtTime(acc.memberExpiryMs), planSeconds: Number(card.seconds || 0), planName: card.name || '' }, { msg: '卡密使用成功' }));
  }

  // 超级编辑器：原版前端资源 + 原站同款会话/授权/网页读取接口（assets 来自原站 /wangcai-super-editor/assets/）
  if (p === '/wangcai-super-editor/session') {
    await readBody(req);
    const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const sess = verifyToken(tok);
    if (!sess) return send(res, 401, JSON.stringify({ message: '请从已登录的旺财首页打开超级编辑器' }));
    const db = loadAccounts();
    const acc = db.users[sess.uname];
    if (!acc) return send(res, 401, JSON.stringify({ message: '请从已登录的旺财首页打开超级编辑器' }));
    if (Number(acc.memberExpiryMs || 0) <= Date.now()) return send(res, 403, JSON.stringify({ message: '请使用有效的作图会员账号' }));
    const sid = crypto.randomBytes(24).toString('hex');
    SE_SESSIONS.set(sid, { uname: sess.uname, accountId: String(sess.loginId || acc.loginId || '9063620360607846501'), exp: Date.now() + 30 * 60e3 });
    if (SE_SESSIONS.size > 200) for (const [k, v] of SE_SESSIONS) if (v.exp < Date.now()) SE_SESSIONS.delete(k);
    res.setHeader('set-cookie', 'wcse=' + sid + '; Path=/wangcai-super-editor; HttpOnly; SameSite=Lax; Max-Age=1800; Secure');
    return send(res, 200, ok({ accountId: String(sess.loginId || acc.loginId || '9063620360607846501') }));
  }
  if (p === '/wangcai-super-editor/authorize') {
    if (m !== 'POST') return send(res, 405, JSON.stringify({ message: 'Method Not Allowed' }));
    const se = seFromCookie(req);
    if (!se) return send(res, 401, JSON.stringify({ message: '编辑器登录状态已失效，请从作图首页重新打开' }));
    const db = loadAccounts();
    const acc = db.users[se.uname];
    if (!acc || Number(acc.memberExpiryMs || 0) <= Date.now()) return send(res, 403, JSON.stringify({ message: '请使用有效的完整作图会员账号打开超级编辑器' }));
    se.exp = Date.now() + 30 * 60e3;
    return send(res, 200, JSON.stringify({ accountId: se.accountId, validForMillis: 10000 }));
  }
  if (p === '/wangcai-super-editor/read-public') {
    if (m !== 'POST') return send(res, 405, JSON.stringify({ message: 'Method Not Allowed' }));
    const se = seFromCookie(req);
    if (!se) return send(res, 401, JSON.stringify({ message: '编辑器登录状态已失效，请从作图首页重新打开' }));
    const b = await readBody(req);
    const out = await seReadPublic(b.url, b.kind);
    if (out.error) return send(res, 400, JSON.stringify({ message: out.error }));
    return send(res, 200, JSON.stringify(out));
  }
  if (p === '/wangcai-super-editor' || p === '/wangcai-super-editor/' || p === '/wangcai-super-editor/assets/index.html') {
    const se = seFromCookie(req);
    if (!se) {
      // 工作台外部直接打开：有登录态则自动换会话并在整页 iframe 里运行原版编辑器；无登录态给出说明
      const html = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>超级编辑器</title>'
        + '<body style="margin:0;font-family:system-ui,sans-serif;color:#333;background:#f5f6f8">'
        + '<div id="tip" style="padding:40px"><h2>超级编辑器</h2><p id="m">正在检查登录状态…</p></div>'
        + '<script>(async()=>{const m=document.getElementById("m");const k="c9008d17682b448aaefbcb518c293a49";'
        + 'const t=localStorage.getItem(k);if(!t){m.textContent="请先登录旺财作图，或从首页点击「超级编辑器」打开。";return}'
        + 'try{const r=await fetch("/wangcai-super-editor/session",{method:"POST",credentials:"same-origin",headers:{Authorization:"Bearer "+t}});'
        + 'if(!r.ok){const j=await r.json().catch(()=>({}));m.textContent=(j&&j.message)||"请从已登录的旺财作图首页点击「超级编辑器」打开。";return}'
        + 'const f=document.createElement("iframe");f.dataset.sessionKey=k;f.src="/wangcai-super-editor/assets/index.html";'
        + 'f.style.cssText="position:fixed;inset:0;width:100%;height:100%;border:0";document.body.replaceChildren(f);'
        + '}catch(e){m.textContent="暂时无法打开超级编辑器，请稍后重试。"}})()</script></body>';
      res.writeHead(401, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(html);
    }
    const f = path.join(__dirname, '..', 'web', 'wangcai-super-editor', 'assets', 'index.html');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(fs.readFileSync(f));
  }
  if (p.startsWith('/wangcai-super-editor/')) {
    if (!/^\/wangcai-super-editor\/[A-Za-z0-9._\/-]+$/.test(p) || p.includes('..')) return send(res, 400, fail(400, '非法路径'));
    const f = path.join(__dirname, '..', 'web', p.replace(/^\/+/, ''));
    if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return send(res, 404, fail(404, '未找到资源'));
    const ext = path.extname(f).toLowerCase();
    const type = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' }[ext] || 'application/octet-stream';
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
    return res.end(fs.readFileSync(f));
  }

  // 以图搜模板：克隆版自写本地图像检索（16×24 RGB 特征，索引由 tools/build_visual_index.py 生成）
  if (p === '/tu/menu/visual-search') {
    const body = await readBody(req);
    const hits = await visualSearch(body);
    if (hits === null) {
      const msg = '以图搜模板索引尚未生成（请运行 tools/build_visual_index.py）';
      return send(res, 200, JSON.stringify({ success: false, code: 503, msg, message: msg, data: { msg } }));
    }
    return send(res, 200, ok(hits));
  }
  if (p.startsWith('/tu/menu/visual-thumb/')) {
    const id = p.slice('/tu/menu/visual-thumb/'.length).replace(/\.jpg$/, '');
    if (!/^[A-Za-z0-9]{1,32}$/.test(id)) return send(res, 400, fail(400, '非法 id'));
    const f = path.join(DATA, 'visual_thumbs', id + '.jpg');
    if (!fs.existsSync(f)) return send(res, 404, fail(404, '无缩略图'));
    res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400' });
    return res.end(fs.readFileSync(f));
  }

  // ---- 菜单 / 配置 ----
  if (p === '/tu/auth/classMenu') return send(res, 200, fixture('_tu_auth_classMenu.json') || ok([]));
  if (p === '/tu/auth/agent-site') return send(res, 200, fixture('_tu_auth_agent-site.json') || ok({}));
  if (p === '/api/public/login-recharge/context') return send(res, 200, fixture('_api_public_login-recharge_context.json') || { code: 200, message: 'success', data: null });
  if (p.startsWith('/api/public/login-recharge/')) return send(res, 200, { code: 200, message: 'success', data: {} });
  if (p === '/api/public/home-floating') return send(res, 200, fixture('_api_public_home-floating.json') || { code: 200, message: 'success', data: {} });
  if (p === '/tu/menu/pcMenuVersion') {
    // 原站此字段含窃取 token 的注入脚本；这里一律清空
    const j = fixture('_tu_menu_pcMenuVersion.json', o => { if (o.data) o.data.menuVersionText = ''; });
    return send(res, 200, j || ok({ menuVersionText: '' }));
  }
  // 模板本地缓存加密租约（原站反克隆安全层）：客户端生成 RSA-OAEP 公钥 → 服务端用它加密缓存密钥与私钥
  if (p === '/tu/menu/cache-access') {
    const body = parseBody((await readBody(req)) || {}); // 兼容明文 {publicKey}（前端 W9）与 SM2 {data}
    const sess = sessionOf(req);
    if (!sess) return send(res, 401, fail(401, '未登录'));
    const pubB64 = typeof body.publicKey === 'string' ? body.publicKey : (body.publicKey && body.publicKey.publicKey) || '';
    let pubBuf;
    try { pubBuf = Buffer.from(pubB64, 'base64'); } catch { pubBuf = null; }
    if (!pubBuf || pubBuf.length < 162) return send(res, 400, fail(400, '缺少公钥 publicKey'));
    const keyPair = sm2.generateKeyPairHex();                        // 每份租约独立一套 SM2 密钥对
    const keyId = crypto.randomUUID();
    const cacheKeyPlain = crypto.randomBytes(32).toString('base64'); // 前端 base64→32 字节，作本地缓存 AES-GCM 密钥
    let pubKey;
    try { pubKey = crypto.createPublicKey({ key: pubBuf, format: 'der', type: 'spki' }); }
    catch { return send(res, 400, fail(400, '公钥无效')); }
    const rsaEnc = (s) => crypto.publicEncrypt(
      { key: pubKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      Buffer.from(s, 'utf8')).toString('base64');
    let cacheKey, privateKey;
    try { cacheKey = rsaEnc(cacheKeyPlain); privateKey = rsaEnc(keyPair.privateKey); }
    catch { return send(res, 400, fail(400, '公钥无效')); }
    const validForMillis = LEASE_TTL_MS;
    leases.set(keyId, { loginId: String(sess.loginId), privateKey: keyPair.privateKey, publicKey: keyPair.publicKey, cacheKey: cacheKeyPlain, expiresAt: Date.now() + validForMillis });
    if (leases.size > 200) { const now = Date.now(); for (const [k, v] of leases) if (v.expiresAt < now) leases.delete(k); }
    return send(res, 200, ok({ accountId: String(sess.loginId), cacheKey, cacheProtectionEnabled: true, validForMillis, privateKey, keyId }));
  }
  if (p === '/tu/scrolling/indexConfig') return send(res, 200, fixture('_tu_scrolling_indexConfig.json') || ok([]));
  if (p === '/tu/appI18n/version') return send(res, 200, fixture('_tu_appI18n_version.json') || ok({}));
  if (p === '/tu/appI18n/i18n') return send(res, 200, fixture('_tu_appI18n_i18n.json') || ok([]));
  if (p === '/tu/appI18n/i18nValue') return send(res, 200, fixture('_tu_appI18n_i18nValue.json') || ok([]));

  // ---- 我的页面（本地持久化） ----
  if (p === '/tu/appPage/list') return send(res, 200, ok(loadJson(PAGES_FILE, { list: [], seq: 0 }).list));
  if (p === '/tu/appPage' && m === 'POST') {
    const body = (await readBody(req)) || {};
    const db = loadJson(PAGES_FILE, { list: [], seq: 0 });
    const id = (db.seq = (db.seq || 0) + 1);
    const t = nowStr();
    db.list.push({ id, createUser: 1, createTime: t, updateUser: null, updateTime: t, createUserString: 'admin',
      type: body.type ?? null, title: body.title ?? '', pageConfig: body.pageConfig ?? '[]',
      pageValue: body.pageValue ?? '{}', status: body.status ?? 1 });
    saveJson(PAGES_FILE, db);
    return send(res, 200, ok(id));
  }
  if (p.startsWith('/tu/appPage/')) {
    const seg = decodeURIComponent(p.slice('/tu/appPage/'.length));
    const db = loadJson(PAGES_FILE, { list: [], seq: 0 });
    if (m === 'GET') {
      const it = db.list.find(x => String(x.id) === seg);
      return it ? send(res, 200, ok(it)) : send(res, 200, fail(404, '页面不存在'));
    }
    if (m === 'PUT') {
      const body = (await readBody(req)) || {};
      const it = db.list.find(x => String(x.id) === seg);
      if (!it) return send(res, 200, fail(404, '页面不存在'));
      for (const k of ['type', 'title', 'pageConfig', 'pageValue', 'status']) if (body[k] !== undefined) it[k] = body[k];
      it.updateTime = nowStr();
      saveJson(PAGES_FILE, db);
      return send(res, 200, ok(null));
    }
    if (m === 'DELETE') {
      const ids = seg.split(',').map(s => s.trim());
      db.list = db.list.filter(x => !ids.includes(String(x.id)));
      saveJson(PAGES_FILE, db);
      return send(res, 200, ok(null));
    }
  }
  // ---- 图库 / 邮件 / 云端手机栏 ----
  if (p === '/tu/appGallery/images/types') return send(res, 200, ok(loadJson(GALLERY_FILE, { types: [], images: [] }).types));
  if (p === '/tu/appGallery/images/ids') return send(res, 200, ok(loadJson(GALLERY_FILE, { types: [], images: [] }).images.map(i => i.id)));
  if (p.startsWith('/tu/appGallery/getImages/')) {
    const type = decodeURIComponent(p.slice('/tu/appGallery/getImages/'.length));
    const g = loadJson(GALLERY_FILE, { types: [], images: [] });
    return send(res, 200, ok(g.images.filter(i => !type || i.type === type)));
  }
  if (p === '/tu/appMail' && m === 'POST') {
    const body = (await readBody(req)) || {};
    const db = loadJson(MAIL_FILE, { seq: 0, list: [] });
    const pageSize = Math.max(1, Math.min(100, Number(body.pageSize || body.size || 20) || 20));
    const pageNum = Math.max(1, Number(body.pageNum || body.current || 1) || 1);
    const all = [...(db.list || [])].sort((a, b) => b.id - a.id);
    return send(res, 200, ok({ records: all.slice((pageNum - 1) * pageSize, pageNum * pageSize), total: all.length, current: pageNum, size: pageSize, pages: Math.ceil(all.length / pageSize) }));
  }
  if (p === '/tu/menu/mobile-bar/render' && m === 'POST') {
    const raw = await readBody(req);
    let model = {};
    if (raw && typeof raw === 'object') model = raw;
    else { try { model = JSON.parse(raw || '{}'); } catch { model = {}; } }
    const key = JSON.stringify(model);
    let png = _mbCache.get(key);
    if (!png) {
      try { png = renderMobileBar(model); }
      catch (e) {
        console.warn('[mobile-bar] render failed: ' + e.message + ' model=' + key.slice(0, 200));
        try { png = renderMobileBar({ time: String(model.time || '00:00').slice(0, 12), battery: Number(model.battery) || 0, signal: Number(model.signal) || 0, wifi: Number(model.wifi) || 0 }); } catch { png = null; }
      }
      if (!png) return send(res, 500, fail(500, '状态栏渲染失败'));
      _mbCache.set(key, png);
      while (_mbCache.size > 64) _mbCache.delete(_mbCache.keys().next().value);
    }
    res.writeHead(200, { 'content-type': 'image/png', 'content-length': png.length, 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
    return res.end(png);
  }
  if (p === '/tu/appTuPageApp/list') {
    const list = loadJson(PAGES_FILE, { list: [], seq: 0 }).list || [];
    return send(res, 200, ok(list.map(x => ({ id: x.id, title: x.title, type: x.type, createTime: x.createTime, updateTime: x.updateTime, status: x.status }))));
  }
  // ---- 文件云（本地模拟） ----
  if (p === '/tu/fileCloud/getCode') return send(res, 200, ok({ code: 'CLOUD99', expireAt: Date.now() + 86400e3, pathUrl: '', userId: 1, url: '/api/content/wangcai/images/' }));
  if (p === '/tu/fileCloud/apply') return send(res, 200, ok(null));
  if (p === '/tu/fileCloud/applyPath') return send(res, 200, ok({ pathUrl: '', userId: 1, url: '/api/content/wangcai/images/' }));
  if (p.startsWith('/tu/fileCloud/applyDw/')) return send(res, 200, ok({ pathUrl: '', userId: 1, url: '/api/content/wangcai/images/' }));
  if (p === '/tu/fileCloud/close') return send(res, 200, ok(null));
  // ---- 卡密商店（未开通在线收款） ----
  if (p === '/tu/auth/card-shop/site') return send(res, 200, ok({ onlineEnabled: false, title: '旺财作图', logo: '', entryCode: '' }));
  if (p === '/tu/auth/card-shop/catalog') return send(res, 200, ok({ products: [], paymentReady: false, message: '未开通在线收款' }));
  if (p === '/tu/auth/card-shop/active') return send(res, 200, ok({}));
  if (p === '/tu/auth/card-shop/orders' && m === 'POST') { await readBody(req); return send(res, 200, fail(400, '未开通在线收款')); }
  if (p.startsWith('/tu/auth/card-shop/orders/')) return send(res, 200, fail(404, '订单不存在'));
  // ---- 认证杂项 ----
  if (p === '/tu/auth/logout') return send(res, 200, ok(null));
  if (p === '/tu/auth/version') {
    await readBody(req);
    return send(res, 200, ok({ data: sm2Enc({ versionName: '8.5.5', versionNumber: '8.5.5', versionCode: 855, updateDesc: '', downloadUrl: '' }) }));
  }
  if (p === '/tu/menu/all') return send(res, 200, ok(loadJson(path.join(DATA, 'menu.json'), [])));
  if (p === '/tu/menu/versionImagesList') {
    await readBody(req);
    // 返回可用模板 ID 列表（从 TPL 目录扫描）
    const ids = fs.existsSync(TPL) ? fs.readdirSync(TPL).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)) : [];
    return send(res, 200, ok(ids));
  }
  if (p === '/api/public/map-settings') return send(res, 200, ok({ enabled: false, keys: [] }));
  // ---- 二次密码 / 锁屏临时密码：真实校验，不再永远成功 ----
  if (p === '/tu/menu/verifyPassword' || p === '/tu/auth/lockScreen/verifyTempPassword') {
    const body = (await readBody(req)) || {};
    const b = parseBody(body);
    const pwd = typeof b.password === 'string' ? b.password : undefined;
    if (pwd !== undefined && pwd === ADMIN_PWD) return send(res, 200, ok(true));
    return send(res, 200, fail(400, '密码错误'));
  }
  // ---- 菜单云同步（按账号隔离、原子落盘 data/menuSync.json，重启不丢、跨设备可同步） ----
  // 写入：POST，需登录；body 经 SM2/明文解析后按账号存为内容记录
  if (p === '/tu/menu/c3d7e9a1b5f2048697acde2f135b2468' && m === 'POST') {
    const sess = sessionOf(req);
    if (!sess) return send(res, 401, fail(401, '未登录'));
    const b = parseBody((await readBody(req)) || {});
    const items = Array.isArray(b && b.contents) ? b.contents : (Array.isArray(b) ? b : [b]);
    if (!items.length || items.every(x => x == null || (typeof x === 'object' && !Object.keys(x).length))) {
      return send(res, 400, fail(400, '同步内容为空'));
    }
    const db = loadMenuSync(); const acc = menuSyncAccount(db, sess);
    const ids = [];
    for (const it of items) {
      if (it == null) continue;
      const id = ++acc.seq;
      acc.contents.push({ id, at: nowStr(), body: it });
      ids.push(id);
    }
    if (acc.contents.length > MENU_SYNC_MAX_CONTENTS) acc.contents = acc.contents.slice(-MENU_SYNC_MAX_CONTENTS);
    saveJson(MENU_SYNC_FILE, db);
    return send(res, 200, ok({ ids, count: acc.contents.length }));
  }
  // 读回：① 前端批量模板下发 {versions:[...], keyId} → 租约加密的模板配置数组（Cre 解密）
  //       ② 无 versions → 当前账号已同步内容列表（与写入读写一致）
  if (p === '/tu/menu/d4e8f0a2b6c31597acdef012346c5789') {
    const sess = sessionOf(req);
    if (!sess) return send(res, 401, fail(401, '未登录'));
    const b = parseBody((await readBody(req)) || {});
    if (Array.isArray(b.versions)) {
      if (b.versions.length > 100) return send(res, 400, fail(400, 'versions 过多（单次≤100）'));
      const keyId = String(b.keyId || '');
      if (!keyId) return send(res, 400, fail(400, '缺少加密租约 keyId，请先调用 /tu/menu/cache-access'));
      const lease = leases.get(keyId);
      // 租约失效用非 401 码：前端 W9 遇 401 会清登录态，_re 需静默刷新租约重试
      if (!lease || lease.expiresAt < Date.now()) { if (lease) leases.delete(keyId); return send(res, 200, fail(400, '密钥已失效，请重新获取')); }
      if (String(lease.loginId) !== String(sess.loginId)) return send(res, 200, fail(400, '租约与当前账号不符'));
      const items = resolveTemplateVersions(b.versions);
      const keyStr = crypto.randomBytes(8).toString('hex');                 // 16 位 SM4 会话密钥
      const ct = sm4Ecb(keyStr, Buffer.from(JSON.stringify(items), 'utf8')); // SM4-ECB(JSON 数组)
      const data2 = Buffer.from(sm2.doEncrypt(keyStr, lease.publicKey, 1), 'hex').toString('base64'); // SM2(密钥)→base64
      return send(res, 200, ok({ data: ct.toString('hex'), data2 }));
    }
    const db = loadMenuSync(); const acc = menuSyncAccount(db, sess);
    return send(res, 200, ok(acc.contents.map(x => x.body)));
  }
  // 菜单 profile 同步：按账号存取（与内容同步共用 menuSync.json）
  if (p === '/tu/menu/f8e2a1c94b6d4037a5e7c9d2b4f6083') {
    const sess = sessionOf(req);
    if (!sess) return send(res, 401, fail(401, '未登录'));
    const raw = (await readBody(req)) || {};
    const db = loadMenuSync(); const acc = menuSyncAccount(db, sess);
    if (m === 'POST') {
      const b = parseBody(raw);
      if (b && typeof b === 'object' && Object.keys(b).length) { acc.profile = b; acc.profileAt = nowStr(); saveJson(MENU_SYNC_FILE, db); }
    }
    return send(res, 200, ok(acc.profile));
  }
  // ---- 账号类：注册（c596907d）/ 短信验证码（01f3df85）/ 登录策略配置（6e628669）----
  if (p === '/tu/auth/c596907d4c244a7199741e126618c4a5' && m === 'POST') {
    const b = parseBody(await readBody(req));
    const uname = String(b.username || '').trim();
    const pwd = String(b.password || '');
    if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{3,20}$/.test(uname)) return send(res, 200, fail(400, '账号需为 3-20 位字母、数字、下划线或中文'));
    if (pwd.length < 6 || pwd.length > 64) return send(res, 200, fail(400, '密码需 6-64 位'));
    const db = loadAccounts();
    if (db.users[uname]) return send(res, 200, fail(400, '账号已存在'));
    // 卡密注册：传了 tokenPassword 就必须是有效未使用的卡密；没传则赠送 1 天体验时长
    let grantMs = 86400e3, usedCode = '';
    const cardCode = String(b.tokenPassword || '').trim();
    if (cardCode) {
      const card = db.cards[cardCode];
      if (!card) return send(res, 200, fail(400, '卡密不存在'));
      if (card.used) return send(res, 200, fail(400, '卡密已被使用'));
      grantMs = Number(card.seconds || 0) * 1000;
      card.used = true; card.usedAt = nowStr(); card.usedBy = uname; usedCode = cardCode;
    }
    const now = Date.now();
    db.users[uname] = { username: uname, password: hashPwd(pwd), memberExpiryMs: now + grantMs,
      adminPassword: b.adminPassword ? hashPwd(String(b.adminPassword)) : undefined,
      loginId: String(9063620360607846502n + BigInt(Object.keys(db.users).length)), createdAt: nowStr() };
    saveAccounts(db);
    return send(res, 200, ok({ username: uname, memberExpiry: fmtTime(db.users[uname].memberExpiryMs) },
      { msg: usedCode ? '注册成功，卡密已绑定并充值时长' : '注册成功，赠送 1 天体验时长' }));
  }
  if (p === '/tu/auth/01f3df85bac2473689957a8385450397' && m === 'POST') {
    const b = parseBody(await readBody(req));
    const phone = String(b.phone || b.mobile || '').replace(/\D/g, '');
    if (!/^1\d{10}$/.test(phone)) return send(res, 200, fail(400, '手机号格式不正确'));
    const sms = loadJson(SMS_FILE, {});
    if (b.code) {   // 校验验证码并消费
      const rec = sms[phone];
      if (!rec || rec.code !== String(b.code) || rec.expiresAt < Date.now()) return send(res, 200, fail(400, '验证码错误或已过期'));
      delete sms[phone]; saveJson(SMS_FILE, sms);
      return send(res, 200, ok({ verified: true }, { msg: '验证通过' }));
    }
    const code = String(crypto.randomInt(100000, 999999));
    sms[phone] = { code, scene: String(b.scene || 'register'), expiresAt: Date.now() + 300e3, sentAt: Date.now() };
    for (const k of Object.keys(sms)) if (sms[k].expiresAt < Date.now() - 86400e3) delete sms[k];
    saveJson(SMS_FILE, sms);
    console.log('[sms] ' + phone + ' -> ' + code);
    return send(res, 200, ok({ sent: true, expireIn: 300, maskedPhone: phone.slice(0, 3) + '****' + phone.slice(-4) }, { msg: '验证码已生成（本地模拟短信通道：验证码写入服务日志与 data/smsCodes.json）' }));
  }
  if (p === '/tu/auth/6e628669cbb54b98b257d88c0de1c457') {
    return send(res, 200, ok({ registerEnabled: true, smsEnabled: true, smsProvider: 'local-mock',
      freeLoginsPerDay: FREE_LOGINS_PER_DAY, chargeHoursPerLogin: CHARGE_SECONDS_PER_LOGIN / 3600, trialHours: 24, version: '8.5.5' }));
  }
  // 版本检查：原站回 data/data2/data3（SM4+AES 加密或明文 JSON，客户端先试解密再回退 JSON.parse）
  if (p === '/tu/appTuPageApp/checkVersion') {
    await readBody(req);
    const payload = { needUpdate: false, existingList: [], updateList: [] };
    return send(res, 200, ok({ data: JSON.stringify(payload), data2: null, data3: null }));
  }
  if (p === '/tu/auth/93cf4ce754194351a675625164908fa0') { await readBody(req); return send(res, 200, ok({ versionData: '843d9fa4a7754a35858ce4a575d8b067', userId: null })); }
  if (p === '/tu/auth/7e1543c072a74a06b7b900994ed26b33') {
    await readBody(req);
    const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const sess = verifyToken(tok);
    const db = loadAccounts();
    const acc = (sess && db.users[sess.uname]) || db.users.admin || { memberExpiryMs: EXP_MS };
    const expMs = Number(acc.memberExpiryMs) || EXP_MS;
    const nowMs = Date.now();
    const payload = { username: (sess && sess.uname) || 'admin', serverTime: nowMs,
      expirationTime: fmtTime(expMs), expirationTimeMillis: expMs, expirationTimeType: null, expirationTimeTypeMillis: null };
    return send(res, 200, ok({ data: sm2Enc(payload), data2: null, data3: null }));
  }

  // ---- 模板二进制 ----
  if (p === '/tu/menu/v2/getVersionImagesBin') {
    const _t0 = Date.now();
    const body = await readBody(req);
    let id = body.imagesId || body.code || body.id || u.searchParams.get('imagesId');
    let bodyKeyId = body.keyId;
    // 支持前端 SM2 加密 body：{ data: Ed(JSON.stringify({imagesId, keyId, versions...})) } → 解密取 imagesId 与 keyId
    if (typeof body.data === 'string') {
      try {
        const d = decReq(body.data);
        if (d) {
          if (!id) id = d.imagesId || d.code || d.id;
          if (!bodyKeyId) bodyKeyId = d.keyId;
        }
      } catch (e) {}
    }
    const f = id && path.join(TPL, id + '.json');
    if (!(f && fs.existsSync(f))) return send(res, 404, fail(404, '模板不存在'));

    const gzBuf = tplGz(String(id), f);

    // 租约加密回包（前端 useNewEncrypt 路径）：body.keyId 对应 cache-access 租约
    const lease = bodyKeyId && leases.get(String(bodyKeyId));
    if (lease) {
      if (lease.expiresAt < Date.now()) { leases.delete(String(body.keyId)); return send(res, 200, fail(401, '密钥已失效，请重新获取')); }
      return (async () => {
        // 生成 16 字节 SM4 密钥（hex 32 字符）
        const keyStr = crypto.randomBytes(8).toString('hex'); // 16 字符；前端 hex(utf8(key)) 作 SM4 密钥
        const ct = sm4Ecb(keyStr, gzBuf);
        // 用租约 SM2 公钥加密 SM4 密钥
        const ek = Buffer.from(sm2.doEncrypt(keyStr, lease.publicKey, 1), 'hex').toString('base64');
        const _ms = Date.now() - _t0;
        if (_ms > 300) console.warn(`[bin] ${id} ${_ms}ms lease`);
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'x-template-codec': 'gzip', 'x-encrypted-key': ek, 'access-control-allow-origin': '*' });
        return res.end(ct);
      })();
    }

    // 加密下发：必须已登录且持有有效租约，否则不下发任何模板字节（已移除明文回退）
    const _tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!verifyToken(_tok)) return send(res, 401, fail(401, '未登录，不能获取模板数据'));
    return send(res, 400, fail(400, '缺少加密租约 keyId，请先调用 /tu/menu/cache-access'));
  }

  // ---- 兜底 ----
  if (p.startsWith('/tu/') || p.startsWith('/api/')) return send(res, 200, ok(null));
  return send(res, 404, fail(404, 'not found'));
});

server.listen(PORT, '127.0.0.1', () => console.log('listening on 127.0.0.1:' + PORT));
