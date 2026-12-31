// e2e_buttons.mjs — 页面功能按钮端到端对比测试（克隆 wcz.zb-j.com vs 源站 wcztnew.com）
// 用法： PAGES=gongshang/page6,aliPayLiaotian_page1 node e2e_buttons.mjs   （home 固定测，PAGES 为页型 code）
//   code 来自 /root/scan/wczt-8.5.5/collect/pages/*.meta.json，路由取 meta 的 route（如 /images/pages/aliPayLiaotian/page1）
// 依赖：源站已登录的 CDP 浏览器（CDP_PORT 默认 9422）；克隆端用新建无头 Chromium 自登 admin。
// 产物：/opt/wczt-clone/audit/compare/buttons_e2e.jsonl（逐条追加，可中断重跑）
import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome';
const CLONE = 'https://wcz.zb-j.com';
const CDP = process.env.CDP_PORT || '9422';
const OUT = process.env.OUT || '/opt/wczt-clone/audit/compare/buttons_e2e.jsonl';
const SIDES = (process.env.SIDES || 'clone,source');
const METAS = '/root/scan/wczt-8.5.5/collect/pages';
const TOKEN_KEY = 'c9008d17682b448aaefbcb518c293a49';
const PAGES = (process.env.PAGES || 'gongshang_page6') === '-' ? [] : (process.env.PAGES || 'gongshang_page6').split(',').filter(Boolean);

const ROUTES = { home: '#/' };
for (const f of fs.readdirSync(METAS)) {
  if (!f.endsWith('.meta.json')) continue;
  try {
    const m = JSON.parse(fs.readFileSync(path.join(METAS, f), 'utf8'));
    if (m.code && m.route) ROUTES[m.code] = '#' + m.route;
  } catch (e) { /* ignore */ }
}

for (const c of PAGES) if (c !== 'home' && !ROUTES[c]) { console.log('UNKNOWN_PAGE_CODE', c, '(应为 meta.code，如 gongshang_page6)'); process.exit(2); }

const HOME_ACTIONS = [
  { id: 'notice', sel: '.workspace-notice' },
  { id: 'theme', sel: '.workspace-color input', color: true },
  { id: 'lang', sel: '.language-selector .ant-select-selector' },
  { id: 'import', sel: '.workspace-toolbar-button.workspace-gallery' },
  { id: 'search', sel: '.workspace-search-main' },
];
const PAGE_ACTIONS = [
  { id: 'wallpaper', text: '背景' },
  { id: 'colorpick', sel: 'button[title="吸取屏幕颜色"]' },
  { id: 'colorest', sel: 'button[title="恢复原手机栏背景色"]' },
  { id: 'ios', text: '苹果手机' },
  { id: 'android', text: '安卓手机' },
  { id: 'gettime', text: '取时间' },
  { id: 'bcsignal', sel: '.bc-button.mobile-select' },
  { id: 'msgpanel', text: '短 信' },
  { id: 'random', text: '全部随机' },
  { id: 'browsermode', sel: '.browser-frame-entry' },
  { id: 'resetdata', sel: '.field-reset-notice__button' },
  { id: 'editmenu', sel: '.menu-toolbar__btn' },
  { id: 'copyimg', text: '复制图片' },
  { id: 'saveimg', text: '保存图片', cloneOnly: true },
  { id: 'favimg', text: '收藏图片', cloneOnly: true },
];

function sig(page) {
  return page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden'; };
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
    const modals = [...document.querySelectorAll('.ant-modal,.ant-drawer,.ant-popover,.ant-dropdown,.ant-select-dropdown,.ant-picker-dropdown')]
      .filter(vis).map((e) => norm(e.innerText).slice(0, 120)).filter(Boolean);
    const msgs = [...document.querySelectorAll('.ant-message-notice,.ant-notification-notice')].filter(vis).map((e) => norm(e.innerText).slice(0, 80)).filter(Boolean);
    const opt = [...document.querySelectorAll('.ant-select-item-option,.ant-dropdown-menu-item')].filter(vis).map((e) => norm(e.innerText).slice(0, 24)).filter(Boolean);
    return {
      hash: location.hash.replace(/^#/, ''), modals: [...new Set(modals)], msgs: [...new Set(msgs)], opts: [...new Set(opt)],
      text: document.body.innerText || '', ls: JSON.stringify(localStorage),
      dot: (() => { const e = document.querySelector('.workspace-color-dot'); return e ? getComputedStyle(e).backgroundColor : ''; })(),
    };
  });
}

function middleDiff(a, b) {
  let p = 0; const n = Math.min(a.length, b.length);
  while (p < n && a[p] === b[p]) p++;
  let s = 0;
  while (s < n - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return (b.slice(p, b.length - s) || '').replace(/\s+/g, ' ').trim().slice(0, 150);
}
function lsChangedKeys(before, after) {
  const a = JSON.parse(before || '{}'), b = JSON.parse(after || '{}');
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).slice(0, 8);
}
function locatorFor(page, a) {
  return a.sel ? page.locator(a.sel).first() : page.getByText(a.text, { exact: true }).first();
}

