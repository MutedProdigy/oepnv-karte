"""Je ein Test für die Fehler aus der Durchsicht vom 30.12.2026, mit nachgebauten Daten.

Ausführen:  python3 build.py && .venv/bin/python tests/test_fehler.py [andere/index.html]
Mit einer älteren Fassung als Argument lässt sich zeigen, dass die Tests dort anschlagen.
"""
import pathlib, re, sys
from datetime import datetime, timedelta, timezone
from playwright.sync_api import sync_playwright
import attrappe as A
from werkzeug import CHROME

SEITE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent / 'dist/index.html').resolve().as_uri()
H = A.H; KRON = ('Bad Schönborn-Kronau', A.KRON); KA = ('Karlsruhe Hauptbahnhof', (48.9935, 8.4022)); BR = ('Bruchsal', (49.125, 8.59))
faelle, fehler = [], []
def fall(name): return lambda f: faelle.append((name, f)) or f
json = lambda r, d, **k: r.fulfill(json=d, headers=H, **k)
x = lambda p, s: ' '.join(p.inner_text(s).split())
abrufe = lambda teil: [l for l in A.log if teil in l]
plan = lambda *L: dict(itineraries=[dict(startTime=l[0]['startTime'], endTime=l[-1]['endTime'], legs=l) for l in L], direct=[])

class Seite:
    """Öffnet die Seite. uhr=True: Zeit läuft nur mit vor(), wege: eigene Antworten vor der Attrappe."""
    def __init__(s, b): s.b, s.offen = b, []
    def __call__(s, uhr=False, wege={}):
        c = s.b.new_context(viewport=dict(width=390, height=800), locale='de-DE', timezone_id='Europe/Berlin', geolocation=dict(latitude=49.2125, longitude=8.6530), permissions=['geolocation'])
        p = c.new_page(); p.set_default_timeout(4000); s.offen.append(c); p.fehl = []; p.on('pageerror', lambda e: p.fehl.append(str(e)))
        if uhr: p.clock.install()
        p.route('**/*', A.route)
        for muster, f in wege.items(): p.route(muster, f)
        A.log.clear(); p.goto(SEITE); p.wait_for_timeout(900)
        p.klick = lambda q, ms=400: (p.click(q), p.wait_for_timeout(ms))
        p.vor = lambda sek: (p.clock.run_for(sek * 1000), p.wait_for_timeout(300))
        return p

@fall('1 Restzeit läuft weiter, auch nach „Spätere Verbindungen“')
def _(auf):
    p = auf(uhr=True); m = lambda: int(re.search(r'in (\d+)', p.inner_text('#svE .v .m >> nth=0'))[1]); a = m(); p.vor(65); assert a - m() in (1, 2), (a, m())
    n = p.locator('#svE .v').count(); p.klick('#svE [data-mehr]'); assert p.locator('#svE .v').count() > n; b = m(); A.log.clear(); p.vor(190)
    assert b - m() >= 3 and any("{'from" in l for l in A.log) and p.locator('#svE .v').count() > n, (b, m(), p.locator('#svE .v').count(), n)

@fall('2 „Abfahrten“ lädt beim Öffnen neu, wenn der Stand alt ist')
def _(auf):
    p = auf(uhr=True); A.log.clear(); p.vor(630); assert not abrufe('stoptimes'); p.klick('#tabs [data-t=ab]'); assert len(abrufe('stoptimes')) == 1, abrufe('stoptimes')
    p.klick('#tabs [data-t=sv]'); p.klick('#tabs [data-t=ab]'); assert len(abrufe('stoptimes')) == 1, 'lädt zu oft'

@fall('3 Umstieg bleibt sichtbar, wenn der Direktzug ausfällt')
def _(auf):
    p = auf(wege={'**/v6/plan?*': lambda r: json(r, plan([A.leg('SUBURBAN', 'S3', KRON, KA, 600, 2400, id='d', c=True)], [A.leg('REGIONAL_RAIL', 'S31', KRON, BR, 590, 1000, id='u'), A.leg('REGIONAL_RAIL', 'S32', BR, KA, 1500, 2400, id='v')]))})
    e = x(p, '#svE'); assert 'S31' in e and 'fällt aus' in e, e

