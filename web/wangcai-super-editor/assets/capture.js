function toBlob(canvas) {
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('无法生成图片，请缩短页面后重试。')),'image/png'))
}
export async function capturePage({frame,appearance,long,guard}) {
  guard()
  const doc=frame.contentDocument, win=frame.contentWindow
  await doc.fonts.ready
  await Promise.all([...doc.images].map(img=>img.decode().catch(()=>{})))
  await appearance.ready()
  await Promise.all([...document.querySelectorAll('#device img[src]')].map(image=>image.decode().catch(()=>{})))
  guard()
  const paper=document.getElementById('paper'), bar=document.getElementById('bar')
  const notice=document.getElementById('notice'), bottom=document.getElementById('bottom')
  const {width,height:viewport}=appearance.deviceSize()
  const inset=paper.offsetTop
  const bodyHeight=long?Math.max(doc.documentElement.scrollHeight,doc.body.scrollHeight,frame.clientHeight):frame.clientHeight
  const height=long?bodyHeight+inset:viewport
  if (height>24000 || width*height>24000000)throw Error('页面太长，请分段复制可视区图片。')
  const scale=Math.min(2,Math.sqrt(24000000/(width*height)),24000/height)
  const options={scale,logging:false,useCORS:false,allowTaint:false,removeContainer:true,imageTimeout:5000}
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale)
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('浏览器无法创建画布。')
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
  const page=await window.html2canvas(doc.documentElement,{...options,backgroundColor:'#fff',width,height:bodyHeight,
    x:long?0:win.scrollX,y:long?0:win.scrollY,windowWidth:frame.clientWidth,windowHeight:frame.clientHeight,
    scrollX:long?0:win.scrollX,scrollY:long?0:win.scrollY})
  guard()
  ctx.drawImage(page,0,inset*scale)
  if(!bar.hidden){
    const barImage=await window.html2canvas(bar.contentDocument.documentElement,{...options,backgroundColor:null,width:bar.clientWidth,height:bar.clientHeight,
      windowWidth:bar.clientWidth,windowHeight:bar.clientHeight,x:0,y:0,scrollX:0,scrollY:0})
    guard();ctx.drawImage(barImage,0,0)
  }
  for(const element of [document.getElementById('browserTop'),document.getElementById('islandPreview'),notice,bottom].filter(el=>!el.hidden)){
    const image=await window.html2canvas(element,{...options,ignoreElements:el=>el.tagName==='IFRAME',backgroundColor:null,width:element.offsetWidth,height:element.offsetHeight,
      onclone:copy=>{
        const device=copy.getElementById('device');device.style.transform='none'
        copy.querySelectorAll('#device iframe').forEach(frame=>frame.remove())
      }})
    guard()
    const y=element===bottom?height-element.offsetHeight:element.offsetTop
    const x=element.id==='islandPreview'?(width-element.offsetWidth)/2:element.offsetLeft
    ctx.drawImage(image,Math.round(x*scale),Math.round(y*scale))
  }
  const blob=await toBlob(canvas)
  guard();return blob
}
