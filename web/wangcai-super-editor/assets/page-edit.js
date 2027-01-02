// WebKit can suppress DOM listeners in a script-disabled srcdoc, including
// callbacks installed by its parent. Keep the original sandbox in place.
function previewInteraction(frame, active) {
  const doc = frame.contentDocument
  const probe = doc.createElement('span')
  let delivered = false
  probe.addEventListener('tuce-preview-probe', () => { delivered = true }, {once:true})
  probe.dispatchEvent(new Event('tuce-preview-probe'))
  if (delivered) return null

  const outer = frame.ownerDocument
  const layer = outer.createElement('div')
  Object.assign(layer.style, {position:'absolute', inset:'0', overflow:'hidden', cursor:'text'})
  layer.hidden = true
  frame.after(layer)

  function hit(event) {
    const rect = frame.getBoundingClientRect()
    const clientX = (event.clientX - rect.left) * frame.clientWidth / rect.width
    const clientY = (event.clientY - rect.top) * frame.clientHeight / rect.height
    return {clientX, clientY, target:doc.elementFromPoint(clientX, clientY)}
  }

  // Forward trackpad movement to the same scrolling container underneath.
  layer.addEventListener('wheel', event => {
    if (!active() || event.target !== layer || event.ctrlKey) return
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.clientHeight : 1
    const dx = event.deltaX * unit, dy = event.deltaY * unit
    for (let el = hit(event).target; el; el = el.parentElement) {
      const root = el === doc.scrollingElement
      const style = frame.contentWindow.getComputedStyle(el)
      const x = root || /auto|scroll/.test(style.overflowX) ? dx : 0
      const y = root || /auto|scroll/.test(style.overflowY) ? dy : 0
      const left = el.scrollLeft, top = el.scrollTop
      el.scrollBy(x, y)
      if (el.scrollLeft !== left || el.scrollTop !== top) { event.preventDefault(); break }
    }
  }, {passive:false})

  function placeText(field, node) {
    const range = doc.createRange()
    range.selectNodeContents(node)
    const rect = range.getBoundingClientRect()
    const style = frame.contentWindow.getComputedStyle(node.parentElement)
    Object.assign(field.style, {
      position:'absolute', left:rect.x+'px', top:rect.y+'px', minWidth:Math.max(24,rect.width)+'px',
      minHeight:rect.height+'px', maxWidth:'100%', boxSizing:'border-box', color:style.color,
      font:style.font, lineHeight:style.lineHeight, direction:style.direction, zIndex:'1',
      backgroundColor:style.colorScheme === 'dark' ? '#1e1e1e' : 'white'
    })
    layer.append(field)
  }

  return {document:outer, layer, hit, placeText}
}

  export function attachPage(frame,pageURL,onChange,active) {
    const window = frame.contentWindow, document = frame.contentDocument
    const {Node, HTMLElement, HTMLImageElement} = window
    const getComputedStyle = window.getComputedStyle.bind(window)
    const interaction = previewInteraction(frame, active)
    const events = interaction?.layer || window
    const scheduler = frame.ownerDocument.defaultView
    const abort = new AbortController()
    function listen(type,fn,capture=false) {
      events.addEventListener(type,event => { if (active()) fn(event) },{capture,signal:abort.signal})
    }
    const report = row => {if (active()) onChange(row)}
    function requestAnimationFrame(fn) {return scheduler.requestAnimationFrame(fn)}
    function cancelAnimationFrame(id) {scheduler.cancelAnimationFrame(id)}
      const ignored = 'script,style,noscript,template,textarea,input,select,option,iframe,video,audio,canvas,svg,[contenteditable]:not([contenteditable="false"])';
  const history = [];
  let cursor = 0;
  let editing = false;
  let inline = null;
  let panel = null;
  let highlight = null;
  let mobileScrollStyle = null;
  let captureUI = null;

  function setMobileViewport(mobile) {
    if (!mobile) {
      mobileScrollStyle?.remove();
      mobileScrollStyle = null;
    } else if (!mobileScrollStyle?.isConnected && document.documentElement) {
      mobileScrollStyle = document.createElement('style');
      mobileScrollStyle.textContent = ':root {scrollbar-width:none !important} :root::-webkit-scrollbar {display:none !important}';
      (document.head || document.documentElement).append(mobileScrollStyle);
    }
  }


  // Paths are child-node indexes relative to body. A changed path or original payload
  // invalidates the operation. Only the selected replacement is written to disk.
  const bases = new WeakMap();
  let draftEpoch = 0;
  const outsideDrafts = 'form,input,textarea,select,option,button,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[autocomplete]';

  function draftLocation(node) {
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    if (!element || element.closest(outsideDrafts) || document.querySelector('input[type="password"],input[autocomplete="one-time-code"]')) return null;
    if (/(?:password|passwd|secret|token|otp|recovery.code|credential)/i.test([element.id,element.className].join(' '))) return null;
    const path = [], tags = [];
    for (let current = node; current !== document.body; current = current.parentNode) {
      if (!current?.parentNode || path.length >= 40) return null;
      path.unshift(Array.prototype.indexOf.call(current.parentNode.childNodes, current));
      tags.unshift(current.nodeName);
    }
    return path.length ? {path, tags} : null;
  }

  function readBase(node) {
    const loc = draftLocation(node);
    if (!loc) return null;
    const text = node.nodeType === Node.TEXT_NODE ? node.data : null;
    const fit = text === null ? getComputedStyle(node).objectFit : null;
    const original = text ?? [node.getAttribute('alt'), fit, ...rememberSources(node).map(a => [a[1],a[2]])];
    return {...loc, page:pageURL, text, fit, basis:JSON.stringify([loc.tags,original]), edits:new Map()};
  }

  function startDraft(node) {
    const loc = draftLocation(node);
    if (!onChange || !loc) return null;
    const prior = bases.get(node);
    if (!prior || prior.page !== pageURL || prior.path.join('.') !== loc.path.join('.')) bases.set(node,readBase(node));
    return bases.get(node);
  }

  function recordDraft(change, meta, kind, replacement) {
    if (meta) {
      const epoch = draftEpoch;
      const previous = meta.edits.get(kind) ?? null;
      const next = (kind === 'text' && replacement === meta.text) || (kind === 'fit' && replacement === meta.fit) ? null : replacement;
      const set = value => {
        meta.edits.set(kind,value);
        if (epoch === draftEpoch && meta.page === pageURL) {
          report({page:meta.page, kind, path:meta.path, basis:meta.basis, value});
        }
      };
      const {undo,redo} = change;
      change.undo = () => { undo(); set(previous); };
      change.redo = () => { redo(); set(next); };
      set(next);
    }
    record(change);
  }

  function locateDraft(row) {
    let node = document.body;
    for (const index of row.path) node = node?.childNodes[index];
    if (!node || (row.kind === 'text' ? node.nodeType !== Node.TEXT_NODE : !(node instanceof HTMLImageElement))) return null;
    return node;
  }

  function draftOrigins(rows) {
    return rows.map(row => {
      const node = locateDraft(row);
      return node ? readBase(node)?.basis ?? null : null;
    });
  }

  function restoreDraft(rows, fromHistory = false) {
    // A delayed restore must not replace a fresh edit in the new document.
    if (fromHistory && (inline || history.length)) return 0;
    prepareCapture();
    const accepted = rows.map(row => {
      const node = locateDraft(row);
      const base = node && readBase(node);
      return base && base.basis === row.basis ? {row,node,base} : null;
    }).filter(Boolean);
    if (fromHistory && accepted.length !== rows.length) return 0;
    const epoch = draftEpoch;
    const changes = [];
    for (const {row,node,base} of accepted) {
      if (!bases.get(node)) bases.set(node,base);
      const meta = bases.get(node);
      const before = meta.edits.get(row.kind) ?? null;
      let apply, restore;
      if (row.kind === 'text') {
        const old = node.data;
        apply = () => { node.data = row.value; }; restore = () => { node.data = old; };
      } else if (row.kind === 'fit') {
        const old = node.style.getPropertyValue('object-fit'), priority = node.style.getPropertyPriority('object-fit');
        apply = () => node.style.setProperty('object-fit',row.value,'important');
        restore = () => old ? node.style.setProperty('object-fit',old,priority) : node.style.removeProperty('object-fit');
      } else {
        const attributes = rememberSources(node);
        apply = () => { for (const [el,name] of attributes) if (name === 'srcset') el.removeAttribute(name); node.src = row.value; };
        restore = () => { for (const [el,name,val] of attributes) val == null ? el.removeAttribute(name) : el.setAttribute(name,val); };
      }
      const remember = value => {
        meta.edits.set(row.kind,value);
        if (fromHistory && epoch === draftEpoch && meta.page === pageURL) {
          report({page:meta.page,kind:row.kind,path:meta.path,basis:meta.basis,value});
        }
      };
      apply(); meta.edits.set(row.kind,row.value);
      changes.push({undo:()=>{restore();remember(before)},redo:()=>{apply();remember(row.value)}});
    }
    if (changes.length) record({
      undo: () => { for (const change of [...changes].reverse()) change.undo(); },
      redo: () => { for (const change of changes) change.redo(); },
      bytes: rows.reduce((sum,row) => sum + row.value.length * 2, 0)
    });
    return changes.length;
  }

  function record(change) {
    history.splice(cursor);
    history.push(change);
    cursor = history.length;
    let bytes = history.reduce((sum, entry) => sum + (entry.bytes || 0), 0);
    while (history.length > 1 && (history.length > 80 || bytes > 48 * 1024 * 1024)) {
      bytes -= history.shift().bytes || 0;
      cursor--;
    }
  }

  function finishText(save) {
    if (!inline) return;
    const { node, field, original, draft, typed } = inline;
    inline = null;
    if (!field.isConnected) return;
    const value = save ? field.textContent : original;
    node.data = value;
    if (interaction) field.remove();
    else field.replaceWith(node);
    if (value !== original) {
      recordDraft({
        undo: () => { node.data = original; },
        redo: () => { node.data = value; }
      }, typed ? draft : null, 'text', value);
    }
  }

  function closePanel() {
    if (panel) {
      cancelAnimationFrame(panel.frame);
      panel.host.remove();
    }
    panel = null;
  }

  function clearHighlight() {
    if (highlight) highlight.remove();
    highlight = null;
  }

  function prepareCapture() {
    finishText(true);
    closePanel();
    clearHighlight();
  }

  function beginCapture() {
    if (captureUI) return;
    captureUI = [];
    for (const [element, property, value] of [[highlight, 'opacity', '0'], [panel?.host, 'opacity', '0'],
      [inline?.field, 'outline', 'none'], [inline?.field, 'caret-color', 'transparent']]) {
      if (!element) continue;
      captureUI.push([element, property, element.style.getPropertyValue(property), element.style.getPropertyPriority(property)]);
      element.style.setProperty(property, value, 'important');
    }
  }

  function endCapture() {
    for (const [element, property, value, priority] of captureUI || []) {
      if (value) element.style.setProperty(property, value, priority);
      else element.style.removeProperty(property);
    }
    captureUI = null;
  }

  function undo() {
    finishText(true);
    clearHighlight();
    if (cursor > 0) history[--cursor].undo();
    panel?.sync();
  }

  function redo() {
    finishText(true);
    clearHighlight();
    if (cursor < history.length) history[cursor++].redo();
    panel?.sync();
  }

  function state() {
    const draftChanged = !!inline && inline.field.textContent !== inline.original;
    return { editing, canUndo: cursor > 0 || draftChanged, canRedo: !draftChanged && cursor < history.length };
  }

  function setEditing(value) {
    editing = value === true;
    if (!editing) prepareCapture();
    if (interaction) interaction.layer.hidden = !editing;
    return state();
  }

  function beginText(node, userAction) {
    finishText(true);
    clearHighlight();
    const field = (interaction?.document || document).createElement('span');
    field.contentEditable = 'plaintext-only';
    field.spellcheck = false;
    field.setAttribute('role', 'textbox');
    field.setAttribute('aria-label', '编辑页面文字');
    Object.assign(field.style, {
      outline: '2px solid #4187ff', outlineOffset: '2px', borderRadius: '2px',
      cursor: 'text', whiteSpace: 'pre-wrap', color: 'inherit', font: 'inherit'
    });
    field.textContent = node.data;
    const draft = userAction ? startDraft(node) : null;
    if (interaction) interaction.placeText(field, node);
    else node.replaceWith(field);
    inline = { node, field, original: node.data, draft, typed:false };
    field.addEventListener('blur', () => { if (!captureUI) finishText(true); });
    field.focus({ preventScroll: true });
    const selection = field.ownerDocument.defaultView.getSelection();
    const range = field.ownerDocument.createRange();
    range.selectNodeContents(field);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function editableAt(event) {
    if (interaction) event = interaction.hit(event);
    const element = event.target;
    if (!(element instanceof HTMLElement) || element.closest(ignored)) return null;
    if (element instanceof HTMLImageElement) return element;
    const isText = node => node && node.nodeType === Node.TEXT_NODE && /\S/.test(node.data);
    let node;
    if (document.caretRangeFromPoint) {
      node = document.caretRangeFromPoint(event.clientX, event.clientY)?.startContainer;
    } else if (document.caretPositionFromPoint) {
      node = document.caretPositionFromPoint(event.clientX, event.clientY)?.offsetNode;
    }
    if (isText(node) && element.contains(node) && !node.parentElement.closest(ignored)) return node;
    return Array.from(element.childNodes).find(isText) || null;
  }

  function previewOutline(target) {
    if (!target || inline || panel) return clearHighlight();
    let rect;
    if (target.nodeType === Node.TEXT_NODE) {
      const range = document.createRange();
      range.selectNodeContents(target);
      rect = range.getBoundingClientRect();
    } else {
      rect = target.getBoundingClientRect();
    }
    if (!highlight) {
      highlight = document.createElement('div');
      highlight.setAttribute('aria-hidden', 'true');
      Object.assign(highlight.style, {
        position: 'fixed', pointerEvents: 'none', zIndex: '2147483646',
        border: '1px dashed #4187ff', background: 'transparent', borderRadius: '2px',
        boxSizing: 'border-box', margin: '0', padding: '0'
      });
      document.documentElement.append(highlight);
    }
    Object.assign(highlight.style, {
      left: (rect.left - 2) + 'px', top: (rect.top - 2) + 'px',
      width: (rect.width + 4) + 'px', height: (rect.height + 4) + 'px'
    });
  }

  function rememberSources(image) {
    const attributes = [[image, 'src'], [image, 'srcset']];
    if (image.parentElement?.localName === 'picture') {
      for (const source of image.parentElement.querySelectorAll(':scope > source')) {
        attributes.push([source, 'srcset']);
      }
    }
    return attributes.map(([element, name]) => [element, name, element.getAttribute(name)]);
  }

  function replaceImage(image, url, userAction) {
    const draft = userAction ? startDraft(image) : null;
    const before = rememberSources(image);
    const restore = () => {
      for (const [element, name, value] of before) {
        if (value === null) element.removeAttribute(name);
        else element.setAttribute(name, value);
      }
    };
    const apply = () => {
      for (const [element, name] of before) {
        if (name === 'srcset') element.removeAttribute(name);
      }
      image.src = url;
    };
    apply();
    recordDraft({ undo: restore, redo: apply, bytes: 2 * (url.length + before.reduce((n, a) => n + (a[2]?.length || 0), 0)) }, draft, 'image', url);
  }

  async function readImage(file) {
    if (file.size > 50 * 1024 * 1024) throw new Error('请选择 50MB 以内的图片。');
    // Use the file signature and a successful decode before displaying any selected bytes.
    const header = new Uint8Array(await file.slice(0, 512).arrayBuffer());
    const ascii = (start, length) => String.fromCharCode(...header.subarray(start, start + length));
    const starts = bytes => bytes.every((b, i) => header[i] === b);
    let type;
    if (starts([137,80,78,71,13,10,26,10])) type = 'png';
    else if (starts([255,216,255])) type = 'jpeg';
    else if (['GIF87a','GIF89a'].includes(ascii(0, 6))) type = 'gif';
    else if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') type = 'webp';
    else if (ascii(0, 2) === 'BM') type = 'bmp';
    else if (header.length >= 16 && ascii(4, 4) === 'ftyp') {
      const boxSize = new DataView(header.buffer).getUint32(0);
      const end = Math.min(header.length, boxSize || header.length);
      for (let i = 8; i + 4 <= end; i += 4) {
        if (i !== 12 && ['avif', 'avis'].includes(ascii(i, 4))) { type = 'avif'; break; }
      }
    }
    if (!type) throw new Error('请选择 PNG、JPG、WebP、GIF、BMP 或 AVIF 图片。');
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('无法读取所选文件。'));
      reader.readAsDataURL(new Blob([file], { type: 'image/' + type }));
    });
  }

  function setFit(image, mode, userAction) {
    if (getComputedStyle(image).objectFit === mode) return;
    const draft = userAction ? startDraft(image) : null;
    const old = image.style.getPropertyValue('object-fit');
    const priority = image.style.getPropertyPriority('object-fit');
    const apply = () => image.style.setProperty('object-fit', mode, 'important');
    apply();
    recordDraft({
      undo: () => {
        if (old) image.style.setProperty('object-fit', old, priority);
        else image.style.removeProperty('object-fit');
      },
      redo: apply
    }, draft, 'fit', mode);
  }

  function openImagePanel(image, userAction) {
    if (panel?.image === image) return;
    prepareCapture();
    const controlsDoc = interaction?.document || document;
    const host = controlsDoc.createElement('div');
    Object.assign(host.style, {
      all: 'initial', display: 'block', position: 'fixed', top: '0', left: '0', zIndex: '2147483647',
      width: 'max-content', maxWidth: 'calc(100vw - 12px)', height: 'auto', pointerEvents: 'auto'
    });
    const root = host.attachShadow({ mode: 'closed' });
    const session = { host, image, frame: 0 };
    const make = (tag, label, styles = {}) => {
      const el = controlsDoc.createElement(tag);
      el.textContent = label;
      Object.assign(el.style, styles);
      return el;
    };
    const outline = make('div', '', {
      position: 'fixed', boxSizing: 'border-box', pointerEvents: 'none',
      border: '2px solid #4991ff', borderRadius: '2px'
    });
    outline.setAttribute('aria-hidden', 'true');
    const card = make('div', '', {
      position: 'relative', padding: '8px', background: '#20252d', color: 'white',
      boxSizing: 'border-box', border: '1px solid #424853', borderRadius: '9px',
      boxShadow: '0 6px 22px #07112445', font: '12px/1.4 -apple-system, BlinkMacSystemFont, sans-serif'
    });
    const buttons = make('div', '', { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '3px' });
    buttons.setAttribute('role', 'toolbar');
    buttons.setAttribute('aria-label', '图片编辑');
    const button = (label, click) => {
      const el = make('button', label, {
        background: 'transparent', color: '#e8edf4', font: 'inherit', fontWeight: '550',
        cursor: 'pointer', border: '0', borderRadius: '5px', padding: '5px 7px'
      });
      el.type = 'button';
      el.onclick = click;
      buttons.append(el);
      return el;
    };
    const file = controlsDoc.createElement('input');
    file.type = 'file';
    file.accept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,.bmp,.avif';
    file.hidden = true;
    const choose = button('替换图片', () => file.click());
    Object.assign(choose.style, { background: '#246fe6', color: '#fff', marginRight: '3px' });
    const modes = new Map();
    for (const [name, value] of [['拉伸','fill'],['适应','contain'],['填充','cover'],['原图','none']]) {
      const el = button(name, event => { setFit(image, value, userAction && event.isTrusted); session.sync(); });
      modes.set(value, el);
    }
    session.sync = () => {
      const selected = getComputedStyle(image).objectFit;
      for (const [value, el] of modes) {
        const active = selected === value;
        el.setAttribute('aria-pressed', String(active));
        el.style.background = active ? '#43516a' : 'transparent';
      }
    };
    const hint = '支持 PNG / JPG / WebP / GIF / BMP / AVIF，最大 50MB';
    const message = make('div', hint, {
      color: '#b7c4d6', fontSize: '11px', padding: '5px 2px 0', maxWidth: '100%',
      whiteSpace: 'normal', overflowWrap: 'anywhere'
    });
    message.setAttribute('role', 'status');
    let request = 0;
    file.onchange = async event => {
      const selected = file.files[0];
      if (!selected) return;
      file.value = '';
      const id = ++request;
      try {
        message.textContent = '正在读取图片…';
        message.style.color = '#b7c4d6';
        const url = await readImage(selected);
        const probe = new Image();
        probe.src = url;
        await probe.decode();
        if (!active() || panel !== session || request !== id || !image.isConnected) return;
        replaceImage(image, url, userAction && event.isTrusted);
        message.textContent = hint;
        session.sync();
      } catch (e) {
        if (panel === session && request === id) {
          message.textContent = e instanceof Error && e.name === 'Error' ? e.message : '当前页面无法加载这张图片。';
          message.style.color = '#ffc3bf';
        }
      }
    };
    root.addEventListener('keydown', event => event.stopPropagation());
    card.append(buttons, file, message);
    root.append(outline, card);
    panel = session;
    if (interaction) {
      host.style.position = 'absolute';
      outline.style.position = 'absolute';
    }
    (interaction?.layer || document.documentElement).append(host);
    session.sync();

    // Track nested scrolling containers, resizing and CSS transforms without touching the page's image styles.
    let previous = '';
    function position() {
      if (panel !== session) return;
      if (!image.isConnected) { closePanel(); return; }
      const rect = image.getBoundingClientRect();
      const size = card.getBoundingClientRect();
      const visible = rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 && rect.left < window.innerWidth && rect.top < window.innerHeight;
      const left = Math.max(6, Math.min(window.innerWidth - size.width - 6, rect.left));
      const preferredTop = rect.top >= size.height + 12 ? rect.top - size.height - 6 : Math.min(rect.bottom + 6, Math.max(6, rect.top + 6));
      const top = Math.max(6, Math.min(window.innerHeight - size.height - 6, preferredTop));
      const values = [visible, left, top, rect.x, rect.y, rect.width, rect.height].join(',');
      if (values !== previous) {
        host.style.visibility = visible ? 'visible' : 'hidden';
        host.style.left = left + 'px';
        host.style.top = top + 'px';
        Object.assign(outline.style, { left: (rect.x - (interaction ? left : 0)) + 'px', top: (rect.y - (interaction ? top : 0)) + 'px', width: rect.width + 'px', height: rect.height + 'px' });
        previous = values;
      }
      session.frame = requestAnimationFrame(position);
    }
    position();
    choose.focus({ preventScroll: true });
  }

  function inControls(event) {
    return (panel && event.target === panel.host) || (inline && inline.field.contains(event.target));
  }

  function suppress(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  listen('click', event => {
    if (!editing || inControls(event)) return;
    suppress(event);
    const target = editableAt(event);
    if (target instanceof HTMLImageElement) openImagePanel(target, event.isTrusted);
    else {
      closePanel();
      if (target) beginText(target, event.isTrusted);
      else finishText(true);
    }
  }, true);

  for (const name of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'auxclick', 'submit', 'dragstart']) {
    listen(name, event => {
      if (editing && !inControls(event)) suppress(event);
    }, true);
  }
  listen('pointermove', event => {
    if (editing && !inline && !panel) previewOutline(editableAt(event));
  }, true);
  listen('pointerout', event => { if (!event.relatedTarget) clearHighlight(); }, true);
  listen('scroll', clearHighlight, true);
  listen('resize', clearHighlight);
  listen('keydown', event => {
    if (!editing || event.isComposing) return;
    const key = event.key.toLowerCase();
    if ((event.metaKey || event.ctrlKey) && !event.altKey && (key === 'z' || key === 'y')) {
      suppress(event);
      if (key === 'y' || event.shiftKey) redo();
      else undo();
      return;
    }
    if (panel) {
      if (event.key === 'Escape') { suppress(event); closePanel(); }
      if (event.target === panel?.host) return;
    }
    if (inline && (event.key === 'Escape' || event.key === 'Enter')) {
      suppress(event);
      finishText(event.key !== 'Escape');
    } else if (inline) {
      event.stopImmediatePropagation();
    } else if (event.key === 'Enter' || event.key === ' ') {
      suppress(event);
    }
  }, true);
  for (const name of ['input', 'beforeinput', 'keyup', 'keypress', 'compositionstart', 'compositionend']) {
    listen(name, event => {
      if (editing && inline && inline.field.contains(event.target)) {
        if (name === 'input' && event.isTrusted) inline.typed = true;
        event.stopImmediatePropagation();
      }
    }, true);
  }

  listen('pagehide', () => finishText(true));

    return {draftOrigins,restoreDraft,setEditing,setMobileViewport,state,undo,redo,prepareCapture,clearDraftTracking(){draftEpoch++;},
      dispose(){abort.abort(); closePanel(); clearHighlight(); interaction?.layer.remove(); draftEpoch++;}}
  }