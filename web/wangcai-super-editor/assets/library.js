import {pageAddress} from './source.mjs'
const $=id=>document.getElementById(id)
const limit=4*1024*1024
function label(value) {
  if(typeof value!=='string'||!value.trim()||new TextEncoder().encode(value).length>512||/[\x00-\x1f\x7f]/.test(value))throw Error('目录名称或标识无效。')
  return value.trim()
}
function parseCatalog(text,address) {
  const data=JSON.parse(text)
  if(data.version!==1||!Array.isArray(data.categories))throw Error('需要 version 为 1 的模板清单。')
  const ids=new Set()
  return data.categories.map(category=>{
    const id=label(category.id),title=label(category.title),items=new Set()
    if(ids.has(id)||!Array.isArray(category.templates))throw Error('目录中有重复分类或缺少模板列表。')
    ids.add(id)
    const templates=category.templates.map(item=>{
      const key=label(item.id),name=label(item.title),url=new URL(label(item.url),address)
      if(items.has(key)||url.origin!==address.origin||url.username||url.password)throw Error('目录中的模板地址或标识无效。')
      items.add(key);return {title:name,url:url.href}
    })
    return {id:'remote:'+id,title,templates}
  })
}
async function readManifest(address,signal) {
  const result=await fetch(address,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',mode:'cors',signal,headers:{Accept:'application/json'}})
  if(!result.ok||!result.body)throw Error('无法读取模板目录，请核对网址与访问权限。')
  const reader=result.body.getReader(),buffers=[]
  let size=0
  try {
    while(true){
      const {value,done}=await reader.read();if(done)break
      size+=value.byteLength
      if(size>limit){await reader.cancel();throw Error('模板清单超过 4 MB。')}
      buffers.push(value)
    }
  }finally{reader.releaseLock()}
  return parseCatalog(await new Blob(buffers).text(),address)
}
async function withFolderAssets(file,files,guard) {
  if(!file.webkitRelativePath || file.size>limit)return file
  const documentCopy=document.implementation.createHTMLDocument('')
  const template=documentCopy.createElement('template')
  template.innerHTML=await file.text()
  guard()
  const base=new URL(file.webkitRelativePath.split('/').map(encodeURIComponent).join('/'),location.origin+'/')
  const chosen=ref=>{
    if(!ref || /^(?:[a-z][\w+.-]*:|[\/\\#])/i.test(ref))return null
    try{
      const resolved=new URL(ref,base)
      return resolved.origin===base.origin?files.get(decodeURIComponent(resolved.pathname.slice(1))):null
    }catch{return null}
  }
  let budget=2*1024*1024
  for(const el of [...template.content.querySelectorAll('img[src],link[rel~="stylesheet"][href]')].slice(0,32)){
    const image=el.localName==='img', asset=chosen(el.getAttribute(image?'src':'href'))
    if(!asset || asset.size>budget)continue
    if(image && !['image/png','image/jpeg','image/webp','image/gif'].includes(asset.type))continue
    if(!image && !/\.css$/i.test(asset.name))continue
    budget-=asset.size
    if(image){
      const reader=new FileReader()
      const encoded=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(asset)})
      guard();el.setAttribute('src',encoded)
    }else{
      const style=documentCopy.createElement('style');style.textContent=await asset.text();guard();el.replaceWith(style)
    }
  }
  return new File([template.innerHTML],file.name,{type:'text/html'})
}
export function createLibrary({accountId,guard,openPage}) {
  const key='wangcai-super-editor-catalog-v1:'+accountId
  let configured=localStorage.getItem(key)||'', selected='', remote=[],local=[],request,folderFiles=new Map()
  const text=(s)=>{$('libraryStatus').textContent=s}
  function paint(){
    guard()
    const groups=[...remote,...local]
    if(!groups.some(g=>g.id===selected))selected=groups[0]?.id||''
    const total=groups.reduce((sum,g)=>sum+g.templates.length,0)
    $('catalogCount').textContent=groups.length+' 个分类 · '+total+' 个模板'
    $('groups').replaceChildren();$('templates').replaceChildren()
    for(const g of groups){
      const button=document.createElement('button');button.textContent=g.title+' ('+g.templates.length+')'
      button.setAttribute('aria-pressed',String(g.id===selected))
      button.onclick=()=>{guard();selected=g.id;paint()};$('groups').append(button)
    }
    const group=groups.find(g=>g.id===selected)
    for(const item of group?.templates||[]){
      const button=document.createElement('button');button.textContent=item.title
      button.onclick=async()=>{
        try{
          guard();button.disabled=true
          const file=item.file?await withFolderAssets(item.file,folderFiles,guard):null
          guard();if(!$('library').open)return
          $('library').close();await openPage({url:item.url||'',file,fromLibrary:true})
        }catch(error){text(error.message || '读取模板失败。')}
        finally{button.disabled=false}
      }
      $('templates').append(button)
    }
    if(!group?.templates.length)$('templates').textContent='该分类暂无定制模板。'
  }
  async function refresh(){
    guard();request?.abort()
    if(!configured){remote=[];paint();text('尚未连接云目录。');return}
    const op=new AbortController();request=op;text('正在读取云目录…')
    const timeout=setTimeout(()=>op.abort(new Error('读取目录超时，请重试。')),15000)
    try{
      const groups=await readManifest(pageAddress(configured),op.signal)
      guard();if(request!==op||op.signal.aborted)return
      remote=groups;paint();text('云目录已同步。')
    }catch(e){
      if(request!==op)return
      guard();remote=[];paint()
      text(e.name==='TypeError'?'无法读取云目录，请确认站点允许跨域读取清单。':e.message||'读取目录失败。')
    }finally{clearTimeout(timeout)}
  }
  $('catalogOpen').onclick=()=>{
    guard();$('catalogAddress').value=configured;paint()
    if(!$('library').open)$('library').show()
    $('online').setAttribute('aria-pressed','false');$('catalogOpen').setAttribute('aria-pressed','true')
    refresh()
  }
  $('library').addEventListener('close',()=>{request?.abort();request=null})
  $('catalogRefresh').onclick=()=>refresh()
  $('catalogConnect').onsubmit=event=>{
    event.preventDefault();guard()
    try{
      const raw=$('catalogAddress').value.trim()
      if(raw){
        const url=pageAddress(raw);if(url.hash)throw Error('目录地址不应包含片段。')
        configured=url.href
        if(!url.search)localStorage.setItem(key,configured);else localStorage.removeItem(key)
      }else{configured='';localStorage.removeItem(key)}
      remote=[];refresh()
    }catch(e){text(e.message)}
  }
  $('chooseFolder').onclick=()=>{guard();$('catalogFiles').click()}
  $('catalogFiles').onchange=()=>{
    guard();const files=[...$('catalogFiles').files];$('catalogFiles').value=''
    folderFiles=new Map(files.map(file=>[file.webkitRelativePath,file]))
    const groups=new Map()
    for(const file of files.filter(f=>/\.html?$/i.test(f.name))){
      const parts=(file.webkitRelativePath||file.name).split('/'),name=parts.length>2?parts.slice(1,-1).join('/'):'本机模板'
      if(!groups.has(name))groups.set(name,{id:'local:'+name,title:name,templates:[]})
      groups.get(name).templates.push({title:file.name.replace(/\.html?$/i,''),file})
    }
    local=[...groups.values()];selected=local[0]?.id||'';paint();text('已读取所选目录中的 HTML 文件。')
  }
  return {close(){request?.abort();request=null;remote=[];local=[];folderFiles.clear();configured='';$('templates').replaceChildren();$('groups').replaceChildren();$('catalogAddress').value=''}}
}
