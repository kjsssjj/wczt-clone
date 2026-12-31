import os,hashlib,json,urllib.request,concurrent.futures,random
ROOT='/opt/wczt-clone/web'
def sha(b): return hashlib.sha256(b).hexdigest()
def files_list():
    out=[]
    for sub,pat in [('assets/js',None),('assets/css',None),('assets/images',None),('assets/woff2',None)]:
        d=os.path.join(ROOT,sub)
        if not os.path.isdir(d): continue
        for f in os.listdir(d):
            p=os.path.join(d,f)
            if os.path.isfile(p): out.append(sub+'/'+f)
    return out
def fetch(rel, tries=2):
    url='https://wcztnew.com/'+rel
    for i in range(tries):
        try:
            req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36','Referer':'https://wcztnew.com/'})
            with urllib.request.urlopen(req,timeout=20) as r: return r.status, r.read()
        except Exception as e:
            if i==tries-1: return getattr(e,'code',0), b''
    return 0,b''
def one(rel):
    p=os.path.join(ROOT,rel); local=open(p,'rb').read()
    st,body=fetch(rel)
    if st!=200: return (rel,'HTTP'+str(st),len(local),0)
    return (rel,'SAME' if sha(local)==sha(body) else 'DIFF',len(local),len(body))
if __name__=='__main__':
    allf=files_list()
    groups={}
    for rel in allf: groups.setdefault(rel.split('/')[1],[]).append(rel)
    sel=[]
    for g,lst in groups.items():
        random.seed(7)
        if g in ('js','css','woff2'): sel+=lst
        else: sel+=random.sample(lst,min(120,len(lst)))
    res=[]
    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        for i,r in enumerate(ex.map(one,sel)):
            res.append(r)
            if (i+1)%100==0: print('prog',i+1,len(sel),flush=True)
    summary={}
    for rel,st,a,b in res: summary.setdefault(rel.split('/')[1],{}).setdefault(st,0); summary[rel.split('/')[1]][st]+=1
    json.dump({'summary':summary,'diff':[r for r in res if r[1]!='SAME'],'total':len(res)},open('/opt/wczt-clone/audit/compare/assets.json','w'),ensure_ascii=False,indent=1)
    print(json.dumps(summary,ensure_ascii=False))
    for r in res:
        if r[1]!='SAME' and not r[0].startswith('assets/images'): print(r)
