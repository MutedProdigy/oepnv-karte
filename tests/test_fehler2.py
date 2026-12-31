"""Je ein Test für die 17 Fehler aus der zweiten Durchsicht vom 30.12.2026, mit nachgebauten Daten.

Ausführen:  python3 build.py && .venv/bin/python tests/test_fehler2.py [andere/index.html]
Mit einer älteren Fassung als Argument lässt sich zeigen, dass die Tests dort anschlagen.
"""
import math
import re
from datetime import datetime, timezone
import attrappe as A
from werkzeug import Lauf

lauf = Lauf(); fall = lauf.fall; json = lauf.json; x = lauf.x
KRON = ('Bad Schönborn-Kronau', A.KRON); KA = ('Karlsruhe Hauptbahnhof', (48.9935, 8.4022)); BR = ('Bruchsal', (49.125, 8.59))
plan = lambda L: dict(itineraries=[dict(startTime=l[0]['startTime'], endTime=l[-1]['endTime'], legs=l) for l in L], direct=[])
sek = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
zeit = lambda t: datetime.fromtimestamp(t, timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
an = lambda p, q: p.get_attribute(q, 'aria-pressed') == 'true'
# Merkt sich, wo Schilder auf der Karte zuletzt gezeichnet wurden
WO = """()=>{window.Wo={};const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,x,y){Wo[t]=[x,y];return f.call(this,t,x,y)}}"""
# Breite, Länge und Zoomstufe in der Kartenmitte, aus den Kartenbildern gelesen
MITTE = """()=>{const m=document.querySelector('#map').getBoundingClientRect(),X=m.x+m.width/2,Y=m.y+m.height/2;let b=null;
for(const i of document.querySelectorAll('.leaflet-tile-container img')){const r=i.getBoundingClientRect();if(r.x<=X&&r.right>X&&r.y<=Y&&r.bottom>Y){const p=i.src.split('/').slice(-3).map(s=>parseInt(s));if(!b||p[0]>=b[0])b=[...p,(X-r.x)/r.width,(Y-r.y)/r.height]}}
const[z,y,x,fx,fy]=b,n=2**z;return[Math.atan(Math.sinh(Math.PI*(1-2*(y+fy)/n)))*180/Math.PI,(x+fx)/n*360-180,z]}"""

def stueck(n, a, b, ab, an, mode='SUBURBAN', id=None):
    return lambda: {**A.seg(mode, n, a, b, ab, an, col='112233', id=id or n), 'polyline': A.enc([a, b], A.netz['pr'])}
def fahrten(*S):
    def antwort(r): A.genau(r.request.url); json(r, [s() for s in S])
    return antwort
def folge(auf, **k):
    """Seite mit einer S1, nah herangezoomt und angetippt: Die Karte folgt ihr."""
    M = (49.29, 8.54 - 2 / 72.6); O = (49.29, 8.54 + 18 / 72.6)
    p = auf(wege={'**/map/trips?*': fahrten(stueck('S1', M, O, -120, 1080)), **k.pop('wege', {})}, **k); p.evaluate(WO)
    for _ in range(4): p.klick('.leaflet-control-zoom-in', 450)
    p.wait_for_timeout(900); p.mouse.click(*p.evaluate('Wo.S1')); p.wait_for_timeout(1500)
    for _ in range(2): p.klick('.leaflet-control-zoom-in', 900)
    return p

@fall('1 Gewählte Verbindung bleibt nach der Abfahrt bis zur Ankunft')
def _(auf):
    fest = [[A.leg('SUBURBAN', 'S3', KRON, BR, o, o + 180, 0, True, f'a{o}'), A.leg('SUBURBAN', 'S32', BR, KA, o + 300, o + 480, 0, True, f'b{o}')] for o in (150, 1500, 3000)]
    jetzt = {'t': sek(fest[0][0]['startTime']) - 150}; spaet = {'min': 0}
    def fahrt(r):   # Einzelfahrt: dieselben Halte, die zweite Fahrt mit wachsender Verspätung
        l = next(l for f in fest for l in f if l['tripId'] in r.request.url); d = spaet['min'] * 60 if l['tripId'][0] == 'b' else 0
        def h(o, feld): t = sek(l[feld]); return dict(name=o['name'], lat=o['lat'], lon=o['lon'], arrival=zeit(t + d), departure=zeit(t + d), scheduledArrival=l[feld], scheduledDeparture=l[feld], track='9', scheduledTrack='7')
        json(r, dict(legs=[{**l, 'from': h(l['from'], 'startTime'), 'to': h(l['to'], 'endTime'), 'intermediateStops': []}]))
    p = auf(uhr=True, wege={'**/v6/plan?*': lambda r: json(r, plan([f for f in fest if sek(f[0]['startTime']) > jetzt['t']])), '**/v6/trip?*': fahrt})
    p.klick('#svE [data-k] >> nth=0'); assert 'Bruchsal' in x(p, '#svE .v.an'); spaet['min'] = 4
    for _ in range(9): jetzt['t'] += 30; p.vor(30)
    e = x(p, '#svE .v.an'); assert p.locator('#svE .v').count() == 3 and 'unterwegs' in e and 'Bruchsal' in e and '+4' in e and 'Gleis 9' in e, e
    for _ in range(27): jetzt['t'] += 30; p.vor(30)   # Ankunft nach 14,5 min, aufgeräumt wird beim nächsten Abruf bis zu 2 min später
    assert not p.locator('#svE .v.an').count() and p.locator('#svE .v').count() == 2, x(p, '#svE')

@fall('2 Fahrtfenster nennt immer den richtigen nächsten Halt')
def _(auf):
    B = [0]
    def fahrt(r):
        j = A.trip('S3x'); l = j['legs'][0]
        def h(k): t = zeit(B[0] + k * 60); return dict(name=f'Halt{k}', lat=49.2 + k / 100, lon=8.6, arrival=t, departure=t, scheduledArrival=t, scheduledDeparture=t)
        H = [h(k) for k in range(-2, 12)]; l.update({'from': H[0], 'to': H[-1]}, intermediateStops=H[1:-1], realTime=True); json(r, j)
    p = auf(uhr=True, wege={'**/v6/trip?*': fahrt}); B[0] = int(p.evaluate('Date.now()/1000')) // 60 * 60; p.klick('#tabs [data-t=ab]'); p.klick('#tafel [data-t] >> nth=0', 600); falsch = []
    for _ in range(26):
        p.vor(5); t = p.evaluate('Date.now()/1000') - B[0]
        if 2 < t % 60 < 58 and int(re.search(r'nächster Halt Halt(-?\d+)', x(p, '#fahrt'))[1]) != math.ceil(t / 60): falsch.append(round(t % 60))
    assert not falsch, falsch; p.focus('#zu'); p.vor(65); assert p.evaluate('document.activeElement.id') == 'zu'

@fall('3 Haltestelle neben einem Fahrzeug lässt sich antippen, das Schild auch')
def _(auf):
    s = (49.2125, 8.6530); g = (49.2125, 8.6530 + 18 * 3.12 / 72650)
    p = auf(wege={'**/map/trips?*': fahrten(stueck('S1', (49.2125, 8.70), g, -200, -20)), '**/map/stops?*': lambda r: json(r, [dict(name='Testhalt', stopId='t', lat=s[0], lon=s[1], modes=['BUS'])])}); p.evaluate(WO); p.klick('#ort', 2300)
    h, f = p.evaluate('Wo.H'), p.evaluate('Wo.S1'); assert 14 < math.dist(h, f) < 22, (h, f); p.mouse.click(*h); p.wait_for_timeout(700); assert p.locator('#fahrt').is_hidden() and an(p, '#lw')
    p.klick('#lw', 900); p.klick('#ort', 1800); f = p.evaluate('Wo.S1'); p.mouse.click(f[0] - 6, f[1]); p.wait_for_timeout(700); assert p.locator('#fahrt').is_visible()

@fall('4 Gestörte Haltestellen werden beim Folgen nicht jede Sekunde angefragt')
def _(auf):
    n = []; p = folge(auf, wege={'**/map/stops?*': lambda r: (n.append(1), r.abort())}); assert an(p, '#folgen') and n; n.clear(); p.wait_for_timeout(7000); assert len(n) <= 1, len(n)

@fall('5 Linienfilter sagt weit draußen, dass Busse und Trams fehlen')
def _(auf):
    p = auf()
    for _ in range(2): p.klick('.leaflet-control-zoom-out', 1000)
    p.fill('#nur', '5'); p.wait_for_timeout(1500); e = x(p, '#hinweis'); assert 'nicht gefunden' in e and 'beim Heranzoomen' in e and 'fährt gerade nicht' not in e, e

@fall('6 Abschnitte mit 0 Minuten: wartet am richtigen Halt und fährt ohne Sprung')
def _(auf):
    M = [(49.29, 8.54 + k * .004) for k in range(4)]; B = [0]   # Halte M0..M3, je 290 m
    def antwort(r):
        A.genau(r.request.url); S = []
        for a, b, ab, an_ in ((0, 1, -120, -60), (2, 3, 60, 120), (1, 2, 60, 60)):   # M1 bis M2 dauert laut Plan 0 min
            s = stueck('S1', M[a], M[b], 0, 0)(); s.update({f: zeit(B[0] + (ab if 'ep' in f else an_)) for f in ('departure', 'scheduledDeparture', 'arrival', 'scheduledArrival')}); S.append(s)
        json(r, S)
    p = auf(uhr=True, wege={'**/map/trips?*': antwort}); B[0] = math.ceil(p.evaluate('Date.now()/1000') / 60) * 60; p.evaluate(WO)
    for _ in range(4): p.klick('.leaflet-control-zoom-in', 200); p.vor(1)
    B[0] = math.ceil(p.evaluate('Date.now()/1000') / 60) * 60; bis = lambda t: p.vor(max(0, B[0] + t - p.evaluate('Date.now()/1000')))
    bis(5); p.vor(56); a = p.evaluate('Wo.S1'); R = []   # nach dem Abruf zur Sekunde 50 gelten die neuen Zeiten
    while p.evaluate('Date.now()/1000') < B[0] + 118: p.vor(3); R.append(p.evaluate('Wo.S1')[0])
    W = [b - a_ for a_, b in zip(R, R[1:])]; gesamt = R[-1] - a[0]; assert gesamt > 20 and max(W) < gesamt * .35 and R[0] - a[0] < gesamt * .3, (a, R)

@fall('7 Übersicht verschluckt keine Bahn der Gegenrichtung')
def _(auf):
    A1 = (49.2100, 8.6000); B1 = (49.2120, 8.6010)   # 230 m auseinander, beide Richtungen fahren zur selben Minute ab
    p = auf(wege={'**/map/trips?*': fahrten(stueck('S1', A1, B1, -20, 100, id='hin'), stueck('S1', B1, A1, -20, 100, id='her'))}); assert x(p, '#lage').startswith('2 Fahrten'), x(p, '#lage')

@fall('8 Neue Haltestelle: Karte springt nicht zur alten zurück')
def _(auf):
    p = auf(wege={'**/v6/stoptimes?*': lambda r: r.abort() if '08212' in r.request.url and 'window' in r.request.url else A.route(r)}); p.klick('#tabs [data-t=ab]'); p.klick('#favs button >> nth=0', 2400); p.klick('#tafel [data-t] >> nth=0', 1500); assert p.locator('#fahrt').is_visible()
    p.klick('#favs button >> nth=2', 2600); m = p.evaluate(MITTE); assert math.dist(m[:2], (48.9935, 8.4022)) < .03 and m[2] >= 12, m

@fall('9 Verkehrsmittel umschalten lässt den Ausschnitt stehen')
def _(auf):
    p = auf(); p.klick('#tabs [data-t=ab]'); p.klick('#favs button >> nth=0', 2200)
    for _ in range(3): p.klick('.leaflet-control-zoom-in', 500)
    p.wait_for_timeout(600); a = p.evaluate(MITTE); p.klick('[data-a=tram]', 1600); b = p.evaluate(MITTE); assert b[2] == a[2] and math.dist(a[:2], b[:2]) < .002 and an(p, '#lw'), (a, b)
    p.klick('#tafel [data-t] >> nth=0', 1300); p.klick('[data-a=tram]', 1000); assert p.locator('#fahrt').is_visible(), 'Fahrt geschlossen'

@fall('10 Handy quer: Karte neben der Liste')
def _(auf):
    for b, h in ((844, 390), (932, 430), (667, 375)):
        p = auf(breite=b, hoehe=h); m, a = p.locator('#map').bounding_box(), p.locator('aside').bounding_box()
        assert m['height'] > h * .95 and m['width'] > b * .5 and a['x'] + a['width'] <= m['x'] + 1 and a['height'] > h * .7 and p.evaluate('document.documentElement.scrollWidth') <= b, (b, h, m, a)
    p = auf(); m = p.locator('#map').bounding_box(); assert m['width'] == 390 and m['y'] == 0

@fall('11 Routenergebnis schließt kein geöffnetes Fahrzeug')
def _(auf):
    halt = []; p = auf(wege={'**/map/trips?*': fahrten(stueck('S1', (49.29, 8.53), (49.29, 8.56), -300, 900)), '**/v6/plan?*': lambda r: halt.append(r) if '08215' not in r.request.url.split('toPlace')[0] else A.route(r)}); p.evaluate(WO)
    p.klick('#tabs [data-t=ro]'); p.fill('#nach', 'Schloss'); p.wait_for_timeout(700); p.klick('#nachL button >> nth=-1', 700); assert halt; p.mouse.click(*p.evaluate('Wo.S1')); p.wait_for_timeout(1000); assert p.locator('#fahrt').is_visible()
    [A.route(r) for r in halt]; p.wait_for_timeout(1000); assert p.locator('#fahrt').is_visible() and an(p, '#folgen') and p.locator('#roE .v').count() and not p.locator('#roE .v.an').count()

@fall('12 Mit Enter gewählte Ziele werden gemerkt')
def _(auf):
    p = auf(); p.klick('#tabs [data-t=ro]'); p.klick('#nach', 50); p.keyboard.type('Schloss'); p.keyboard.press('Enter'); p.wait_for_timeout(1300); z = p.evaluate("JSON.parse(localStorage['oepnv-ziele']||'[]').map(z=>z.name)"); assert z == [p.input_value('#nach')], z

@fall('13 Spätere Abfahrten lassen sich nachladen')
def _(auf):
    N = []
    def tafel(r):
        n = int(re.search(r'[?&]n=(\d+)', r.request.url)[1]); N.append(n); json(r, dict(stopTimes=[A.stopp('BUS', str(k), 'Ziel', 120 + 60 * k, 0) for k in range(min(n, 70))]))
    p = auf(uhr=True, wege={'**/v6/stoptimes?*': tafel}); p.klick('#tabs [data-t=ab]'); Z = lambda: p.locator('#tafel [data-t]').count(); assert Z() == 18; p.klick('#spaeter', 600); assert Z() == 40, Z()
    p.vor(65); assert Z() >= 38, 'Auffrischen setzt zurück'; p.klick('#spaeter', 600); assert Z() > 60 and not p.locator('#spaeter').count(), (Z(), N)
    p.klick('#favs button >> nth=1', 700); assert Z() == 18, Z()

@fall('14 Gemerkte Haltestellen behalten ihren Ort')
def _(auf):
    ort = lambda o, la, lo, i: dict(type='STOP', name='Rathaus', id=i, lat=la, lon=lo, modes=['BUS'], areas=[dict(name=o, default=True)])
    p = auf(wege={'**/v1/geocode?*': lambda r: json(r, [ort('Berlin', 52.52, 13.41, 'b'), ort('Stuttgart', 48.77, 9.18, 's')]), '**/map/stops?*': lambda r: json(r, [dict(name='Rathaus', stopId='k', lat=48.771, lon=9.181, modes=['BUS'])] if '9.1' in r.request.url else [])}); p.klick('#tabs [data-t=ab]')
    for i in (0, 1): p.fill('#suche', 'Rathaus'); p.wait_for_timeout(700); p.klick(f'#treffer button >> nth={i}', 900); p.klick('#merk', 200)
    F = p.locator('#favs button').all_inner_texts()[-2:]; assert F == ['Rathaus, Berlin', 'Rathaus, Stuttgart'] and x(p, '#hname') == 'Rathaus, Stuttgart', F
    p.reload(); p.wait_for_timeout(900); p.klick('#tabs [data-t=ab]'); assert x(p, '#hname') == 'Rathaus, Stuttgart' and p.locator('#favs button').all_inner_texts()[-2:] == F

@fall('15 Gleiche Linie in zwei Städten bekommt ihren eigenen Weg')
def _(auf):
    def st(r):
        s, la, lo = ('X', 48.99, 8.40) if '08212' in r.request.url else ('Y', 49.22, 8.65)
        json(r, dict(stopTimes=[dict(e, displayName='1', tripId=s + str(i), tripFrom=dict(name='Hauptbahnhof', lat=la, lon=lo), tripTo=dict(name='Klinikum', lat=la + .03, lon=lo)) for i, e in enumerate(A.times()['stopTimes'][:2])]))
    p = auf(wege={'**/v6/stoptimes?*': st}); p.klick('#tabs [data-t=ab]'); W = lambda: [l for l in A.log if 'v6/trip?' in l]; A.log.clear(); p.klick('#favs button >> nth=0', 1500); assert len(W()) == 1; A.log.clear(); p.klick('#favs button >> nth=2', 1500); assert len(W()) == 1 and 'tripId=X' in W()[0], W()

@fall('16 Nicht abrufbare Fahrt wird von selbst nachgeladen')
def _(auf):
    p = auf(uhr=True); p.route('**/v6/trip?*', lambda r: r.abort()); p.klick('#tabs [data-t=ab]'); p.klick('#tafel [data-t] >> nth=0', 600); assert 'nicht abrufbar' in x(p, '#fahrt'); p.unroute('**/v6/trip?*'); p.vor(70); assert 'nächster Halt' in x(p, '#fahrt') and p.locator('#fahrt li').count(), x(p, '#fahrt')

@fall('17 Leere Liste unter „Strecken“ ohne unpassenden Rat')
def _(auf):
    p = auf(wege={'**/v6/plan?*': lambda r: json(r, plan([]))}); e = x(p, '#svE'); assert 'Zurzeit keine Verbindung' in e and 'Fernzüge' not in e, e
    p.klick('#tabs [data-t=ro]'); p.fill('#nach', 'Schloss'); p.wait_for_timeout(700); p.klick('#nachL button >> nth=-1', 900); assert 'Fernzüge zulassen' in x(p, '#roE'), x(p, '#roE')

@fall('Zoom mit zwei Fingern beendet das Folgen nicht')
def _(auf):
    p = folge(auf); cd = p.context.new_cdp_session(p); cd.send('Emulation.setTouchEmulationEnabled', dict(enabled=True, maxTouchPoints=5)); X, Y = 150, 170; z = p.evaluate(MITTE)[2]
    T = lambda art, *q: cd.send('Input.dispatchTouchEvent', dict(type=art, touchPoints=[dict(x=u, y=v, id=i) for i, (u, v) in enumerate(q)])); T('touchStart', (X - 20, Y), (X + 20, Y))
    for k in range(1, 16): T('touchMove', (X - 20 - 4 * k, Y), (X + 20 + 4 * k, Y)); p.wait_for_timeout(16)
    T('touchEnd'); m = p.locator('#map').bounding_box(); abstand = lambda: math.dist(p.evaluate('Wo.S1'), (m['width'] / 2, m['height'] / 2))
    for _ in range(16):   # auf langsamen Rechnern braucht die Karte länger, bis sie wieder mittig steht
        p.wait_for_timeout(500)
        if p.evaluate(MITTE)[2] > z and abstand() < 40: break
    assert an(p, '#folgen') and p.evaluate(MITTE)[2] > z and abstand() < 40, (an(p, '#folgen'), z, p.evaluate(MITTE), abstand())

lauf.los()