@fall('4 Enter wartet auf passende Vorschläge und behält den Text')
def _(auf):
    def orte(r): q = re.search('text=([^&]*)', r.request.url)[1]; json(r, [] if q == 'Xyz' else [dict(type='PLACE', name=q if q != 'Kro' else 'Kronau', lat=49.21, lon=8.63, areas=[])])
    p = auf(wege={'**/v1/geocode?*': orte}); p.klick('#tabs [data-t=ro]'); p.klick('#nach', 50); p.keyboard.type('Kro'); p.wait_for_timeout(600); assert 'Kronau' in x(p, '#nachL')
    p.keyboard.type('nberg'); p.keyboard.press('Enter'); p.wait_for_timeout(700); assert p.input_value('#nach') == 'Kronberg' and p.locator('#roE .v').count(), p.input_value('#nach')
    p.klick('#nach', 50); p.keyboard.type('Xyz'); p.keyboard.press('Enter'); p.wait_for_timeout(700); assert p.input_value('#nach') == 'Xyz' and 'Nichts gefunden' in x(p, '#nachL'), (p.input_value('#nach'), x(p, '#nachL'))

@fall('5 Störung mit abgelaufenem ersten Zeitraum bleibt sichtbar')
def _(auf):
    t = lambda d: (datetime.now(timezone.utc) + timedelta(days=d)).strftime('%Y-%m-%dT%H:%M:%SZ'); z = lambda a, b: {'from': t(a), 'to': t(b)}
    def m(n, *Z): d = A.msg(n, ['3']); d['timestamps']['validity'] = list(Z); return d
    p = auf(wege={'**/projekte.kvv-efa.de/**': lambda r: json(r, dict(infos=dict(current=[m('Noch gültig', z(-3, -2), z(-1, 1), z(4, 5)), m('Vorbei', z(-3, -2), z(-2, -1))])))})
    p.klick('#tabs [data-t=st]'); e = x(p, '#st'); assert 'Noch gültig' in e and 'weitere Zeiträume' in e and 'Vorbei' not in e, e

@fall('6 Ergebnis bleibt stehen, während ein neues Ziel getippt wird')
def _(auf):
    p = auf(uhr=True); p.klick('#tabs [data-t=ro]'); p.fill('#nach', 'Schloss'); p.vor(0.5); p.klick('#nachL button >> nth=-1', 900); n = p.locator('#roE .v').count(); assert n
    A.log.clear(); p.klick('#nach', 50); p.keyboard.type('Ma'); p.vor(130); assert p.locator('#roE .v').count() == n and 'Bitte' not in x(p, '#roE') and any("{'from" in l for l in A.log), x(p, '#roE')
    assert p.input_value('#nach') == 'Ma'

@fall('7 Späte Routensuche lässt den anderen Reiter in Ruhe')
def _(auf):
    halt = []; p = auf(wege={'**/v6/plan?*': lambda r: halt.append(r) if '08215' not in r.request.url.split('toPlace')[0] else A.route(r)}); p.klick('#tabs [data-t=ro]'); p.fill('#nach', 'Schloss'); p.wait_for_timeout(600); p.klick('#nachL button >> nth=-1'); assert halt
    p.klick('#tabs [data-t=ab]'); p.klick('#favs button >> nth=0', 900); [A.route(r) for r in halt]; p.wait_for_timeout(700); assert not p.locator('#roE .v.an').count() and p.get_attribute('#lw', 'aria-pressed') == 'true'
    p.klick('#tabs [data-t=ro]'); assert p.locator('#roE .v').count(), 'Ergebnis fehlt nach Rückkehr'

@fall('8 Unvollständige Linienwege werden gemeldet, kurze Aussetzer wiederholt')
def _(auf):
    n = {}
    def weg(r): u = r.request.url; n[u] = n.get(u, 0) + 1; r.abort() if 'S2' in u or 'zz' in u and n[u] < 2 else A.route(r)
    p = auf(wege={'**/v6/trip?*': weg}); p.klick('#tabs [data-t=ab]'); p.klick('#favs button >> nth=0', 2600); assert 'Unvollständig: 1 von 4 Linien' in x(p, '#hinweis'), x(p, '#hinweis')

