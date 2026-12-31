#!/usr/bin/env python3
# cmp_text.py — 页型 DOM 文本相似度：原站 html(#showImage innerText) vs 克隆渲染文本(clone_text.jsonl)
import json, os, re, difflib
from html.parser import HTMLParser

BASE = '/opt/wczt-clone/audit/compare'
PAGES = BASE + '/pages'
ORIG = '/root/scan/wczt-8.5.5/collect/pages'
VOIDS = {'img', 'br', 'hr', 'input', 'meta', 'link', 'source', 'base', 'wbr', 'area', 'col', 'embed', 'param', 'track'}


class ShowImageText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.active = False
        self.depth = 0
        self.skip = 0
        self.out = []

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.skip += 1
            return
        if tag in VOIDS:
            return
        if not self.active:
            if dict(attrs).get('id') == 'showImage':
                self.active = True
                self.depth = 0
        else:
            self.depth += 1

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            if self.skip:
                self.skip -= 1
            return
        if tag in VOIDS:
            return
        if self.active:
            if self.depth == 0:
                self.active = False
            else:
                self.depth -= 1

    def handle_data(self, data):
        if self.active and not self.skip:
            self.out.append(data)


def orig_text(html_path):
    raw = open(html_path, 'rb').read().decode('utf-8', 'ignore')
    p = ShowImageText()
    p.feed(raw)
    return ''.join(p.out)


def norm(s):
    s = re.sub(r'\s+', '', s or '')
    return re.sub(r'[0-9]', '0', s)


def main():
    # 默认读 cmp_pages.mjs 的 clone_render.jsonl（同一份数据，少跑一遍 212 页）；也可传路径
    import sys as _s
    src = _s.argv[1] if len(_s.argv) > 1 else os.path.join(PAGES, 'clone_render.jsonl')
    if not os.path.exists(src):
        src = os.path.join(PAGES, 'clone_text.jsonl')
    rows = []
    for line in open(src):
        a = json.loads(line)
        code = a['code']
        hp = os.path.join(ORIG, code + '.html')
        if not os.path.exists(hp):
            rows.append({'code': code, 'status': 'NO_HTML'})
            continue
        ot = norm(orig_text(hp))
        ct = norm(a.get('text', ''))
        rot = re.sub(r'\s+', '', orig_text(hp))
        rct = re.sub(r'\s+', '', a.get('text', ''))
        rawsim = difflib.SequenceMatcher(None, rot[:20000], rct[:20000]).ratio() if rot and rct else (1.0 if not rot and not rct else 0.0)
        if not ot and not ct:
            sim = 1.0
        elif not ot or not ct:
            sim = 0.0
        else:
            sim = difflib.SequenceMatcher(None, ot[:20000], ct[:20000]).ratio()
        rows.append({'code': code, 'sim': round(sim, 4), 'raw_sim': round(rawsim, 4), 'olen': len(ot), 'clen': len(ct), 'n': a.get('n'), 'imgs': a.get('imgs')})
    json.dump(rows, open(BASE + '/text_sim.json', 'w'), ensure_ascii=False, indent=1)
    ok = [r for r in rows if 'sim' in r]
    ge95 = [r for r in ok if r['sim'] >= 0.95]
    vs = sorted(ok, key=lambda r: r['sim'])
    print('total', len(rows), 'valid', len(ok), 'ge95', len(ge95), 'min', vs[0]['sim'] if vs else None)
    print('min5', [(r['code'], r['sim'], r['olen'], r['clen']) for r in vs[:5]])
    print('zero_like', sum(1 for r in ok if r['sim'] < 0.5))


if __name__ == '__main__':
    main()
