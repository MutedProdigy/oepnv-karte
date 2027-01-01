"""Prüft Logo und Startbildschirm-App: Symbole, Manifest und ob der Browser die Seite als App annimmt.

Ausführen: python3 build.py && .venv/bin/python tests/test_app.py [Ordner statt dist/]
"""
import functools
import http.server
import json
import os
import pathlib
import struct
import sys
import tempfile
import threading

from playwright.sync_api import sync_playwright

import attrappe as A
from werkzeug import CHROME

BASIS = pathlib.Path(__file__).resolve().parent.parent
DIST = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else BASIS / 'dist'
fehler = []


def pruefe(name, ok, ist=''):
    print(('  ok     ' if ok else '  FEHLER ') + name + ('' if ok else f' -> {ist}'))
    if not ok:
        fehler.append(name)
        if os.environ.get('GITHUB_ACTIONS'):
            print(f'::error::{name} -> {str(ist)[:400]!r}')


class Still(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.webmanifest': 'application/manifest+json'}

    def log_message(self, *a):
        pass


def png(datei):
    """Breite und Höhe aus dem Kopf der PNG-Datei."""
    k = datei.read_bytes()[:24] if datei.exists() else b''
    return struct.unpack('>II', k[16:24]) if k[:8] == b'\x89PNG\r\n\x1a\n' else None


# Liegt alles nebeneinander, in der angegebenen Größe?
m = json.loads((DIST / 'manifest.webmanifest').read_text('utf-8')) if (DIST / 'manifest.webmanifest').exists() else {}
pruefe('Manifest nennt Name, Start und eigenes Fenster',
       m.get('name') and m.get('short_name') and m.get('start_url') == './' and m.get('display') == 'standalone', m)
icons = m.get('icons', [])
pruefe('Symbole mit 192 und 512 Pixeln, auch zum Zuschneiden',
       {(i['sizes'], i['purpose']) for i in icons} == {(g, z) for g in ('192x192', '512x512') for z in ('any', 'maskable')}, icons)
falsch = {i['src']: png(DIST / i['src']) for i in icons if png(DIST / i['src']) != tuple(map(int, i['sizes'].split('x')))}
pruefe('Symboldateien haben die angegebene Größe', icons and not falsch, falsch)
pruefe('Apple-Symbol hat 180 Pixel', png(DIST / 'apple-touch-icon.png') == (180, 180), png(DIST / 'apple-touch-icon.png'))
alt = [d.name for d in (BASIS / 'src/app').iterdir() if not (DIST / d.name).exists() or (DIST / d.name).read_bytes() != d.read_bytes()]
pruefe('dist/ enthält die Dateien aus src/app/', not alt, alt)

dienst = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Still, directory=str(DIST)))
threading.Thread(target=dienst.serve_forever, daemon=True).start()
adresse = f'http://127.0.0.1:{dienst.server_port}/'

with sync_playwright() as pw, tempfile.TemporaryDirectory() as profil:
    # Nur ein vollständiger Browser mit eigenem Profil sagt, ob er die Seite als App annimmt
    b = pw.chromium.launch_persistent_context(profil, **(dict(executable_path=CHROME, args=['--no-sandbox']) if CHROME else dict(channel='chromium')),
                                              viewport=dict(width=390, height=800), locale='de-DE', timezone_id='Europe/Berlin')
    p = b.new_page()
    p.route('**/*', lambda r: r.continue_() if r.request.url.startswith(adresse) else A.route(r))
    p.goto(adresse)
    p.wait_for_timeout(1500)

    # Das Logo im Browsertab steckt in der Datei selbst und muss sich auch zeichnen lassen
    tab = p.evaluate("""async () => {
      const l = document.querySelector('link[rel=icon][type="image/svg+xml"]');
      if (!l || !l.href.startsWith('data:')) return l && l.href;
      const i = new Image(); i.src = l.href; await i.decode();
      const c = new OffscreenCanvas(32, 32).getContext('2d'); c.drawImage(i, 0, 0, 32, 32);
      const f = (x, y) => [...c.getImageData(x, y, 1, 1).data].join();
      return { ecke: f(0, 0), mitte: f(16, 16), flaeche: f(16, 10) };
    }""")
    pruefe('Logo im Browsertab: durchsichtige Ecke, grünes H auf Gelb',
           tab == dict(ecke='0,0,0,0', mitte='0,99,47,255', flaeche='255,216,0,255'), tab)

    # Android schneidet bis auf den inneren Kreis von 80 % alles ab: außerhalb darf nur Gelb sein
    rand = p.evaluate("""async () => {
      const i = new Image(); i.src = 'icon-app-512.png'; await i.decode();
      const c = new OffscreenCanvas(512, 512).getContext('2d'); c.drawImage(i, 0, 0);
      const d = c.getImageData(0, 0, 512, 512).data; let n = 0;
      for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
        const k = (y * 512 + x) * 4;
        if (Math.hypot(x - 255.5, y - 255.5) > 204.8 && (d[k] !== 255 || d[k + 1] !== 216 || d[k + 2] || d[k + 3] !== 255)) n++;
      }
      return n;
    }""") if (DIST / 'icon-app-512.png').exists() else 'fehlt'
    pruefe('App-Symbol übersteht das Zuschneiden', rand == 0, rand)

    links = p.evaluate("""async () => Promise.all([...document.querySelectorAll('link[rel=icon],link[rel=manifest],link[rel=apple-touch-icon]')]
      .map(async l => [l.rel, (await fetch(l.href)).ok]))""") if tab else []
    pruefe('Alle verlinkten Dateien sind da', len(links) == 4 and all(ok for _, ok in links), links)

    c = p.context.new_cdp_session(p)
    gelesen = c.send('Page.getAppManifest')
    pruefe('Browser liest das Manifest ohne Beanstandung', gelesen.get('data') and not gelesen['errors'], gelesen.get('errors') or gelesen)
    def hindernisse():
        p.wait_for_timeout(1000)
        return [e['errorId'] for e in c.send('Page.getInstallabilityErrors')['installabilityErrors']]

    ist = hindernisse()
    p.route(adresse + 'leer', lambda r: r.fulfill(body='<title>leer</title>', content_type='text/html'))
    p.goto(adresse + 'leer')
    if 'no-manifest' in hindernisse():
        pruefe('Browser nimmt die Seite als App an', not ist, ist)
    else:   # eine leere Seite darf nicht durchgehen, sonst sagt die Antwort nichts
        print('  offen   Dieser Browser sagt nicht, ob er die Seite als App annimmt')
    b.close()

dienst.shutdown()
print(f'{len(fehler)} Fehler' if fehler else 'alles in Ordnung')
sys.exit(bool(fehler))
