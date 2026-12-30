"""Nachgebaute Antworten von Transitous und KVV, damit die Tests ohne Netz laufen.
Aufbau wie die echten Antworten (Stand 29.12.2026), Zeiten relativ zu jetzt."""
import random, datetime as D
from urllib.parse import urlparse, parse_qs
random.seed(4)
U = D.timezone.utc
def iso(s): return (D.datetime.now(U)+D.timedelta(seconds=s)).strftime('%Y-%m-%dT%H:%M:%SZ')
def enc(pts, pr=5):
    o=''; pa=pb=0
    for a,b in pts:
        for v,p in ((round(a*10**pr),pa),(round(b*10**pr),pb)):
            d=v-p; d=~(d<<1) if d<0 else d<<1
            while d>=32: o+=chr((32|(d&31))+63); d>>=5
            o+=chr(d+63)
        pa,pb=round(a*10**pr),round(b*10**pr)
    return o
def seg(mode,name,a,b,dep,arr,delay=0,rt=True,col=None,id=None):
    s=dict(trips=[dict(tripId=id or name+str(random.random()),displayName=name)],mode=mode,distance=1,**{'from':dict(name='Von',lat=a[0],lon=a[1])},to=dict(name='Nach',lat=b[0],lon=b[1]),
      departure=iso(dep),arrival=iso(arr),scheduledDeparture=iso(dep-delay*60),scheduledArrival=iso(arr-delay*60),realTime=rt,polyline=enc([a,((a[0]+b[0])/2,(a[1]+b[1])/2+.003),b],netz['pr']))
    if col: s['routeColor']=col
    return s
def trips():
    r=[seg('SUBURBAN','S3',(49.125,8.590),(49.1998,8.6418),-120,180,5,True,'fddd04','S3x'), seg('REGIONAL_RAIL','RE73 (15992)',(49.22,8.647),(49.306,8.64),-60,300,0,True,'ff2e17'),
       seg('REGIONAL_RAIL','S31',(49.0,8.40),(49.125,8.59),-200,500,12,True,'009993'), seg('HIGHSPEED_RAIL','ICE 75',(49.1,8.5),(49.4,8.67),-100,200,2),
       seg('BUS','107',(49.21,8.65),(49.22,8.66),-20,100,0,True,None,'dupA'), seg('BUS','107',(49.2102,8.6501),(49.2201,8.6601),-20,100,0,False,None,'dupB'),
       seg('COACH','FlixBus 1',(49.2,8.6),(49.3,8.6),-20,100), seg('SUBURBAN','S9',(49.23,8.40),(49.24,8.42),-20,400), seg('TRAM','RNV 5',(49.41,8.69),(49.43,8.69),-20,100,3,True,'00965e')]
    for i in range(130):
        t=random.random()<.4; la,lo=(random.uniform(48.98,49.04),random.uniform(8.33,8.47)) if random.random()<.5 else (random.uniform(49.37,49.5),random.uniform(8.45,8.72))
        r.append(seg('TRAM' if t else 'BUS',str(random.randint(1,9) if t else random.randint(20,80)),(la,lo),(la+random.uniform(-.008,.008),lo+random.uniform(-.01,.01)),-60,90,random.choice([0,0,0,1,3,7,14]),random.random()<.8,random.choice(['e30613','0069b9','ffcc00','86bc24']) if t else None))
    return r
def st(name,la,lo,arr,delay,tr='1',c=False): return dict(name=name,lat=la,lon=lo,arrival=iso(arr),departure=iso(arr+30),scheduledArrival=iso(arr-delay*60),scheduledDeparture=iso(arr+30-delay*60),track=tr,scheduledTrack='1',cancelled=c)
def trip(id=''):
    if id.startswith('133'):   # Bus nur in eine Richtung: Mingolsheim West, Kronau, Östringen
        S=[st('Mingolsheim West',49.2196,8.60,-600,0),st('Bad Schönborn-Kronau',49.2196,8.6471,1470,0),st('Östringen',49.30,8.90,2400,0)]
        return dict(legs=[dict(mode='BUS',**{'from':S[0]},to=S[-1],intermediateStops=S[1:-1],headsign='Östringen',tripTo=S[-1],displayName='133',realTime=False,cancelled=False,legGeometry=dict(points=enc([(s['lat'],s['lon']) for s in S],6),precision=6))])
    S=[st('Karlsruhe Hbf',48.9935,8.402,-1500,0),st('Karlsruhe-Durlach',49.002,8.46,-1200,2),st('Weingarten (Baden)',49.059,8.521,-700,4,'1b'),st('Bruchsal',49.1249,8.5903,-120,5),st('Ubstadt-Weiher',49.165,8.62,60,5,'1',True),st('Bad Schönborn Süd',49.1998,8.6418,180,5),st('Bad Schönborn-Kronau',49.2196,8.6471,360,5),st('Heidelberg, Hauptbahnhof',49.4039,8.6755,1500,4)]
    return dict(legs=[dict(mode='SUBURBAN',**{'from':S[0]},to=S[-1],intermediateStops=S[1:-1],headsign='Weingarten Hbf',tripTo=S[-1],routeColor='fddd04',displayName='S3',agencyName='DB Regio AG Mitte Region Südwest',realTime=True,cancelled=False,legGeometry=dict(points=enc([(s['lat'],s['lon']) for s in S],6),precision=6))])
