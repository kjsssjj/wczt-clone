import json, os, numpy as np
from PIL import Image
BASE='/opt/wczt-clone/audit/compare'
PAGES=BASE+'/pages'; ORIG='/root/scan/wczt-8.5.5/collect/pages'
rows=[]
login=np.asarray(Image.open(BASE+'/live/login_orig.png').convert('RGB').resize((1440,813))).astype(np.int16)
def arr(p):
    return np.asarray(Image.open(p).convert('RGB').resize((1440,813))).astype(np.int16)
li=[]
for l in open(os.path.join(PAGES,'clone_render.jsonl')):
    a=json.loads(l); c=a['code']
    o=os.path.join(ORIG,c+'.jpg')
    if not os.path.exists(o): rows.append({**a,'status':'NO_ORIG'}); continue
    A=arr(o); B=Image.open(a['shot']); B=arr(a['shot'])
    if A.shape!=B.shape: rows.append({**a,'status':'SHAPE','os':A.shape}); continue
    is_login = np.abs(A-login).mean() < 6
    d=np.abs(A-B).mean(axis=2)
    rows.append({'code':c,'ms':a['ms'],'ok':a['ok'],'n':a['n'],'len':a['len'],'imgs':a['imgs'],'errs':a['errs'],
                 'mean':round(float(d.mean()),2),'gt16':round(float((d>16).mean()*100),1),'gt40':round(float((d>40).mean()*100),1),
                 'orig_is_login':bool(is_login),'status':'OK'})
json.dump(rows, open(BASE+'/pages_compare.json','w'), ensure_ascii=False, indent=1)
valid=[r for r in rows if r.get('status')=='OK' and not r['orig_is_login']]
inv=[r for r in rows if r.get('orig_is_login')]
noo=[r for r in rows if r.get('status')!='OK']
def bucket(r):
    m=r['gt16']
    if m<=5: return 'A(<=5%)'
    if m<=10: return 'B(5-10%)'
    if m<=20: return 'C(10-20%)'
    return 'D(>20%)'
from collections import Counter
print('total',len(rows),'valid',len(valid),'orig_login截图无效',len(inv),'other',len(noo))
print('render ok', sum(1 for r in rows if r['ok']), '/', len(rows))
print('err pages', sum(1 for r in rows if r['errs']))
print('像素分档', dict(Counter(bucket(r) for r in valid)))
vs=sorted(valid,key=lambda r:r['gt16'])
print('best',[(r['code'],r['gt16']) for r in vs[:5]])
print('worst',[(r['code'],r['gt16'],r['imgs'],r['n']) for r in vs[-8:]])
print('invalid sample',[r['code'] for r in inv[:12]])
