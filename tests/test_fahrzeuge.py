"""Prüft Bewegung, Richtungspfeile und Abruftakt der Fahrzeuge.

Ausführen:  python3 build.py && .venv/bin/python tests/test_fahrzeuge.py
"""
import math
from datetime import datetime
from urllib.parse import parse_qs, urlparse
import attrappe as A
from werkzeug import Lauf

lauf = Lauf(); fall = lauf.fall; json = lauf.json; x = lauf.x
zeit = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00'))
abrufe = lambda: [{k: v[0] for k, v in parse_qs(urlparse(l).query).items()} for l in A.log if 'map/trips' in l]
# Merkt sich gezeichnete Pfeile: Nur sie drehen die Zeichenfläche. Eintrag: Winkel in Grad, Füllfarbe
PFEILE = """()=>{window.Pf=[];let w=null;const P=CanvasRenderingContext2D.prototype,r=P.rotate,f=P.fill,z=P.restore;
P.rotate=function(a){w=a;return r.call(this,a)};P.fill=function(...a){if(w!==null)Pf.push([Math.round(w*180/Math.PI),this.fillStyle]);return f.apply(this,a)};P.restore=function(){w=null;return z.call(this)}}"""

def fahrten(*F):
    """F: Linie, Farbe, Stücke aus (Punkt a, Punkt b, Abfahrt, Ankunft in Sekunden)."""
    def antwort(r):
        A.genau(r.request.url)
        json(r, [{**A.seg('SUBURBAN', n, a, b, ab, an, col=c, id=n), 'polyline': A.enc([a, b], A.netz['pr'])} for n, c, S in F for a, b, ab, an in S])
    return antwort

@fall('Pfeil ausgefüllt in Fahrt, als Umriss im Stehen, keiner am Ende')
def _(auf):
    M = (49.29, 8.54); O = (49.29, 8.56); N = (49.31, 8.54)   # nahe der Kartenmitte am Handy
    for F, soll in (((('S1', '112233', [(M, O, -100, 200)]),), [0, '#112233']), ((('S2', '112233', [(O, M, -200, -30), (M, N, 40, 200)]),), [-90, '#ffffff']), ((('S3', '112233', [(O, M, -200, -30)]),), None)):
        p = auf(wege={'**/map/trips?*': fahrten(*F)}); p.evaluate(PFEILE)
        for _ in range(3): p.klick('.leaflet-control-zoom-in', 500)
        p.wait_for_timeout(1300); p.evaluate('Pf.length=0'); p.wait_for_timeout(1100); ist = p.evaluate('Pf.at(-1)??null'); assert ist == soll, (F[0][0], ist, soll)

@fall('Abruf zur Sekunde 50, in der Nahansicht eine Minute weiter voraus')
def _(auf):
    p = auf(uhr=True); A.log.clear(); p.vor(200); T = abrufe(); assert len(T) in (3, 4), len(T)
    assert {zeit(q['startTime']).second for q in T} <= {34, 35, 36}, [q['startTime'] for q in T]; assert {(zeit(q['endTime']) - zeit(q['startTime'])).seconds for q in T} == {90}
    A.log.clear()
    for _ in range(3): p.klick('.leaflet-control-zoom-in', 300); p.vor(1)
    p.vor(2); assert (zeit(abrufe()[-1]['endTime']) - zeit(abrufe()[-1]['startTime'])).seconds == 150, abrufe()[-1]

