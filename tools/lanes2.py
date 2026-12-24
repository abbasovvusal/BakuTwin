import json,math,collections as C
exec(open('jams.py').read().split('def cross')[0])
news=json.load(open('lanes.news.json'));
# COP29 (2024) zolaqları müvəqqəti idi: istifadəçi Heydər Əliyev prospektində zolaq olmadığını bildirdi
news['bus']=[x for x in news['bus'] if x['s']!='cop'];news['src'].pop('cop',None)
W=json.load(open('osm_lanes.json'))
BOX=(49.79,40.36,49.96,40.45);a=xy((BOX[0],BOX[1]));b=xy((BOX[2],BOX[3]))
inbox=lambda p:a[0]+30<p[0]<b[0]-30 and b[1]+30<p[1]<a[1]-30
def side(t):
    keys=[k for k in t if k.startswith(('lanes:bus','lanes:psv','bus:lanes','psv:lanes','busway'))]
    if not keys and t['highway']!='busway': return None
    if t.get('oneway')=='yes': return 1
    f=any(k.endswith(':forward') or k=='busway:right' for k in keys);bk=any(k.endswith(':backward') or k=='busway:left' for k in keys)
    return 1 if f and not bk else -1 if bk and not f else 0
def cyc(t):
    return t['highway']=='cycleway' and t.get('footway')!='crossing' or any(t.get(k) in('lane','track','share_busway') for k in('cycleway','cycleway:left','cycleway:right','cycleway:both'))
G=C.defaultdict(list);M=C.defaultdict(list)
def add(D,w,s):
    p=[xy(q) for q in w['g']]
    if w['t'].get('oneway')=='-1': p=p[::-1]
    for u,v in zip(p,p[1:]):
        L=math.dist(u,v)
        if L<.5: continue
        for k in range(int(L//40)+1):
            for cx in {(int((u[0]+(v[0]-u[0])*min(1,(k*40)/L))//50),int((u[1]+(v[1]-u[1])*min(1,(k*40)/L))//50)),(int(v[0]//50),int(v[1]//50))}:
                D[cx].append((u,v,s))
for w in W:
    s=side(w['t'])
    if s is not None: add(G,w,s)
    if cyc(w['t']): add(M,w,0)
def near(D,p,h,tol):
    cx,cy=int(p[0]//50),int(p[1]//50)
    for dx in(-1,0,1):
        for dy in(-1,0,1):
            for u,v,s in D.get((cx+dx,cy+dy),()):
                vx,vy=v[0]-u[0],v[1]-u[1];L2=vx*vx+vy*vy;t=max(0,min(1,((p[0]-u[0])*vx+(p[1]-u[1])*vy)/L2))
                if math.hypot(p[0]-u[0]-t*vx,p[1]-u[1]-t*vy)>tol: continue
                c=(vx*h[0]+vy*h[1])/math.sqrt(L2)
                if abs(c)>.9 and (s==0 or c*s>0): return True
    return False
def covered(D,i,tol):
    p=P(i);S=[]
    for u,v in zip(p,p[1:]):
        L=math.dist(u,v)
        if L<.5: continue
        h=((v[0]-u[0])/L,(v[1]-u[1])/L)
        for k in range(int(L//15)+1):
            f=(k+.5)/(int(L//15)+1);S.append(((u[0]+(v[0]-u[0])*f,u[1]+(v[1]-u[1])*f),h))
    return S and sum(near(D,q,h,tol) for q,h in S)/len(S)>.6
ln=lambda i:sum(math.dist(u,v) for u,v in zip(P(i),P(i)[1:]))
osm={'bus':{i for i,r in enumerate(R) if not r['k'] and inbox(P(i)[0]) and covered(G,i,22)},
     'micro':{i for i,r in enumerate(R) if not r['k'] and inbox(P(i)[0]) and covered(M,i,22)}}
news['src']['osm']=['OpenStreetMap, 24 dekabr 2026','https://www.openstreetmap.org/copyright']
for key in('bus','micro'):
    out={};used=set()
    for it in news[key]:
        inside=[i for i in it['e'] if inbox(P(i)[0])];hit=[i for i in inside if i in osm[key]]
        base_=it['n']
        same=[i for i in osm[key] if R[i]['n'].split(', ')[0]==base_]
        # OSM küçənin kifayət qədər hissəsini göstərirsə, dəqiq hissələr götürülür; əks halda xəbərdəki bütün küçə qalır
        if inside and sum(map(ln,hit))>.3*sum(map(ln,inside)):
            e=sorted(set(same)|{i for i in it['e'] if i not in inside});out[base_]=dict(n=base_,s='osm',e=e)
        else: out[base_]=it
        used|=set(out[base_]['e'])
    extra=C.defaultdict(list)
    for i in osm[key]-used:
        n=R[i]['n'].split(', ')[0]
        if n and not any(n==x['n'] and x['s']!='osm' for x in out.values()): extra[n].append(i)
    for n,ids in extra.items():
        if sum(map(ln,ids))<150: continue
        if n in out: out[n]['e']=sorted(set(out[n]['e'])|set(ids))
        else: out[n]=dict(n=n,s='osm',e=sorted(ids))
    news[key]=sorted(out.values(),key=lambda x:x['n'])
    E_={i for x in news[key] for i in x['e']}
    print(key,len(news[key]),'küçə',round(sum(map(ln,E_))/1000),'km; osm',sum(x['s']=='osm' for x in news[key]))
    print('  dəqiqləşən/əlavə:',[x['n'] for x in news[key] if x['s']=='osm'][:60])
json.dump(news,open('site2/data/lanes.json','w'),ensure_ascii=False,separators=(',',':'))
