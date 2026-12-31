"""Je ein Test für die acht Fehler aus der dritten Durchsicht vom 31.12.2026, mit nachgebauten Daten.

Ausführen:  python3 build.py && .venv/bin/python tests/test_fehler3.py [andere/index.html]
Mit einer älteren Fassung als Argument lässt sich zeigen, dass die Tests dort anschlagen.
"""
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
gewaehlt = lambda p, wo='sv': x(p, f'#{wo}E .v.an') if p.locator(f'#{wo}E .v.an').count() else ''
WO = """()=>{window.Wo={};const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,x,y){Wo[t]=[x,y];return f.call(this,t,x,y)}}"""
STUFE = "Math.max(...[...document.querySelectorAll('.leaflet-tile-container')].filter(c=>c.children.length).map(c=>+c.children[0].src.split('/').at(-3)))"

def reise(auf, stand):
    """Drei Verbindungen S3 und S32 mit Umstieg in Bruchsal. Wie der Dienst: /plan nennt nur künftige Abfahrten, bei
    einem Gleiswechsel ändert sich stopId, aber nicht parentId. stand: spaet_a, spaet_b in min, gleis der S32."""
    fest = [[A.leg('SUBURBAN', 'S3', KRON, BR, o, o + 300, 0, True, f'a{o}'), A.leg('SUBURBAN', 'S32', BR, KA, o + 600, o + 1500, 0, True, f'b{o}')] for o in (150, 1500, 3000)]
    for f in fest:
        for l in f:
            for h, g in ((l['from'], '2'), (l['to'], '7')): h.update(stopId=h['name'] + ':' + g, parentId=h['name'], track=g, scheduledTrack=g)
    def fahrt(r):
        l = next((l for f in fest for l in f if l['tripId'] in r.request.url), None)
        if not l: return A.route(r)
        b = l['tripId'][0] == 'b'; d = stand.get('spaet_b' if b else 'spaet_a', 0) * 60
        def h(o, f, g): t = sek(l[f]); return {**o, 'track': g, 'stopId': o['parentId'] + ':' + g, 'arrival': zeit(t + d), 'departure': zeit(t + d), 'scheduledArrival': l[f], 'scheduledDeparture': l[f]}
        json(r, dict(legs=[{**l, 'from': h(l['from'], 'startTime', stand.get('gleis', '2') if b else '2'), 'to': h(l['to'], 'endTime', '7'), 'intermediateStops': []}]))
    jetzt = {'t': sek(fest[0][0]['startTime']) - 150}
    def antwort(r):
        m = re.search(r'time=([^&]+)', r.request.url); ab = sek(m[1].replace('%3A', ':')) if m else jetzt['t']; json(r, plan([f for f in fest if sek(f[0]['startTime']) > min(ab, jetzt['t'] + 9e9 if m else jetzt['t'])]))
    p = auf(uhr=True, wege={'**/v6/plan?*': antwort, '**/v6/trip?*': fahrt})
    def weiter(n):
        for _ in range(n): jetzt['t'] += 30; p.vor(30)
    p.weiter = weiter; return p

@fall('1 Laufende Verbindung übersteht den Wechsel des Reiters')
def _(auf):
    p = reise(auf, {}); p.klick('#svE [data-k] >> nth=0'); p.weiter(9); assert 'unterwegs' in gewaehlt(p); p.klick('#tabs [data-t=ab]', 500); assert not p.locator('#svE').is_visible(); p.weiter(6)
    p.klick('#tabs [data-t=sv]', 600); e = gewaehlt(p); assert 'unterwegs' in e and 'Bruchsal' in e, e; p.weiter(4); assert 'unterwegs' in gewaehlt(p)
    p.klick('#svE .v.an [data-k]'); p.klick('#tabs [data-t=ab]', 300); p.klick('#tabs [data-t=sv]', 300); assert not gewaehlt(p), 'abgewählte Verbindung kommt zurück'

@fall('2 Verpasster Anschluss wird klar gemeldet')
def _(auf):
    s = {}; p = reise(auf, s); p.klick('#svE [data-k] >> nth=0'); s['spaet_a'] = 9; p.weiter(9); e = gewaehlt(p); assert 'Anschluss in Bruchsal voraussichtlich verpasst' in e and 'Knapper Umstieg' not in e, e
    s['spaet_a'] = 4; p.weiter(5); e = gewaehlt(p); assert 'Knapper Umstieg, 1 min' in e and 'verpasst' not in e, e

@fall('3 Gleiswechsel und Verspätung des Anschlusses unterwegs')
def _(auf):
    s = {}; p = reise(auf, s); p.klick('#svE [data-k] >> nth=0'); s.update(gleis='5', spaet_b=6); p.weiter(9); e = gewaehlt(p); assert 'Gleis 5 statt 2' in e and '+6' in e, e

@fall('4 Route mit fester Uhrzeit bekommt neue Zeiten, eine ferne nicht')
def _(auf):
    n = []; spaet = {'d': 0}
    def antwort(r):
        n.append(1); q = re.search(r'time=([^&]+)', r.request.url); t = sek(q[1].replace('%3A', ':')) if q else datetime.now(timezone.utc).timestamp(); o = t - datetime.now(timezone.utc).timestamp()
        json(r, plan([[A.leg('SUBURBAN', 'S3', KRON, KA, o + 600 + spaet['d'] * 60, o + 2400 + spaet['d'] * 60, spaet['d'], True, 'r1')]]))
    p = auf(uhr=True, wege={'**/v6/plan?*': antwort}); p.klick('#tabs [data-t=ro]'); p.fill('#nach', 'Schloss'); p.vor(1); p.select_option('#wz', 'ab'); p.klick('#nachL button >> nth=-1', 900); assert 'S3' in gewaehlt(p, 'ro'); n.clear(); spaet['d'] = 7; p.vor(250)
    assert 1 <= len(n) <= 3 and '+7' in gewaehlt(p, 'ro'), (len(n), gewaehlt(p, 'ro'))
    p.fill('#wt', datetime.fromtimestamp(datetime.now().timestamp() + 86400, lauf.BERLIN).strftime('%Y-%m-%dT%H:%M')); p.klick('#rf .hb', 900); n.clear(); p.vor(250); assert not n, len(n)