@fall('Fahrzeug fährt zur vollen Minute los und bleibt nicht stehen')
def _(auf):
    """Wie der Dienst: Abfahrten nur bis zur vorletzten vollen Minute vor endTime."""
    start = []
    def antwort(r):
        q = parse_qs(urlparse(r.request.url).query); A.genau(r.request.url); a, e = (int(zeit(q[k][0]).timestamp()) for k in ('startTime', 'endTime')); start.append(a)
        iso = lambda t: datetime.fromtimestamp(t, lauf.BERLIN).astimezone(A.U).strftime('%Y-%m-%dT%H:%M:%SZ'); S = []
        for k in range(a // 60 - 1, e // 60):   # jede Minute ein Halt, schnell genug, dass jede Sekunde ein neuer Bildpunkt fällig ist
            y = 48.95 + k % 5 / 10; W = [(y, 8.54), (y + .1, 8.54)]; s = A.seg('SUBURBAN', 'S7', *W, 0, 0, id='x'); s['polyline'] = A.enc(W, A.netz['pr'])
            for f, t in (('departure', k * 60), ('arrival', k * 60 + 60)): s[f] = s['scheduled' + f.capitalize()] = iso(t)
            S.append(s)
        json(r, S)
    p = auf(uhr=True, wege={'**/map/trips?*': antwort}); p.evaluate("()=>{window.Y=[];const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,x,y){if(t==='S7')Y.push([Math.round(Date.now()/1000),x,y]);return f.call(this,t,x,y)}}")
    p.vor(70); p.evaluate('Y.length=0'); p.vor(150); Y = p.evaluate('Y'); laengste = lauf_ = 0
    for a, b in zip(Y, Y[1:]): lauf_ = lauf_ + b[0] - a[0] if a[1:] == b[1:] else 0; laengste = max(laengste, lauf_)
    assert len(Y) > 120 and laengste <= 4, f'steht bis zu {laengste} s'

# Merkt sich, wo Schilder auf der Karte zuletzt gezeichnet wurden
SCHILDER = """()=>{window.Wo={};const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,x,y){Wo[t]=[x,y];return f.call(this,t,x,y)}}"""

def folgen(auf, km=1, **k):
    """Seite mit einer S1, die km Kilometer je Minute nach Osten fährt und jetzt in der Kartenmitte ist, nah herangezoomt und angetippt."""
    M = (49.29, 8.54 - 2 * km / 72.6); O = (49.29, 8.54 + 18 * km / 72.6)
    j = A.trip('S3x'); l = j['legs'][0]; l['legGeometry'] = dict(points=A.enc([M, O], 6), precision=6)
    p = auf(wege={'**/map/trips?*': fahrten(('S1', '112233', [(M, O, -120, 1080)])), '**/v6/trip?*': lambda r: json(r, j)}, **k); p.evaluate(SCHILDER)
    for _ in range(4): p.klick('.leaflet-control-zoom-in', 450)
    p.wait_for_timeout(900); p.mitte = lambda: (lambda b: (b['width'] / 2, b['height'] / 2))(p.locator('#map').bounding_box())
    p.abstand = lambda: math.dist(p.evaluate('Wo.S1'), p.mitte()); p.an = lambda: p.get_attribute('#folgen', 'aria-pressed') == 'true'
    A.log.clear(); p.mouse.click(*p.evaluate('Wo.S1')); p.wait_for_timeout(1500); return p

@fall('Karte folgt dem angetippten Fahrzeug, auch beim Zoomen')
def _(auf):
    p = folgen(auf, km=3); assert p.an() and p.abstand() < 12, (p.an(), p.abstand()); ort = lambda: p.evaluate("new DOMMatrix(getComputedStyle(document.querySelector('.leaflet-map-pane')).transform).e"); a = ort(); p.wait_for_timeout(5000)   # rund 3 Bildpunkte je Sekunde
    assert p.abstand() < 12 and ort() < a - 6, (p.abstand(), a, ort()); p.klick('.leaflet-control-zoom-in', 2500); assert p.an() and p.abstand() < 25, p.abstand()
    b = p.mitte(); p.mouse.move(b[0] + 90, b[1] + 60); p.mouse.wheel(0, 240); p.wait_for_timeout(2500); assert p.an() and p.abstand() < 25, p.abstand()

@fall('Verschieben beendet das Folgen, der Knopf nimmt es wieder auf')
def _(auf):
    p = folgen(auf, km=2); x0, y0 = p.mitte(); p.mouse.move(x0 - 60, y0 + 40); p.mouse.down(); p.mouse.move(x0 + 40, y0 + 90, steps=5); p.wait_for_timeout(200); p.mouse.up(); p.wait_for_timeout(1800)
    assert not p.an() and p.abstand() > 60 and p.locator('#fahrt').is_visible(), (p.an(), p.abstand()); p.klick('#folgen', 2200); assert p.an() and p.abstand() < 12, p.abstand()
    p.klick('#folgen', 100); assert not p.an(); p.klick('#folgen', 300); p.klick('#zu', 300); d = p.abstand(); p.wait_for_timeout(2500); assert p.locator('#fahrt').is_hidden() and p.abstand() > d, (d, p.abstand())

@fall('Schneller Zug: vorausschauend geladen, nicht alle paar Sekunden')
def _(auf):
    p = folgen(auf, km=3); A.log.clear(); p.wait_for_timeout(14000); n = len(abrufe()); assert p.abstand() < 25 and n <= 2, (p.abstand(), n)

@fall('Künftige Fahrt: kein Folgen, Knopf erst wenn sie unterwegs ist')
def _(auf):
    p = auf(); p.klick('#tabs [data-t=ab]'); p.evaluate("document.querySelector(`#tafel [data-t^='S2']`).click()"); p.wait_for_timeout(700); assert p.locator('#folgen').is_hidden() and p.locator('#zu').is_visible()

lauf.los()
