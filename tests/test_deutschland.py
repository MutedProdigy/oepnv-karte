"""Prüft, was für ganz Deutschland gilt: Zoomstufen, Suche nahe der Karte, große Bahnhöfe, Liniennamen.

Ausführen:  python3 build.py && .venv/bin/python tests/test_deutschland.py
"""
import re
from datetime import datetime
from urllib.parse import parse_qs, urlparse
import attrappe as A
from werkzeug import Lauf

lauf = Lauf(); fall = lauf.fall; json = lauf.json; x = lauf.x
stufen = lambda: [int(parse_qs(urlparse(l).query)['zoom'][0]) for l in A.log if 'map/trips' in l]
arten = lambda p: dict(zip(('bahn', 'tram', 'bus', 'fern'), [b.split('\n')[0].strip() for b in p.locator('#arten button b').all_inner_texts()]))

@fall('Weit draußen nur Züge, mit Strich und Hinweis')
def _(auf):
    p = auf(); assert stufen() == [11] and '–' not in arten(p).values(), (stufen(), arten(p)); A.log.clear()
    p.klick('.leaflet-control-zoom-out', 1300); assert stufen() == [8] and arten(p)['bus'] == arten(p)['tram'] == '–' != arten(p)['bahn'] and 'beim Heranzoomen' in x(p, '#hinweis'), (stufen(), arten(p), x(p, '#hinweis'))
    for _ in range(3): p.klick('.leaflet-control-zoom-out', 1200)
    assert stufen()[-1] == 6 and arten(p)['bahn'] == '–' and arten(p)['fern'] == '1', (stufen(), arten(p))
    for _ in range(4): p.klick('.leaflet-control-zoom-in', 1200)
    assert stufen()[-1] == 11 and '–' not in arten(p).values(), (stufen(), arten(p))

@fall('Je weiter draußen, desto gröber die Linien')
def _(auf):
    g = lambda: [int(re.search(r'precision=(\d)', l)[1]) for l in A.log if 'map/trips' in l]
    p = auf(); assert g() == [3], g()
    for _ in range(3): p.klick('.leaflet-control-zoom-out', 1200)
    assert g()[-1] == 2, g()
    for _ in range(6): p.klick('.leaflet-control-zoom-in', 1100)
    assert g()[-1] == 5 and sorted(g()[3:]) == g()[3:], g()

@fall('Suche richtet sich nach der Karte und trennt gleiche Namen')
def _(auf):
    ort = lambda n, o, la, lo, i: dict(type='STOP', name=n, id=i, lat=la, lon=lo, modes=['BUS'], areas=[dict(name=o, default=True)])
    p = auf(wege={'**/v1/geocode?*': lambda r: json(r, [ort('Rathaus', 'Berlin', 52.52, 13.41, 'b'), ort('Rathaus', 'Stuttgart', 48.77, 9.18, 's'), ort('Rathaus', 'Berlin', 52.6, 13.3, 'b2'), ort('Rathaus', 'Chur', 46.0, 9.5, 'c')])})
    p.klick('#tabs [data-t=ab]'); p.fill('#suche', 'Rathaus'); p.wait_for_timeout(700); assert p.locator('#treffer button').all_inner_texts() == ['Rathaus Berlin', 'Rathaus Stuttgart'], p.locator('#treffer button').all_inner_texts()
    p.klick('#treffer button >> nth=0', 1200); p.klick('#lw', 900); B = []; p.on('request', lambda r: B.append(r.url)); p.fill('#suche', 'Rathaus'); p.wait_for_timeout(700)
    assert any(re.search(r'place=52\.5\d,13\.4\d&placeBias=3', u) for u in B), B

@fall('Großbahnhof mit Stichproben, sonst ganzer Tag')
def _(auf):
    def viel(r):
        q = parse_qs(urlparse(r.request.url).query); t = A.times(); B.append((q.get('window', [''])[0], q.get('time', [''])[0]))
        json(r, dict(stopTimes=t['stopTimes'] * (40 if q.get('window') == ['3600'] else 1)))
    B = []; p = auf(wege={'**/v6/stoptimes?*': viel}); p.klick('#tabs [data-t=ab]'); B.clear(); p.klick('#favs button >> nth=0', 1500)
    F = [b for b in B if b[0]]; assert [f[0] for f in F] == ['3600'] * 4, F; S = {datetime.fromisoformat(f[1].replace('Z', '+00:00')).astimezone(lauf.BERLIN).hour for f in F}; assert S == {7, 12, 17, 22}, S
    assert 'ab hier (Werktag)' in x(p, '#hinweis')

@fall('Linienwege laden am großen Bildschirm die Umgebung mit allen Verkehrsmitteln')
def _(auf):
    def weit(r): j = A.trip('S3x'); l = j['legs'][0]; l['legGeometry']['points'] = A.enc([(48.72, 8.1), A.KRON, (49.74, 9.2)], 6); json(r, j)
    p = auf(breite=1700, hoehe=1000, wege={'**/v6/trip?*': weit}); p.klick('#tabs [data-t=ab]'); A.log.clear(); p.klick('#favs button >> nth=0', 2600); assert sorted(stufen()) == [8, 11] and '–' not in arten(p).values(), (stufen(), arten(p))
    A.log.clear(); p.klick('#lw', 1700); assert set(stufen()) <= {11} and '–' not in arten(p).values(), (stufen(), arten(p))

@fall('Linienfilter zoomt um die Stelle heraus und meldet fehlende Linien')
def _(auf):
    p = auf(); p.klick('#ort', 1600); p.fill('#nur', 'S31'); p.wait_for_timeout(2300); assert x(p, '#lage').startswith('1 Fahrt'), x(p, '#lage')
    p.fill('#nur', 'U99'); p.wait_for_timeout(2300); assert 'Linie U99 fährt gerade nicht' in x(p, '#hinweis'), x(p, '#hinweis')

@fall('Kartensprung kommt auch während einer Zoom-Animation an')
def _(auf):
    stufe = lambda p: p.evaluate("Math.max(...[...document.querySelectorAll('.leaflet-tile-container')].filter(c=>c.children.length).map(c=>+c.children[0].src.split('/').at(-3)))")
    p = auf(); p.klick('#tabs [data-t=ab]'); p.klick('#favs button >> nth=0', 1500); p.klick('#lw', 60); p.klick('#ort', 1500); assert stufe(p) == 15, stufe(p)

@fall('Liniennamen aufgeräumt, Schwebebahn erkannt, Namenloses weggelassen')
def _(auf):
    def trips(r): A.genau(r.request.url); json(r, [A.seg(m, n, (49.2 + i / 50, 8.5), (49.21 + i / 50, 8.52), -100, 200) for i, (m, n) in enumerate((('LONG_DISTANCE', 'EIC 246 Berlin-Warszawa-Express (Ex01)'), ('OTHER', '60'), ('OTHER', '?'), ('FERRY', 'FÄ1'), ('BUS', 'Lufthansa Express Bus'), ('HIGHSPEED_RAIL', 'TGV INOUI 5537')))])
    p = auf(wege={'**/map/trips?*': trips}); a = arten(p); assert a == dict(bahn='0', tram='1', bus='2', fern='2'), a
    for n in ('EIC 246', 'TGV 5537', 'Schwebebahn', 'FÄ1', 'Lufthansa E…'): p.fill('#nur', n); p.wait_for_timeout(80); assert x(p, '#lage').startswith('1 Fahrt'), (n, x(p, '#lage'))

lauf.los()
