#!/usr/bin/env python3
# cmp_summary.py — 由 pages_compare.json + text_sim.json 生成 pages_summary.json
import json, statistics
from collections import Counter

BASE = '/opt/wczt-clone/audit/compare'
rows = json.load(open(BASE + '/pages_compare.json'))
ts = {r['code']: r for r in json.load(open(BASE + '/text_sim.json'))}
valid = [r for r in rows if r.get('status') == 'OK' and not r.get('orig_is_login')]
inv = [r for r in rows if r.get('orig_is_login')]


def bucket(m):
    if m <= 5: return '<=5%'
    if m <= 10: return '5-10%'
    if m <= 20: return '10-20%'
    return '>20%'


sims = [v['sim'] for v in ts.values() if 'sim' in v]
summ = {
    'total': len(rows),
    'render_ok': sum(1 for r in rows if r.get('ok')),
    'pages_with_console_error': sum(1 for r in rows if r.get('errs')),
    'orig_screenshot_invalid_login_page': len(inv),
    'pixel_valid': len(valid),
    'pixel_buckets': dict(Counter(bucket(r['gt16']) for r in valid)),
    'pixel_median_gt16': round(statistics.median([r['gt16'] for r in valid]), 2),
    'pixel_worst': max([(r['code'], r['gt16']) for r in valid], key=lambda x: x[1]),
    'text_pages': len(sims),
    'text_sim_min': min(sims) if sims else None,
    'text_sim_ge_0.95': sum(1 for s in sims if s >= 0.95),
}
json.dump(summ, open(BASE + '/pages_summary.json', 'w'), ensure_ascii=False, indent=1)
print(json.dumps(summ, ensure_ascii=False))
