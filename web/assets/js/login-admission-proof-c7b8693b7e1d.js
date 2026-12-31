// Import only into the login send path. Bootstrap configuration is public;
// Turnstile secret and origin admission key must NEVER be included here.
let scriptReady;
let active;

export async function encryptedBodyDigest(data) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join('');
}

function loadWidget() {
  if (window.turnstile) return Promise.resolve();
  if (scriptReady) return scriptReady;
  scriptReady = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timer = setTimeout(() => fail(), 15000);
    function fail() {
      clearTimeout(timer); script.remove(); scriptReady = undefined;
      reject(new Error('安全验证加载失败，请检查网络后重试'));
    }
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => { clearTimeout(timer); window.turnstile ? resolve() : fail(); };
    script.onerror = fail;
    document.head.append(script);
  });
  return scriptReady;
}

export async function loginProof(data, config = window.__wcLoginAdmission) {
  if (config?.mode !== 'enforce') return undefined;
  return proofForDigest(await encryptedBodyDigest(data), config);
}

export async function proofForDigest(cdata, config) {
  if (!/^[a-f0-9]{64}$/.test(cdata)) throw new Error('登录验证内容无效');
  if (typeof config.sitekey !== 'string' || !config.sitekey.startsWith('0x')) {
    throw new Error('登录验证暂不可用，请稍后重试');
  }
  if (active) throw new Error('请先完成当前登录验证');
  active = true;
  try {
    await loadWidget();
    return await new Promise((resolve, reject) => {
      const overlay = document.createElement('div');
      const panel = document.createElement('div');
      const heading = document.createElement('h2');
      const widget = document.createElement('div');
      const cancel = document.createElement('button');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.45);display:grid;place-items:center;padding:16px;box-sizing:border-box';
      panel.style.cssText = 'background:#fff;color:#182230;border-radius:14px;padding:20px;width:min(100%,360px);box-sizing:border-box;box-shadow:0 12px 48px #0004';
      heading.style.cssText = 'font:600 17px/1.5 system-ui;margin:0 0 16px';
      heading.textContent = '登录安全验证';
      panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-label', '登录安全验证');
      cancel.type = 'button'; cancel.textContent = '取消';
      cancel.style.cssText = 'display:block;margin:16px 0 0 auto;padding:7px 16px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#334155;cursor:pointer';
      panel.append(heading, widget, cancel); overlay.append(panel);
      const priorFocus = document.activeElement;
      document.body.append(overlay); cancel.focus();
      let widgetId; let finished = false; let timer;
      const finish = (error, value) => {
        if (finished) return; finished = true; clearTimeout(timer);
        document.removeEventListener('keydown', onKey);
        if (widgetId !== undefined) window.turnstile.remove(widgetId);
        overlay.remove(); priorFocus?.focus?.();
        error ? reject(error) : resolve(value);
      };
      const onKey = event => {
        if (event.key === 'Escape') { event.preventDefault(); finish(new Error('已取消登录验证')); }
        // Keep keyboard focus inside this dialog; Turnstile owns its iframe.
        if (event.key === 'Tab' && !panel.contains(document.activeElement)) cancel.focus();
      };
      cancel.onclick = () => finish(new Error('已取消登录验证'));
      document.addEventListener('keydown', onKey);
      timer = setTimeout(() => finish(new Error('登录验证已超时，请重试')), 120000);
      try {
        widgetId = window.turnstile.render(widget, {
          sitekey: config.sitekey, action: 'drawing_login', cData: cdata, theme: 'auto', size: 'flexible',
          callback: token => finish(null, token),
          'error-callback': () => { finish(new Error('登录验证失败，请重试')); return true; },
          'expired-callback': () => finish(new Error('登录验证已过期，请重试'))
        });
      } catch { finish(new Error('登录验证暂不可用，请重试')); }
    });
  } finally { active = false; }
}
