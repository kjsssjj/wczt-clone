#!/usr/bin/env node
// wczt-clone 后端（第 3 步）：127.0.0.1:8787
// 无第三方依赖：node:http + node:crypto(HS256) + fixtures + 数据集
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sm2, sm4 } = require('sm-crypto');
const SM2_PRIV = 'df7613cc4590e9eb435d922396cdf48863c1d61ba2bb2cfe21ca127eb6daa728';
const SM2_PUB = sm2.getPublicKeyFromPrivateKey(SM2_PRIV);
const EXP_MS = Date.parse('2099-12-31T23:59:59+08:00');
const sm2Enc = (obj) => Buffer.from(sm2.doEncrypt(JSON.stringify(obj), SM2_PUB, 1), 'hex').toString('base64');
const sm2Dec = (b64) => { try { return sm2.doDecrypt(Buffer.from(String(b64), 'base64').toString('hex'), SM2_PRIV, 1); } catch { return ''; } };

const PORT = Number(process.env.PORT || 8788);
const FIX = path.join(__dirname, 'fixtures');
const TPL = process.env.WCZT_TPL || (fs.existsSync(path.join(__dirname, '..', 'data', 'tpl'))
  ? path.join(__dirname, '..', 'data', 'tpl')
  : '/root/scan/wczt-8.5.5/collect/tpl');
