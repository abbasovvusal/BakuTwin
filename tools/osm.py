import urllib.request,xml.etree.ElementTree as ET,json,concurrent.futures as cf,io,time
# mərkəz və əsas dəhlizlər
W,S,E,N=49.79,40.36,49.96,40.45
def get(b,d=0):
    u='https://www.openstreetmap.org/api/0.6/map?bbox=%f,%f,%f,%f'%b
    try: x=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'traffic-sim-research'}),timeout=40).read()
    except urllib.error.HTTPError as e:
        if e.code==400 and d<3:
            a,c,x1,y1=b;mx,my=(a+x1)/2,(c+y1)/2
            return [w for q in ((a,c,mx,my),(mx,c,x1,my),(a,my,mx,y1),(mx,my,x1,y1)) for w in get(q,d+1)]
        print('err',e.code,b);return []
    except Exception as e: print('err',e,b);return []
    r=ET.fromstring(x);nd={n.get('id'):(float(n.get('lon')),float(n.get('lat'))) for n in r.iter('node')};out=[]
    for w in r.iter('way'):
        t={g.get('k'):g.get('v') for g in w.findall('tag')}
        if 'highway' not in t: continue
        keys=[k for k in t if any(s in k for s in ('bus','psv','cycle','bicycle','lanes'))]
        if t['highway'] in('cycleway','busway') or any(k.startswith(('cycleway','busway','lanes:bus','lanes:psv','bus:lanes','psv:lanes')) for k in t):
            out.append(dict(id=w.get('id'),t=t,g=[nd[n.get('ref')] for n in w.findall('nd') if n.get('ref') in nd]))
    return out
nx,ny=8,5
bs=[(W+(E-W)*i/nx,S+(N-S)*j/ny,W+(E-W)*(i+1)/nx,S+(N-S)*(j+1)/ny) for i in range(nx) for j in range(ny)]
ways={}
with cf.ThreadPoolExecutor(2) as ex:
    for res in ex.map(get,bs):
        for w in res: ways[w['id']]=w
json.dump(list(ways.values()),open('osm_lanes.json','w'),ensure_ascii=False)
import collections,math
c=collections.Counter();L=collections.Counter()
for w in ways.values():
    l=sum(math.dist((a[0]*84800,a[1]*111000),(b[0]*84800,b[1]*111000)) for a,b in zip(w['g'],w['g'][1:]))
    for k,v in w['t'].items():
        if k=='highway' and v in('cycleway','busway') or k.startswith(('cycleway','busway','lanes:bus','lanes:psv','bus:lanes','psv:lanes')): c[k+'='+v[:30]]+=1;L[k+'='+v[:30]]+=l
print(len(ways));[print(k,n,round(L[k]/1000,1),'km') for k,n in c.most_common(25)]
