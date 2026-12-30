// Bedienung
function tab(t) {
  offen = t;
  for (const k of ['sv', 'ro', 'ab']) {
    $('#' + k).hidden = k !== t;
    $(`#tabs [data-t=${k}]`).setAttribute('aria-selected', k === t);
  }
  if (rv && rv.wo !== t) routeWeg();
  if (hw && t !== 'ab') wegeZu();
  const d = $('#' + t).getBoundingClientRect().top - $('#tabs').getBoundingClientRect().bottom;
  if (d < 0) $('aside').scrollTop += d;
  if (t === 'sv' && !VB.sv.laedt && Date.now() - VB.sv.t > 6e4) strecke();
  if (t === 'ab' && tafelL !== hier && Date.now() - tafelT > 5e4) tafel();
}

$('#tabs').addEventListener('click', (e) => {
  if (e.target.dataset.t) tab(e.target.dataset.t);
});

$('#arten').addEventListener('click', (e) => {
  const a = e.target.closest('button')?.dataset.a;
  if (!a) return;
  aus = aus.includes(a) ? aus.filter((x) => x !== a) : [...aus, a];
  mem.set('aus', aus);
  zaehlen();
  zeichnen();
  $(`[data-a=${a}]`).focus();
  if (hw) wege(hw.h, true);
});

// Fehlt die gesuchte Linie im Ausschnitt, zoomt die Karte so weit heraus, wie noch alle Verkehrsmittel geladen werden
let nurOffen = '';

const nurSichtbar = () => {
  const b = karte.getBounds(), t = Date.now();
  return F.some((v) => istNur(v) && b.contains(ort(v, t).p));
};

function nurSuchen() {
  if (!nur || !stand || nurSichtbar()) return;
  const ziel = Math.ceil((karte.getZoom() + Math.log2(Math.sqrt(sichtflaeche() / 11e3))) * 4) / 4;
  if (ziel < karte.getZoom() - .25) {
    nurOffen = nur;
    springe(() => karte.setZoom(ziel));
  } else nurFehlt();
}

function nurFehlt() {
  nurOffen = '';
  // Weit draußen sind Busse und Trams gar nicht geladen, da lässt sich nichts über sie sagen
  sag(
    stufe() < 11
      ? `Linie ${nur} nicht gefunden. ${erstNaeher()} erscheinen beim Heranzoomen`
      : `Linie ${nur} fährt gerade nicht in diesem Ausschnitt`,
  );
}

$('#nur').addEventListener('input', (e) => {
  nur = linie(e.target.value);
  nurOffen = '';
  zaehlen();
  zeichnen();
  clearTimeout(nT);
  nT = setTimeout(nurSuchen, 700);
});

let nT, hu;

const sag = (t, ms = 6e3) => {
  clearTimeout(hu);
  $('#hinweis').textContent = t;
  hu = setTimeout(() => $('#hinweis').textContent = '', ms);
};

let ich;

$('#ort').addEventListener('click', () => {
  sag('Standort wird gesucht', 12e3);
  karte.locate({ timeout: 1e4 });
});

karte.on('locationfound', async (e) => {
  hand++;
  folge(false);
  sag('');
  ich?.remove();
  ich = L.circleMarker(e.latlng, {
    radius: 8,
    color: '#fff',
    weight: 3,
    fillColor: '#1a73e8',
    fillOpacity: 1,
    interactive: false,
  }).addTo(karte);
  springe(() => karte.setView(e.latlng, 15));
  const { lat: a, lng: o } = e.latlng;
  try {
    const n = (await stops(a - .012, o - .018, a + .012, o + .018)).sort((x, y) =>
      km(x.p, [a, o]) - km(y.p, [a, o])
    )[0];
    if (n) {
      if (hw) wegeZu();
      setze(n);
      tab('ab');
    } else sag('Keine Haltestelle im Umkreis von gut einem Kilometer.');
  } catch {
    sag('Haltestellen sind gerade nicht abrufbar.');
  }
}).on(
  'locationerror',
  (e) =>
    sag(
      e.code === 1
        ? 'Der Browser hat den Standort nicht freigegeben.'
        : 'Standort nicht verfügbar. Er braucht meist eine https-Adresse.',
    ),
);

karte.on('contextmenu', (e) => {
  setzNach({ name: 'Punkt auf der Karte', p: [e.latlng.lat, e.latlng.lng] });
});

const runde = () => {
  if (document.hidden) return;
  fahrzeuge();
  if (offen === 'ab') tafel();
  if (offen === 'sv' && !VB.sv.laedt && Date.now() - VB.sv.t > 11e4) strecke();
  if (offen === 'ro' && VB.ro.I && !VB.ro.laedt && VB.ro.frage?.art === 'jetzt' && Date.now() - VB.ro.t > 11e4) {
    suche(true);
  }
  if (wahl) fahrtHolen(wahl);
  // Holt nach, was wegen einer Störung fehlt
  haltLaden();
};

// Abgerufen wird jede Minute zur Sekunde 50. Alle Zeiten liegen auf vollen Minuten, und so ist jede Abfahrt der nächsten
// Minute rechtzeitig da. Sonst bleiben Fahrzeuge bis zum folgenden Abruf an der Haltestelle stehen
const takt = () => {
  const jetzt = Date.now(), naechste = Math.ceil((jetzt + 5e3 - 5e4) / 6e4) * 6e4 + 5e4;
  setTimeout(() => {
    takt();
    runde();
  }, naechste - jetzt);
};

takt();

setInterval(() => {
  if (!document.hidden) {
    zeichnen();
    folgeSchritt();
    restzeiten();
    if (trip) fahrtZeigen();
  }
}, 1000);

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - stand > 5e4) runde();
});

let erst = true;

new ResizeObserver(() => {
  karte.invalidateSize();
  if (erst) {
    erst = false;
    heim();
  }
  bald();
}).observe($('#feld'));

document.fonts?.ready.then(bald);
kopf();
tafel();
strKopf();
formular();
tab('sv');
zaehlen();
$('#tafel').innerHTML = '<p class="leer">Abfahrten werden geladen</p>';
runde();