@fall('9 Linienfilter findet Namen mit Leerzeichen und Doppelnamen')
def _(auf):
    def trips(r): T = [A.seg('HIGHSPEED_RAIL', 'ICE 75', (49.1, 8.5), (49.12, 8.52), -100, 200), A.seg('SUBURBAN', 'S2', (49.2, 8.6), (49.22, 8.62), -100, 200)]; T[1]['trips'].append(dict(tripId='zwei', displayName='S3')); json(r, T)
    A.netz['pr'] = 4; p = auf(wege={'**/map/trips?*': trips})
    for q in ('ICE 75', 'ice75', 's2', 'S3', 'S2/S3'): p.fill('#nur', q); p.wait_for_timeout(80); assert x(p, '#lage').startswith('1 Fahrt'), (q, x(p, '#lage'))
    p.fill('#nur', 'S'); p.wait_for_timeout(80); assert 'Keine' in x(p, '#lage')

@fall('10 Abfahrten bleiben bei einem Fehlabruf stehen')
def _(auf):
    p = auf(uhr=True); p.klick('#tabs [data-t=ab]'); n = p.locator('#tafel [data-t]').count(); p.route('**/v6/stoptimes?*', lambda r: r.abort()); p.vor(65); e = x(p, '#tafel')
    assert p.locator('#tafel [data-t]').count() == n > 0 and 'Gerade nicht abrufbar, Stand' in e and p.locator('#tafelF').count() == 1, e
    p.vor(700); assert 'S3 Heidelberg' not in x(p, '#tafel'), 'abgefahrener Zug steht noch da'; p.unroute('**/v6/stoptimes?*'); p.vor(61); assert not p.locator('#tafelF').count()

@fall('11 Neue Kennung wird beim Favoriten gespeichert, Linienwege laden')
def _(auf):
    p = auf(wege={'**/v6/stoptimes?*': lambda r: json(r, {}, status=404) if '08212' in r.request.url else A.route(r), '**/v1/geocode?*': lambda r: json(r, [dict(type='STOP', name='Karlsruhe Hbf', id='neu1', lat=48.9935, lon=8.4022, modes=['REGIONAL_RAIL'])])})
    p.klick('#tabs [data-t=ab]'); p.klick('#favs button >> nth=2', 1200); g = p.evaluate("[JSON.parse(localStorage['oepnv-favs']||'[]')[2]?.id,JSON.parse(localStorage['oepnv-hier']).id]")
    assert g == ['neu1', 'neu1'] and 'ab hier' in x(p, '#hinweis') and x(p, '#merk') == 'Vergessen' and p.locator('#tafel [data-t]').count(), (g, x(p, '#hinweis'))

@fall('11b Serverfehler ändert keine Kennung')
def _(auf):
    p = auf(wege={'**/v6/stoptimes?*': lambda r: json(r, {}, status=500)}); p.klick('#tabs [data-t=ab]'); p.klick('#favs button >> nth=2', 900); assert '08212:90' in p.evaluate("localStorage['oepnv-hier']")

@fall('12 Bergbahn auf der Karte und in der Suche')
def _(auf):
    A.netz['pr'] = 4; p = auf(wege={'**/map/trips?*': lambda r: json(r, [A.seg('AERIAL_LIFT', '20', (49.4106, 8.71), (49.404, 8.72), -100, 200)])})
    assert x(p, '#lage').startswith('1 Fahrt'), x(p, '#lage'); p.fill('#nur', 'Bergbahn'); p.wait_for_timeout(80); assert '1 Fahrt' in x(p, '#lage'); assert 'AERIAL_LIFT' in p.evaluate("performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes('/plan?')).join()")

