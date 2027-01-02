#!/usr/bin/env node
// 卡密管理 CLI：读写 /opt/wczt-clone/data/accounts.json 的 cards 字段
// 用法：
//   node tools/cardctl.js add <小时数> [张数=1] [前缀=WC]   → 生成卡密（秒数=小时*3600）
//   node tools/cardctl.js list
//   node tools/cardctl.js revoke <卡密>
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const F = path.join(__dirname, '..', '..', 'data', 'accounts.json');
const load = () => { try { const d = JSON.parse(fs.readFileSync(F, 'utf8')); if (!d.cards) d.cards = {}; return d; } catch { return { users: {}, dayCount: {}, cards: {} }; } };
const save = (d) => fs.writeFileSync(F, JSON.stringify(d, null, 0));
const nowStr = () => new Date(Date.now() + 8 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);
const gen = (prefix) => prefix.toUpperCase() + '-' + [4, 4, 4].map(n => crypto.randomBytes(n).toString('hex').toUpperCase()).join('-');
const [cmd, a1, a2, a3] = process.argv.slice(2);
const db = load();
if (cmd === 'add') {
  const hours = Number(a1), count = Number(a2 || 1), prefix = a3 || 'WC';
  if (!(hours > 0)) { console.error('用法: cardctl.js add <小时数> [张数] [前缀]'); process.exit(1); }
  const out = [];
  for (let i = 0; i < count; i++) { let c; do { c = gen(prefix); } while (db.cards[c]); db.cards[c] = { code: c, name: hours + '小时卡', seconds: hours * 3600, used: false, createdAt: nowStr() }; out.push(c); }
  save(db); console.log(out.join('\n'));
} else if (cmd === 'list') {
  for (const c of Object.values(db.cards)) console.log([c.code, c.name, c.used ? ('已用 ' + c.usedAt + ' by ' + c.usedBy) : '未用', c.createdAt].join('\t'));
} else if (cmd === 'revoke') {
  if (!db.cards[a1]) { console.error('卡密不存在'); process.exit(1); }
  delete db.cards[a1]; save(db); console.log('已删除 ' + a1);
} else { console.error('用法: cardctl.js add|list|revoke ...'); process.exit(1); }
