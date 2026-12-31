// Route planen
const ICH = { ich: true, name: 'Mein Standort' };
let rVon = ICH, rNach = null, ziele = mem.get('ziele', []), vor = { von: [], nach: [] };

// Getippter Text ohne Auswahl bleibt stehen
const formular = () => {
  if (rVon) $('#von').value = rVon.name;
  if (rNach) $('#nach').value = rNach.name;
};

const wo = () =>
  new Promise((ok, no) => {
    if (!navigator.geolocation || !isSecureContext) return no(Error('sicher'));
    navigator.geolocation.getCurrentPosition((g) => ok([g.coords.latitude, g.coords.longitude]), (e) =>
      no(Error(e.code === 1 ? 'erlaubt' : 'weg')), { enableHighAccuracy: true, timeout: 12e3, maximumAge: 6e4 });
  });

// Auffrischen (still) und „Spätere Verbindungen“ (mehr) beziehen sich auf die zuletzt abgeschickte Suche in x.frage,
// nicht auf das, was gerade im Formular steht
let rL = 0;

async function suche(still, mehr) {
  const x = VB.ro, frisch = !still && !mehr;
  if (!frisch && !x.frage) return;
  const nr = ++rL, offeneFahrt = wahl;
  if (frisch) {
    zuL();
    if (!rVon || !rNach) {
      x.I = x.frage = null;
      x.laedt = false;
      x.fehler = !rNach
        ? 'Bitte ein Ziel eingeben und aus der Liste wählen.'
        : 'Bitte einen Start eingeben und aus der Liste wählen.';
      if (rv) routeWeg();
      ergebnis('ro');
      return;
    }
    x.frage = { von: rVon, nach: rNach, art: $('#wz').value, zt: $('#wt').value, fern: !$('#nv').checked };
  }
  const { von, nach, art, zt, fern } = x.frage;
  let t = art === 'jetzt' ? 0 : +new Date(zt || Date.now()), an = art === 'an';
  if (mehr && x.I?.length) {
    t = nachladen(x);
    an = false;
  }
  x.laedt = true;
  x.fehler = '';
  if (frisch) {
    if (rv) routeWeg();
    x.I = x.gemerkt = null;
    x.mehr = false;
    ergebnis('ro');
  }
  try {
    if (von.ich && (frisch || !ICH.p)) {
      if (frisch) $('#roE').innerHTML = '<p class="leer">Standort wird bestimmt</p>';
      ICH.p = await wo();
      ich?.remove();
      ich = L.circleMarker(ICH.p, {
        radius: 8,
        color: '#fff',
        weight: 3,
        fillColor: '#1a73e8',
        fillOpacity: 1,
        interactive: false,
      }).addTo(karte);
      if (nr === rL && frisch) ergebnis('ro');
    }
    if (nach.ich) ICH.p = await wo();
    const e = await plane(von, nach, { t, an, fern, n: mehr ? 5 : anzahl(x, 5) });
    if (nr !== rL) return;
    x.laedt = false;
    uebernimm('ro', e.I, !!mehr, mehr ? x.fuss : e.fuss);
    ergebnis('ro');
    // Wer inzwischen ein Fahrzeug geöffnet hat, behält es. Das Ergebnis steht dann nur in der Liste
    if (frisch && offen === 'ro' && (!wahl || wahl === offeneFahrt)) {
      const k = x.I.find((v) => !ausfall(v));
      if (k) waehle('ro', k.k);
      $('#roE').scrollIntoView({ block: 'start' });
      $('aside').scrollTop -= 66;
    }
  } catch (e) {
    if (nr !== rL) return;
    x.laedt = false;
    x.t = Date.now();
    x.fehler = {
      sicher: 'Den Standort gibt der Browser nur auf einer https-Adresse frei. Bitte den Start eintippen.',
      erlaubt: 'Der Standort ist im Browser nicht freigegeben. Bitte freigeben oder den Start eintippen.',
      weg: 'Der Standort lässt sich gerade nicht bestimmen. Bitte den Start eintippen.',
    }[e.message] || 'Die Verbindungssuche ist gerade nicht erreichbar.';
    ergebnis('ro');
  }
}

// Lohnt sich das Auffrischen? „Jetzt los“ immer, mit fester Uhrzeit ab zwei Stunden vor der ersten Abfahrt bis zur
// letzten Ankunft
function routeAktuell() {
  const x = VB.ro, n = Date.now();
  if (!x.frage) return false;
  // Nach dem Neuladen der Seite ist die Frage bekannt, aber noch nichts geladen. Nach einem Fehler nicht von selbst
  // wiederholen, sonst fragt der Browser immer wieder nach dem Standort
  if (!x.I) return !x.t;
  return x.frage.art === 'jetzt' || x.I.some((v) => v.a < n + 72e5 && v.b > n);
}

const zuL = () => {
  $('#vonL').innerHTML = $('#nachL').innerHTML = '';
};

function setzNach(o) {
  rNach = o;
  if (!rVon) rVon = ICH;
  formular();
  VB.ro.gemerkt = null;
  tab('ro');
  suche();
}