def ende(n): la,lo={'Karlsruhe Hauptbahnhof':(48.9935,8.4022),'Heidelberg, Hauptbahnhof':(49.4039,8.6755)}.get(n,(49.2,8.6)); return dict(name=n,lat=la,lon=lo)
def times():
    def e(m,n,h,dep,delay,rt=True,tr='1',c=False,col=None,id=None):
        p=st('X',49.2196,8.6471,dep-30,delay,tr,c); return dict(place=p,mode=m,realTime=rt,headsign=h,displayName=n,routeColor=col,tripId=id or n+h+str(dep),cancelled=c,tripFrom=ende({'Heidelberg, Hauptbahnhof':'Karlsruhe Hauptbahnhof','Karlsruhe Hauptbahnhof':'Heidelberg, Hauptbahnhof'}.get(h,'Anfang')),tripTo=ende(h))
    return dict(stopTimes=[e('SUBURBAN','S3','Bruchsal',5500,0,col='fddd04'),e('SUBURBAN','S3','Heidelberg, Hauptbahnhof',240,5,col='fddd04',id='S3x'),e('SUBURBAN','S2','Karlsruhe Hauptbahnhof',900,0,tr='2',col='1575c5'),e('SUBURBAN','S3','Karlsruhe Hauptbahnhof',900,0,tr='2',col='fddd04'),e('BUS','133','Östringen <b>x</b>',1500,0,False,''),e('SUBURBAN','S3','Mannheim Hbf',2000,0,c=True,col='fddd04'),e('TRAM','S11','S11 Ittersbach Rathaus',300,2,id='zz',col='00975f'),e('TRAM','S11','S11 Ittersbach Rathaus',420,2,id='zz',col='00975f'),e('SUBURBAN','S3','Germersheim',5000,14,col='fddd04')])
def msg(t,lines,h='<p><strong>Linie(n):</strong> 3<br />Ersatz&uuml;bergang</p><script>alert(1)</script>',**k): return dict(id=t,timestamps=dict(creation=iso(-9999),validity=[k or dict({'from':iso(-9999)},isOpenEnd=True)]),infoLinks=[dict(subtitle=t,htmlText=h)],affected=dict(lines=[dict(number=l) for l in lines]))
KV=dict(infos=dict(current=[msg('Daxlanden: Ersatzverkehr',['3']),msg('Baden-Baden: Umleitung',['201','X45']),msg('Weingarten: Umleitung',['590','599'],**{'from':iso(-99),'to':iso(9e5)})]))
KRON=(49.2196,8.6471);PL={'de-DELFI_de:08215:1863':('Bad Schönborn-Kronau',KRON),'de-DELFI_de:08212:90':('Karlsruhe Hauptbahnhof',(48.9935,8.4022)),'de-DELFI_de:08221:1160':('Heidelberg, Hauptbahnhof',(49.4039,8.6755)),'de-DELFI_de:08226:4252':('Wiesloch-Walldorf, Bahnhof',(49.2910,8.6642))}
def leg(m,n,A,B,s,e,delay=0,rt=True,id=None,tr='2',col=None,c=False):
    a=dict(name=A[0],lat=A[1][0],lon=A[1][1]);b=dict(name=B[0],lat=B[1][0],lon=B[1][1])
    if id: a.update(track=tr,scheduledTrack='2',cancelled=False); b.update(track='7',scheduledTrack='7',cancelled=False)
    l=dict(mode=m,**{'from':a},to=b,duration=e-s,startTime=iso(s),endTime=iso(e),scheduledStartTime=iso(s-delay*60),scheduledEndTime=iso(e-delay*60),realTime=rt,cancelled=c,legGeometry=dict(points=enc([A[1],B[1]],6),precision=6))
    if id: l.update(tripId=id,displayName=n,headsign=n+' '+B[0],routeColor=col,intermediateStops=[dict(name='x')]*3)
    else: l['distance']=(e-s)*1.1
    return l
