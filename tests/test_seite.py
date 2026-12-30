"""Bedient die gebaute Seite im Browser mit nachgebauten Daten.

Einrichten:  python3 -m venv .venv && .venv/bin/pip install playwright
Ausführen:   python3 build.py && .venv/bin/python tests/test_seite.py
Bilder landen in tests/bilder/. Nimmt ein installiertes Chrome oder Chromium,
sonst vorher:  .venv/bin/playwright install chromium
"""
import os, pathlib, re, sys
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright
import attrappe as A
from werkzeug import CHROME

W = pathlib.Path(__file__).resolve().parent
BILDER = W / 'bilder'; BILDER.mkdir(exist_ok=True)
SEITE = (W.parent / 'dist/index.html').as_uri()
KRONAU = 'de-DELFI_de:08215:1863'; WIESLOCH = 'de-DELFI_de:08226:4252'
fehler = []

def pruefe(name, ok, ist=''):
    print(('  ok     ' if ok else '  FEHLER ') + name + ('' if ok else f' -> {ist}'))
    if not ok: fehler.append(name)
    if not ok and os.environ.get('GITHUB_ACTIONS'): print(f'::error::{name} -> {str(ist)[:400]!r}')   # lesbar ohne Anmeldung

def seite(b, w, h, dunkel=False, standort=True):
    c = b.new_context(viewport=dict(width=w, height=h), device_scale_factor=1.5, color_scheme='dark' if dunkel else 'light', locale='de-DE',
                      timezone_id='Europe/Berlin', geolocation=dict(latitude=49.2125, longitude=8.6530), permissions=['geolocation'] if standort else [])
    p = c.new_page(); p.fehl = []; p.on('pageerror', lambda e: p.fehl.append(str(e)))
    p.add_init_script("window.T=[];const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...a){T.push(t);return f.call(this,t,...a)}")   # merkt sich die Beschriftungen der Karte
    p.route('**/*', A.route); p.goto(SEITE); p.wait_for_timeout(1800)
    p.x = lambda s: ' '.join(p.inner_text(s).split())
    return p

