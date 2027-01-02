// The keys, relative measurements and filenames match DeviceOverlays.swift.
const bottomFiles={black:'iphone.png',white:'iphone2.png','android-black':'anzhuhei.jpg','android-white':'anzhubei.jpg',
  'vivo-black':'vivohei.jpg','vivo-white':'vivobei.jpg','samsung-black':'shangxinhei.jpg','samsung-white':'shangxinbei.jpg'}
const frames={
  '1':['1.jpg','2.jpg',.154,.52,.5,.045,false],'2':['3.jpg','4.jpg',.131,.6,.5,.045,false],
  '3':[null,'5.png',.177,.646,.212,.045,true],'4':['7.jpg','8.jpg',.123,.754,.5,.038,true],
  '5':[null,'9.png',.238,.523,.3,.045,true],
  'safari-light':[null,'safari-light.svg',.3335,.333,.4085,.0434,true],
  'safari-dark':[null,'safari-dark.svg',.3335,.333,.4085,.0434,true],
  'chrome-light':['chrome-light.svg','chrome-bottom.svg',.33,.34,.423,.0405,true],
  'chrome-dark':['chrome-dark.svg','chrome-bottom.svg',.33,.34,.423,.0405,true]
}
const islands={idle:[111,33,'',''],call:[172,34,'00:13','通话中'],muted:[172,34,'00:13','已静音'],activity:[316,64,'实时活动','进行中'],
  music:[280,62,'音乐播放','正在播放'],route:[228,55,'200 米','向右转'],record:[181,37,'00:08','录音中'],memo:[267,60,'新录音','00:08'],'call-record':[269,59,'00:13','正在录音']}
const types={wechat:['●●','#34c759'],bank:['▥','#ff3b30'],messages:['●','#34c759'],alipay:['支','#007aff'],mail:['✉','#007aff'],custom:['▦','#007aff']}
const islandMarks={call:['☎','#34c759'],muted:['♪','#ff9500'],activity:['◴','#ff9500'],music:['♫','#ff2d55'],
  route:['➚','#00c7a8'],record:['⦿','#ff3b30'],memo:['∿','#ff3b30'],'call-record':['☎','#34c759']}
const $=id=>document.getElementById(id)
function setImage(img,src){
  if(src && img.getAttribute('src')!==src)img.src=src
  if(!src)img.removeAttribute('src')
  img.hidden=!src
}
export function raster(str){return typeof str==='string'&&str.length<650000&&/^data:image\/(png|jpeg);base64,[a-z0-9+/=]+$/i.test(str)?str:''}
export function drawOverlays(platform,p,width,barHeight,page){
  const mobile=platform!=='pc', hasIsland=platform==='iphone'&&['iphone14','iphone16','iphone17'].includes(p.model)
  const bottom=$('bottom'),top=$('browserTop'),notice=$('notice'),island=$('islandPreview')
  const spec=mobile && p.browser ? frames[p.browserStyle]:null
  setImage(bottom.querySelector('.system'),mobile&&bottomFiles[p.bottomBar]?'device-frames/bottom/'+bottomFiles[p.bottomBar]:'')
  setImage(bottom.querySelector('.browser'),spec?'device-frames/browser/'+spec[1]:'')
  setImage(top.querySelector('img'),spec?.[0]?'device-frames/browser/'+spec[0]:'')
  bottom.hidden=bottom.querySelector('.system').hidden && !spec
  top.hidden=!spec?.[0];top.style.top=barHeight+'px'
  for(const cap of document.querySelectorAll('.browser-caption'))cap.hidden=true
  if(spec){
    const element=spec[0]?top:bottom.querySelector('.browser-foot'),cap=element.querySelector('span')
    const titleMode=p.browserMode==='title'
    let str=titleMode?(p.browserTitle.trim()||page.title||''):(p.browserURL.trim()||page.url||'')
    if(!titleMode && /^(safari|chrome)-/.test(p.browserStyle)){try{str=new URL(str).host}catch{}}
    cap.hidden=false;cap.textContent=str
    Object.assign(cap.style,{left:spec[2]*100+'%',width:spec[3]*100+'%',top:spec[4]*100+'%',fontSize:width*spec[5]+'px',
      textAlign:spec[6]?'center':'left',color:p.browserStyle.endsWith('-dark')?'white':'black'})
  }
  const appearance=hasIsland && p.island ? islands[p.islandStyle] : null
  island.hidden=!appearance
  if(appearance){
    island.style.width=appearance[0]+'px';island.style.height=appearance[1]+'px'
    const title=p.islandTitle||appearance[2],subtitle=p.islandSubtitle||appearance[3],cover=raster(p.islandCover)
    island.querySelector('strong').textContent=title;island.querySelector('small').textContent=subtitle
    setImage(island.querySelector('img'),cover)
    const [mark,accent]=islandMarks[p.islandStyle]||['','#8e8e93']
    island.dataset.mode=p.islandStyle;island.dataset.compact=String(appearance[1]<40)
    island.dataset.empty=String(!title&&!subtitle&&!cover)
    island.dataset.mark=cover?'':mark
    island.style.setProperty('--island-accent',accent)
  }
  notice.hidden=!mobile||!p.notice
  notice.style.top=(Math.max(barHeight,appearance?6+appearance[1]:0)+6)+'px'
  const [glyph,color]=types[p.noticeType] || types.custom
  const badge=notice.querySelector('b')
  const bubbles=p.noticeType==='wechat'||p.noticeType==='messages'
  badge.textContent=bubbles?'':glyph;badge.style.background=color
  badge.classList.toggle('bubble-icon',bubbles);badge.dataset.kind=p.noticeType
  const icon=raster(p.noticeIcon);setImage(notice.querySelector('img'),icon);badge.hidden=!!icon
  notice.querySelector('strong').textContent=p.noticeTitle;notice.querySelector('span').textContent=p.noticeBody
}
export async function readIcon(file) {
  if(file.size>8*1024*1024||!/^image\/(png|jpeg)$/.test(file.type))throw Error('请选择 8 MB 以内的 PNG 或 JPG。')
  const img=new Image()
  img.src=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=()=>reject(Error('无法读取这张图片，请重新选择。'))
    reader.readAsDataURL(file)
  })
  try{await img.decode()}catch{throw Error('无法打开这张图片，请选择有效的 PNG 或 JPG。')}
  const ratio=Math.min(1,256/Math.max(img.naturalWidth,img.naturalHeight))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio))
  canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio))
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
  return canvas.toDataURL('image/png')
}