async function prepare(page, side, url) {
  const ctx = { reqs: [], errs: [], dls: [] };
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith('data:') && !u.startsWith('blob:')) ctx.reqs.push(r.method() + ' ' + u.replace(/^https?:\/\/[^/]+/, '').split('?')[0]); });
  page.on('pageerror', (e) => ctx.errs.push(String(e.message || '').slice(0, 120)));
  page.on('console', (m) => { if (m.type() === 'error') ctx.errs.push('C:' + m.text().slice(0, 120)); });
  page.on('download', (d) => ctx.dls.push(d.suggestedFilename().slice(0, 60)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  if (side === 'clone' && page.url().includes('/login')) {
    await page.fill('input[placeholder="请输入账号"]', 'admin');
    await page.fill('input[placeholder="请输入密码"]', '12345678');
    for (const c of await page.$$('input[type=checkbox]')) await c.check({ force: true }).catch(() => {});
    await page.click('button:has-text("登 录")');
    await page.waitForFunction(() => document.body.innerText.includes('个模板'), { timeout: 40000 });
  }
  return ctx;
}

async function runAction(page, side, pageCode, a, ctx) {
  const hash = ROUTES[pageCode] || ('#/images/pages/' + pageCode);
  const url = (side === 'clone' ? CLONE : 'https://wcztnew.com') + '/' + hash;
  ctx.reqs.length = 0; ctx.errs.length = 0; ctx.dls.length = 0;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(side === 'clone' ? 3000 : 4000);
  const before = await sig(page);
  ctx.reqs.length = 0; ctx.errs.length = 0; ctx.dls.length = 0;
  const loc = locatorFor(page, a);
  let present = false, clicked = false, err = '';
  try {
    present = (await loc.count()) > 0 && await loc.first().isVisible();
    if (present && a.color) {
      await loc.first().evaluate((el) => { el.value = '#ff0000'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
      clicked = true;
    } else if (present) { await loc.first().click({ timeout: 4000 }); clicked = true; }
  } catch (e) { err = String(e.message || e).slice(0, 120); }
  await page.waitForTimeout(1600);
  const after = await sig(page);
  const rec = {
    at: new Date().toISOString(), side, page: pageCode, action: a.id, present, clicked, err: err.slice(0, 100),
    before: { hash: before.hash, modals: before.modals, msgs: before.msgs, opts: before.opts },
    after: { hash: after.hash, modals: after.modals, msgs: after.msgs, opts: after.opts },
    dText: middleDiff(before.text, after.text),
    dLen: after.text.length - before.text.length,
    dotBefore: before.dot, dotAfter: after.dot,
    lsKeys: lsChangedKeys(before.ls, after.ls),
    reqs: [...new Set(ctx.reqs)].slice(0, 15),
    errs: ctx.errs.slice(0, 5),
    dls: [...new Set(ctx.dls)].slice(0, 3),
  };
  return rec;
}

const records = [];
const cloneBrowser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
{
  const ctx = await cloneBrowser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const c = await prepare(page, 'clone', CLONE + '/#/login');
  for (const a of HOME_ACTIONS) records.push(await runAction(page, 'clone', 'home', a, c));
  for (const code of PAGES) for (const a of PAGE_ACTIONS) records.push(await runAction(page, 'clone', code, a, c));
  await ctx.close();
}
if (SIDES.includes('source')) {
  const b = await chromium.connectOverCDP('http://127.0.0.1:' + CDP);
  const ctx = b.contexts()[0];
  let page = null;
  const cands = [];
  for (const p of ctx.pages()) {
    if (!p.url().includes('wcztnew.com')) continue;
    const ok = await p.evaluate((k) => !!localStorage.getItem(k), TOKEN_KEY).catch(() => false);
    if (ok) cands.push(p);
  }
  // 优先选已登录状态的页签（url 不含 /login），避免命中登录页残留页签
  page = cands.find((p) => !p.url().includes('/login')) || cands[0] || null;
  if (!page) { console.log('NO_SOURCE_TAB_LOGGED_IN'); }
  else {
    await page.setViewportSize({ width: 1600, height: 950 }).catch(() => {});
    const c = await prepare(page, 'source', 'https://wcztnew.com/#/');
    for (const a of HOME_ACTIONS) records.push(await runAction(page, 'source', 'home', a, c));
    for (const code of PAGES) for (const a of PAGE_ACTIONS.filter((x) => !x.cloneOnly)) records.push(await runAction(page, 'source', code, a, c));
  }
}
await cloneBrowser.close();
fs.writeFileSync(OUT, records.map((r) => JSON.stringify(r)).join('\n') + '\n');
console.log('WROTE', records.length, 'records ->', OUT);
process.exit(0);