@fall('5 Doppeltippen zoomt nur, einfaches Tippen schließt weiterhin')
def _(auf):
    p = auf(); p.klick('#tabs [data-t=ab]'); p.klick('#favs button >> nth=0', 2300); z = p.evaluate(STUFE); p.mouse.dblclick(330, 290); p.wait_for_timeout(1400); assert an(p, '#lw') and p.evaluate(STUFE) > z, (z, p.evaluate(STUFE))
    p.mouse.click(330, 290); p.wait_for_timeout(900); assert not an(p, '#lw')
    M = (49.29, 8.54 - 2 / 72.6); O = (49.29, 8.54 + 18 / 72.6)
    p = auf(wege={'**/map/trips?*': lambda r: A.genau(r.request.url) or json(r, [{**A.seg('SUBURBAN', 'S1', M, O, -120, 1080, id='S1'), 'polyline': A.enc([M, O], A.netz['pr'])}])}); p.evaluate(WO)
    for _ in range(4): p.klick('.leaflet-control-zoom-in', 450)
    p.wait_for_timeout(700); p.mouse.click(*p.evaluate('Wo.S1')); p.wait_for_timeout(1400); assert an(p, '#folgen'); p.mouse.dblclick(300, 240); p.wait_for_timeout(1400); assert p.locator('#fahrt').is_visible() and an(p, '#folgen')
    p.mouse.click(300, 240); p.wait_for_timeout(900); assert p.locator('#fahrt').is_hidden()

@fall('6 Neuladen behält Reiter, Route und laufende Verbindung')
def _(auf):
    p = auf(); p.klick('#tabs [data-t=ro]'); p.fill('#nach', 'Schloss'); p.wait_for_timeout(700); p.klick('#nachL button >> nth=-1', 1000); z = p.input_value('#nach'); g = gewaehlt(p, 'ro')[:20]; assert g; p.reload(); p.wait_for_timeout(1500)
    assert p.locator('#ro').is_visible() and p.input_value('#nach') == z and gewaehlt(p, 'ro')[:20] == g and p.locator('#roE .v').count() > 1, (p.input_value('#nach'), gewaehlt(p, 'ro'))
    p = reise(auf, {}); p.klick('#svE [data-k] >> nth=0'); p.weiter(9); s = p.evaluate("(dispatchEvent(new Event('pagehide')),localStorage['oepnv-sitzung'])"); assert '"sv":{' in s and len(s) < 60000, len(s)
    p.reload(); p.wait_for_timeout(1500); e = gewaehlt(p); assert 'unterwegs' in e and 'Bruchsal' in e, e; p.weiter(5); assert 'unterwegs' in gewaehlt(p), 'nach dem Auffrischen weg'

@fall('6b Alte oder kaputte Sitzung stört den Start nicht')
def _(auf):
    p = auf()
    for s in ('{"t":1,"offen":"ro"}', '{"t":9e15,"offen":"quatsch","sv":{"b":9e15}}', '{"t":9e15,"offen":"ro","frage":{"von":null}}', '[]', 'kein JSON'):
        p.evaluate("()=>{addEventListener('pagehide',e=>e.stopImmediatePropagation(),{capture:true})}"); p.add_init_script(f"if(!window.__s){{window.__s=1;localStorage['oepnv-sitzung']={s!r}}}"); p.reload(); p.wait_for_timeout(900); assert p.locator('#sv').is_visible() and p.locator('#svE .v').count(), s

@fall('7 „In meiner Nähe“ schließt die alte Fahrt')
def _(auf):
    p = auf(); p.klick('#tabs [data-t=ab]'); p.klick('#tafel [data-t] >> nth=0', 900); assert p.locator('#fahrt').is_visible(); p.klick('#ort', 2300); h = p.locator('#hname').bounding_box(); assert p.locator('#fahrt').is_hidden() and x(p, '#hname') == 'Mingolsheim Bahnhof' and h['y'] < 800, h

@fall('8 „In meiner Nähe“ fragt den genauen Standort, im Notfall den groben')
def _(auf):
    p = auf(); p.evaluate("()=>{window.G=[];const g=navigator.geolocation,f=g.getCurrentPosition.bind(g);g.getCurrentPosition=(ok,no,o)=>{G.push(!!o.enableHighAccuracy);if(o.enableHighAccuracy&&window.taub)setTimeout(()=>no({code:3,message:'zu lange'}),50);else f(ok,no,o)}}")
    p.klick('#ort', 1800); assert p.evaluate('G') == [True] and x(p, '#hname') == 'Mingolsheim Bahnhof', p.evaluate('G'); p.evaluate('()=>{G.length=0;window.taub=true}'); p.klick('#favs button >> nth=0', 600); p.klick('#ort', 2000); assert p.evaluate('G') == [True, False] and x(p, '#hname') == 'Mingolsheim Bahnhof', (p.evaluate('G'), x(p, '#hname'))

lauf.los()
