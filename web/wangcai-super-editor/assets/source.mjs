// Input pages are read without credentials. Build a new static document before any
// user-provided markup enters the preview, including when the source is same-origin.
const pageBytes = 4 * 1024 * 1024
const imageBytes = 2 * 1024 * 1024
const tags = new Set('address article aside b blockquote br caption center code dd del details div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li main mark nav ol p pre q s section small span strong sub summary sup table tbody td tfoot th thead time tr u ul'.split(' '))
const omit = new Set('audio base canvas embed frame iframe link meta noscript object option script select source style svg template title video'.split(' '))
const properties = /^(?:background-color|color|display|position|top|right|bottom|left|box-sizing|opacity|vertical-align|(?:min-|max-)?(?:width|height)|(?:margin|padding)(?:-(?:top|bottom|left|right))?|border(?:-(?:left|right|top|bottom))?(?:-(?:width|style|color|radius))?|font(?:-(?:family|size|weight|style|variant))?|line-height|letter-spacing|white-space|word-break|overflow(?:-wrap)?|text-(?:align|indent|decoration|transform)|flex(?:-(?:direction|wrap|basis|grow|shrink))?|align-(?:items|self|content)|justify-(?:content|items)|gap|grid-template-(?:columns|rows)|object-fit|list-style-type)$/i
const raster = /^image\/(?:png|jpeg|gif|webp)$/i
const embedded = /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z\d+/=\s]+$/i
const textInputs = new Set(['text','search','email','url','tel','number','password'])
// A span can retain the appearance of an empty text box without accepting
// input, autofill, form submission, or text from the original control.
const fieldStyle = ':where([data-editor-static-field]){display:inline-block;box-sizing:border-box;width:var(--editor-field-width,20ch);max-width:100%;min-height:1.7em;padding:2px 5px;border:1px solid #767676;border-radius:2px;background:white;color:#555;vertical-align:middle;text-align:start;white-space:pre-wrap}'

export function pageAddress(value, base = location.origin) {
  const raw = String(value || '').trim()
  if (!raw || raw.length > 4096) throw Error('请输入有效的网址')
  const url = new URL(/^[a-z][\w+.-]*:/i.test(raw) ? raw : 'https://' + raw)
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && url.origin === base)) ||
      url.username || url.password) throw Error('请输入不含登录凭据的 HTTPS 网页地址')
  return url
}

async function limitedBytes(response, max) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > max) throw Error('资源不可读取或过大')
  const reader = response.body.getReader(), parts = []
  let size = 0
  try {
    for (;;) {
      const {done,value} = await reader.read()
      if (done) break
      size += value.length
      if (size > max) { await reader.cancel(); throw Error('资源过大') }
      parts.push(value)
    }
  } finally { reader.releaseLock() }
  return new Blob(parts)
}

