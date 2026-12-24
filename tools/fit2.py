import json,sys
a,o=sys.argv[1],sys.argv[-1];cal=json.load(open(a));Rs=[json.load(open(f)) for f in sys.argv[2:-1]]
for n in Rs[0]['OBS']:
    v=sum(r['res'][n] for r in Rs)/len(Rs);m=sum(Rs[0]['OBS'][n])/2;cal[n]=round(max(.2,min(1.3,cal[n]*(m/v)**.9)),3)
json.dump(cal,open(o,'w'),ensure_ascii=False,indent=0);print(cal)
