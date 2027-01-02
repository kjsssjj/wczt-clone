(() => {
  'use strict';
  const catalog = window.mobileCatalog;
  if (!catalog) return;
  const specs = new Map(catalog.models.map(model=>[model.id,model]));
  let rendered = '', current, iconsBuilt = false;

  window.setupMobileModelSelect = select => {
    if (select.dataset.ready) return;
    select.replaceChildren(...catalog.models.map(model=>new Option(model.title,model.id)));
    select.dataset.ready = 'true';
  };
  function selectOption(field,value) {
    const {model,phone,apply} = current;
    const controlValues = {...phone.controlValues};
    const overrides = {...controlValues[model], [field]:value};
    if (model.startsWith('iphone')) {
      if (field === 'moshi' && value) overrides.dinwei=0;
      if (field === 'dinwei' && value) overrides.moshi=0;
      if (field === 'xinghaogg' && value) overrides.wifi=0;
      if (field === 'wifi' && value) overrides.xinghaogg=0;
    }
    controlValues[model] = overrides;
    const changes={controlValues};
    if (field === 'shuzhidain') changes.batteryNumber = !!value;
    apply(changes);
  }
  function renderControls(spec) {
    const section=document.getElementById('model-controls');
    const controls=spec.controls.filter((control,index,all)=>all.findIndex(item=>item.field===control.field)===index);
    document.getElementById('model-item-count').textContent=controls.length+' ITEMS';
    section.replaceChildren(...controls.map(control=>{
      const field = document.createElement('div');
      field.className='model-field';
      const label=document.createElement('span'); label.textContent=control.title;
      const options=document.createElement('div');
      options.className='model-options'; options.setAttribute('role','group'); options.setAttribute('aria-label',control.title);
      for (const {title,value} of control.items) {
        const button=document.createElement('button');
        button.type='button';button.dataset.control=control.field;button.dataset.value=String(value);
        button.textContent=title;button.title=control.title+' · '+title;
        if (control.field==='shuzhidain') button.setAttribute('aria-label',value?'显示电量数字':'隐藏电量数字');
        button.addEventListener('click',()=>selectOption(control.field,value)); options.append(button);
      }
      field.append(label,options); return field;
    }));
  }
  function buildIcons() {
    document.getElementById('icon-total').textContent=catalog.icons.length+' ICONS';
    const group=document.getElementById('app-icons');
    group.replaceChildren(...catalog.icons.map(icon=>{
      const button=document.createElement('button');button.type='button';button.title=icon.title;
      button.setAttribute('aria-label',icon.title);button.dataset.app=icon.id;
      const img=document.createElement('img');img.src=icon.src;img.alt='';img.loading='lazy';
      button.append(img);button.addEventListener('click',()=>{
        const chosen=new Set(current.phone.appIconIDs);if(chosen.has(icon.id))chosen.delete(icon.id);else chosen.add(icon.id);
        current.apply({appIconIDs:[...chosen]});
      });return button;
    }));
    document.getElementById('clear-app-icons').addEventListener('click',()=>{
      current.apply({appIconIDs:[],appCustomIcon:''});
    });
    iconsBuilt=true;
  }
  window.renderMobileSettings = context => {
    current=context;
    if (current.view!=='phone') return;
    const {model,phone} = context, spec=specs.get(model);
    if (!spec) return;
    if (model!==rendered) { renderControls(spec);rendered=model; }
    const controls=Object.fromEntries(spec.controls.map(c=>[c.field,c.defaultValue]));
    Object.assign(controls,phone.controlValues?.[model] || {});
    controls.shuzhidain = phone.batteryNumber?1:0;
    for (const button of document.querySelectorAll('[data-control]')) {
      button.setAttribute('aria-pressed',String(button.dataset.value===String(controls[button.dataset.control])));
    }
    const hasIcons = !model.startsWith('iphone');
    document.getElementById('app-section').hidden=!hasIcons;
    if (!hasIcons) return;
    if (!iconsBuilt) buildIcons();
    const selected=new Set(phone.appIconIDs);
    for (const button of document.querySelectorAll('[data-app]')) {
      button.setAttribute('aria-pressed',String(selected.has(button.dataset.app)));
    }
    const picture=document.getElementById('appCustomIcon-preview');
    const src=typeof phone.appCustomIcon==='string' && /^data:image\/(?:jpeg|png);base64,/i.test(phone.appCustomIcon) ? phone.appCustomIcon : '';
    if (src && picture.getAttribute('src')!==src) picture.src=src;
    if (!src) picture.removeAttribute('src');
    picture.hidden=!src;document.getElementById('clear-app-icons').disabled=!selected.size && !src;
  };
})();