// vorQ: Suchtext, zu dem die gezeigten Vorschläge gehören (leer bei Schnellauswahl)
const vorQ = {},
  tipp = {},
  gewaehlt = (f) => f === 'von' ? rVon : rNach,
  leerL = (f, s) => $(`#${f}L`).innerHTML = `<p class="leer">${s}</p>`;

const findeOrte = async (q) => {
  const g = await hol(`${T}v1/geocode?text=${enc(q)}&language=de&${umgebung()}&numResults=15`),
    A = g.filter((x) => (x.type !== 'STOP' || (x.modes || []).some(gruppe)) && grenznah([x.lat, x.lon])).map((x) => {
      const a = (x.areas || []).find((a) => a.default)?.name || '',
        b = x.type === 'STOP'
          ? ((x.modes || []).some((m) => gruppe(m) === 'bahn' || gruppe(m) === 'fern') ? 'Bahnhof' : 'Haltestelle')
          : x.type === 'ADDRESS'
          ? 'Adresse'
          : 'Ort';
      return {
        name: x.name + (a && !x.name.includes(a) ? ', ' + a : ''),
        o: b,
        p: [x.lat, x.lon],
        ...(x.type === 'STOP' ? { id: x.id } : {}),
      };
    });
  return einmal(A, (o) => o.name + o.o).slice(0, 7);
};

const zeigL = (f, A, q = '') => {
  vor[f] = A;
  vorQ[f] = q;
  $(`#${f}L`).innerHTML = A.map((o, i) =>
    `<button type="button" data-i="${i}">${esc(o.name)}${o.o ? ` <small>${esc(o.o)}</small>` : ''}</button>`
  ).join('');
};

// Die letzten fünf Ziele stehen beim nächsten Mal zur Auswahl
function merkeZiel(o) {
  if (o.ich) return;
  ziele = [{ name: o.name, p: o.p, id: o.id }, ...ziele.filter((z) => z.name !== o.name)].slice(0, 5);
  mem.set('ziele', ziele);
}

const schnell = (f) =>
  [
    ...(f === 'von' ? [ICH] : []),
    ...ziele,
    ...favs.map((x) => ({ id: x.id, name: voll(x), p: x.p })).filter((x) => !ziele.some((z) => z.name === x.name)),
    ...(f === 'nach' ? [ICH] : []),
  ].slice(0, 7);

for (const f of ['von', 'nach']) {
  const I = $('#' + f);
  I.addEventListener('focus', () => {
    I.select();
    if (!(f === 'nach' ? rNach : null)) zeigL(f, schnell(f));
  });
  I.addEventListener('input', () => {
    clearTimeout(tipp[f]);
    if (f === 'von') rVon = null;
    else rNach = null;
    const q = I.value.trim();
    if (q.length < 3) return zeigL(f, q ? [] : schnell(f));
    tipp[f] = setTimeout(async () => {
      const noch = () => I.value.trim() === q && !gewaehlt(f);
      try {
        const A = await findeOrte(q);
        if (noch()) {
          zeigL(f, A, q);
          if (!A.length) leerL(f, 'Nichts gefunden.');
        }
      } catch {
        if (noch()) leerL(f, 'Die Suche ist gerade nicht erreichbar.');
      }
    }, 350);
  });
  $(`#${f}L`).addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    const o = vor[f][b.dataset.i];
    if (f === 'von') rVon = o;
    else {
      rNach = o;
      merkeZiel(o);
    }
    formular();
    zuL();
    if (rVon && rNach) suche();
  });
}

// Enter nimmt den ersten Treffer zum getippten Text. Sind die Vorschläge dazu noch nicht da, wird darauf gewartet
$('#rf').addEventListener('submit', async (e) => {
  e.preventDefault();
  document.activeElement?.blur();
  for (const f of ['von', 'nach']) {
    const I = $('#' + f), q = I.value.trim();
    if (gewaehlt(f) || !q) continue;
    clearTimeout(tipp[f]);
    let A = vor[f];
    if (vorQ[f] !== q) {
      leerL(f, 'Ort wird gesucht');
      try {
        A = await findeOrte(q);
      } catch {
        leerL(f, 'Die Suche ist gerade nicht erreichbar.');
        return;
      }
    }
    if (I.value.trim() !== q || gewaehlt(f)) return;
    if (!A.length) {
      leerL(f, 'Nichts gefunden.');
      return;
    }
    if (f === 'von') rVon = A[0];
    else {
      rNach = A[0];
      merkeZiel(rNach);
    }
  }
  formular();
  suche();
});

$('#hier').addEventListener('click', () => {
  rVon = ICH;
  ICH.p = null;
  formular();
  zuL();
  if (rNach) suche();
});

$('#tausch').addEventListener('click', () => {
  [rVon, rNach] = [rNach, rVon];
  [$('#von').value, $('#nach').value] = [$('#nach').value, $('#von').value];
  formular();
  zuL();
  if (rVon && rNach) suche();
});

$('#wz').addEventListener('change', (e) => {
  const j = e.target.value === 'jetzt';
  $('#wt').hidden = j;
  if (!j && !$('#wt').value) {
    const d = new Date(Date.now() + 36e5);
    d.setMinutes(0);
    $('#wt').value = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  }
});

$('#hin').addEventListener('click', () => {
  rVon = ICH;
  setzNach({ name: voll(hier), p: hier.p, id: hier.id });
});
