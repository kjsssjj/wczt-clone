import {loadPage,pageAddress} from './source.mjs'
import {openHistory} from './history.mjs'
import {startEditorMember} from './member.mjs'
import {attachPage} from './page-edit.js'
import {createAppearance} from './appearance.js'
import {capturePage} from './capture.js'
import {createLibrary} from './library.js'

const $ = id => document.getElementById(id)
let member, history, appearance, library, page, request, busy=false, locked=false, interval
let inflightSave=Promise.resolve()
let exportRevision=0
const visits=[]
let position=-1
let choosingAddress=false
function syncSource(){
  const online=!$('library').open&&(choosingAddress||!(page?.visit.fromLibrary||page?.visit.file))
  $('online').setAttribute('aria-pressed',String(online))
  $('catalogOpen').setAttribute('aria-pressed',String(!online))
}
function status(message,error=false){
  $('status').textContent=message
  $('status').title=message
  $('status').classList.toggle('error',error)
}
function active(){
  if(locked||!member)return false
  try {member.assertActive();return true} catch{return false}
}
function guard(){
  if(!active())throw Error('请从作图首页重新打开超级编辑器。')
}
function discardDownload(){
  exportRevision++
  const link=$('downloadPNG')
  if(link.hasAttribute('href'))URL.revokeObjectURL(link.href)
  link.removeAttribute('href');link.hidden=true
}
$('downloadPNG').onclick=event=>{if(!active()){event.preventDefault();discardDownload()}}
function disposePage(){
  discardDownload()
  document.querySelectorAll('iframe.html2canvas-container').forEach(frame=>frame.remove())
  page?.engine?.dispose()
  page=null;$('paper').replaceChildren()
}
function lock(message) {
  locked=true;request?.abort();disposePage();appearance?.close();library?.close();history?.close();member?.close()
  visits.length=0;position=-1
  clearInterval(interval)
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close()
  $('rows').replaceChildren();$('address').value='';$('file').value=''
  $('empty').replaceChildren();$('device').remove();$('appearance').remove();$('overlays').remove()
  document.querySelectorAll('header input,header button').forEach(el=>el.disabled=true)
  status(message || '请从作图首页重新打开。',true)
}
function render(){
  if(locked)return
  const available=!!page?.engine
  document.body.classList.toggle('is-loaded',available)
  syncSource()
  appearance?.syncPreview()
  const state=page?.engine?.state()
  $('edit').disabled=!available;$('edit').setAttribute('aria-pressed',String(!!state?.editing))
  $('edit-label').textContent=state?.editing?'关闭编辑':'开启编辑'
  $('navBack').disabled=position<=0
  $('navForward').disabled=position+1>=visits.length
  $('navReload').disabled=!available
  $('draftActions').hidden=!page?.edits.size && !page?.row?.data?.edits?.length
  $('undo').disabled=!state?.canUndo;$('redo').disabled=!state?.canRedo
  for(const btn of document.querySelectorAll('[data-export]'))btn.disabled=!available||busy
}
function save(){
  if(!active()||!page)return
  discardDownload()
  const data={edits:[...page.edits.values()],appearance:appearance.snapshot()}
  if(!page.row){
    if(page.visit.file || page.visit.fromLibrary)page.visit.draft=data
    return
  }
  const {url,revision}=page.row, owner=page
  inflightSave=inflightSave.then(async()=>{
    if(!active())return
    const ok=await history.save(url,revision,data)
    if(!active())return
    if(ok && owner.row?.revision===revision)owner.row.data=data
    if(!ok&&page===owner&&page?.row?.revision===revision) {
      page.row=null;status('这条历史已在其他窗口更新。重新打开网址可继续保存。',true)
    }
  }).catch(()=>{if(active())status('本机存储空间不足或不可用，本次编辑仍可导出。',true)})
  return inflightSave
}
function validEdit(row){
  if(!row||!Array.isArray(row.path)||row.path.length>40||!row.path.every(i=>Number.isInteger(i)&&i>=0)
    ||typeof row.basis!=='string'||typeof row.value!=='string')return false
  if(row.kind==='text')return true
  if(row.kind==='fit')return ['contain','cover','none','fill'].includes(row.value)
  return row.kind==='image'&&/^data:image\/(?:png|jpeg|webp|gif|bmp|avif);base64,[\da-zA-Z+/=]+$/.test(row.value)
}
const editKey=row=>row.path.join('.')+'-'+row.kind
function report(owner,row){
  if(!active()||page!==owner)return
  const key=editKey(row)
  if(row.value===null)owner.edits.delete(key)
  else if(validEdit(row))owner.edits.set(key,{path:row.path,basis:row.basis,kind:row.kind,value:row.value})
  save();render()
}
function loadedFrame(frame,html,signal) {
  return new Promise((resolve,reject)=>{
    function stop(){frame.remove();reject(new DOMException('已取消','AbortError'))}
    if(signal.aborted){stop();return}
    signal.addEventListener('abort',stop,{once:true})
    frame.addEventListener('load',()=>{signal.removeEventListener('abort',stop);resolve()},{once:true})
    frame.srcdoc=html
    $('paper').append(frame)
  })
}
function newFrame(){
  const frame=document.createElement('iframe')
  frame.title='可编辑的静态网页'
  frame.setAttribute('sandbox','allow-same-origin')
  frame.referrerPolicy='no-referrer'
  return frame
}
function connectFrame(owner){
  const frame=owner.frame
  owner.engine=attachPage(frame,owner.url||'本地文件',change=>report(owner,change),()=>active()&&page===owner)
  frame.contentDocument.addEventListener('click',event=>{
    const link=event.target.closest?.('a[data-editor-url]')
    if(!link)return
    event.preventDefault()
    if(event.isTrusted&&active()&&page===owner&&!owner.engine.state().editing)
      openPage({url:link.dataset.editorUrl})
  })
  owner.engine.setMobileViewport(appearance.mobile)
}
async function resetDocument(owner,edits=[]){
  discardDownload()
  const signal=request.signal
  const frame=newFrame()
  frame.hidden=true
  await loadedFrame(frame,owner.html,signal)
  if(!active()||page!==owner||signal.aborted){frame.remove();return}
  discardDownload()
  owner.engine.dispose()
  owner.frame.remove();owner.frame=frame;frame.hidden=false
  owner.edits.clear()
  connectFrame(owner)
  if(owner.engine.restoreDraft(edits,true)===edits.length)
    for(const e of edits)owner.edits.set(editKey(e),e)
  render()
}
async function clearPageData(url){
  const owner=page
  if(owner?.row?.url===url)owner.engine.prepareCapture()
  await inflightSave;guard()
  const cleared=await history.clear(url);guard()
  if(owner?.row?.url===url && page===owner){
    owner.row=cleared
    const {platform}=appearance.snapshot()
    appearance.restore({platform})
    await resetDocument(owner)
  }
}
function recordVisit(visit,target){
  if(target!==undefined){position=target;return}
  if(visit.url && visits[position]?.url===visit.url && visits[position]?.fromLibrary===visit.fromLibrary){
    visits[position]=visit;return
  }
  visits.splice(position+1,Infinity,visit)
  if(visits.length>15)visits.shift()
  position=visits.length-1
}
async function openPage(visit,target,restoreAppearance=true) {
  const {url='',file=null,fromLibrary=false}=visit
  guard()
  if(!url.trim()&&!file){$('address').focus();return}
  discardDownload()
  request?.abort()
  const op=new AbortController();request=op
  const current=()=>active()&&!op.signal.aborted
  try {
    page?.engine.prepareCapture()
    await inflightSave
    if(!current())return
    status('正在读取网页…')
    if(!file&&!fromLibrary) {
      await history.remember(pageAddress(url).href,'')
      if(!current())return
    }
    const loaded=await loadPage({url,file,signal:op.signal})
    if(!current())return
    const original=page
    const frame=newFrame()
    frame.hidden=true
    await loadedFrame(frame,loaded.html,op.signal)
    if(!current()){frame.remove();return}
    original?.engine?.prepareCapture()
    await inflightSave
    if(!current()){frame.remove();return}
    const row=loaded.url&&!fromLibrary?await history.remember(loaded.url,loaded.title):null
    if(!current()){frame.remove();return}
    discardDownload()
    original?.engine?.dispose();original?.frame.remove()
    frame.hidden=false
    const owner={frame,html:loaded.html,url:loaded.url,title:loaded.title,row,visit,edits:new Map(),engine:null}
    page=owner
    choosingAddress=false
    recordVisit(visit,target)
    connectFrame(owner)
    const draft=row?.data || visit.draft
    const edits=draft?.edits||[]
    const canRestore=Array.isArray(edits)&&edits.every(validEdit)&&owner.engine.restoreDraft(edits,true)===edits.length
    if(canRestore && draft) {
      for(const e of edits)owner.edits.set(editKey(e),e)
      if(restoreAppearance && draft.appearance)appearance.restore(draft.appearance)
    }
    if(!canRestore){delete visit.draft;if(row)owner.row=await history.clear(row.url,row.revision)}
    if(!current())return
    owner.engine.setMobileViewport(appearance.mobile)
    appearance.paint()
    $('address').value=loaded.url
    status(canRestore?(edits.length?'已恢复上次编辑。':'已打开，点「开启编辑」可修改文字和图片。'):'网页结构已有变化，已显示原始网页。')
    render()
  } catch(error) {
    if(current()){status(error.message || '读取失败，请尝试导入 HTML。',true);render()}
  }
}
function perform(fn){return event=>{
  try{guard();Promise.resolve(fn(event)).catch(e=>{if(active())status(e.message,true)})}
  catch(e){if(active())status(e.message,true)}
}}
$('navigate').addEventListener('submit',event=>{event.preventDefault();if(active())openPage({url:$('address').value})})
for(const [id,step] of [['navBack',-1],['navForward',1],['navReload',0]]){
  $(id).onclick=perform(()=>{
    const target=position+step
    if(visits[target])return openPage(visits[target],target,false)
  })
}
$('online').onclick=perform(()=>{choosingAddress=true;if($('library').open)$('library').close();syncSource();$('address').focus();$('address').select()})
$('library').addEventListener('close',syncSource)
$('restoreDraft').onclick=perform(async()=>{
  const owner=page
  owner.engine.prepareCapture();await inflightSave;guard()
  if(page!==owner)return
  const edits=owner.row?.data?.edits || owner.visit.draft?.edits || []
  await resetDocument(owner,edits)
  if(active()&&page===owner)status('已恢复本页草稿。')
})
$('clearDraft').onclick=perform(async()=>{
  const owner=page
  if(!owner || !confirm('清除本页保存的草稿？当前画面可以继续编辑。'))return
  owner.engine.prepareCapture();await inflightSave;guard()
  if(page!==owner)return
  if(owner.row)owner.row=await history.clear(owner.row.url,owner.row.revision)
  guard();if(page!==owner)return
  owner.engine.clearDraftTracking()
  owner.edits.clear();delete owner.visit.draft
  render();status('已清除本页草稿。')
})
$('import').onclick=perform(()=>$('file').click())
$('file').onchange=perform(()=>{const file=$('file').files[0];$('file').value='';if(file)return openPage({file})})
$('edit').onclick=perform(()=>{page.engine.setEditing(!page.engine.state().editing);render()})
for(const action of ['undo','redo'])$(action).onclick=perform(()=>{page.engine[action]();render()})
for(const button of document.querySelectorAll('[data-export]')) button.onclick=perform(async()=>{
  if(busy||!page)return
  discardDownload()
  busy=true;render()
  const owner=page,action=button.dataset.export
  try{
    page.engine.prepareCapture()
    const revision=exportRevision
    const guardExport=()=>{guard();if(owner!==page||revision!==exportRevision)throw Error('页面已更改，请重新导出。')}
    const cfg={frame:owner.frame,appearance,long:action.endsWith('long'),guard:guardExport}
    if(action.startsWith('copy')){
      if(!navigator.clipboard?.write || typeof ClipboardItem==='undefined')throw Error('此浏览器不支持复制图片，请使用「保存图片」。')
      await navigator.clipboard.write([new ClipboardItem({'image/png':capturePage(cfg)})]);guardExport()
      status('图片已复制。')
    }else{
      const name=((owner.title||'网页').replace(/[^\p{L}\p{N}_-]+/gu,'-').slice(0,70)||'网页')+(cfg.long?'-长图':'')+'.png'
      if(typeof window.showSaveFilePicker==='function'){
        let handle
        try {
          handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:'PNG 图片',accept:{'image/png':['.png']}}]})
        }catch(error){
          if(error.name==='AbortError'){status('已取消保存。');return}
          // Some embedded browsers expose the picker but disable it by policy.
          if(!['SecurityError','NotAllowedError','NotSupportedError'].includes(error.name))throw error
        }
        if(handle){
          guardExport()
          const blob=await capturePage(cfg);guardExport()
          const writer=await handle.createWritable()
          try{guardExport();await writer.write(blob);guardExport();await writer.close()}
          catch(error){await writer.abort().catch(()=>{});throw error}
          guardExport();status('PNG 图片已保存。');return
        }
      }
      const blob=await capturePage(cfg);guardExport()
      const link=$('downloadPNG')
      link.href=URL.createObjectURL(blob);link.download=name;link.hidden=false
      status('PNG 已生成，点击「下载 PNG」保存。')
      link.focus()
    }
  }finally{busy=false;render()}
})
async function renderHistory(){
  guard();await inflightSave
  const rows=await history.list();guard()
  const list=$('rows');list.replaceChildren()
  if(!rows.length){const li=document.createElement('li');li.textContent='还没有打开过的网址。';list.append(li)}
  for(const entry of rows){
    const li=document.createElement('li'),meta=document.createElement('div'),title=document.createElement('strong'),url=document.createElement('small')
    meta.className='meta';title.textContent=entry.title;url.textContent=entry.url;meta.append(title,url);li.append(meta)
    for(const name of ['打开','清除数据','删除']){
      const button=document.createElement('button');button.textContent=name
      button.onclick=perform(async()=>{
        if(name==='打开'){ $('records').close();return openPage({url:entry.url}) }
        button.disabled=true
        try{
          if(name==='清除数据'){
            if(!confirm('清除这个网址保存的修改和手机外观？网址会留在历史中。'))return
            await clearPageData(entry.url)
            status('已清除编辑内容和外观，网址已保留。')
          }else{
            if(!confirm('从历史中删除这个网址和保存的修改？'))return
            if(page?.url===entry.url)page.row=null
            await inflightSave;guard();await history.remove(entry.url);guard();status('历史记录已删除。')
          }
          await renderHistory()
        }finally{button.disabled=false}
      });li.append(button)
    }
    list.append(li)
  }
}
function positionHistory(){
  const dialog=$('records')
  if(!dialog.open)return
  const anchor=$('history').getBoundingClientRect()
  const left=Math.max(8,Math.min(innerWidth-dialog.offsetWidth-8,anchor.left+anchor.width/2-dialog.offsetWidth/2))
  dialog.style.left=left+'px'
  dialog.style.top=Math.max(8,Math.min(anchor.bottom+6,innerHeight-dialog.offsetHeight-8))+'px'
}
$('history').onclick=perform(async()=>{
  const dialog=$('records')
  if(dialog.open){dialog.close();return}
  await renderHistory();guard()
  if(!dialog.open){dialog.showModal();positionHistory()}
})
$('records').addEventListener('click',event=>{
  if(event.target!==$('records'))return
  const rect=$('records').getBoundingClientRect()
  if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)$('records').close()
})
window.addEventListener('resize',positionHistory)
document.addEventListener('keydown',event=>{
  if(!active() || event.isComposing)return
  if(event.key==='Escape' && $('library').open){
    $('library').close();$('catalogOpen').focus();return
  }
  if(!(event.metaKey||event.ctrlKey) || event.altKey || document.querySelector('dialog[open]'))return
  const key=event.key.toLowerCase()
  if(key==='l'){event.preventDefault();$('address').focus();$('address').select();return}
  if(event.target.closest('input,textarea,select,[contenteditable]'))return
  if((key==='z'||key==='y') && page?.engine){
    const action=key==='y'||event.shiftKey?'redo':'undo'
    if(!$(action).disabled){event.preventDefault();page.engine[action]();render()}
  }
})
const lessons=[
  ['先打开要编辑的网页','在顶部输入网址，点「打开页面」。如果网站不允许读取，请先在浏览器保存为 HTML，再点「导入 HTML」。'],
  ['点哪里，就改哪里','点「开启编辑」，再点网页文字直接修改，按回车确认。点击图片可换成本机图片，也可调整显示方式。'],
  ['预览手机效果','点 iPhone 或 Android，选择机型，调整时间、电量、通知和底部栏。画布会同步更新。'],
  ['复制、保存或接着改','「图片」导出当前可视区域，「长图」导出整页。下次点「历史记录」即可继续编辑最近打开的网址。']
]
let lesson=0
document.querySelector('a.home').addEventListener('click',async event=>{
  if(window.parent===window)return
  event.preventDefault()
  page?.engine?.prepareCapture()
  await inflightSave
  window.parent.postMessage({type:'wangcai:close-super-editor'},location.origin)
})
const guideKey=()=> 'wangcai-super-editor-guide-v1:'+member.accountId
function showLesson(n){
  lesson=n;$('tipTitle').textContent=lessons[n][0];$('tipText').textContent=lessons[n][1]
  $('tipCount').textContent=(n+1)+' / '+lessons.length;$('prev').hidden=n===0;$('next').textContent=n===lessons.length-1?'开始使用':'下一步'
  if(!$('tutorial').open)$('tutorial').showModal()
}
$('help').onclick=perform(()=>showLesson(0))
$('prev').onclick=perform(()=>showLesson(lesson-1))
$('next').onclick=perform(()=>{if(lesson+1===lessons.length)$('tutorial').close();else showLesson(lesson+1)})
for(const btn of document.querySelectorAll('[data-close]'))btn.onclick=()=>btn.closest('dialog').close()
try{
  member=await startEditorMember(lock);guard()
  history=await openHistory(member.accountId);guard()
  library=createLibrary({accountId:member.accountId,guard,openPage})
  appearance=createAppearance(active,()=>{page?.engine?.setMobileViewport(appearance.mobile);save()},()=>({loaded:!!page?.engine,url:page?.url,title:page?.title}),status)
  appearance.paint();render();status('等待输入网址或导入 HTML。')
  interval=setInterval(()=>{if(active()&&page)render()},350)
  if(!localStorage.getItem(guideKey())){showLesson(0);localStorage.setItem(guideKey(),'1')}
}catch(e){if(!locked)lock(e.message)}