@fall('13 Karte bleibt, wo man sie während des Ladens hingeschoben hat')
def _(auf):
    stufe = lambda: p.evaluate("Math.max(...[...document.querySelectorAll('.leaflet-tile-container')].filter(c=>c.children.length).map(c=>+c.children[0].src.split('/').at(-3)))")
    halt = []; p = auf(wege={'**/v6/trip?*': lambda r: halt.append(r)}); p.klick('#tabs [data-t=ab]'); p.klick('#favs button >> nth=0', 600)
    for _ in range(3): p.klick('.leaflet-control-zoom-in', 500)
    v = stufe()
    while halt: [A.route(halt.pop()) for _ in range(len(halt))]; p.wait_for_timeout(300)
    p.wait_for_timeout(900); assert stufe() == v and 'ab hier' in x(p, '#hinweis'), (v, stufe())

@fall('14 Ausgeblendete Verkehrsmittel werden genannt')
def _(auf):
    p = auf(); p.klick('#tabs [data-t=ab]')
    for a in ('bahn', 'tram', 'bus'): p.klick(f'[data-a={a}]', 60)
    p.klick('#favs button >> nth=0', 700); e = x(p, '#hinweis'); assert 'nur ausgeblendete' in e and 'Bus' in e, e

@fall('15 „fällt aus“ ist nicht durchgestrichen')
def _(auf):
    p = auf(); assert p.evaluate("[...document.querySelectorAll('.v.aus .m')].map(e=>getComputedStyle(e).textDecorationLine)") == ['none']; p.klick('#tabs [data-t=ab]'); assert p.evaluate("getComputedStyle(document.querySelector('#tafel .aus .m')).textDecorationLine") == 'line-through'

@fall('16 Haltestellen laden nicht bei jeder kleinen Bewegung')
def _(auf):
    p = auf(); p.klick('#ort', 1600); A.log.clear()
    def zieh(dx, dy): p.mouse.move(200, 150); p.mouse.down(); p.mouse.move(200 + dx, 150 + dy, steps=4); p.wait_for_timeout(150); p.mouse.up(); p.wait_for_timeout(950)
    for _ in range(2): zieh(5, 5)
    assert not abrufe('map/stops'), abrufe('map/stops'); zieh(170, 0); assert len(abrufe('map/stops')) == 1, abrufe('map/stops')

@fall('17 Nächste Fahrt öffnet ohne die früheren Halte')
def _(auf):
    p = auf(); p.klick('#tabs [data-t=ab]'); p.klick('#tafel [data-t] >> nth=0', 600); n = p.locator('#fahrt li').count(); p.klick('#frueher', 100); assert p.locator('#fahrt li').count() > n; p.klick('#tafel [data-t] >> nth=1', 600); assert p.locator('#fahrt li').count() == n

@fall('18 Geöffnete Störung bleibt beim Auffrischen offen')
def _(auf):
    p = auf(uhr=True); p.klick('#tabs [data-t=st]'); p.klick('#st summary >> nth=0'); A.log.clear(); p.vor(665); assert abrufe('kvv-efa') and p.locator('#st details[open]').count() == 1

@fall('19 Gleichnamige Haltestellen bleiben getrennt')
def _(auf):
    s = lambda n, la, lo: dict(name=n, stopId=f'{n}{la}', lat=la, lon=lo, modes=['BUS']); p = auf(wege={'**/map/stops?*': lambda r: json(r, [s('P+R', 49.2145, 8.6530), s('P+R', 49.2146, 8.6531), s('P+R', 49.2075, 8.6530)])})
    p.evaluate("()=>{window.N=0;const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...a){if(t==='H')N++;return f.call(this,t,...a)}}"); p.klick('#ort', 1800)
    p.evaluate('N=0'); p.wait_for_timeout(1050); n = p.evaluate('N'); assert n in (2, 4), n

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'] if CHROME else [])
    for name, f in faelle:
        auf = Seite(b); A.netz.update(da=True, pr=5)
        try: f(auf); assert not any(True for c in auf.offen for p in c.pages if p.fehl), 'Skriptfehler'; print('  ok     ' + name)
        except Exception as e: fehler.append(name); print(f'  FEHLER {name} -> {type(e).__name__} {str(e)[:220]!r}')
        for c in auf.offen: c.close()
    b.close()
print(f'\n{len(fehler)} von {len(faelle)} Fehler' if fehler else '\nAlles in Ordnung'); sys.exit(bool(fehler))
