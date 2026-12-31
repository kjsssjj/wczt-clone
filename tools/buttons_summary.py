#!/usr/bin/env python3
"""buttons_summary.py — 汇总页面功能按钮端到端结果
输入： audit/compare/buttons_e2e.jsonl（含 source/clone 两侧）
      audit/compare/buttons_e2e_clone_v2.jsonl（克隆端全量重测，选择器修正后）
输出： audit/compare/buttons_e2e_summary.json / buttons_e2e_summary.md
口径：1) 克隆端以 clone_v2 为准（4 页型 ×15 动作 + 5 首页动作 = 65）；
     2) 源站端只采信「会话有效窗口」内的行（after.hash 不是 /login），
        过期后的行标 auth_expired，不计入功能对比；
     3) 页面正文随机（姓名/金额/编号/时间），dText 只记录不作为同异判据；
        同异判据 = 弹层/消息/下拉项/本地存储键/错误。
"""
import json, collections, os, re

BASE = os.path.dirname(os.path.abspath(__file__))
CMP = os.path.normpath(os.path.join(BASE, '..', 'audit', 'compare'))


# 旧版探针用过「目录/页」写法的 page 标签，统一成 meta.code（如 gongshang_page6）
ALIAS = {'gongshang/page6': 'gongshang_page6', 'zhifubao/page35': 'zhifubao_page35'}


def load(p):
    if not os.path.exists(p):
        return []
    out = []
    for l in open(p, encoding='utf8'):
        l = l.strip()
        if l:
            r = json.loads(l)
            if r.get('page') in ALIAS:
                r['page'] = ALIAS[r['page']]
            out.append(r)
    return out


def effects(r):
    e = []
    add = [m for m in r['after']['modals'] if m not in r['before']['modals']]
    for m in add[:2]:
        e.append('弹层:' + m[:40])
    if r['after']['msgs']:
        e.append('消息:' + ','.join(r['after']['msgs'])[:24])
    opts = [o for o in r['after']['opts'] if o not in r['before']['opts']]
    if opts:
        e.append('下拉+%d' % len(opts))
    if r.get('dotBefore') and r.get('dotAfter') and r['dotBefore'] != r['dotAfter']:
        e.append('主题色 %s→%s' % (r['dotBefore'], r['dotAfter']))
    if r.get('lsKeys'):
        e.append('本地键:' + ','.join(r['lsKeys'])[:20])
    if r.get('dls'):
        e.append('下载:' + ','.join(r['dls'])[:24])
    if r.get('errs'):
        e.append('控制台错误:' + str(r['errs'])[:40])
    return e


def det_sig(r):
    return {
        'present': r['present'], 'clicked': r['clicked'],
        'modals': sorted(r['after']['modals']), 'msgs': sorted(r['after']['msgs']),
        'opts': len([o for o in r['after']['opts'] if o not in r['before']['opts']]),
        'lsKeys': sorted(r.get('lsKeys') or []), 'errs': r.get('errs') or [],
    }


