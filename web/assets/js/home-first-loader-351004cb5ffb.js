import {_ as preload} from "/assets/js/preload-helper-f834577f.js";
import {start} from "/assets/js/home-first-menu-32bb340e6413.js";
const load=(function scopePreload(preload,start){
  return (load,deps,source)=>{
    if(/^#\/home\/?(?:\?|$)/.test(location.hash) &&
       Array.isArray(deps) && /^\.\/IndexElectron(?:Type)?-[a-f0-9]{8}\.js$/.test(deps[0])){
      try { start() } catch {}
      deps=deps.filter(key=>key!=='./main-e5f981af.js')
    }
    return preload(load,deps,source)
  }
})(preload,start);export {load as _};