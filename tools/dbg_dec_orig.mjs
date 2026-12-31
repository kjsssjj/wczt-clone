import fs from 'fs';
import zlib from 'zlib';
import { createRequire } from 'module';
const require = createRequire('/opt/wczt-clone/server/');
const sm2 = require('sm-crypto').sm2;
const crypto = require('crypto');
const h = JSON.parse(fs.readFileSync('/opt/wczt-clone/net/flows.har', 'utf8'));
const ents = h.log.entries;
const e = ents.find(x => x.request.url.includes('getVersionImagesBin') && x.request.method === 'POST');
const hdr = e.response.headers.find(x => x.name.toLowerCase() === 'x-encrypted-key').value;
const buf = Buffer.from(e.response.content.text, e.response.content.encoding === 'base64' ? 'base64' : 'utf8');
const PRIV = 'df7613cc4590e9eb435d922396cdf48863c1d61ba2bb2cfe21ca127eb6daa728';
let k = sm2.doDecrypt(Buffer.from(hdr, 'base64').toString('hex'), PRIV, 1);
console.log('AES key:', JSON.stringify(k), 'len', k.length, 'ct bytes', buf.length, 'first16', buf.slice(0, 16).toString('hex'));
try {
  const d = crypto.createDecipheriv('aes-128-ecb', Buffer.from(k, 'utf8'), null); d.setAutoPadding(true);
  const out = Buffer.concat([d.update(buf), d.final()]);
  console.log('decrypted', out.length, 'magic', out.slice(0, 4).toString('hex'));
  let j = out;
  if (out[0] === 0x1f && out[1] === 0x8b) { j = zlib.gunzipSync(out); console.log('gunzip ok', j.length); }
  console.log('JSON head:', j.toString('utf8').slice(0, 400));
} catch (err) { console.log('ERR', err.message); }
