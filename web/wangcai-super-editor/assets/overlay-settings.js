(() => {
  'use strict';
  const byID = id => document.getElementById(id);
  const island = byID('island-row');
  const bottom = byID('browser-row');
  if (!island || !bottom) return;

  const islandStyles = [
    ['call','正在通话','00:13','通话中'], ['muted','通话静音','00:13','已静音'], ['idle','默认状态 1','正在使用','实时状态'],
    ['activity','实时活动','实时活动','进行中'], ['music','音乐播放','音乐播放','正在播放'],
    ['route','导航','200 米','向右转'], ['record','录音中','00:08','录音中'],
    ['memo','语音备忘录','新录音','00:08'], ['call-record','通话录音','00:13','正在录音']
  ];
  const presets = [
    ...Array.from({length:5}, (_,i)=>[String(i+1),'样式 '+(i+1)]),
    ['safari-light','苹果 Safari 白'],['safari-dark','苹果 Safari 黑'],['chrome-light','谷歌白'],['chrome-dark','谷歌黑']
  ];
  const appleBottom = [['black','苹果黑'],['white','苹果白']];
  const androidBottom = [['android-black','安卓黑'],['android-white','安卓白'],['vivo-black','vivo黑'],
    ['vivo-white','vivo白'],['samsung-black','三星黑'],['samsung-white','三星白']];
  const bottomOptions = byID('system-choices');
  const stackedBottom = byID('browser-bottom');
  const savedOverlay = new Map();
  let currentPhone, platform, onChange;

  function buttons(host,values,choose) {
    host.replaceChildren(...values.map(([key,label])=>{
      const button=document.createElement('button');
      button.type='button';button.dataset.value=key;button.textContent=label;
      button.onclick=()=>choose(key);
      return button;
    }));
  }
  function selected(host,value) {
    for (const button of host.children) button.setAttribute('aria-pressed',String(button.dataset.value===value));
  }
  island.querySelector('select[data-phone="islandStyle"]').replaceChildren(...islandStyles.map(([id,title])=>new Option(title,id)));
  buttons(byID('browser-presets'),presets,id=>onChange({browserStyle:id}));
  buttons(byID('browser-modes'),[['url','网址'],['title','标题']],id=>onChange({browserMode:id}));
  stackedBottom.onchange=()=>{
    savedOverlay.set(platform,stackedBottom.value);
    onChange({bottomBar:stackedBottom.value});
  };

  function configureBottom(device) {
    const candidates=device==='android'?androidBottom:appleBottom;
    const values=[['none','不显示'],...candidates,['browser','浏览器模式']];
    buttons(bottomOptions,values,key=>{
      if (key==='browser') {
        if (!currentPhone.browser) onChange({browser:true,browserStyle:currentPhone.browserStyle, bottomBar:savedOverlay.get(platform)||'none'});
      } else {
        if (currentPhone.browser) savedOverlay.set(platform,currentPhone.bottomBar);
        onChange({browser:false,bottomBar:key});
      }
    });
    stackedBottom.replaceChildren(new Option('不叠加手机底部栏','none'),...candidates.map(([k,title])=>new Option(title,k)));
  }
  window.syncDeviceOverlaySettings=(state,phone,apply)=>{
    onChange=apply; currentPhone=phone;
    const device=state.platform;
    if (platform!==device) {platform=device;configureBottom(device);}
    island.hidden = device!=='iphone' || !['iphone14','iphone16','iphone17'].includes(phone.model);
    bottom.hidden = !['iphone','android'].includes(device);
    byID('browser-options').hidden=!phone.browser;
    selected(bottomOptions,phone.browser?'browser':phone.bottomBar);
    selected(byID('browser-presets'),phone.browserStyle);
    selected(byID('browser-modes'),phone.browserMode);
    stackedBottom.value=phone.browser?(phone.bottomBar||'none'):(savedOverlay.get(platform)||'none');
    const asTitle=phone.browserMode==='title';
    byID('browser-title-field').hidden=!asTitle;
    byID('browser-url-field').hidden=asTitle;
    byID('browser-url-field').placeholder=state.url || '输入显示网址';
    byID('browser-title-field').placeholder=state.title || '输入显示标题';
    byID('browser-scope').textContent=['1','2','4','chrome-light','chrome-dark'].includes(phone.browserStyle)?'顶部栏和底部栏':'仅含底部栏';
    const style=islandStyles.find(item=>item[0]===phone.islandStyle)||islandStyles[0];
    island.querySelector('[data-phone="islandTitle"]').placeholder=style[2];
    island.querySelector('[data-phone="islandSubtitle"]').placeholder=style[3];
  };
})();
