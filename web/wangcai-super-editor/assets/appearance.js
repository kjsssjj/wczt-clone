import {drawOverlays,readIcon,raster} from './overlays.js'

const $ = id => document.getElementById(id)
const resetColors = {placement:'stack',color:'auto',background:'auto',solidColor:'#ffffff',solidOpacity:100}
const choices = {
  placement:[['stack','拼接'],['overlay','叠加']],
  color:[['auto','自动'],['black','● 黑色'],['white','○ 白色']],
  background:[['auto','自动'],['transparent','透明'],['solid','纯色']],
  solidColor:[['#ffffff','白色'],['#000000','黑色']]
}
const notificationTitles = {wechat:'微信',messages:'信息',alipay:'支付宝',bank:'银行通知',mail:'邮箱'}
const fresh = platform => ({...resetColors,placement:'overlay',background:'transparent',
  model:platform==='iphone'?'iphone14':'huawei',visible:true,battery:80,time:'',charging:false,batteryNumber:true,
  controlValues:{},appIconIDs:[],notice:false,noticeTitle:'微信',noticeBody:'你收到了一条新消息',
  noticeType:'wechat',noticeIcon:'',leadingZero:false,appCustomIcon:'',island:false,islandStyle:'idle',
  islandTitle:'',islandSubtitle:'',islandCover:'',browser:false,browserStyle:'safari-light',browserMode:'url',
  browserURL:'',browserTitle:'',bottomBar:platform==='android'?'android-black':'black'})

function pageIsDark(paper) {
  const doc=paper.querySelector('iframe')?.contentDocument
  if(!doc?.body)return false
  const win=doc.defaultView
  let el=doc.elementFromPoint(win.innerWidth/2,1) || doc.body
  while(el){
    const rgba=win.getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number)
    if(rgba?.length>=3 && (rgba[3]??1)>.5)return .2126*rgba[0]+.7152*rgba[1]+.0722*rgba[2]<128
    el=el.parentElement
  }
  return false
}

