import pickle,json,math,collections as C,sys
import shapely
from shapely.ops import transform
from shapely.geometry import box,Point,LineString
from shapely.strtree import STRtree
L=lambda n:pickle.load(open(f'/tmp/osm2/{n}.pkl','rb'))
S,I,W,D=L('segment'),L('infrastructure'),L('water'),L('division')
LON,LAT=49.86,40.39; KX=111320*math.cos(math.radians(LAT)); KY=110950
xy=lambda x,y:((x-LON)*KX,-(y-LAT)*KY)
B=(49.40,40.19,50.43,40.665); x0,y1=xy(B[0],B[1]); x1,y0=xy(B[2],B[3]); AREA=box(x0,y0,x1,y1)
proj=lambda g:transform(lambda x,y,z=None:((x-LON)*KX,-(y-LAT)*KY),g)
MAIN=('motorway','trunk','primary','secondary','tertiary')
BAD={'denied'}
def cut(g,a,b):
    from shapely.ops import substring
    return list(substring(g,a,b,normalized=True).coords)
use=[]; cnt=C.Counter()
for s in S:
    if s['class'] not in MAIN: continue
    one=0; dead=False
    for a in s['access_restrictions'] or []:
        w=a.get('when') or {}
        if a['access_type']!='denied' or a.get('between'): continue
        if w.get('mode') or w.get('vehicle') or w.get('using') or w.get('during') or w.get('recognized'): continue
        if w.get('heading')=='backward': one=1
        elif w.get('heading')=='forward': one=-1
        else: dead=True
    if dead: continue
    g=proj(shapely.from_wkb(s['geometry'])); 
    if not g.intersects(AREA): continue
    use.append((s,g,one))
    seen=set(c['connector_id'] for c in s['connectors'])
    for c in seen: cnt[c]+=1
P={};pid=0;npos={}
for s,g,one in use:
    cs=sorted(s['connectors'],key=lambda c:c['at'])
    ks=[c for i,c in enumerate(cs) if c['at'] in(0,1) or i in(0,len(cs)-1) or cnt[c['connector_id']]>1]
    sp=next((l['max_speed']['value'] for l in s['speed_limits'] or [] if l['max_speed'] and not l.get('between')),None)
    lv=max([r['value'] for r in s['level_rules'] or []]+[0])
    nm=s['names']['primary'] if s['names'] else ''
    nm=(nm or '').replace(' küç.',' küçəsi').replace(' pr.',' prospekti').replace('şossesi','şosesi')
    for a,b in zip(ks,ks[1:]):
        if b['at']-a['at']<1e-9: continue
        pts=cut(g,a['at'],b['at'])
        m=LineString(pts).interpolate(.5,normalized=True)
        if not AREA.contains(m): continue
        u,v=a['connector_id'],b['connector_id']
        if one==-1: pts=pts[::-1];u,v=v,u
        npos[u]=pts[0];npos[v]=pts[-1]
        P[pid]=dict(u=u,v=v,pts=pts,one=bool(one),cls=MAIN.index(s['class']),link=s['subclass']=='link',name=nm,sp=sp,lv=lv,su=s['id'],sv=s['id']);pid+=1
ban=set()
for s,g,one in use:
    for t in s['prohibited_transitions'] or []:
        if t.get('between') or len(t['sequence'])!=1: continue
        w=t.get('when') or {}
        if w.get('mode') or w.get('vehicle') or w.get('using') or w.get('during'): continue
        q=t['sequence'][0]; ban.add((s['id'],q['connector_id'],q['segment_id']))
# signals -> nodes
adj=C.defaultdict(set)
for i,p in P.items(): adj[p['u']].add(i);adj[p['v']].add(i)
sig=[proj(shapely.from_wkb(i['geometry'])) for i in I if i['class']=='traffic_signals']
sig=[p for p in sig if AREA.contains(p)]
ids=list(P);geo=[LineString(P[i]['pts']) for i in ids];T=STRtree(geo);sn=set();miss=0
def walk(i,at,down):  # first real junction within 60 m
    d=0;cur=i
    p=P[i];ln=LineString(p['pts']).length;d=ln-at if down else at;n=p['v'] if down else p['u'];seen={i}
    while d<=60:
        if len(adj[n])>=3: return d,n
        nx=[k for k in adj[n] if k not in seen]
        if not nx: return None
        k=nx[0];seen.add(k);d+=LineString(P[k]['pts']).length;n=P[k]['v'] if P[k]['u']==n else P[k]['u']
    return None
