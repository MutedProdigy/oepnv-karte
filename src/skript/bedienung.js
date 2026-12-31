// Bedienung
function tab(t) {
  offen = t;
  for (const k of ['sv', 'ro', 'ab']) {
    $('#' + k).hidden = k !== t;
    $(`#tabs [data-t=${k}]`).setAttribute('aria-selected', k === t);
  }
  if (rv && rv.wo !== t) routeParken();
  if (hw && t !== 'ab') wegeZu();
  if (!rv && VB[t]?.gemerkt) routeHolen(t);
  const d = $('#' + t).getBoundingClientRect().top - $('#tabs').getBoundingClientRect().bottom;
  if (d < 0) $('aside').scrollTop += d;
  if (t === 'sv' && !VB.sv.laedt && Date.now() - VB.sv.t > 6e4) strecke();
  if (t === 'ro' && routeAktuell() && !VB.ro.laedt && Date.now() - VB.ro.t > 6e4) suche(true);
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

// Zuerst der genaue Standort. Klappt der nicht rechtzeitig, etwa im Gebäude, genügt der grobe
let ortGrob = false;

function orten(grob) {
  ortGrob = grob;
  sag('Standort wird gesucht', 14e3);
  karte.locate(grob ? { timeout: 1e4 } : { timeout: 12e3, enableHighAccuracy: true, maximumAge: 2e4 });
}

$('#ort').addEventListener('click', () => orten(false));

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
      if (wahl) zu();
      setze(n);
      tab('ab');
    } else sag('Keine Haltestelle im Umkreis von gut einem Kilometer.');
  } catch {
    sag('Haltestellen sind gerade nicht abrufbar.');
  }
}).on(
  'locationerror',
  (e) => {
    if (e.code !== 1 && !ortGrob) return orten(true);
    sag(
      e.code === 1
        ? 'Der Browser hat den Standort nicht freigegeben.'
        : 'Standort nicht verfügbar. Er braucht meist eine https-Adresse.',
    );
  },
);

karte.on('contextmenu', (e) => {
  setzNach({ name: 'Punkt auf der Karte', p: [e.latlng.lat, e.latlng.lng] });
});

const runde = () => {
  if (document.hidden) return;
  fahrzeuge();
  if (offen === 'ab') tafel();
  if (offen === 'sv' && !VB.sv.laedt && Date.now() - VB.sv.t > 11e4) strecke();
  if (offen === 'ro' && routeAktuell() && !VB.ro.laedt && Date.now() - VB.ro.t > 11e4) suche(true);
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
  if (document.hidden) sitzungMerken();
  else if (Date.now() - stand > 5e4) runde();
});

// Handys laden Seiten im Hintergrund oft neu. Reiter, Routensuche und gewählte Verbindungen überstehen das: 30 Minuten
// lang, eine gewählte Verbindung bis zur Ankunft
const ohneV = (v) => v && { ...v, V: undefined }, mitV = (v) => v && { ...v, V: v.L.filter((l) => l.tripId) };

function sitzungMerken() {
  const verbindung = (wo) => rv?.wo === wo ? rv : VB[wo].gemerkt;
  mem.set('sitzung', {
    t: Date.now(),
    offen,
    ich: ICH.p,
    frage: VB.ro.I && VB.ro.frage,
    sv: ohneV(verbindung('sv')),
    ro: ohneV(verbindung('ro')),
  });
}

addEventListener('pagehide', sitzungMerken);

// Stellt die letzte Sitzung wieder her und nennt den Reiter, der zu öffnen ist
function sitzungHolen() {
  const s = mem.get('sitzung', null);
  try {
    const laeuft = (v) => v?.b > Date.now();
    if (!s || Date.now() - s.t > 18e5 && !laeuft(s.sv) && !laeuft(s.ro)) return 'sv';
    if (laeuft(s.sv)) VB.sv.gemerkt = mitV(s.sv);
    if (laeuft(s.ro)) VB.ro.gemerkt = mitV(s.ro);
    if (s.frage) {
      const ort = (o) => o.ich ? ICH : o;
      ICH.p = s.ich;
      VB.ro.frage = { ...s.frage, von: ort(s.frage.von), nach: ort(s.frage.nach) };
      rVon = VB.ro.frage.von;
      rNach = VB.ro.frage.nach;
      $('#wz').value = s.frage.art;
      $('#wt').value = s.frage.zt;
      $('#wt').hidden = s.frage.art === 'jetzt';
      $('#nv').checked = !s.frage.fern;
      formular();
    }
    return VB[s.offen] || s.offen === 'ab' ? s.offen : 'sv';
  } catch {
    VB.sv.gemerkt = VB.ro.gemerkt = VB.ro.frage = null;
    return 'sv';
  }
}

let erst = true;

new ResizeObserver(() => {
  karte.invalidateSize();
  if (erst) {
    erst = false;
    // Eine wiederhergestellte Verbindung bestimmt den Ausschnitt, sonst die Startregion
    if (rv) routeKarte(rv, true);
    else heim();
  }
  bald();
}).observe($('#feld'));

document.fonts?.ready.then(bald);
kopf();
tafel();
strKopf();
formular();
tab(sitzungHolen());
zaehlen();
$('#tafel').innerHTML = '<p class="leer">Abfahrten werden geladen</p>';
runde();
