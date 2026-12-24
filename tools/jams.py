import json,math,collections as C,sys
D=__file__.rsplit('/',2)[0]+'/'
R=json.load(open(D+'data/roads.json'))
LON,LAT=49.86,40.39;KX=111320*math.cos(math.radians(LAT));KY=110950
xy=lambda p:((p[0]-LON)*KX,-(p[1]-LAT)*KY)
st=(49.8077,40.4041);kor=(49.9163,40.4215);azm=(49.8429,40.426);cen=(49.840,40.375);azn=(49.8335,40.3625);bank=(49.852,40.386);xir=(49.772,40.4423);qqm=(49.932,40.418);dqp=(49.8477,40.3947)
P=lambda i:[(R[i]['p'][k]/2,R[i]['p'][k+1]/2) for k in range(0,len(R[i]['p']),2)]
C0=xy((49.85,40.40));by=C.defaultdict(list)
for i,r in enumerate(R):
    if r['n'] and not r['k'] and math.dist(P(i)[0],C0)<14000: by[r['n'].split(', ')[0]].append(i)
def cross(a,b):
    nb=set()
    for i in by[b]: nb|={R[i]['u'],R[i]['v']}
    pts=[P(i)[-1] for i in by[a] if R[i]['v'] in nb]+[P(i)[0] for i in by[a] if R[i]['u'] in nb]
    if not pts:
        q=[p for i in by[b] for p in P(i)];pts=[min((p for i in by[a] for p in P(i)),key=lambda p:min(math.dist(p,z) for z in q))]
    return pts[0]
mid=lambda i:P(i)[len(P(i))//2] if len(P(i))>2 else tuple((a+b)/2 for a,b in zip(P(i)[0],P(i)[-1]))
def sel(s,to=None,near=None,rad=1500,after=None,between=None):
    ids=by[s];T=xy(to) if to else None
    if not ids: print('NOT FOUND',s);return []
    toward=lambda i:not T or math.dist(P(i)[-1],T)<math.dist(P(i)[0],T)+1
    if between:
        a,b=cross(s,between[0]),cross(s,between[1]);L=math.dist(a,b)
        return [i for i in ids if math.dist(mid(i),a)+math.dist(mid(i),b)<L+160]
    if near:   # kəsişməyə qədər
        X=cross(s,near);return [i for i in ids if toward(i) and math.dist(mid(i),X)<rad and (not T or math.dist(P(i)[-1],T)>math.dist(X,T)-120)]
    if after:  # kəsişmədən istiqamətə
        X=cross(s,after);return [i for i in ids if toward(i) and math.dist(mid(i),X)<rad and math.dist(P(i)[-1],T)<math.dist(X,T)+120]
    q=[i for i in ids if toward(i)] or ids;best=min(math.dist(mid(i),T) for i in q) if T else 0
    return [i for i in q if not T or math.dist(mid(i),T)<best+rad]
# Giriş: tools/jam_input.json  {"m": səhər siyahısı, "e": axşam siyahısı}; hər bənd [küçə, izah, seçim]
LM=dict(st=st,kor=kor,azm=azm,cen=cen,azn=azn,bank=bank,xir=xir,qqm=qqm,dqp=dqp)
out=[]
for key,v in json.load(open(D+'tools/jam_input.json')).items():
    it=[]
    for s,d,a in v['items']:
        a=dict(a)
        if isinstance(a.get('to'),str): a['to']=LM[a['to']]
        for k in ('near','after'):
            if a.get(k) and a[k] not in by: a.pop(k)
        if a.get('between') and any(x not in by for x in a['between']): a.pop('between')
        ids=sel(**a)
        print(key,s,d,len(ids))
        if ids: it.append(dict(n=s,d=d,e=ids))
    out.append(dict(k=key,t=v['t'],l=v['l'],u=v['u'],items=it))
json.dump(out,open(D+'data/jams.json','w'),ensure_ascii=False,separators=(',',':'))