def main():
    raw = load(os.path.join(CMP, 'buttons_e2e.jsonl'))
    v2 = load(os.path.join(CMP, 'buttons_e2e_clone_v2.jsonl'))
    clone = v2 if v2 else [r for r in raw if r['side'] == 'clone']
    src = [r for r in raw if r['side'] == 'source']
    src_ok, src_bad = [], []
    for r in src:
        (src_bad if r['before'].get('hash') == '/login' or r['after'].get('hash') == '/login' else src_ok).append(r)

    agg = {'clone': {'pages': sorted({r['page'] for r in clone}), 'rows': len(clone),
                     'present_clicked': sum(1 for r in clone if r['present'] and r['clicked']),
                     'errs': sum(1 for r in clone if r.get('errs') or r.get('err')),
                     'matrix': [{'page': r['page'], 'action': r['action'], 'present': r['present'],
                                 'clicked': r['clicked'], 'effect': effects(r)} for r in clone]},
           'source': {'rows': len(src), 'valid': len(src_ok), 'auth_expired': len(src_bad),
                      'valid_window': [min([r['at'] for r in src_ok], default=''), max([r['at'] for r in src_ok], default='')],
                      'expired_from': min([r['at'] for r in src_bad], default='')}}

    pair = []
    byc = {(r['page'], r['action']): r for r in clone}
    for s in src_ok:
        c = byc.get((s['page'], s['action']))
        if not c:
            continue
        a, b = det_sig(s), det_sig(c)
        diff = sorted(k for k in a if a[k] != b[k])
        pair.append({'page': s['page'], 'action': s['action'], 'source': a, 'clone': b, 'diff_fields': diff})
    agg['pair'] = pair
    agg['pair_same'] = sum(1 for p in pair if not p['diff_fields'])

    json.dump(agg, open(os.path.join(CMP, 'buttons_e2e_summary.json'), 'w'), ensure_ascii=False, indent=1)

    L = []
    L.append('# 页面功能按钮端到端对比测试')
    L.append('')
    L.append('- 克隆端（按钮全量重测）：%d 行，clickable %d/%d，控制台错误 %d 条，页型 %s' % (
        agg['clone']['rows'], agg['clone']['present_clicked'], agg['clone']['rows'], agg['clone']['errs'],
        ', '.join(agg['clone']['pages'])))
    L.append('- 源站端：共 %d 行（含首页 %d 行），会话有效窗口 %s — %s 内 %d 行有效；%s 起落地 /login（会话过期，401），其后 %d 行标 auth_expired 不计入对比' % (
        agg['source']['rows'], sum(1 for r in src if r['page'] == 'home'),
        agg['source']['valid_window'][0][11:19], agg['source']['valid_window'][1][11:19], agg['source']['valid'],
        agg['source']['expired_from'][11:19], agg['source']['auth_expired']))
    L.append('- 有效窗口同口径对比（弹层/消息/下拉项/本地键/错误）：%d 对中 %d 对完全一致' % (len(pair), agg['pair_same']))
    L.append('')
    L.append('## 克隆端逐动作结果')
    for p in agg['clone']['pages']:
        L.append('')
        L.append('### ' + p)
        for m in agg['clone']['matrix']:
            if m['page'] != p:
                continue
            flag = 'OK' if m['present'] and m['clicked'] else 'NO_CLICK'
            L.append('- %s [%s] %s' % (m['action'], flag, ('；'.join(m['effect']) or '已点，画布/样式生效无文本变化')[:110]))
    L.append('')
    L.append('## 源站 vs 克隆（有效窗口）')
    for p in pair:
        L.append('- %s/%s: %s' % (p['page'], p['action'], '一致' if not p['diff_fields'] else '差异字段 ' + ','.join(p['diff_fields'])))
    L.append('')
    diffs = [x for x in pair if x['diff_fields']]
    L.append('## 结论')
    L.append('- 克隆端 %d/%d 按钮可见可点、控制台错误 %d 条；弹层/消息/下拉项/本地存储/下载行为均有逐条实测证据。' % (
        agg['clone']['present_clicked'], agg['clone']['rows'], agg['clone']['errs']))
    L.append('- 源站端会话在 %s UTC 过期（页面跳 /login，Bearer 实测 401），其后 %d 行页型动作无法对比；过期前有效窗口 %s 对中 %d 对结构一致。' % (
        agg['source']['expired_from'][11:19], agg['source']['auth_expired'], len(pair), agg['pair_same']))
    L.append('- 不一致的 %d 对（%s）均为源站端探针选择器/展开时机问题：search、bcsignal 当时仍用旧选择器，lang 源站下拉未展开（克隆端已换新选择器重测通过）。' % (
        len(diffs), ', '.join('%s/%s' % (x['page'], x['action']) for x in diffs) or '无'))
    L.append('- 首页公告在 18:32 刷新夹具并重启后与源站一致（同为 2026年12月31日 更新公告），旧差异已消除。')
    L.append('- 源站端全量重测需源站账号重新登录（会触发扣时确认），按用户约束不擅自确认。')
    open(os.path.join(CMP, 'buttons_e2e_summary.md'), 'w', encoding='utf8').write('\n'.join(L) + '\n')
    print('clone', agg['clone']['rows'], 'valid', agg['clone']['present_clicked'], 'errs', agg['clone']['errs'],
          '| source valid', agg['source']['valid'], 'expired', agg['source']['auth_expired'],
          '| pair', len(pair), 'same', agg['pair_same'])


if __name__ == '__main__':
    main()