const SECRET = process.env.JWT_SECRET || 'wczt-local-secret';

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
const loadJson = (f, def) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; } };
const saveJson = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o)); };
const nowStr = () => new Date(Date.now() + 8 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4efMmAAUaAoy1sJipAAAAAElFTkSuQmCC', 'base64');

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
const leases = new Map(); // keyId → {loginId, privateKey, publicKey, cacheKey, expiresAt}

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

  // ---- 认证 ----
  if (p === '/tu/auth/login/device-status') {
    return send(res, 200, ok({ deviceTrust: true, riskFirst: true }));
  }
  if (p === '/tu/auth/login') {
    const body = await readBody(req);
    const token = signToken({ loginType: 'login', loginId: '9063620360607846501', rnStr: 'clone', iat: Math.floor(Date.now() / 1000) });
    return send(res, 200, ok({ token, loginId: '9063620360607846501', loginType: 'login', rnStr: 'clone', loginPolicy: { status: 'SUCCESS', deductedSeconds: 0 }, memberExpiry: '2099-12-31 23:59:59' }, { msg: '' }));
  }
  if (p === '/tu/auth/session-check') {
    const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    return verifyToken(tok) ? send(res, 200, ok(null)) : send(res, 401, fail(401, '未登录'));
  }
  if (p === '/tu/auth/94108ea821b84bfc92566be989736d2b') {
    await readBody(req);
    return send(res, 200, ok({ memberExpiry: '2099-12-31 23:59:59' }, { msg: '卡密使用成功' }));
  }
  if (p === '/tu/auth/e526dafab0fc4fd0a9b69ad096f06f94') {
    await readBody(req);
    return send(res, 200, ok({ memberExpiry: '2099-12-31 23:59:59' }, { msg: '充值成功' }));
  }

  // 超级编辑器：克隆版自写最小子应用（web/wangcai-super-editor/assets/index.html）
  if (p === '/wangcai-super-editor/session') {
    await readBody(req);
    const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const sess = verifyToken(tok);
    if (!sess) return send(res, 401, fail(401, '请先登录'));
    return send(res, 200, ok({ accountId: sess.loginId || '9063620360607846501', sessionId: crypto.randomBytes(8).toString('hex'), url: '/wangcai-super-editor/assets/index.html', expiresIn: 7200 }));
  }
  if (p.startsWith('/wangcai-super-editor/')) {
    if (!/^\/wangcai-super-editor\/[A-Za-z0-9._\/-]+$/.test(p) || p.includes('..')) return send(res, 400, fail(400, '非法路径'));
    const f = path.join(__dirname, '..', 'web', p.replace(/^\/+/, ''));
    if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return send(res, 404, fail(404, '未找到资源'));
    const ext = path.extname(f).toLowerCase();
    const type = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' }[ext] || 'application/octet-stream';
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
    const body = (await readBody(req)) || {};
    const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const sess = verifyToken(tok);
    if (!sess) return send(res, 200, fail(401, '未登录'));
    const pubB64 = typeof body.publicKey === 'string' ? body.publicKey : (body.publicKey && body.publicKey.publicKey) || '';
    let pubBuf;
    try { pubBuf = Buffer.from(pubB64, 'base64'); } catch { pubBuf = null; }
    if (!pubBuf || pubBuf.length < 162) return send(res, 200, fail(400, '缺少公钥 publicKey'));
    const keyPair = sm2.generateKeyPairHex();                        // 每份租约独立一套 SM2 密钥对
    const keyId = crypto.randomUUID();
    const cacheKeyPlain = crypto.randomBytes(32).toString('base64'); // 前端 base64→32 字节，作本地缓存 AES-GCM 密钥
    let pubKey;
    try { pubKey = crypto.createPublicKey({ key: pubBuf, format: 'der', type: 'spki' }); }
    catch { return send(res, 200, fail(400, '公钥无效')); }
    const rsaEnc = (s) => crypto.publicEncrypt(
      { key: pubKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      Buffer.from(s, 'utf8')).toString('base64');
    let cacheKey, privateKey;
    try { cacheKey = rsaEnc(cacheKeyPlain); privateKey = rsaEnc(keyPair.privateKey); }
    catch { return send(res, 200, fail(400, '公钥无效')); }
    const validForMillis = 114000;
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
  if (p === '/tu/appMail' && m === 'POST') { await readBody(req); return send(res, 200, ok(null)); }
  if (p === '/tu/menu/mobile-bar/render' && m === 'POST') {
    const raw = await readBody(req);
    let model = {};
    if (raw && typeof raw === 'object') model = raw;
    else { try { model = JSON.parse(raw || '{}'); } catch { model = {}; } }
    const key = JSON.stringify(model);
    let png = _mbCache.get(key);
    if (!png) {
      try { png = renderMobileBar(model); } catch (e) { png = PNG_1X1; }
      _mbCache.set(key, png);
      while (_mbCache.size > 64) _mbCache.delete(_mbCache.keys().next().value);
    }
    res.writeHead(200, { 'content-type': 'image/png', 'content-length': png.length, 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
    return res.end(png);
  }
  if (p === '/tu/appTuPageApp/list') return send(res, 200, ok([]));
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
    let pwd = typeof body.password === 'string' ? body.password : undefined;
    if (pwd === undefined && typeof body.data === 'string') {
      try { pwd = JSON.parse(sm2Dec(body.data)).password; } catch { pwd = undefined; }
    }
    if (pwd !== undefined && pwd === ADMIN_PWD) return send(res, 200, ok(true));
    return send(res, 200, fail(400, '密码错误'));
  }
  // ---- 菜单云同步（本地落盘） ----
  if (p === '/tu/menu/c3d7e9a1b5f2048697acde2f135b2468' && m === 'POST') {
    const body = await readBody(req);
    const db = loadJson(MENU_SYNC_FILE, { profile: null, contents: [] });
    db.contents.push({ id: db.contents.length + 1, at: nowStr(), body });
    saveJson(MENU_SYNC_FILE, db);
    return send(res, 200, ok(db.contents.length));
  }
  if (p === '/tu/menu/d4e8f0a2b6c31597acdef012346c5789') {
    await readBody(req);
    const db = loadJson(MENU_SYNC_FILE, { profile: null, contents: [] });
    return send(res, 200, ok(db.contents.map(x => x.body)));
  }
  if (p === '/tu/menu/f8e2a1c94b6d4037a5e7c9d2b4f6083') {
    const body = await readBody(req);
    const db = loadJson(MENU_SYNC_FILE, { profile: null, contents: [] });
    if (m === 'POST' && body && body.data) { db.profile = body; saveJson(MENU_SYNC_FILE, db); }
    return send(res, 200, ok(db.profile));
  }
  // ---- 未实现的账号类接口：显式报错，不再伪装成功 ----
  if (p === '/tu/auth/01f3df85bac2473689957a8385450397' || p === '/tu/auth/c596907d4c244a7199741e126618c4a5' || p === '/tu/auth/6e628669cbb54b98b257d88c0de1c457') {
    await readBody(req);
    return send(res, 200, fail(501, '克隆站未实现该接口'));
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
    const payload = { expirationTime: EXP_MS, username: 'admin', serverTime: Date.now(), expirationTimeMillis: EXP_MS - 1 };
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
        const d = JSON.parse(sm2Dec(body.data));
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

    // 明文回退（无租约时，原站逻辑兼容）
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-encoding': 'gzip', 'x-template-codec': 'gzip', 'x-encrypted-key': 'plain', 'access-control-allow-origin': '*' });
    const _ms2 = Date.now() - _t0;
    if (_ms2 > 300) console.warn(`[bin] ${id} ${_ms2}ms plain`);
    return res.end(gzBuf);
  }

  // ---- 兜底 ----
  if (p.startsWith('/tu/') || p.startsWith('/api/')) return send(res, 200, ok(null));
  return send(res, 404, fail(404, 'not found'));
});

server.listen(PORT, '127.0.0.1', () => console.log('listening on 127.0.0.1:' + PORT));