export function createAppearance(canUse,updated,pageDetails,feedback) {
  let platform='pc',phones={},barTask=Promise.resolve(),generation=0
  const host=$('device'),bar=$('bar'),stage=$('stage'),paper=$('paper')
  const left=$('appearance'),right=$('overlays')
  const inputs=[...document.querySelectorAll('[data-phone]')]
  const groups=[...left.querySelectorAll('[data-choices]')]
  const clock=$('clock'),timeModes=left.querySelectorAll('[name="time-mode"]')
  const modelSelect=left.querySelector('select[data-phone="model"]')
  const devices=document.querySelectorAll('[data-device]')
  const picker=document.createElement('input')
  picker.type='file';picker.accept='image/png,image/jpeg';picker.hidden=true
  left.append(picker)

  function syncPreview() {
    const visible=platform!=='pc'||pageDetails().loaded
    host.hidden=!visible
    $('empty').hidden=visible
  }
  function deviceSize() {
    if(platform==='pc')return {width:Math.max(1,stage.clientWidth),height:Math.max(1,stage.clientHeight),scale:1}
    const width=platform==='iphone'?440:412,height=platform==='iphone'?956:915
    return {width,height,scale:Math.max(.1,Math.min(1,(stage.clientWidth-24)/width,(stage.clientHeight-24)/height))}
  }
  function patch(change) {
    if(!canUse()||platform==='pc')return
    phones[platform]={...fresh(platform),...phones[platform],...change}
    paint();updated()
  }
  function syncControls(p,details) {
    if(modelSelect.dataset.platform!==platform){
      const models=window.mobileCatalog.models.filter(m=>m.id.startsWith('iphone')===(platform==='iphone'))
      modelSelect.replaceChildren(...models.map(m=>new Option(m.title,m.id)))
      modelSelect.dataset.platform=platform
    }
    for(const el of inputs){
      const key=el.dataset.phone
      if(el.type==='checkbox')el.checked=key==='leadingZero'?!p[key]:!!p[key]
      else if(el.value!==String(p[key]??''))el.value=p[key]??''
    }
    for(const group of groups)for(const button of group.children){
      button.setAttribute('aria-pressed',String(p[group.dataset.choices]===button.dataset.value))
    }
    $('solid-row').hidden=p.background!=='solid'
    if(document.activeElement!==$('solid-hex'))$('solid-hex').value=p.solidColor.toUpperCase()
    $('solid-opacity-value').value=p.solidOpacity+'%'
    $('battery-output').value=p.battery+'%'
    $('reset-appearance').hidden=Object.entries(resetColors).every(([k,value])=>p[k]===value)
    for(const radio of timeModes)radio.checked=(radio.value==='custom')===!!p.time
    clock.disabled=!p.time
    if(p.time&&clock.value!==p.time)clock.value=p.time
    for(const key of ['noticeIcon','islandCover']){
      const img=$(key+'-preview'),src=raster(p[key])
      if(src && img.getAttribute('src')!==src)img.src=src
      if(!src)img.removeAttribute('src')
      img.hidden=!src
      right.querySelector('[data-clear="'+key+'"]').disabled=!src
    }
    window.renderMobileSettings({model:p.model,phone:p,view:'phone',apply:patch})
    window.syncDeviceOverlaySettings({...details,platform},p,patch)
  }
  function paint() {
    if(!canUse())return
    const mobile=platform!=='pc',p=phones[platform]||fresh(platform),details=pageDetails()
    left.hidden=right.hidden=!mobile
    syncPreview()
    const {width,height,scale}=deviceSize()
    host.style.width=width+'px';host.style.height=height+'px';host.style.transform='scale('+scale+')'
    host.style.marginBottom=(height*scale-height)+'px'
    for(const b of devices)b.setAttribute('aria-pressed',String(platform===b.dataset.device))
    $('dimensions').textContent=mobile?width+' × '+height+' · '+Math.round(scale*100)+'%':'自适应'
    const model=mobile&&window.mobileCatalog.models.find(m=>m.id===p.model)
    const barHeight=model&&p.visible?Math.ceil(model.heightAt1300*width/1300):0
    bar.hidden=!barHeight;bar.style.height=barHeight+'px'
    if(barHeight&&bar.contentWindow?.renderBar)barTask=bar.contentWindow.renderBar({platform,phone:p,dark:pageIsDark(paper)})
    paper.style.top=p.placement==='stack'?barHeight+'px':'0'
    drawOverlays(platform,p,width,barHeight,details)
    if(mobile)syncControls(p,details)
  }
  for(const group of groups){
    const key=group.dataset.choices
    group.setAttribute('role','group')
    if(!group.hasAttribute('aria-label'))group.setAttribute('aria-label',group.previousElementSibling.textContent)
    group.replaceChildren(...choices[key].map(([value,label])=>{
      const button=document.createElement('button')
      button.type='button';button.dataset.value=value;button.textContent=label
      button.onclick=()=>patch({[key]:value})
      return button
    }))
  }
  for(const el of inputs){
    const event=el.tagName==='SELECT'||el.type==='checkbox'?'change':'input'
    el.addEventListener(event,()=>{
      const key=el.dataset.phone
      let value=el.value
      if(el.type==='range')value=Number(value)
      if(el.type==='checkbox')value=key==='leadingZero'?!el.checked:el.checked
      patch(key==='noticeType'&&notificationTitles[value]?{noticeType:value,noticeTitle:notificationTitles[value]}:{[key]:value})
    })
  }
  $('reset-appearance').onclick=()=>patch(resetColors)
  $('solid-hex').onchange=event=>{
    const hex=event.target.value.trim().replace(/^#?([\da-f]{6})$/i,'#$1').toLowerCase()
    if(/^#[\da-f]{6}$/i.test(hex))patch({solidColor:hex})
    event.target.value=(phones[platform]?.solidColor||resetColors.solidColor).toUpperCase()
  }
  for(const radio of timeModes)radio.onchange=()=>{
    if(radio.checked)patch({time:radio.value==='custom'?(clock.value||'09:41'):''})
  }
  clock.oninput=()=>{if(clock.value)patch({time:clock.value})}
  for(const button of document.querySelectorAll('[data-clear]'))button.onclick=()=>patch({[button.dataset.clear]:''})
  for(const button of document.querySelectorAll('[data-asset]'))button.onclick=()=>{
    if(!canUse()||platform==='pc')return
    const key=button.dataset.asset,owner=generation
    picker.value=''
    picker.onchange=async()=>{
      const file=picker.files[0];picker.value=''
      if(!file)return
      try{
        const src=await readIcon(file)
        if(owner===generation&&canUse())patch({[key]:src})
      }catch(error){if(owner===generation&&canUse())feedback(error.message,true)}
    }
    picker.click()
  }
  for(const b of devices)b.onclick=()=>{
    if(!canUse()||platform===b.dataset.device)return
    generation++;platform=b.dataset.device;paint();updated()
  }
  const observer=new ResizeObserver(paint);observer.observe(stage)
  let timer
  function nextMinute(){
    timer=setTimeout(()=>{if(platform!=='pc'&&!phones[platform]?.time)paint();nextMinute()},60000-Date.now()%60000)
  }
  nextMinute();bar.addEventListener('load',paint)
  return {
    paint,deviceSize,syncPreview,get mobile(){return platform!=='pc'},
    snapshot:()=>({platform,phones:structuredClone(phones)}),
    restore(value) {
      generation++
      platform=['pc','iphone','android'].includes(value?.platform)?value.platform:'pc'
      phones={}
      for(const pf of ['iphone','android']){
        const src=value?.phones?.[pf]
        if(src && typeof src==='object')phones[pf]={...fresh(pf),...src}
      }
      paint()
    },
    ready:()=>barTask,
    close(){
      generation++;observer.disconnect();clearTimeout(timer);phones={};picker.remove()
      bar.removeEventListener('load',paint);left.hidden=right.hidden=true
    }
  }
}
