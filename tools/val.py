import json,sys,math,collections as C
R=json.load(open('site2/data/roads.json'))
AM='''Bakı-Sumqayıt yolu|6;Binəqədi şosesi|5;Alı Mustafayev küçəsi|4;Ziya Bünyadov prospekti|6;Abbasqulu ağa Bakıxanov prospekti|1;Tbilisi prospekti|5;Əbdülvahab Salamzadə küçəsi|2;Yusif Səfərov küçəsi|6;Afiyəddin Cəlilov küçəsi|1;Heydər Əliyev prospekti|4;8 Noyabr prospekti|6;Üzeyir Hacıbəyli küçəsi|6;Neftçilər prospekti|1;Rəşid Behbudov küçəsi|4;Xətai prospekti|2;Mikayıl Müşfiq küçəsi|1;Niyazi küçəsi|1;Babək prospekti|2;Koroğlu Rəhimov küçəsi|1;Zərifə Əliyeva küçəsi|1;28 May küçəsi|1;Qara Qarayev prospekti|1;Sabunçu - Zabrat şosesi|1;Mətbuat prospekti|1'''
PM='''Bakı-Sumqayıt yolu|4;Alı Mustafayev küçəsi|2;Tbilisi prospekti|4;Əbdülvahab Salamzadə küçəsi|3;Heydər Əliyev prospekti|3;Yusif Səfərov küçəsi|4;Dənizkənarı küçəsi|3;Mikayıl Müşfiq küçəsi|3;Babək prospekti|1;Atatürk prospekti|2;Koroğlu Rəhimov küçəsi|2;Üzeyir Hacıbəyli küçəsi|4;Neftçilər prospekti|2;28 May küçəsi|4;Dilarə Əliyeva küçəsi|1;Mirzəağa Əliyev küçəsi|1;Binəqədi şosesi|2;Şəmsi Bədəlbəyli küçəsi|2;Rəşid Behbudov küçəsi|2;Abbasqulu ağa Bakıxanov prospekti|4;Ziya Bünyadov prospekti|3;Bülbül prospekti|1;Afiyəddin Cəlilov küçəsi|3;Azadlıq prospekti|2;Fətəli Xan Xoyski prospekti|1;Mirzə Qədim İrəvani küçəsi|1;Niyazi küçəsi|2;Zərifə Əliyeva küçəsi|1'''
P=lambda s:{x.split('|')[0]:int(x.split('|')[1]) for x in s.split(';')}
def run(f,L):
    D=json.load(open(f));L=P(L);by=C.defaultdict(list)
    for r,c in zip(R,D['cong']):
        if not r['n'] or r['k'] or r['c']>4: continue
        x,y=r['p'][0]/2,r['p'][1]/2
        if math.hypot(x+900,y-800)>9500: continue
        l=sum(math.dist(r['p'][i:i+2],r['p'][i+2:i+4]) for i in range(0,len(r['p'])-2,2))/2
        by[r['n']].append((c,l))
    miss=[n for n in L if n not in by]
    def sc(v):   # ən pis ~400 m-in nisbi sürəti
        v=sorted(v);s=w=0
        for c,l in v:
            q=min(l,400-w);s+=c*q;w+=q
            if w>=400: break
        return s/w
    S={n:sc(v) for n,v in by.items() if sum(l for _,l in v)>700 or n in L}
    fit=set(D['OBS'])
    def auc(pos,neg): return sum((S[a]<S[b])+.5*(S[a]==S[b]) for a in pos for b in neg)/len(pos)/len(neg)
    neg=[n for n in S if n not in L];pos=[n for n in L if n in S];h=[n for n in pos if n not in fit]
    print(f,'streets',len(S),'AUC all',round(auc(pos,neg),2),'holdout',len(h),round(auc(h,neg),2),'| listed <.5:',sum(S[n]<.5 for n in pos),'/',len(pos),'holdout',sum(S[n]<.5 for n in h),'/',len(h),'| unlisted <.5:',sum(S[n]<.5 for n in neg),'/',len(neg),'missing',miss)
    print('  low listed-not-congested:',[(n,round(S[n],2)) for n in pos if S[n]>=.5])
for a in sys.argv[1:]:
    f,p=a.split(':');run(f,AM if p=='am' else PM)