function safeStyles(declarations) {
  const result = []
  for (const name of declarations) {
    if (!properties.test(name)) continue
    const value = declarations.getPropertyValue(name)
    if (value.length > 200 || /[^\p{L}\p{N}\s,.'"%#()\-+/]/u.test(value) ||
        [...value.matchAll(/([\w-]+)\s*\(/g)].some(m => !/^(?:rgba?|hsla?|calc|min|max|clamp|repeat|minmax)$/i.test(m[1]))) continue
    result.push(name + ':' + value)
  }
  return result.join(';')
}

function safeSheet(raw) {
  if (raw.length > 150000 || /@import/i.test(raw)) return ''
  const sheet = new CSSStyleSheet()
  try { sheet.replaceSync(raw) } catch { return '' }
  return Array.from(sheet.cssRules).slice(0,1500).flatMap(rule => {
    if (rule.type !== CSSRule.STYLE_RULE || !/^[\w\s.#,:>+~*()\-\u0080-\uffff]{1,400}$/u.test(rule.selectorText)) return []
    const css = safeStyles(rule.style)
    return css ? rule.selectorText + '{' + css + '}' : []
  }).join('\n')
}

function requestSource(url, signal) {
  return fetch(url, {signal, credentials:'omit', redirect:'error', mode:'cors',
    referrerPolicy:'no-referrer', cache:'no-store'})
}

const contentTypes = {
  page:/^(?:text\/html|application\/xhtml\+xml)$/i,
  style:/^text\/css$/i,
  image:raster
}
class LocalReadError extends Error {}

// Only the same-origin reader receives the scoped editor cookie.
async function localSource(address,kind,signal) {
  const response = await fetch(new URL('../read-public',location.href),{
    method:'POST',credentials:'same-origin',redirect:'error',referrerPolicy:'no-referrer',
    cache:'no-store',signal,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({url:address.href,kind})
  })
  if (!response.ok) {
    const reason = await response.json().catch(()=>null)
    throw new LocalReadError(typeof reason?.message==='string' && reason.message.trim()
      ? reason.message.slice(0,180) : '暂时无法读取此网页，请稍后重试或导入 HTML。')
  }
  const result = await response.json()
  const finalURL = pageAddress(result.url)
  const type = String(result.type).split(';')[0].trim()
  if (finalURL.protocol!=='https:' || (kind!=='page' && finalURL.origin!==address.origin) ||
      !contentTypes[kind].test(type) || typeof result.body!=='string') throw Error('网页资源格式无效')
  let bytes = result.body
  if (kind==='image') {
    if (bytes.length>Math.ceil(imageBytes/3)*4) throw Error('图片过大')
    bytes=Uint8Array.from(atob(bytes),char=>char.charCodeAt(0))
  }
  return {response:new Response(bytes,{headers:{'Content-Type':type}}),url:finalURL}
}

async function readResource(address,kind,signal) {
  if (address.protocol==='https:' && address.origin!==location.origin) {
    return localSource(address,kind,signal)
  }
  return {response:await requestSource(address.href,signal),url:address}
}

function asData(blob) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(Error('图片读取失败'))
    reader.onload = () => resolve(reader.result)
    reader.readAsDataURL(blob)
  })
}

export async function loadPage({url, file, signal}) {
  const requested = url ? pageAddress(url) : null
  let address = requested
  let raw
  if (file) {
    if (file.size > pageBytes) throw Error('请选择 4 MB 以内的 HTML 文件')
    raw = await file.text()
  } else {
    if (!address) throw Error('请输入网址或导入 HTML')
    try {
      const source = await readResource(address,'page',signal)
      const {response} = source
      if (!/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) throw Error()
      raw = await (await limitedBytes(response,pageBytes)).text()
      address = source.url
    } catch (error) {
      if (signal?.aborted || error instanceof LocalReadError) throw error
      throw Error('无法直接读取这个网址。请在浏览器将网页另存为 HTML，再点「导入 HTML」继续编辑。')
    }
  }
  signal?.throwIfAborted()
  // Template contents use an inert document. Parsing cannot run code or fetch
  // subresources, unlike inserting markup into a live document.
  const doc = document.implementation.createHTMLDocument('')
  const template = doc.createElement('template')
  template.innerHTML = raw
  const source = template.content
  const title = (source.querySelector('title')?.textContent || file?.name || address?.hostname || '网页').trim().slice(0,200)
  doc.title = title
  const policy = doc.createElement('meta')
  policy.httpEquiv = 'Content-Security-Policy'
  policy.content = "default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
  doc.head.prepend(policy)
  const sheet = doc.createElement('style')
  const styles = [fieldStyle]
  let linkedSheets = 0
  for (const item of Array.from(source.querySelectorAll('style,link[rel~="stylesheet"][href]')).slice(0,16)) {
    if (item.localName === 'style') { styles.push(safeSheet(item.textContent)); continue }
    if (file || !address || linkedSheets >= 4) continue
    try {
      const cssURL = new URL(item.getAttribute('href'),address)
      if (cssURL.origin !== address.origin || cssURL.username || cssURL.password) continue
      linkedSheets++
      const {response} = await readResource(cssURL,'style',signal)
      if (!/^text\/css(?:;|$)/i.test(response.headers.get('content-type') || '')) {
        await response.body?.cancel()
        continue
      }
      styles.push(safeSheet(await (await limitedBytes(response,150000)).text()))
    } catch (error) { if (signal?.aborted) throw error }
  }
  sheet.textContent = styles.join('\n')
  doc.head.append(sheet)
  const images = []
  let nodes = 0
  function copy(input, parent, depth) {
    if (++nodes > 18000 || depth > 100) throw Error('网页内容过于复杂，无法导入')
    if (input.nodeType === Node.TEXT_NODE) { parent.append(doc.createTextNode(input.data)); return }
    if (input.nodeType !== Node.ELEMENT_NODE || input.namespaceURI !== 'http://www.w3.org/1999/xhtml' || omit.has(input.localName)) return
    let destination
    if(address && input.localName==='a' && input.hasAttribute('href')){
      try {
        destination=pageAddress(new URL(input.getAttribute('href'),address).href).href
      } catch {}
    }
    // Keep visible labels from public forms as static text. Never recreate a
    // working form, carry entered values, or allow the preview to submit data.
    const name = input.localName
    const field = name==='input' || name==='textarea'
    const fieldType = (input.getAttribute('type') || 'text').toLowerCase()
    if (input.hasAttribute('hidden') || (field && fieldType==='hidden')) return
    const out = doc.createElement(destination?'a':tags.has(name)?name:
      (name==='form' || name==='fieldset')?'div':'span')
    if(destination){
      // Navigation is performed by the editor, through the same credential-free reader.
      out.href='#';out.dataset.editorUrl=destination
    }
    for (const name of ['class','id','dir','lang','alt','title','width','height','colspan','rowspan']) {
      if (input.hasAttribute(name)) out.setAttribute(name,input.getAttribute(name).slice(0,512))
    }
    const align = input.getAttribute('align')?.toLowerCase()
    if (['left','center','right'].includes(align)) out.setAttribute('align',align)
    const style = safeStyles(input.style)
    if (style) out.setAttribute('style',style)
    if (input.localName === 'img') {
      const value = input.getAttribute('src') || ''
      if (value.length < imageBytes * 1.4 && embedded.test(value)) out.setAttribute('src',value)
      else if (!file && address && images.length < 24 && value) {
        try {
          const img = new URL(value,address)
          if (img.origin === address.origin && !img.username && !img.password) images.push([out,img])
        } catch {}
      }
    }
    parent.append(out)
    if (field) {
      const textBox = name==='textarea' || textInputs.has(fieldType)
      if (textBox) {
        out.setAttribute('data-editor-static-field','')
        const columns=Number(input.getAttribute(name==='textarea'?'cols':'size'))
        if (Number.isInteger(columns) && columns>0) out.style.setProperty('--editor-field-width',Math.min(columns,120)+'ch')
      }
      const caption = name==='input' && ['button','submit','reset'].includes(fieldType)
        ? input.getAttribute('value') : input.getAttribute('placeholder')
      if (caption) out.textContent=caption.slice(0,512)
      return
    }
    for (const child of input.childNodes) copy(child,out,depth+1)
  }
  for (const node of source.childNodes) copy(node,doc.body,0)
  let remaining = 8 * 1024 * 1024
  for (const [node,img] of images) {
    signal?.throwIfAborted()
    if (remaining <= 0) break
    try {
      const {response} = await readResource(img,'image',signal)
      const type = response.headers.get('content-type')?.split(';')[0]
      if (!raster.test(type)) { await response.body?.cancel(); continue }
      const bytes = await limitedBytes(response,Math.min(remaining,imageBytes))
      remaining -= bytes.size
      node.src = await asData(new Blob([bytes],{type}))
    } catch (error) { if (signal?.aborted) throw error }
  }
  signal?.throwIfAborted()
  // A bookmark or an existing draft belongs to the address the user entered.
  // Relative resources and editor links above resolve against the final page.
  return {html:'<!doctype html>\n'+doc.documentElement.outerHTML, title, url:requested?.href || ''}
}
