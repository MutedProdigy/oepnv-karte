// Folgen: Die Karte bleibt auf dem gewählten Fahrzeug, bis sie verschoben oder die Fahrt geschlossen wird
let folgt = false, zoomLaeuft = false, folgtHinweis = true;

karte.on('zoomstart', () => {
  zoomLaeuft = true;
}).on('zoomend', () => {
  zoomLaeuft = false;
});

const fahrzeugWahl = () => F.find((v) => v.id === wahl);

function folge(an) {
  folgt = an && Boolean(fahrzeugWahl());
  // Fingerzoom, Mausrad und Doppeltippen halten dabei die Mitte fest, sonst zielen sie auf Finger und Mauszeiger
  for (const o of ['touchZoom', 'scrollWheelZoom', 'doubleClickZoom']) karte.options[o] = folgt ? 'center' : true;
  if (folgt) {
    // Aus Linienwegen heraus geht es beim Schließen zurück zur Übersicht
    if (hw) hw.fort = true;
    if (folgtHinweis) sag('Karte folgt, bis sie verschoben wird', 4e3);
    folgtHinweis = false;
    folgeSchritt();
  }
  folgenKnopf();
}

function folgenKnopf() {
  const k = $('#folgen');
  if (!k) return;
  k.hidden = !folgt && !fahrzeugWahl();
  k.setAttribute('aria-pressed', folgt);
}

// Läuft jede Sekunde: schiebt die Karte gleichmäßig nach. Fehlt das Fahrzeug kurz in den Daten, wartet sie
function folgeSchritt() {
  const v = folgt && !zoomLaeuft && !zoomt && fahrzeugWahl();
  if (!v) return;
  const p = ort(v, Date.now()).p, groesse = karte.getSize();
  const weg = karte.latLngToContainerPoint(p).distanceTo(groesse.divideBy(2));
  if (weg < 1) return;
  const ruhig = matchMedia('(prefers-reduced-motion:reduce)').matches || weg > Math.max(groesse.x, groesse.y);
  karte.panTo(p, ruhig ? { animate: false } : { animate: true, duration: weg > 60 ? .5 : 1, easeLinearity: 1 });
}

karte.on('dragstart', () => folgt && folge(false));

$('#map').addEventListener('keydown', (e) => {
  if (folgt && e.key.startsWith('Arrow')) folge(false);
}, { capture: true });

// Bereich, für den geladen wird: der Ausschnitt mit Rand. Beim Folgen kommt dazu, wo er in 35 und 70 Sekunden liegt.
// Sonst müsste ein schneller Zug alle paar Sekunden nachladen
function ladeBereich(rand) {
  const b = karte.getBounds(), v = folgt && fahrzeugWahl();
  if (!v) return b.pad(rand);
  const alle = L.latLngBounds(b.getSouthWest(), b.getNorthEast()), m = b.getCenter();
  for (const s of [35e3, 70e3]) {
    const p = ort(v, Date.now() + s).p, dy = p[0] - m.lat, dx = p[1] - m.lng;
    alle.extend([b.getSouth() + dy, b.getWest() + dx]).extend([b.getNorth() + dy, b.getEast() + dx]);
  }
  return alle.pad(.08);
}