for q in sig:
    k=T.nearest(q)
    if geo[k].distance(q)>12: miss+=1;continue
    i=ids[k];at=geo[k].project(q);c=[walk(i,at,True)]
    if not P[i]['one']: c.append(walk(i,at,False))
    c=[x for x in c if x]
    if c: sn.add(min(c)[1])
    else: miss+=1
print('signals',len(sig),'nodes',len(sn),'unplaced',miss)
# merge degree 2
ch=True
while ch:
    ch=False
    for n in list(adj):
        if len(adj[n])!=2 or n in sn: continue
        a,b=adj[n];A,Bb=P[a],P[b]
        if A['one']!=Bb['one'] or A['cls']!=Bb['cls'] or A['name']!=Bb['name'] or A['link']!=Bb['link']: continue
        if A['u']==A['v'] or Bb['u']==Bb['v']: continue
        def rev(p): return dict(p,u=p['v'],v=p['u'],pts=p['pts'][::-1],su=p['sv'],sv=p['su'])
        if A['one']:
            if A['v']!=n: A,Bb,a,b=Bb,A,b,a
            if A['v']!=n or Bb['u']!=n: continue
        else:
            if A['v']!=n: A=rev(A)
            if Bb['u']!=n: Bb=rev(Bb)
        if A['u']==Bb['v']: continue
        la,lb=LineString(A['pts']).length,LineString(Bb['pts']).length
        if la+lb>900: continue
        N=dict(A,v=Bb['v'],sv=Bb['sv'],pts=A['pts']+Bb['pts'][1:],sp=A['sp'] or Bb['sp'],lv=max(A['lv'],Bb['lv']))
        for k in(a,b): 
            adj[P[k]['u']].discard(k);adj[P[k]['v']].discard(k);del P[k]
        P[pid]=N;adj[N['u']].add(pid);adj[N['v']].add(pid);pid+=1;ch=True
# directed edges
E=[]
DS=[80,70,60,50,40]
def lanes(p):
    if p['link']: return 1
    return ([3,3,3,2,1] if p['one'] else [2,2,2,1,1])[p['cls']]
for i,p in P.items():
    pts=[p['pts'][0]]+[c for c in LineString(p['pts']).simplify(.8).coords][1:]
    if LineString(pts).length<.5: continue
    b=dict(cls=p['cls'],link=int(p['link']),name=p['name'],lanes=lanes(p),sp=p['sp'] or (40 if p['link'] else DS[p['cls']]),lv=p['lv'],one=int(p['one']))
    E.append(dict(b,u=p['u'],v=p['v'],pts=pts,su=p['su'],sv=p['sv'],pid=i))
    if not p['one']: E.append(dict(b,u=p['v'],v=p['u'],pts=pts[::-1],su=p['sv'],sv=p['su'],pid=i))
out=C.defaultdict(list)
for i,e in enumerate(E): out[e['u']].append(i)
def succ(i):
    e=E[i];r=[]
    for j in out[e['v']]:
        f=E[j]
        if f['pid']==e['pid']: continue
        if (e['sv'],e['v'],f['su']) in ban: continue
        r.append(j)
    if not r: r=[j for j in out[e['v']] if E[j]['pid']==e['pid']]
    return r
N=[succ(i) for i in range(len(E))]
R=[[] for _ in E]
for i,r in enumerate(N):
    for j in r:R[j].append(i)
import itertools
def reach(st,G):
    s=set(st);q=list(st)
    while q:
        for j in G[q.pop()]:
            if j not in s:s.add(j);q.append(j)
    return s
