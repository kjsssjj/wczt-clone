const limit = 15
const privateName = /(?:access.?key|token|secret|password|session|signature|credential|assertion|authorization|(?:^|[?&#_/.-])(?:auth|code|login|logout|signin|reset|key|ticket|jwt|sid|sig|sso)(?:$|[?&#_=./-]))/i

function historyURL(input) {
  try {
    const url = new URL(input)
    if (!['http:','https:'].includes(url.protocol) || url.href.length > 4096 ||
        url.username || url.password || privateName.test(decodeURIComponent(url.pathname)) ||
        privateName.test(decodeURIComponent(url.hash)) ||
        [...url.searchParams.keys()].some(name=>privateName.test(name))) return null
    return url.href
  } catch { return null }
}

function request(req) {
  return new Promise((resolve,reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function openHistory(accountId) {
  if (typeof accountId !== 'string' || !accountId || accountId.length > 256) throw Error('账号无效')
  const open = indexedDB.open('wangcai-super-editor-history-v1',1)
  open.onupgradeneeded = () => {
    const store = open.result.createObjectStore('pages',{keyPath:['accountId','url']})
    store.createIndex('account','accountId')
  }
  const db = await request(open)
  db.onversionchange = () => db.close()
  async function run(mode, operation) {
    const transaction = db.transaction('pages',mode)
    const ended = new Promise((resolve,reject) => {
      transaction.oncomplete = resolve
      transaction.onabort = () => reject(transaction.error || Error('历史操作未保存'))
    })
    try {
      const result = await operation(transaction.objectStore('pages'))
      await ended
      return result
    } catch (error) {
      try { transaction.abort() } catch {}
      await ended.catch(()=>{})
      throw error
    }
  }
  const rows = store => request(store.index('account').getAll(accountId))
  return {
    list: () => run('readonly',async store => (await rows(store))
      .sort((a,b)=>b.order-a.order).map(({url,title})=>({url,title}))),
    remember: (input,title) => run('readwrite',async store => {
      const url = historyURL(input)
      if (!url) return null
      const recent = (await rows(store)).sort((a,b)=>b.order-a.order)
      const current = recent.find(row=>row.url===url)
      const order = (recent[0]?.order || 0) + 1
      const row = {url,accountId,title:String(title || current?.title || new URL(url).hostname).slice(0,200),
        order,revision:current?.revision || crypto.randomUUID(),data:current?.data ?? null}
      store.put(row)
      for (const old of recent.filter(item=>item.url!==url).slice(limit-1)) store.delete([accountId,old.url])
      return row
    }),
    save: (url,revision,data) => run('readwrite',async store => {
      const row = await request(store.get([accountId,url]))
      if (!row || row.revision !== revision) return false
      row.data = data
      store.put(row)
      return true
    }),
    clear: (url,revision) => run('readwrite',async store => {
      const row = await request(store.get([accountId,url]))
      if (!row || (revision && row.revision!==revision)) return null
      row.data = null
      row.revision = crypto.randomUUID()
      store.put(row)
      return row
    }),
    remove: url => run('readwrite',store=>request(store.delete([accountId,url]))),
    close: () => db.close()
  }
}
