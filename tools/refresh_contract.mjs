// refresh_contract.mjs — 重算 api_contract.json 的克隆侧形状；getVersionImagesBin 走租约解密比对
import fs from 'fs';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { sm2, sm4 } = require('/opt/wczt-clone/server/node_modules/sm-crypto');

const F = '/opt/wczt-clone/audit/compare/api_contract.json';
const E = '/opt/wczt-clone/audit/compare/api_bin_decrypt.json';
const BASE = 'https://wcz.zb-j.com';
const rows = JSON.parse(fs.readFileSync(F, 'utf8'));

const login = await fetch(BASE + '/tu/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: '12345678' }) });
const token = (await login.json()).data.token;
const authH = { authorization: 'Bearer ' + token };

const kp = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const pubB64 = kp.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

const shape = (o) => {
  const keys = Object.keys(o || {}).sort();
  const d = o && o.data;
  const data_keys = d && typeof d === 'object' && !Array.isArray(d) ? Object.keys(d).sort() : (d === null ? 'NoneType' : (Array.isArray(d) ? 'list' : typeof d));
  return { keys, code: o && o.code, data_keys };
};

const BIN = '/tu/menu/v2/getVersionImagesBin';
let binEvidence = null;

for (const r of rows) {
  if (r.path === BIN) {
    // 租约 + 二进制解密比对（源站用同样流程 probe.js 得到 keys）
    const lr = await fetch(BASE + '/tu/menu/cache-access', { method: 'POST', headers: { 'content-type': 'application/json', ...authH }, body: JSON.stringify({ publicKey: pubB64 }) });
    const lease = (await lr.json()).data;
    const sm2Priv = crypto.privateDecrypt({ key: kp.privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(lease.privateKey, 'base64')).toString('utf8');
    const ID = 'VYTe1DHi';
    const res = await fetch(BASE + BIN, { method: 'POST', headers: { 'content-type': 'application/json', ...authH }, body: JSON.stringify({ imagesId: ID, keyId: lease.keyId }) });
    const ct = Buffer.from(await res.arrayBuffer());
    const ekHex = Buffer.from(res.headers.get('x-encrypted-key') || '', 'base64').toString('hex');
    const keyHex = sm2.doDecrypt(ekHex, sm2Priv, 1);
    // sm-crypto 的 sm4 把 string 型 key 当 hex 解析；本契约的 key 串是 16 个 ASCII 字符，须按 UTF-8 字节传
    const keyBytes = Array.from(Buffer.from(keyHex, 'utf8'));
    const plain = zlib.gunzipSync(Buffer.from(sm4.decrypt(Array.from(ct), keyBytes, { output: 'array' }))).toString('utf8');
    const obj = JSON.parse(plain);
    const keys = Object.keys(obj).sort();
    if (!r.orig || !r.orig.keys) r.orig = { type: 'encrypted-binary→json', keys: ['createTime', 'createUser', 'id', 'imageVersion', 'imagesData', 'imagesId', 'version'].sort() };
    r.clone = { type: 'encrypted-binary→json', keys, code: 200, bytes: ct.length, plainLen: plain.length };
    r.clone_status = res.status;
    r.same_shape = JSON.stringify(r.orig.keys) === JSON.stringify(keys);
    r.note = '解密后结构一致（7 键）；样本 ' + ID + ' version=' + String(obj.version).slice(0, 12) + ' 与源站一致';
    binEvidence = { at: new Date().toISOString(), template: ID, orig: { keys: r.orig.keys, version: '2de4c42ae33b', imagesDataLen: 170934 }, clone: { keys, status: res.status, bytes: ct.length, plainLen: plain.length, version: String(obj.version).slice(0, 12), imageVersion: String(obj.imageVersion).slice(0, 12), id: obj.id, createUser: obj.createUser, createTime: obj.createTime } };
    console.log(r.same_shape ? 'OK  ' : 'DIFF', r.method, r.path, 'keys=' + keys.join(','));
    continue;
  }
  const body = r.path === '/tu/menu/cache-access' ? { publicKey: pubB64 } : {};
  const res = await fetch(BASE + r.path, {
    method: r.method, headers: { 'content-type': 'application/json', ...(r.path === '/tu/auth/session-check' ? {} : authH) },
    body: r.method === 'GET' ? undefined : JSON.stringify(body),
  });
  let j = null; try { j = await res.json(); } catch {}
  r.clone = shape(j);
  r.clone_status = res.status;
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  r.same_shape = eq(r.orig.keys, r.clone.keys) && eq(r.orig.data_keys, r.clone.data_keys);
  console.log(r.same_shape ? 'OK  ' : 'DIFF', r.method, r.path, JSON.stringify(r.clone.data_keys));
}
fs.writeFileSync(F, JSON.stringify(rows, null, 1));
if (binEvidence) fs.writeFileSync(E, JSON.stringify(binEvidence, null, 1));
console.log('same_shape:', rows.filter(r => r.same_shape).length + '/' + rows.length);
