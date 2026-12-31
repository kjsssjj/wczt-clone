#!/usr/bin/env python3
"""fetch_local_tuce.py — 补齐模板底图引用型（/__local-tuce/assets/images/<hash>）素材

背景：data/menu.json 里 995 条模板的 page.bgImage 不是内联 base64，而是相对源站的
     /__local-tuce/assets/images/<sha>.png 路径，克隆站 web/ 里原本没有这些文件，
     导致这些模板在克隆站无底图、以图搜也索引不到。
做法：只读遍历 data/tpl/*.json 收集这些路径，从源站 wcztnew.com 匿名 GET 下载到
     web/__local-tuce/assets/images/（已存在则跳过），不涉及登录/扣时。
用法：python3 tools/fetch_local_tuce.py [--workers 6]
"""
import json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TPL = os.path.join(ROOT, 'data', 'tpl')
OUT = os.path.join(ROOT, 'web')
SRC = 'https://wcztnew.com'
PREFIX = '/__local-tuce/assets/images/'


def collect():
    paths = set()
    for fn in os.listdir(TPL):
        if not fn.endswith('.json'):
            continue
        try:
            t = json.load(open(os.path.join(TPL, fn), encoding='utf-8'))
            cfg = t['cfg'][0] if t.get('cfg') else {}
            if isinstance(cfg, str):
                cfg = json.loads(cfg)
            data = json.loads(cfg['imagesData']) if isinstance(cfg.get('imagesData'), str) else (cfg.get('imagesData') or {})
            b = (data.get('page') or {}).get('bgImage') or ''
            if b.startswith(PREFIX):
                paths.add(b)
        except Exception:
            pass
    return sorted(paths)


def fetch(p):
    dst = os.path.join(OUT, p.lstrip('/'))
    if os.path.exists(dst) and os.path.getsize(dst) > 0:
        return ('skip', p)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    req = urllib.request.Request(SRC + p, headers={'User-Agent': 'Mozilla/5.0'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            data = r.read()
            if r.status != 200 or not data:
                return ('fail', p)
        open(dst, 'wb').write(data)
        return ('ok', len(data))
    except Exception as e:
        return ('fail', f'{p} {e}')


def main():
    workers = 6
    if '--workers' in sys.argv:
        workers = int(sys.argv[sys.argv.index('--workers') + 1])
    ps = collect()
    print('paths', len(ps), flush=True)
    ok = skip = fail = 0
    total = 0
    with ThreadPoolExecutor(max_workers=workers) as ex:
        for n, (st, v) in enumerate(ex.map(fetch, ps), 1):
            if st == 'ok':
                ok += 1
                total += v
            elif st == 'skip':
                skip += 1
            else:
                fail += 1
                if fail <= 5:
                    print('FAIL', v, flush=True)
            if n % 100 == 0:
                os.sys.stderr.write(f'{n}/{len(ps)} ok={ok} skip={skip} fail={fail}\n')
    print(f'done ok={ok} skip={skip} fail={fail} bytes={total}')


if __name__ == '__main__':
    main()