def durchlauf(b, name, w, h, dunkel, standort):
    print(name); A.netz['da'] = True; A.log.clear(); p = seite(b, w, h, dunkel, standort); x = p.x
    bild = lambda n: p.screenshot(path=str(BILDER / f'{name}-{n}.png'))
    fragt = lambda r, h: any(f"'{r}Place': ['{h}']" in l for l in A.log)
    klick = lambda s, ms=700: (p.click(s), p.wait_for_timeout(ms))
    pruefe('Karte zählt Fahrten', re.fullmatch(r'\d+ Fahrten' + ('' if name == 'handy' else ' auf der Karte'), x('#lage')), x('#lage')); bild('strecken')
    k, m = p.locator('header').bounding_box(), p.locator('#map').bounding_box()
    if name == 'handy':
        pruefe('Handy ohne Kopfbalken', m['y'] == 0 and k['y'] >= m['height'] and k['height'] < 34 and p.locator('h1').count() == 1, (k, m))
        p.set_viewport_size(dict(width=360, height=h)); p.wait_for_timeout(200); pruefe('Statuszeile passt auf 360 px', p.locator('header').bounding_box()['height'] < 34, x('header')); p.set_viewport_size(dict(width=w, height=h)); p.wait_for_timeout(300)
    else: pruefe('Rechner mit Kopfbalken', k['y'] == 0 and k['height'] > 60 and m['y'] >= k['height'], (k, m))
    e = x('#svE'); pruefe('Strecke zeigt S3 und RE73', 'S3' in e and 'RE73' in e, e)
    pruefe('Strecke fragt nur Kronau ab', fragt('from', KRONAU) and not any('1862' in l for l in A.log) and not p.locator('#bf').count(), A.log); pruefe('Ausfall wird gemeldet', 'fällt aus' in e, e)
    pruefe('Beim Öffnen nur eine Verbindungsabfrage', sum(l.startswith("{'fromPlace'") for l in A.log) == 1, A.log)
    zoom = lambda r: ([klick(f'.leaflet-control-zoom-{r}', 400) for _ in range(3)], p.wait_for_timeout(1200))
    g = lambda: [re.search(r'precision=(\d)', l)[1] for l in A.log if 'map/trips' in l]; n = g()
    pruefe('Gesamtansicht lädt grobe Linien', n and set(n) <= {'3', '4'}, n); zoom('in'); pruefe('Näher heran lädt genaue Linien nach', g()[len(n):] == ['5'], g())
    zoom('out'); pruefe('Zurück zur Gesamtansicht wieder grob', g()[-1] in '34' and 'Keine' not in x('#lage'), (g(), x('#lage')))
    klick('#svE [data-k] >> nth=0'); pruefe('Details klappen auf', 'Zwischenhalte' in x('#svE .vd'), ''); bild('strecke-offen')
    klick('#svE [data-f] >> nth=0'); pruefe('Fahrt mit allen Halten', 'nächster Halt Bad Schönborn Süd' in x('#fahrt') and 'Halt entfällt' in x('#fahrt'), x('#fahrt')); pruefe('Fahrt nennt den Endhalt', x('#fahrt h2') == 'Heidelberg, Hauptbahnhof', x('#fahrt h2')); klick('#zu', 200)
    n = p.locator('#svE .v').count(); klick('#svE [data-mehr]'); pruefe('Spätere Verbindungen kommen dazu', p.locator('#svE .v').count() > n, n)
    A.log.clear(); klick('[data-s="1"]'); e = x('#svE'); pruefe('Rückrichtung', fragt('to', KRONAU) and 'S3' in e and 'RE73' in e, e)
    for s, von, nach in ((4, KRONAU, WIESLOCH), (5, WIESLOCH, KRONAU)):
        A.log.clear(); klick(f'[data-s="{s}"]'); e = x('#svE'); pruefe('Strecke ' + x(f'[data-s="{s}"]'), fragt('from', von) and fragt('to', nach) and 'S3' in e and p.get_attribute(f'[data-s="{s}"]', 'aria-pressed') == 'true', (A.log, e))
    klick('#tabs [data-t=ro]', 100); klick('#nach', 100); p.fill('#nach', 'Schloss Heidelberg'); p.wait_for_timeout(700)
    klick('#nachL button >> nth=-1', 1500); e = x('#roE')
    if standort: pruefe('Route vom Standort', 'Losgehen um' in e and 'am Ziel um' in e, e); pruefe('Nur der knappe Umstieg wird markiert', e.count('Knapper Umstieg, 3 min für 130 m Weg') == e.count('Knapper Umstieg') == 1, e)
    else:
        pruefe('Hinweis ohne Standort', 'nicht freigegeben' in e, e); p.fill('#von', 'Kronau'); p.wait_for_timeout(700); klick('#vonL button >> nth=0', 1200); pruefe('Route ab Haltestelle', 'S7' in x('#roE'), x('#roE'))
    bild('route'); p.select_option('#wz', 'an'); A.log.clear(); klick('#rf .hb', 900); pruefe('Ankunftszeit wird übergeben', any('arriveBy' in l for l in A.log), A.log)
    klick('#tausch'); pruefe('Start und Ziel getauscht', p.input_value('#von') == 'Schloss Heidelberg', p.input_value('#von'))
    pruefe('Ortssuche bevorzugt die Region', all(re.search(r'place=49\.\d+,8\.\d+&placeBias=3', l) for l in A.log if 'geocode' in l), A.log)
    p.eval_on_selector('aside', 'a => a.scrollTop = a.scrollHeight'); klick('#tabs [data-t=ab]', 400)
    pruefe('Reiter beginnt oben', p.evaluate("document.querySelector('#ab').getBoundingClientRect().top - document.querySelector('#tabs').getBoundingClientRect().bottom") >= -1)
    e = x('#tafel'); pruefe('Abfahrten ohne Doppelte', e.count('Ittersbach') == 1 and 'S11 S11' not in e, e); pruefe('Fremder Text bleibt Text', '<b>x</b>' in e, e)
    u, k = p.locator('#hname').bounding_box(), p.locator('#hin').bounding_box()
    pruefe('Haltestelle steht in einer Zeile über den Knöpfen', u['height'] < 30 and k['y'] >= u['y'] + u['height'], (x('#hname'), u, k))
    wege = lambda: [l for l in A.log if 'v6/trip?' in l]; texte = lambda: (p.evaluate('T.length=0'), p.wait_for_timeout(1300), set(p.evaluate('T')))[2]; an = lambda: p.get_attribute('#lw', 'aria-pressed') == 'true'
    A.log.clear(); klick('#favs button >> nth=0', 1800); n = len(wege()); s = texte()
    pruefe('Haltestelle zeigt Linienwege', an() and 2 <= n <= 6 and {'Heidelberg Hbf', 'Bad Schönborn-Kronau'} <= s, (n, s))
    pruefe('Hin- und Rückrichtung nur einmal geladen', any('S3x' in l for l in wege()) and not any('S3Karlsruhe' in l for l in wege()), wege())
    q = [parse_qs(urlparse(l).query) for l in A.log if 'window=86400' in l]; d = datetime.fromisoformat(q[0]['time'][0].replace('Z', '+00:00')) if q else None
    pruefe('Linienwege gelten für einen Werktag', len(q) == 1 and d.weekday() == 1 and 6 <= (d - datetime.now(timezone.utc)).days <= 13, q)
    pruefe('Kurzfahrt auf demselben Weg entfällt', not any('S3Bruchsal' in l for l in wege()), wege())
    pruefe('Einfache Richtung nur ab hier', 'Östringen' in s and 'Mingolsheim West' not in s, s)
    pruefe('Nur Fahrzeuge auf diesen Linien', re.match(r'1 Fahrt\b', x('#lage')), x('#lage')); bild('linienwege')
    klick('#tafel [data-t] >> nth=0', 1200); klick('#zu', 1200); s = texte(); pruefe('Linienwege nach Einzelfahrt wieder da', an() and 'Heidelberg Hbf' in s, s)
    klick('#lw', 900); pruefe('Linienwege ausgeblendet', not an() and 'Heidelberg Hbf' not in texte() and re.match(r'\d\d+ Fahrten', x('#lage')), x('#lage'))
    A.log.clear(); klick('#lw', 1500); pruefe('Linienwege aus dem Zwischenspeicher', an() and not wege() and not any('window' in l for l in A.log), A.log); klick('#tabs [data-t=sv]', 300); pruefe('Reiterwechsel blendet sie aus', not an()); klick('#tabs [data-t=ab]', 300)
    p.fill('#suche', 'Kronau'); p.wait_for_timeout(700); klick('#treffer button', 900); pruefe('Haltestelle gewechselt', x('#hname') == 'Kronau Ortsmitte', x('#hname')); bild('abfahrten')
    pruefe('Drei Reiter, keine Störungen', p.locator('#tabs button').count() == 3 and 'Störung' not in p.inner_text('body') and not any('kvv' in l for l in A.log), x('#tabs'))
    klick('#tabs [data-t=sv]', 300); p.fill('#nur', 's31'); p.wait_for_timeout(2600); pruefe('Linienfilter', '1 Fahrt der Linie S31' in x('#lage'), x('#lage'))
    pruefe('Quellcode, Kontakt und Datenquellen verlinkt', all(p.locator(f'footer a[href="{u}"]').count() for u in ('https://github.com/MutedProdigy/oepnv-karte', 'https://github.com/MutedProdigy/oepnv-karte/issues', 'https://transitous.org/sources/')))
    pruefe('Kein Querscrollen', p.evaluate('document.documentElement.scrollWidth-innerWidth') <= 0); pruefe('Keine Skriptfehler', not p.fehl, p.fehl); p.context.close()

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'] if CHROME else [])
    durchlauf(b, 'handy', 390, 800, False, True); durchlauf(b, 'rechner', 1280, 800, True, False)
    print('ohne Netz'); A.netz['da'] = False; p = seite(b, 390, 800)
    pruefe('Meldung statt leerer Seite', 'nicht erreichbar' in p.x('#lage') and 'nicht abrufbar' in p.x('#svE'), p.x('#lage')); pruefe('Keine Skriptfehler', not p.fehl, p.fehl); b.close()
print(f'\n{len(fehler)} Fehler' if fehler else '\nAlles in Ordnung'); sys.exit(bool(fehler))
