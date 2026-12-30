#!/usr/bin/env python3
"""Erzeugt src/grenze.js: den Umriss Deutschlands samt Küstengewässern, vereinfacht.

Quelle: Bundesamt für Kartographie und Geodäsie (BKG), VG250, Datenlizenz Deutschland Namensnennung 2.0.
Aufruf: python3 werkzeug/grenze.py [datei.json]   (ohne Datei wird beim BKG abgerufen, rund 2 MB)
"""
import json
import math
import pathlib
import sys
import urllib.request

URL = ('https://sgx.geodatenzentrum.de/wfs_vg250?service=WFS&version=2.0.0&request=GetFeature'
       '&typeNames=vg250:vg250_sta&outputFormat=application/json&srsName=EPSG:4326')
TOLERANZ = .2  # km
KLEINSTE = 1.5  # km², kleinere Inseln und Exklaven entfallen
BREITE, LAENGE = 111.2, 111.2 * math.cos(math.radians(51))


def km(p):
    return p[0] * LAENGE, p[1] * BREITE


def umriss(flaechen):
    """Hebt gemeinsame Kanten benachbarter Flächen auf und verkettet den Rest zu Ringen."""
    kanten = {}
    for ring in flaechen:
        punkte = [(round(x, 6), round(y, 6)) for x, y in ring]
        for a, b in zip(punkte, punkte[1:]):
            if a == b:
                continue
            if a in kanten.get(b, ()):
                kanten[b].remove(a)
            else:
                kanten.setdefault(a, []).append(b)
    kanten = {a: z for a, z in kanten.items() if z}
    while kanten:
        start = p = next(iter(kanten))
        ring = [p]
        while True:
            ziele = kanten.get(p)
            if not ziele:
                break
            p, alt = ziele.pop(), p
            if not ziele:
                del kanten[alt]
            ring.append(p)
            if p == start:
                yield ring
                break


def flaeche(ring):
    p = [km(q) for q in ring]
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:]))) / 2


def vereinfache(ring):
    """Douglas-Peucker ohne Rekursion."""
    p = [km(q) for q in ring]
    fern = max(range(len(p)), key=lambda i: math.dist(p[0], p[i]))
    behalten, stapel = {0, fern, len(p) - 1}, [(0, fern), (fern, len(p) - 1)]
    while stapel:
        a, b = stapel.pop()
        (ax, ay), (bx, by) = p[a], p[b]
        dx, dy = bx - ax, by - ay
        laenge = math.hypot(dx, dy) or 1e-9
        i, d = max(((i, abs((p[i][0] - ax) * dy - (p[i][1] - ay) * dx) / laenge) for i in range(a + 1, b)),
                   key=lambda t: t[1], default=(0, 0))
        if d > TOLERANZ:
            behalten.add(i)
            stapel += [(a, i), (i, b)]
    return [ring[i] for i in sorted(behalten)]


def kodiere(ring, stellen=3):
    """Encoded Polyline wie in den Antworten von Transitous, src/skript/grundlagen.js dek() packt sie aus."""
    aus, vorher = '', (0, 0)
    for lon, lat in ring:
        jetzt = round(lat * 10 ** stellen), round(lon * 10 ** stellen)
        for w, v in zip(jetzt, vorher):
            d = (w - v) << 1
            d = ~d if w < v else d
            while d >= 32:
                aus += chr((32 | (d & 31)) + 63)
                d >>= 5
            aus += chr(d + 63)
        vorher = jetzt
    return aus


daten = json.load(open(sys.argv[1]) if len(sys.argv) > 1 else urllib.request.urlopen(URL, timeout=60))
flaechen = [ring for f in daten['features'] if f['properties']['bsg'] == 1 or 'Deutschland' in f['properties']['gen']
            for teil in f['geometry']['coordinates'] for ring in teil]
ringe = sorted((r for r in umriss(flaechen) if flaeche(r) > KLEINSTE), key=flaeche, reverse=True)
klein = [vereinfache(r) for r in ringe]
zeilen = ',\n'.join('  ' + json.dumps(kodiere(r)) for r in klein)
ziel = pathlib.Path(__file__).resolve().parent.parent / 'src/grenze.js'
ziel.write_text('// Umriss Deutschlands mit Küstengewässern, erzeugt von werkzeug/grenze.py. Quelle: BKG, VG250, dl-de/by-2-0,\n'
                '// vereinfacht auf 200 m\nconst GRENZE = [\n' + zeilen + ',\n].map((s) => dek(s, 3));\n', encoding='utf-8')
print(f'{len(ringe)} Ringe, {sum(map(len, klein))} von {sum(map(len, ringe))} Punkten, {ziel.stat().st_size // 1024} KB')
print('Flächen in km²:', [round(flaeche(r)) for r in ringe[:8]])
