// 验证克隆端 cache-access 租约 / checkVersion / 7e15 附带字段是否满足前端契约
const BASE = process.env.BASE || 'https://wcz.zb-j.com';
const post = async (path, body, token) => {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body || {}),
  });
  return { status: r.status, json: await r.json().catch(() => null) };
};

const main = async () => {
  const login = await post('/tu/auth/login', { username: 'admin', password: '12345678' });
  const token = login.json?.data?.token;
  if (!token) throw new Error('login failed ' + JSON.stringify(login));
  console.log('1) login ok, token 长度', token.length);

  // 与前端完全一致的密钥生成方式：RSA-OAEP 2048 / SHA-256，导出 SPKI 再 base64
  const kp = await crypto.subtle.generateKey(
    { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    false, ['encrypt', 'decrypt']);
  const pubB64 = Buffer.from(await crypto.subtle.exportKey('spki', kp.publicKey)).toString('base64');
  const ca = await post('/tu/menu/cache-access', { publicKey: pubB64 }, token);
  const d = ca.json?.data || {};
  const need = ['accountId', 'cacheKey', 'cacheProtectionEnabled', 'keyId', 'privateKey', 'validForMillis'];
  console.log('2) cache-access keys =', Object.keys(d).sort().join(','), '缺字段:', need.filter(k => !(k in d)).join(',') || '无',
    'validForMillis =', d.validForMillis, 'keyId =', d.keyId);

  const dec = async (b64) => {
    const buf = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, kp.privateKey, Buffer.from(b64, 'base64'));
    return new TextDecoder().decode(buf);
  };
  const cachePlain = await dec(d.cacheKey);
  const privPlain = await dec(d.privateKey);
  const aesRaw = Buffer.from(cachePlain, 'base64');
  console.log('3) 解密 cacheKey → base64 长度', cachePlain.length, '解出字节', aesRaw.length, '（前端要求 32 字节 AES-GCM key）');
  console.log('4) 解密 privateKey → 长度', privPlain.length, '全 hex:', /^[0-9a-f]+$/i.test(privPlain));

  // 前端约束校验（复刻 lne 的校验分支）
  const okLease = !!d.accountId && d.validForMillis > 0 && d.cacheProtectionEnabled === true && aesRaw.length === 32 && /^[0-9a-f]{64}$/i.test(privPlain);
  console.log('5) 租约满足前端校验:', okLease);

  const cv = await post('/tu/appTuPageApp/checkVersion', { data: '[]', data2: d.keyId }, token);
  const cvd = cv.json?.data || {};
  let parsed = null; try { parsed = JSON.parse(cvd.data); } catch {}
  console.log('6) checkVersion keys =', Object.keys(cvd).sort().join(','), '| data JSON.parse →', JSON.stringify(parsed));

  const exp = await post('/tu/auth/7e1543c072a74a06b7b900994ed26b33', { data: 'x' }, token);
  const ed = exp.json?.data || {};
  console.log('7) 7e15 keys =', Object.keys(ed).sort().join(','), '| data 长度', (ed.data || '').length);

  // 未登录时 cache-access 应拒绝
  const noAuth = await post('/tu/menu/cache-access', { publicKey: pubB64 });
  console.log('8) 无 token 调用:', noAuth.status, JSON.stringify(noAuth.json).slice(0, 120));
  console.log(okLease && parsed && parsed.needUpdate === false ? 'ALL PASS' : 'FAIL');
};
main().catch(e => { console.error('ERR', e); process.exit(1); });