best=set()
for st in range(0,len(E),max(1,len(E)//25)):
    c=reach([st],N)&reach([st],R)
    if len(c)>len(best):best=c
core=best;f=reach(core,N);b=reach(core,R)
edge=lambda n:min(npos[n][0]-x0,x1-npos[n][0],npos[n][1]-y0,y1-npos[n][1])<2500
ex={i for i in f if E[i]['cls']<=1 and not [k for k in out[E[i]['v']] if E[k]['pid']!=E[i]['pid']] and edge(E[i]['v'])}
inn=C.defaultdict(list)
for k,e in enumerate(E): inn[e['v']].append(k)
en={i for i in b if E[i]['cls']<=1 and edge(E[i]['u']) and not [k for k in inn[E[i]['u']] if E[k]['pid']!=E[i]['pid']]}
keep=core|(reach(ex,R)&f)|(reach(en,N)&b)
print('edges',len(E),'core',len(core),'keep',len(keep),'exits',len(ex),'entries',len(en))
o=sorted(keep);m={k:i for i,k in enumerate(o)}
SET=[(d['names']['primary'],proj(shapely.from_wkb(d['geometry']))) for d in D if d['population'] and d['names']['primary']!='Bakı' and d['subtype']=='locality']
CEN=xy(49.848,40.385);by=C.defaultdict(list)
for k in o:
    if E[k]['name']: by[E[k]['name']].append(k)
for nm,ks in by.items():
    G={k:LineString(E[k]['pts']) for k in ks};left=set(ks);cl0=[]
    tr=STRtree([G[k] for k in ks])
    while left:
        st=[left.pop()];c=list(st)
        while st:
            for j in tr.query(G[st.pop()].buffer(700),predicate='intersects'):
                j=ks[j]
                if j in left: left.discard(j);st.append(j);c.append(j)
        cl0.append(c)
    if len(cl0)<2: continue
    key=lambda c:min(G[k].centroid.distance(Point(CEN)) for k in c)
    cl0.sort(key=key)
    for q0,c in enumerate(cl0):
        if q0==0: continue
        p=G[c[0]].centroid;t=min(SET,key=lambda z:z[1].distance(p))[0]
        for k in c: E[k]['name']=nm+', '+t
nodes={};
for k in o:
    for n in(E[k]['u'],E[k]['v']): nodes.setdefault(n,len(nodes))
sn&=set(nodes)
# cluster signals (45 m)
sl=sorted(sn);par={n:n for n in sl}
def fd(n):
    while par[n]!=n:n=par[n]
    return n
for a,b_ in itertools.combinations(sl,2):
    if math.dist(npos[a],npos[b_])<42: par[fd(a)]=fd(b_)
cl={};
for n in sl: cl.setdefault(fd(n),[]).append(nodes[n])
q=lambda p:[round(p[0]*2),round(p[1]*2)]
rows=[]
for k in o:
    e=E[k];z=lambda c:2 if c in core else 0
    rows.append(dict(u=nodes[e['u']],v=nodes[e['v']],c=e['cls'],k=e['link'],n=e['name'],l=e['lanes'],s=round(e['sp']),z=max(e['lv'],0),o=e['one'],g=(1 if k in en else 0)|(2 if k in ex else 0),r=m.get(next((j for j in out[e['v']] if E[j]['pid']==e['pid'] and E[j]['v']==e['u']),-1),-1),x=[m[j] for j in N[k] if j in m],p=[c for p in e['pts'] for c in q(p)]))
def dump(fn,a): 
    s='[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in a)+'\n]\n'
    open('tmpmap/data/'+fn,'w').write(s);print(fn,len(a),len(s)//1024,'KB')
dump('roads.json',rows);dump('signals.json',list(cl.values()))

# --- zonalar: ehali (kucelerin uzunlugu + rayon ehalisi) ve cazibe (obyektler)
import numpy as np
POP=json.load(open('pop.json'));A=L('division_area')
RA={d['names']['primary']:proj(shapely.make_valid(shapely.from_wkb(d['geometry']))) for d in A if d['names']['primary'] in POP and d['class']=='land' and d['subtype'] in('locality','region')}
RA={k:g.intersection(AREA) for k,g in RA.items()};print('rayon',{k:round(g.area/1e6) for k,g in RA.items()})
cand=[i for i,k in enumerate(o) if k in core and rows[i]['c']>=1 and not rows[i]['k'] and LineString(E[k]['pts']).length>45]
CG=[LineString(E[o[i]]['pts']) for i in cand];CT=STRtree(CG)
pe=np.zeros(len(cand));ae=np.zeros(len(cand))
places=[]
for p in L('place'):
    if (p['confidence'] or 0)<.4: continue
    places.append(proj(shapely.from_wkb(p['geometry'])))
places=[p for p in places if AREA.contains(p)]
W0={None:0}
loc=[]
for q_ in S:
    if q_['class'] in('residential','living_street'):
        g=proj(shapely.from_wkb(q_['geometry']));loc.append((g.interpolate(.5,normalized=True),g.length))
pts=[p for p,_ in loc];LT=STRtree(pts);PT=STRtree(places);nb=0
SP=[]
for nm,g in RA.items():
    a=LT.query(g,predicate='contains');b=PT.query(g,predicate='contains')
    ls=sum(loc[i][1] for i in a) or 1;w=[(pts[i],.55*loc[i][1]/ls) for i in a]+[(places[i],.45/len(b)) for i in b]
    SP+=[(p,x*POP[nm]) for p,x in w]
ix=CT.nearest([p for p,_ in SP]);np.add.at(pe,ix,[x for _,x in SP])
ix,ds=CT.query_nearest(places,return_distance=True,all_matches=False);np.add.at(ae,ix[1],1.0)
print('pop',round(pe.sum()),'poi',ae.sum())
mid=np.array([[*g.interpolate(.5,normalized=True).coords[0]] for g in CG]);wt=np.sqrt(pe/pe.sum()+ae/ae.sum())
rng=np.random.default_rng(3);K=190;c0=mid[rng.choice(len(mid),K,False,wt/wt.sum())]
for _ in range(40):
    lab=((mid[:,None]-c0[None])**2).sum(2).argmin(1)
    for k in range(K):
        t=lab==k
        if wt[t].sum()>0: c0[k]=(mid[t]*wt[t,None]).sum(0)/wt[t].sum()
zs=[]
for k in range(K):
    t=np.nonzero(lab==k)[0]
    if not len(t) or pe[t].sum()+ae[t].sum()<=0: continue
    lw=t[np.array([rows[cand[i]]['c']>=2 for i in t])]
    if not len(lw): lw=t
    ws_=np.sqrt(pe[lw]/pe.sum()+ae[lw]/ae.sum())*np.sqrt([CG[i].length for i in lw]);od=lw[np.argsort(-ws_)]
    zs.append(dict(x=int(c0[k][0]),y=int(c0[k][1]),p=round(pe[t].sum()),a=round(float(ae[t].sum())),s=[int(cand[i]) for i in od[:max(3,min(12,len(od)//3))]],o=[int(cand[i]) for i in od[:40]]))
dump('zones.json',zs)
# context
BIG=box(x0-45000,y0-45000,x1+45000,y1+45000);mp=[];ws=[]
for w in W:
    g=proj(shapely.from_wkb(w['geometry']))
    if 'Polygon' not in g.geom_type or w['class'] in('swimming_pool',): continue
    if g.area<20000: continue
    ws.append(shapely.make_valid(g).intersection(BIG).buffer(0))
g=shapely.union_all(ws).buffer(2).buffer(-2).simplify(6)
for h in getattr(g,'geoms',[g]):
    if h.geom_type=='Polygon' and h.area>4000: mp.append(dict(t='w',p=[[c for p in r.coords for c in q(p)] for r in [h.exterior,*h.interiors]]))
sd=set()
for d in D:
    nm=d['names']['primary'];g=proj(shapely.from_wkb(d['geometry']))
    if nm in sd or not AREA.contains(g): continue
    sd.add(nm);mp.append(dict(t='l',n=nm,k=d['subtype'],h=d['population'] or 0,p=q((g.x,g.y))))
dump('map.json',mp)
st=C.defaultdict(list)
seen_=set()
for q_ in S:
    if q_['class'] in('residential','living_street','unclassified'):
        g=proj(shapely.from_wkb(q_['geometry']))
        if g.length<45 or not AREA.intersects(g): continue
        c=g.simplify(4).coords;m_=g.interpolate(.5,normalized=True)
        v=[q(p) for p in c];st[(int(m_.x//2500),int(m_.y//2500))].append(v[0]+[t for a,b in zip(v,v[1:]) for t in(b[0]-a[0],b[1]-a[1])])
tot=sum(LineString(proj(shapely.from_wkb(q_['geometry']))).length for q_ in S if q_['class'] in('residential','living_street','unclassified'))/1000
open('tmpmap/data/streets.json','w').write('[\n'+',\n'.join(json.dumps(dict(x=k[0],y=k[1],l=v),separators=(',',':')) for k,v in st.items())+'\n]\n')
import os
print('streets',sum(map(len,st.values())),os.path.getsize('tmpmap/data/streets.json')//1024,'KB',round(tot),'km fon')
print([x0,y0,x1,y1],len(nodes),'junctions',len(cl),round(sum(LineString(E[k]['pts']).length for k in o)/1000),'km')
