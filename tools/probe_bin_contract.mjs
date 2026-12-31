// probe_bin_contract.mjs — 验证克隆端 getVersionImagesBin 解密后结构与源站一致（7 键）
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { sm2, sm4 } = require('/opt/wczt-clone/server/node_modules/sm-crypto');

const BASE = 'https://wcz.zb-j.com';
const ID = process.argv[2] || 'VYTe1DHi';

const j = async (path, opt = {}) => {
  const r = await fetch(BASE + path, opt);
  const t = await r.text();
  try { return JSON.parse(t); } catch { return { raw: t.slice(0, 200) }; }
};

// 1) 登录拿 token
const login = await j('/tu/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'x' }) });
const token = login.data && login.data.token;
console.log('login token len', (token || '').length);

// 2) 生成 RSA-OAEP 公钥 → 租约
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const pubDer = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const lease = await j('/tu/menu/cache-access', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ publicKey: pubDer }) });
const d = lease.data;
console.log('lease keys', Object.keys(d || {}));
const sm2Priv = crypto.privateDecrypt({ key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(d.privateKey, 'base64')).toString('utf8');
console.log('sm2Priv len', sm2Priv.length);

// 3) 取模板二进制
const r = await fetch(BASE + '/tu/menu/v2/getVersionImagesBin', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ imagesId: ID, keyId: d.keyId }) });
console.log('bin status', r.status, 'ct', r.headers.get('content-type'), 'enc', (r.headers.get('x-encrypted-key') || '').slice(0, 16), 'len', (await r.clone().arrayBuffer()).byteLength);
const ct = Buffer.from(await r.arrayBuffer());
const ek = Buffer.from(r.headers.get('x-encrypted-key'), 'base64').toString('hex');
const keyHex = sm2.doDecrypt(ek, sm2Priv, 1);
const plainGz = Buffer.from(sm4.decrypt(Array.from(ct), keyHex, { output: 'array' }));
const plain = zlib.gunzipSync(plainGz).toString('utf8');
const obj = JSON.parse(plain);
console.log('CLONE_KEYS', Object.keys(obj).join(','), 'plainLen', plain.length);
console.log('sample', JSON.stringify({ version: obj.version, imagesId: obj.imagesId, imageVersion: obj.imageVersion, id: obj.id, createUser: obj.createUser, createTime: obj.createTime }).slice(0, 300));
