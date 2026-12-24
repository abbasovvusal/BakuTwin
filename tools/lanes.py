import json,math,collections as C
exec(open('jams.py').read().split('def cross')[0])
SRC={'av':['Avtosfer, 7 oktyabr 2024','https://avtosfer.az/az/avtoxeber/bakida-avtobus-zolaqlarinin-siyahisi-hansi-saatda-hansi-zolaga-girmek-olar-257354'],
'cop':['COP29 zolaqları, 2024 (hazırkı statusu təsdiqlənməyib)','https://cebheinfo.az/sosial/bakida-cop29-zolaqlarinda-herekete-icaze-verilen-kuceler-aciqlanib--siyahi_321'],
'd24':['13 dekabr 2024','https://metbuat.az/news/1514814/bu-yollarda-avtobus-zolagi-ile-bagli.html'],
's26':['18 sentyabr 2026','https://ayna.az/bakida-iki-kucede-avtobus-zolagi-yaradilir'],
'o26':['26 oktyabr 2026','https://konkret.az/bakida-avtobus-zolaqlari-ile-bagli-yenilik/'],
'm25':['AYNA, 2025-ci il (9 yanvar 2026)','https://1news.az/az/news/20260109025816894-Paytaxtda-mikromobillik-shebekesinin-uzunlugu-50-kilometre-chatdirilib-FOTO'],
'm11':['11 noyabr 2025','https://anews.az/az/read/495713/'],
'm05':['20 may 2026','https://news.milli.az/society/1329754.html'],
'm12':['14 dekabr 2026','https://report.az/infrastruktur/bakinin-daha-3-kucesinde-mikromobillik-zolaqlari-teskil-edilib'],
'm22':['22 dekabr 2026','https://report.az/infrastruktur/bakida-mikromobillik-zolaqlarinin-ehate-dairesi-genislendirilir']}
BUS={'av':['Bakı-Sumqayıt yolu','Babək prospekti','Tbilisi prospekti','Cəfər Cabbarlı küçəsi','Zivərbəy Əhmədbəyov küçəsi','Füzuli küçəsi'],
'd24':['8 Noyabr prospekti','Məhəmməd Hadi küçəsi'],'s26':['Mirzəağa Əliyev küçəsi','Abdulla Şaiq küçəsi'],'o26':['Şıxəli Qurbanov küçəsi','Neftçilər prospekti'],
'cop':['Heydər Əliyev prospekti','Xocalı prospekti','Xətai prospekti','Parlament prospekti','Bülbül prospekti','Azadlıq prospekti','Zığ - Aeroport yolu','Zığ şosesi','Salyan şosesi','Bünyad Sərdarov küçəsi','Həsən Seyidbəyli küçəsi','Şeyx Şamil küçəsi','Həsənoğlu küçəsi','Mikayıl Hüseynov küçəsi','Niyazi küçəsi','İstiqlaliyyət küçəsi','Üzeyir Hacıbəyli küçəsi','Koroğlu Rəhimov küçəsi','Mehdi Hüseyn küçəsi','Mikayıl Müşfiq küçəsi','Akademik Həsən Əliyev küçəsi','Fətəli Xan Xoyski prospekti','Teymur Elçin küçəsi','Nəriman Nərimanov prospekti']}
MIC={'m25':['Hüseyn Cavid prospekti','Xətai prospekti','İnşaatçılar prospekti','Bəxtiyar Vahabzadə küçəsi','Mirzəağa Əliyev küçəsi','Abdulla Şaiq küçəsi','Mikayıl Müşfiq küçəsi','Nəcəfqulu Rəfiyev küçəsi','İzzət Orucova küçəsi','Əbdürrəhim bəy Haqverdiyev küçəsi','Xəqani küçəsi','Şıxəli Qurbanov küçəsi'],
'm05':['Akademik Şəfaət Mehdiyev küçəsi','Vaqif prospekti','Mətbuat prospekti'],'m12':['Yusif Səfərov küçəsi','Hüseyn Rəsulbəyov küçəsi','Kövkəb Səfərəliyeva küçəsi'],'m22':['Rəşid Behbudov küçəsi','Xan Şuşinski küçəsi','Nəsib bəy Yusifbəyli küçəsi']}
alias={'Şıxəli Qurbanov küçəsi':['Şixəli Qurbanov'],'Cəfər Cabbarlı küçəsi':['Cəfər Cabbarlı']}
def mk(D):
    out=[];km=0
    for k,l in D.items():
        for n in l:
            ids=[i for x in [n]+alias.get(n,[]) for i in by.get(x,[]) if R[i]['c']<=4]
            if not ids: print('  missing',n);continue
            seen=set()
            for i in ids:
                key=frozenset((R[i]['u'],R[i]['v']))
                if key not in seen: seen.add(key);km+=sum(math.dist(a,b) for a,b in zip(P(i),P(i)[1:]))/1000
            out.append(dict(n=n,s=k,e=ids))
    print(len(out),'streets',round(km),'km');return out
json.dump(dict(src=SRC,bus=mk(BUS),micro=mk(MIC)),open('site2/data/lanes.json','w'),ensure_ascii=False,separators=(',',':'))
