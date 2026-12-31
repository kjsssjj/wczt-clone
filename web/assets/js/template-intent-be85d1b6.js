import {X as config,i as getStorage,SOURCE_PREFIX,aL as authorizeTemplateCache,aN as getVersionImagesDataRequest,W as warmTemplateEditor,O as menuStores} from "./main-e5f981af.js";
import {g as getDbCache} from "./cacheUtils-db2d53d0.js";
let latest
let expiry

function discard() {
  latest?.controller.abort()
  latest = undefined
  clearTimeout(expiry)
}

function matches(item) {
  return latest && latest.url === item.url && latest.version === item.imagesVersion
    && latest.token === getStorage(config.tokenName)
}

// Keep only the most recent intent. A foreground read still checks its own lease,
// cache version and key ID before using any prefetched bytes.
export function preloadTemplateSource(item) {
  if (matches(item)) return
  discard()
  const token = getStorage(config.tokenName)
  if (!token) return
  const entry = {
    url: item.url, version: item.imagesVersion, token, controller: new AbortController(),
    record: getDbCache(SOURCE_PREFIX + item.url),
  }
  latest = entry
  expiry = setTimeout(discard, 30000)
  const current = () => latest === entry && matches(item)
  async function prepare() {
    const [res, grant] = await Promise.all([entry.record, authorizeTemplateCache()])
    if (!current()) return
    const record = res?.result?.[0]
    if (record?.protectedTemplate) {
      const {openTemplateCache} = await import("./intent-protected-cache-f6149127.js")
      const cached = await openTemplateCache(record, item.url, grant.accountId)
      if (!current() || (cached && cached.imageVersion === item.imagesVersion)) return
    }
    entry.keyId = grant.keyId
    entry.response = await getVersionImagesDataRequest({imagesId: item.url, keyId: grant.keyId}, true,
      {signal: entry.controller.signal})
  }
  prepare().catch(() => { if (latest === entry) discard() })
}

export function forgetSavedIntent(item) {
  if (matches(item)) discard()
}

export function readTemplateRecord(item) {
  return matches(item) ? latest.record : getDbCache(SOURCE_PREFIX + item.url)
}

export function readTemplateResponse(item, keyId, signal) {
  if (matches(item) && latest.keyId === keyId && latest.response) return Promise.resolve(latest.response)
  // The API joins an in-flight hover request and tracks the editor's abort signal separately.
  return getVersionImagesDataRequest({imagesId: item.url, keyId}, true, {signal})
}

export const templateHoverDelay = 180

export function categoryDestination(group, store) {
  const items = group?.itme
  if (!items?.length) return
  const selected = store.tabs?.find(tab => tab.title === group.title)?.url
  const tab = items.find(item => item.url === selected)
  if (tab) return tab
  const last = store.recentTemplates?.find(item => item.titleName === group.title)
  return items.find(item => item.url === last?.url) ?? items[0]
}
const CACHE_PREFIX = 'menu_pwd_verified_'

const getMenuVersion = () => getStorage(config.imagesVersionMenu) || ''

const isMenuPasswordEnabled = (item) => {
  if (!item) {
    return false
  }
  const enabled = item.passwordEnabled
  return enabled === 1 || enabled === '1'
}

const getMenuPasswordCacheKey = (item) => {
  const id = item?.id ?? item?.url ?? item?.code ?? item?.title
  return `${CACHE_PREFIX}${getMenuVersion()}_${id}`
}

const isMenuPasswordVerified = (item) => {
  if (!item) {
    return false
  }
  return sessionStorage.getItem(getMenuPasswordCacheKey(item)) === '1'
}


export function preloadEditorItem(group, item) {
  if (config.platform !== 'PC' || !item || !group) return
  if ([group, item].some(row => isMenuPasswordEnabled(row) && !isMenuPasswordVerified(row))) return
  warmTemplateEditor(item)
  if (item.type === 1) preloadTemplateSource(item)
}

function warmEditor(card) {
  if (document.hidden || !card.isConnected) return
  const store = menuStores()
  const group = store.menuAll.find(row => row.title === card.dataset.editorCategory)
  preloadEditorItem(group, categoryDestination(group, store))
}

export function installEditorIntentWarmup(prepareAccess = () => {}) {
  let lastPreparation = -Infinity
  const prepare = () => {
    if (document.visibilityState === 'hidden' || !document.querySelector('.home-shell')) return
    if (performance.now() - lastPreparation < 5000) return
    lastPreparation = performance.now()
    Promise.resolve().then(prepareAccess).catch(() => {})
  }
  const warm = card => { warmEditor(card); prepare() }
  let timer
  const cardFor = event => event.target instanceof Element
    ? event.target.closest('.home-shell .home-tile') : null
  const cancel = () => { clearTimeout(timer); timer = undefined }
  const hover = event => {
    const card = cardFor(event)
    if (event.pointerType !== 'mouse' || !card || (event.relatedTarget instanceof Node && card.contains(event.relatedTarget))) return
    cancel()
    timer = setTimeout(() => warm(card), templateHoverDelay)
  }
  const leave = event => {
    const card = cardFor(event)
    if (card && !(event.relatedTarget instanceof Node && card.contains(event.relatedTarget))) cancel()
  }
  const immediate = event => {
    const card = cardFor(event)
    if (card && event.button === 0 && !event.target.closest('.home-tile__actions')) { cancel(); warm(card) }
  }
  window.addEventListener('focus', prepare)
  document.addEventListener('visibilitychange', prepare)
  document.addEventListener('pointerover', hover, { passive: true })
  document.addEventListener('pointerout', leave, { passive: true })
  document.addEventListener('pointerdown', immediate, { passive: true })
  return () => {
    cancel()
    window.removeEventListener('focus', prepare)
    document.removeEventListener('visibilitychange', prepare)
    document.removeEventListener('pointerover', hover)
    document.removeEventListener('pointerout', leave)
    document.removeEventListener('pointerdown', immediate)
  }
}


export {wcPush as pushTimedTemplate,wcDelay as useTemplateLoadingDelay} from "./main-e5f981af.js";