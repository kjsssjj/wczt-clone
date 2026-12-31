#!/usr/bin/env python3
"""cmp_full.py — 用源站同路径逐文件全量比对（sha256）克隆站 web 目录的每个文件

覆盖：/opt/wczt-clone/web 下全部文件（本地清单 100%，不是抽样）
输出：/opt/wczt-clone/audit/compare/assets_full.json
"""
import os, sys, json, hashlib, urllib.request, urllib.error, concurrent.futures, time

WEB = '/opt/wczt-clone/web'
ORIGIN = 'https://wcztnew.com'
OUT = '/opt/wczt-clone/audit/compare/assets_full.json'
CLONE_ONLY = ('seed.js', 'seed.json')  # 克隆端自造，源站无对应
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36'
THREADS = int(os.environ.get('THREADS', '6'))


def sha(b):
    return hashlib.sha256(b).hexdigest()


PHANTOM_DIR = '/opt/wczt-clone/audit/compare/phantom_wallpapers'


def phantom_paths():
    """曾误存的 SPA-回落 HTML 占位路径（本地已移除）：复核源站该路径返回的是 SPA index.html 还是真资产"""
    if not os.path.isdir(PHANTOM_DIR):
        return []
    return ['assets/image/canvas-wallpapers/' + f for f in sorted(os.listdir(PHANTOM_DIR))]


def local_files():
    out = []
    for root, _, fs in os.walk(WEB):
        for f in fs:
            p = os.path.join(root, f)
            rel = os.path.relpath(p, WEB).replace(os.sep, '/')
            out.append((rel, p))
    return sorted(out)


def fetch(rel):
    url = f'{ORIGIN}/{urllib.parse.quote(rel)}'
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*', 'Accept-Encoding': 'identity', 'Referer': 'https://wcztnew.com/'})
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            body = r.read()
            return {'status': r.status, 'sha': sha(body), 'len': len(body)}
    except urllib.error.HTTPError as e:
        return {'status': e.code, 'sha': None, 'len': None}
    except Exception as e:
        return {'status': -1, 'sha': None, 'len': None, 'err': str(e)[:100]}


import urllib.parse  # noqa: E402  (quote)


def main():
    t0 = time.time()
    files = local_files()
    rows = {}
    todo = []
    for rel, p in files:
        with open(p, 'rb') as fh:
            lb = fh.read()
        lsha = sha(lb)
        if rel in CLONE_ONLY:
            rows[rel] = {'verdict': 'CLONE_ONLY', 'local': lsha, 'llen': len(lb)}
        else:
            rows[rel] = {'verdict': 'PENDING', 'local': lsha, 'llen': len(lb)}
            todo.append(rel)

    src_idx = fetch('index.html')
    src_idx_sha = src_idx.get('sha')

    def work(rel):
        r = fetch(rel)
        if r.get('sha') and r['sha'] == src_idx_sha:
            r['fallback'] = True
        return rel, r

    done = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=THREADS) as ex:
        for rel, r in ex.map(work, todo):
            row = rows[rel]
            st = r['status']
            if st == 200 and r['sha'] is not None:
                row['orig'] = r['sha']; row['olen'] = r['len']
                row['verdict'] = 'SAME' if r['sha'] == row['local'] else 'DIFF'
            elif st == 404:
                row['verdict'] = 'ORIG_404'
            elif st in (401, 403):
                row['verdict'] = 'ORIG_AUTH'
            elif st == -1:
                row['verdict'] = 'ERR'; row['err'] = r.get('err')
            else:
                row['verdict'] = f'ORIG_{st}'
            done += 1
            if done % 300 == 0:
                print(f'  ... {done}/{len(todo)} {time.time()-t0:.0f}s', flush=True)

    ph = phantom_paths()
    if ph:
        def pw(rel):
            r = fetch(rel)
            return rel, r
        with concurrent.futures.ThreadPoolExecutor(max_workers=THREADS) as ex:
            for rel, r in ex.map(pw, ph):
                if r.get('status') == 200 and r.get('sha') == src_idx_sha:
                    rows[rel] = {'verdict': 'SPA_FALLBACK', 'local': None, 'orig': r['sha'], 'olen': r['len'],
                                 'note': '源站该路径返回 SPA index.html（非资产）；本地占位文件已移除'}
                elif r.get('status') == 200:
                    rows[rel] = {'verdict': 'PHANTOM_MISSING', 'local': None, 'orig': r['sha'], 'olen': r['len'],
                                 'note': '源站该路径是真资产，本地缺失，需补回'}
                else:
                    rows[rel] = {'verdict': 'ORIG_' + str(r.get('status')), 'local': None}

    from collections import Counter
    cnt = Counter(v['verdict'] for v in rows.values())
    diffs = [(k, v) for k, v in rows.items() if v['verdict'] == 'DIFF']
    missing = [k for k, v in rows.items() if v['verdict'] == 'ORIG_404']
    out = {
        'at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
        'origin': ORIGIN, 'files': len(rows), 'elapsed_s': round(time.time() - t0, 1),
        'summary': dict(cnt),
        'diff': [{'path': k, 'local_len': v['llen'], 'orig_len': v.get('olen'), 'local': v['local'][:16], 'orig': (v.get('orig') or '')[:16]} for k, v in diffs],
        'orig_404': missing,
        'rows': rows,
    }
    with open(OUT, 'w') as fh:
        json.dump(out, fh, ensure_ascii=False)
    print('SUMMARY', json.dumps(dict(cnt), ensure_ascii=False), f'files={len(rows)} elapsed={out["elapsed_s"]}s')
    if diffs:
        print('DIFF', [k for k, _ in diffs][:20])
    if missing:
        print('ORIG_404', missing[:20])
    pm = [k for k, v in rows.items() if v['verdict'] == 'PHANTOM_MISSING']
    if pm:
        print('PHANTOM_MISSING', pm[:10])
    if out['summary'].get('ERR') or out['summary'].get('ORIG_AUTH'):
        bad = [k for k, v in rows.items() if v['verdict'] in ('ERR', 'ORIG_AUTH')]
        print('BAD', bad[:10])
    return 0


if __name__ == '__main__':
    sys.exit(main())
