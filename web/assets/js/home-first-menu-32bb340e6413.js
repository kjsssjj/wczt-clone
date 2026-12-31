import {X as config,i as getStorage,aH as client,R as layout,S as directory,bd as version} from "/assets/js/main-e5f981af.js";
export * from "/assets/js/main-e5f981af.js";
const reads=(function createFirstMenu({config, getStorage, api, layout, directory, version}) {
  let started = false
  let active

  function context() {
    try {
      const hash = location.hash
      if (!/^#\/home(?:\?[^#]*)?$/.test(hash) || config.platform !== 'PC' ||
          config.platformType !== 'types2' || config.pattern !== 'default') return
      const appearance = getStorage('tuce.homeAppearance') || 'modern'
      if (appearance !== 'modern') return
      const session = getStorage(config.tokenName)
      if (!session) return
      const endpoint = api()
      const mode = layout()
      if (!endpoint || !mode) return
      return {hash, session, endpoint, mode, origin: location.origin}
    } catch {
      // Unavailable storage or layout state must not prevent ordinary navigation.
    }
  }

  function matches(before) {
    const now = context()
    return now && now.hash === before.hash && now.session === before.session &&
      now.endpoint === before.endpoint && now.mode === before.mode && now.origin === before.origin
  }

  function clear() {
    if (!active) return
    clearTimeout(active.timer)
    active = undefined
    window.removeEventListener('pagehide', clear)
    window.removeEventListener('hashchange', checkRoute)
    window.removeEventListener('popstate', checkRoute)
    window.removeEventListener('storage', onStorage)
    window.navigation?.removeEventListener?.('currententrychange', checkRoute)
  }

  function checkRoute() {
    if (active && !matches(active.context)) clear()
  }

  function onStorage(event) {
    if (!event.key || event.key === config.tokenName || event.key === 'tuce.homeAppearance') clear()
  }

  function invoke(read) {
    let task
    try { task = Promise.resolve(read()) }
    catch (error) { task = Promise.reject(error) }
    // Observe early rejections while the component is downloading. Hand the
    // original rejection to its first consumer, including throttling responses.
    task.catch(() => {})
    return task
  }

  function start() {
    if (started) return
    const snapshot = context()
    if (!snapshot) return
    let raw
    try { raw = getStorage(config.imageVersionMenuData) } catch { return }
    // Avoid parsing a large cached menu twice. The unmodified home component
    // validates the entire body and requests it on demand if malformed.
    let cached = !!raw && raw.length > 4096
    if (!cached) {
      try {
        const data = JSON.parse(raw || 'null')
        cached = Array.isArray(data) && data.length > 0
      } catch {}
    }
    started = true
    const batch = {context: snapshot, time: Date.now()}
    active = batch
    batch.timer = setTimeout(clear, 15000)
    window.addEventListener('pagehide', clear)
    window.addEventListener('hashchange', checkRoute)
    window.addEventListener('popstate', checkRoute)
    window.addEventListener('storage', onStorage)
    window.navigation?.addEventListener?.('currententrychange', checkRoute)
    batch.version = invoke(version)
    if (!cached && active === batch && matches(snapshot)) {
      batch.directory = invoke(directory)
    }
  }

  function wrap(name, read) {
    return function (...args) {
      if (active) {
        const age = Date.now() - active.time
        if (age < 0 || age >= 15000 || !matches(active.context)) clear()
      }
      if (!active || !active[name] || args.length) return read.apply(this, args)
      const snapshot = active.context
      const task = active[name]
      delete active[name]
      if (!active.version && !active.directory) clear()
      return task.then(response => {
        if (!matches(snapshot)) throw new Error('Home context changed')
        return response
      })
    }
  }

  return {start, directory: wrap('directory', directory), version: wrap('version', version)}
})({config,getStorage,api:()=>client.defaults.baseURL,layout:()=>layout().types,directory,version});
const {start,directory:all,version:current}=reads;export {start,all as S,current as bd};