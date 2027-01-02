const tokenKey = window.frameElement?.dataset.sessionKey

export async function startEditorMember(onLock) {
  const token = tokenKey && localStorage.getItem(tokenKey)
  if (!token) throw Error('请先登录有效的作图会员账号')
  let accountId, wallDeadline = 0, monotonicDeadline = 0, stopped = false
  let refreshTimer, expiryTimer, pending
  const lifecycle = new AbortController()
  function close() {
    stopped = true
    clearTimeout(refreshTimer)
    clearTimeout(expiryTimer)
    lifecycle.abort()
  }
  function lock() {
    if (stopped) return
    close()
    onLock('会员授权已结束，请从作图首页重新打开')
  }
  function assertActive() {
    if (stopped || token !== localStorage.getItem(tokenKey) ||
        Date.now() >= wallDeadline || performance.now() >= monotonicDeadline) {
      lock()
      throw Error('会员授权已结束，请从作图首页重新打开')
    }
  }
  async function requestGrant() {
    const wallStart = Date.now(), monoStart = performance.now()
    if (accountId) assertActive()
    const controller = new AbortController()
    const cancel = () => controller.abort()
    lifecycle.signal.addEventListener('abort',cancel,{once:true})
    const timeout = setTimeout(cancel,6000)
    try {
      // WebKit sends Origin: null for a same-origin-mode POST under no-referrer.
      // Keep the destination on this origin and let fetch attach the actual Origin.
      const endpoint = new URL('../authorize', location.href)
      const response = await fetch(endpoint,{method:'POST',mode:'cors',credentials:'same-origin',
        redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:controller.signal})
      if (response.status === 401) throw Error('编辑器登录状态已失效，请从作图首页重新打开')
      if (response.status === 403) throw Error('请使用有效的完整作图会员账号打开超级编辑器')
      if (!response.ok) throw Error('暂时无法验证会员，请稍后从作图首页重试')
      const grant = await response.json()
      if (stopped || token !== localStorage.getItem(tokenKey) || !grant.accountId ||
          typeof grant.accountId !== 'string' || grant.accountId.length > 256 ||
          (accountId && grant.accountId !== accountId) ||
          !Number.isInteger(grant.validForMillis) || grant.validForMillis < 1 || grant.validForMillis > 30000) throw Error('会员验证失败')
      if (accountId) assertActive()
      accountId = grant.accountId
      wallDeadline = wallStart + grant.validForMillis
      monotonicDeadline = monoStart + grant.validForMillis
      assertActive()
      const remaining = Math.min(wallDeadline-Date.now(),monotonicDeadline-performance.now())
      clearTimeout(refreshTimer)
      clearTimeout(expiryTimer)
      expiryTimer = setTimeout(lock,remaining)
      if (remaining > 1000) refreshTimer = setTimeout(refresh,Math.min(10000,remaining/2))
    } finally {
      clearTimeout(timeout)
      lifecycle.signal.removeEventListener('abort',cancel)
    }
  }
  function refresh() {
    if (!stopped && !pending) pending = requestGrant().catch(lock).finally(()=>{ pending = null })
  }
  try { await requestGrant() } catch (error) { close(); throw error }
  const opts = {signal:lifecycle.signal}
  window.addEventListener('storage',event => {
    if ((!event.key || event.key === tokenKey) && localStorage.getItem(tokenKey)!==token) lock()
  },opts)
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) refresh() },opts)
  window.addEventListener('focus',refresh,opts)
  window.addEventListener('pagehide',lock,opts)
  return {accountId,assertActive,close}
}