def plan(q):
    log.append(str(q)); f=q['fromPlace'][0]; to=q['toPlace'][0]
    A=PL.get(f,('START',tuple(map(float,f.split(','))) if ',' in f else (0,0))); B=PL.get(to,('END',tuple(map(float,to.split(','))) if ',' in to else (49,8.4)))
    off=0
    if 'time' in q: off=(D.datetime.strptime(q['time'][0][:19],'%Y-%m-%dT%H:%M:%S').replace(tzinfo=U)-D.datetime.now(U)).total_seconds()
    I=[]
    if A[0]!='START' and B[0]!='END':
        for i in range(3):
            I.append([leg('SUBURBAN','S3',A,B,off+600+i*1800,off+2500+i*1800,1 if i==0 else 0,True,f's3{i}{round(off,-2)}',col='fddd04',tr='1' if i==1 else '2',c=i==2)])
            I.append([leg('REGIONAL_RAIL','RE73 (15995)',A,B,off+1500+i*1800,off+2900+i*1800,0,True,f're{i}{round(off,-2)}',col='ff2e17')])
        I.append([leg('REGIONAL_RAIL','S31',A,('Bruchsal',(49.125,8.59)),off+500,off+1000,0,False,'x1',col='009993'),leg('REGIONAL_RAIL','S32',('Bruchsal',(49.125,8.59)),B,off+1300,off+2950,0,True,'x2',col='009993')])
    else:
        K=('Bad Schönborn-Kronau',KRON);H2=('Heidelberg, Hauptbahnhof',(49.4039,8.6755));Alt=('Heidelberg, Altstadt',(49.412,8.71))
        for i in range(2):
            b=off+300+i*1800; w,um=((120,180),(300,360))[i]
            I.append([leg('WALK','',A,K,b,b+540),leg('REGIONAL_RAIL','RE73 (15968)',K,H2,b+540,b+1400,0,True,f'p{i}{round(off,-2)}',col='ff2e17'),{**leg('WALK','',H2,H2,b+1400,b+1400+w),'distance':(130,62)[i]},leg('SUBURBAN','S7',H2,Alt,b+1400+um,b+1900,0,i>0,f'q{i}',col='f79837'),leg('WALK','',Alt,B,b+1900,b+2800)])
    return dict(itineraries=[dict(id=str(n),duration=0,startTime=l[0]['startTime'],endTime=l[-1]['endTime'],transfers=len([x for x in l if 'tripId' in x])-1,legs=l) for n,l in enumerate(I)],direct=[])
netz={'da':True,'pr':5}; H={'Access-Control-Allow-Origin':'*'}; log=[]
def route(r):
    u=r.request.url
    if u[:5] in('file:','data:'): return r.continue_()
    if 'transitous' in u or 'kvv-efa' in u: log.append(u)
    if not netz['da']: return r.abort()
    p=urlparse(u).path
    if 'kvv-efa' in u: return r.fulfill(json=KV,headers=H)
    if p.endswith('map/trips'): netz['pr']=int(parse_qs(urlparse(u).query)['precision'][0]); return r.fulfill(json=trips(),headers=H)
    if p.endswith('/plan'): return r.fulfill(json=plan(parse_qs(urlparse(u).query)),headers=H)
    if p.endswith('/trip'): return r.fulfill(json=trip(parse_qs(urlparse(u).query)['tripId'][0]),headers=H)
    if p.endswith('stoptimes'): return r.fulfill(json=times(),headers=H)
    if p.endswith('map/stops'): return r.fulfill(json=[dict(name='Mingolsheim Bahnhof',stopId='a',parentId='pa',lat=49.2196,lon=8.6475,modes=['BUS'])],headers=H)
    if p.endswith('geocode'): return r.fulfill(json=[dict(type='STOP',name='Kronau Ortsmitte',id='k1',lat=49.22,lon=8.63,modes=['BUS'],areas=[dict(name='Kronau',default=True)]),dict(name='München',id='m',lat=48.1,lon=11.5,modes=['BUS'],type='STOP'),dict(type='PLACE',name='Schloss Heidelberg',lat=49.4106,lon=8.7153,areas=[dict(name='Heidelberg',default=True)])],headers=H)
    return r.abort()
