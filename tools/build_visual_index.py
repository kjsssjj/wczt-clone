#!/usr/bin/env python3
"""build_visual_index.py — 为「以图搜模板」构建本地图像检索索引

输入：data/menu.json（372 分类 / 6734 条目，带 imagesVersion 的 6527 条为模板）
      data/tpl/<imagesId>.json（模板配置，page.bgImage 为底图 base64）
做法：与前端 VisualTemplateSearch 一致的 16×24 RGB 特征（白底绘制 → 4×4 平均），
      并输出 160px 宽的缩略图供前端结果列表显示。
输出：data/visual_index.json（含特征向量 b64 + 命中映射字段）
      data/visual_thumbs/<itemId>.jpg
用法：python3 tools/build_visual_index.py [--limit N]
"""
import base64, io, json, os, re, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
MENU = os.path.join(DATA, 'menu.json')
TPL = os.path.join(DATA, 'tpl')
OUT = os.path.join(DATA, 'visual_index.json')
THUMBS = os.path.join(DATA, 'visual_thumbs')
W, H = 16, 24
TW, TH = 64, 96


def feature(img: Image.Image):
    """与前端 oe() 相同：白底 → 缩到 64×96 → 16×24 每块 4×4 平均 → 1152 字节 RGB"""
    im = Image.new('RGB', (TW, TH), (255, 255, 255))
    src = img.convert('RGB')
    src.thumbnail((TW, TH), Image.LANCZOS)
    im.paste(src, ((TW - src.width) // 2, (TH - src.height) // 2))
    small = im.resize((W, H), Image.BOX)  # 等价的 4×4 块平均
    return bytes(small.tobytes()), img.width / img.height if img.height else 1.0


def bg_image(cfg):
    """从模板配置里取底图（page.bgImage 或首个 data:image base64）"""
    try:
        data = json.loads(cfg['imagesData']) if isinstance(cfg.get('imagesData'), str) else cfg.get('imagesData') or {}
    except Exception:
        data = {}
    b = (data.get('page') or {}).get('bgImage') or ''
    if not b:
        m = re.search(r'"bgImage"\s*:\s*"(data:image/[^"]+)"', json.dumps(data, ensure_ascii=False))
        b = m.group(1) if m else ''
    if b.startswith('data:'):
        b = b.split(',', 1)[1]
    return b


def main():
    limit = None
    if '--limit' in sys.argv:
        limit = int(sys.argv[sys.argv.index('--limit') + 1])
    menu = json.load(open(MENU, encoding='utf-8'))
    os.makedirs(THUMBS, exist_ok=True)
    idx, miss, noimg = [], 0, 0
    items = []
    for cat in menu:
        for it in (cat.get('itme') or []):
            if it.get('imagesVersion') and it.get('url'):
                items.append((cat, it))
    if limit:
        items = items[:limit]
    for n, (cat, it) in enumerate(items, 1):
        f = os.path.join(TPL, str(it['url']) + '.json')
        if not os.path.exists(f):
            miss += 1
            continue
        try:
            t = json.load(open(f, encoding='utf-8'))
            cfg = t['cfg'][0] if t.get('cfg') else {}
            if isinstance(cfg, str):
                cfg = json.loads(cfg)
            b64 = bg_image(cfg)
            if not b64:
                noimg += 1
                continue
            if re.match(r'^/[A-Za-z0-9_./-]+\.(png|jpe?g|webp|gif)$', b64):
                # 引用型底图（/__local-tuce/assets/images/<hash>.png），读本地镜像文件
                fp = os.path.join(ROOT, 'web', b64.lstrip('/'))
                if not os.path.exists(fp):
                    noimg += 1
                    continue
                img = Image.open(fp)
            else:
                img = Image.open(io.BytesIO(base64.b64decode(b64)))
            v, aspect = feature(img)
            tw = img.convert('RGB')
            tw.thumbnail((160, 320), Image.LANCZOS)
            tw.save(os.path.join(THUMBS, str(it['id']) + '.jpg'), quality=82)
            idx.append({
                'id': str(it['id']), 'menuId': str(cat['id']), 'menuKey': cat.get('key') or '',
                'target': str(it['url']), 'version': str(it['imagesVersion']),
                'aspect': round(aspect, 4), 'v': base64.b64encode(v).decode(),
            })
        except Exception as e:
            miss += 1
            if miss <= 5:
                print('skip', it['url'], e, file=sys.stderr)
        if n % 500 == 0:
            print(f'{n}/{len(items)} indexed={len(idx)}', flush=True)
    json.dump(idx, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False)
    print(f'done indexed={len(idx)} miss={miss} noimg={noimg} out={OUT} size={os.path.getsize(OUT)}')


if __name__ == '__main__':
    main()
