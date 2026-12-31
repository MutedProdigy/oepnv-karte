// Fahrzeuge
//
// Gemeinsamer Zustand aller Skriptteile
let rv = null; // gewählte Verbindung aus „Strecken“ oder „Route“
let rT = new Set(); // deren Fahrten, auf der Karte hervorgehoben
let hw = null; // Linienwege der angetippten Haltestelle, siehe linienwege.js
let F = []; // alle geladenen Fahrten, siehe bauen()
let P = []; // zuletzt gezeichnete Zeichen, zum Antippen
let halte = []; // Haltestellen im Ausschnitt
let stand = 0; // Zeitpunkt der letzten geglückten Abfrage
let fehler = '';
let geladen = null; // Rechteck, Zeit und Genauigkeit der letzten Abfrage
let wahl = null; // Kennung der gewählten Fahrt
let trip = null; // deren Einzelheiten
let aus = mem.get('aus', []); // ausgeblendete Verkehrsmittel
let nur = ''; // Linienfilter

// Linienfilter: ohne Leerzeichen und Großschreibung, „S2/S3“ passt zu beiden
const glatt = (n) => n.toLowerCase().replace(/\s+/g, ''),
  istNur = (v) => glatt(v.n) === glatt(nur) || v.n.split('/').some((n) => glatt(n) === glatt(nur));

const passt = (v) =>
  (!hw?.T || hw.T.has(v.id)) && !aus.includes(v.g) && (!nur || istNur(v)) || v.id === wahl || rT.has(v.id);

// Datenmenge: Was geladen wird, hängt von der sichtbaren Fläche ab. Der Dienst filtert nach seiner Zoomstufe:
// 6 nur Fernzüge, 7 dazu Regionalzüge, 8 dazu S-Bahnen, 11 alles
const STUFEN = { 6: ['fern'], 7: ['fern', 'bahn'], 8: ['fern', 'bahn'], 11: ['fern', 'bahn', 'tram', 'bus'] };

// Sichtbare Fläche in km²
function sichtflaeche() {
  const b = karte.getBounds(), mitte = b.getCenter().lat;
  return km([b.getSouth(), b.getWest()], [b.getNorth(), b.getWest()]) * km([mitte, b.getWest()], [mitte, b.getEast()]);
}

function stufe() {
  const f = sichtflaeche();
  return f < 12e3 ? 11 : f < 9e4 ? 8 : f < 25e4 ? 7 : 6;
}

// Genauigkeit der Linienverläufe in Nachkommastellen: weit draußen gröber, die Abweichung bleibt unter einem Pixel
const genau = () => {
  const z = karte.getZoom();
  return z < 6.5 ? 2 : z < 9.5 ? 3 : z < 11 ? 4 : 5;
};

// Ändert sich die Art, reicht das Geladene nicht mehr. Mit Linienwegen kommt auf großen Ausschnitten die Umgebung
// der Haltestelle mit allen Verkehrsmitteln dazu
const umHalt = () => hw && stufe() < 11,
  artLaden = () => stufe() + (umHalt() ? ' ' + hw.h.id : '');

const rechteck = (b) => [
  Math.max(b.getSouth(), LAND.getSouth()),
  Math.max(b.getWest(), LAND.getWest()),
  Math.min(b.getNorth(), LAND.getNorth()),
  Math.min(b.getEast(), LAND.getEast()),
];

async function fahrzeuge() {
  const k = rechteck(ladeBereich(.12)), t = Date.now(), pr = genau();
  if (k[0] >= k[2] || k[1] >= k[3]) return;
  const zeit = (d) => new Date(t + d).toISOString();
  // Der Dienst liefert Abfahrten nur bis zur vorletzten vollen Minute vor endTime. In der Nahansicht reicht der Zeitraum
  // eine Minute weiter, damit für stehende Fahrzeuge die nächste Richtung bekannt ist
  const ende = pr === 5 ? 135e3 : 75e3;
  const teil = (k, z) =>
    hol([
      `${T}v6/map/trips?zoom=${z}&min=${k[0].toFixed(4)},${k[1].toFixed(4)}&max=${k[2].toFixed(4)},${k[3].toFixed(4)}`,
      `&startTime=${zeit(-15e3)}&endTime=${zeit(ende)}&precision=${pr}`,
    ].join(''));
  const teile = [teil(k, stufe())];
  if (umHalt()) teile.push(teil([hw.h.p[0] - .3, hw.h.p[1] - .45, hw.h.p[0] + .3, hw.h.p[1] + .45], 11));
  geladen = { k, t, pr, art: artLaden() };
  try {
    const j = (await Promise.all(teile)).flat();
    if (geladen.t !== t) return;
    F = bauen(j, pr);
    if (hw?.T) wegFahrten();
    stand = Date.now();
    fehler = '';
  } catch (e) {
    if (geladen.t !== t) return;
    fehler = e.message.startsWith('HTTP') ? 'Datenquelle antwortet mit ' + e.message : 'Datenquelle nicht erreichbar';
  }
  zaehlen();
  zeichnen();
  folgenKnopf();
  if (nurOffen && nurOffen === nur && !nurSichtbar()) nurFehlt();
}

// Macht aus den Wegstücken der Antwort eine Liste von Fahrten: id, n Linie, g Verkehrsmittel, c Farbe, rt mit Echtzeit,
// S Wegstücke mit a/b Abfahrt/Ankunft, sa Abfahrt nach Plan, va/vb Verspätung dabei in min, von/bis Halte, A/B deren
// Orte, p Punkte, w Weg in km bis zu jedem Punkt
function bauen(j, pr) {
  const M = new Map();
  for (const s of j) {
    const g = gruppe(s.mode), nm = [...new Set(s.trips.map((t) => nameVon(s.mode, t)))].filter(Boolean).join('/');
    if (!g || !nm || s.cancelled) continue;
    let v = M.get(s.trips[0].tripId);
    if (!v) {
      M.set(s.trips[0].tripId, v = { id: s.trips[0].tripId, n: nm, g, c: farbe(s.routeColor, g), rt: false, S: [] });
    }
    v.rt ||= s.realTime;
    const p = dek(s.polyline || '', pr);
    if (!p.length) p.push([s.from.lat, s.from.lon], [s.to.lat, s.to.lon]);
    const w = [0];
    for (let i = 1; i < p.length; i++) w.push(w[i - 1] + km(p[i], p[i - 1]));
    const a = Date.parse(s.departure), b = Date.parse(s.arrival), sa = Date.parse(s.scheduledDeparture);
    const halt = (h) => h.stopId || h.lat + ',' + h.lon, von = halt(s.from), bis = halt(s.to);
    // Mit Linienwegen kommen manche Stücke aus zwei Abrufen
    if (v.S.some((x) => x.a === a && x.b === b && x.von === von && x.bis === bis)) continue;
    v.S.push({
      a,
      b,
      sa,
      va: min(a, sa),
      vb: min(b, Date.parse(s.scheduledArrival)),
      von,
      bis,
      A: [s.from.lat, s.from.lon],
      B: [s.to.lat, s.to.lon],
      p,
      w,
      nach: s.to.name,
    });
  }
  const V = [...M.values()];
  V.forEach((v) => verteile(ordne(v.S)));
  // dieselbe Fahrt kommt manchmal aus zwei Quellen: gleiche Linie, gleiche Sollzeit, gleiche Halte. Verglichen werden die
  // Orte der Halte, nicht die gerundeten Linien, sonst verschwinden Bahnen der Gegenrichtung
  const N = {}, n = Date.now();
  return V.filter((v) => imLand(ort(v, n).p)).sort((a, b) => b.rt - a.rt).filter((v) => {
    const s = v.S[0], L = N[v.g + v.n] ||= [];
    if (
      L.some((o) => o.S.some((x) => x.sa === s.sa && km(x.A, s.A) < .12 && km(x.B, s.B) < .15))
    ) {
      return false;
    }
    L.push(v);
    return true;
  });
}

// Ordnet Wegstücke in Fahrtrichtung. Bei gleicher Abfahrtsminute zählt, welches an das vorige anschließt
function ordne(S) {
  S.sort((x, y) => x.a - y.a || x.b - y.b);
  for (let i = 0; i < S.length - 1; i++) {
    const gleich = S.slice(i).filter((x) => x.a === S[i].a);
    if (gleich.length < 2) continue;
    const n = i && gleich.find((x) => x.von === S[i - 1].bis) ||
      gleich.find((x) => !gleich.some((y) => y !== x && y.bis === x.von)) || S[i];
    S.splice(S.indexOf(n), 1);
    S.splice(i, 0, n);
  }
  return S;
}

// Der Fahrplan kennt nur ganze Minuten, kurze Abschnitte dauern darin 0 min. Sie teilen sich die Zeit bis zur nächsten
// Ankunft nach ihrer Länge, höchstens eine Minute. Sonst springt das Fahrzeug
function verteile(S) {
  for (let i = 0; i < S.length; i++) {
    if (S[i].b > S[i].a) continue;
    let j = i;
    while (S[j].b <= S[j].a && S[j + 1]?.a === S[i].a) j++;
    const G = S.slice(i, j + 1), start = S[i].a, ende = G.at(-1).b > start ? G.at(-1).b : start + 6e4;
    const lang = G.reduce((s, x) => s + x.w.at(-1) + .01, 0);
    let t = start;
    for (const x of G) {
      x.a = t;
      x.b = t += (ende - start) * (x.w.at(-1) + .01) / lang;
    }
    G.at(-1).b = ende;
    i = j;
  }
  return S;
}

// Wo die Fahrt v zur Zeit t ist: p Punkt, r Richtung (null, wenn unbekannt), h steht gerade, v Verspätung in min,
// nach nächster Halt
function ort(v, t) {
  let s = v.S[0];
  for (const x of v.S) {
    s = x;
    if (t <= x.b) break;
  }
  const q = Math.min(1, Math.max(0, (t - s.a) / (s.b - s.a))), d = q * s.w.at(-1);
  let i = 1;
  while (i < s.w.length - 1 && s.w[i] < d) i++;
  const A = s.p[i - 1], B = s.p[i] || A, l = (s.w[i] ?? 0) - s.w[i - 1], f = l > 0 ? (d - s.w[i - 1]) / l : 0;
  // Im Stehen zählt die Richtung der nächsten Abfahrt, gemessen über die ersten 30 m. Ist keine bekannt, meist weil die
  // Fahrt hier endet, bleibt sie offen
  const steht = t < s.a || q >= 1, start = s.p[0];
  const voraus = steht ? t < s.a && s.p.find((x) => km(x, start) > .03) : l > 0 && B;
  return {
    p: [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f],
    r: voraus ? richtung(steht ? start : A, voraus) : null,
    h: steht,
    v: Math.max(0, t < s.a ? s.va : s.vb),
    nach: s.nach,
  };
}

const richtung = (a, b) => Math.atan2(-(b[0] - a[0]) / Math.cos(a[0] * Math.PI / 180), b[1] - a[1]);

function zaehlen() {
  const b = karte.getBounds(),
    t = Date.now(),
    S = F.filter((v) => !hw?.T || hw.T.has(v.id)).map((v) => ({ v, o: ort(v, t) })).filter((x) => b.contains(x.o.p)),
    Z = S.filter((x) => passt(x.v)),
    sp = Z.filter((x) => x.v.rt && x.o.v >= 3).length;
  const wo = nur
    ? ' der Linie ' + esc(nur.toUpperCase())
    : `<span class="lang"> ${hw?.T ? 'auf diesen Linien' : 'auf der Karte'}</span>`;
  const verspaetet = sp
    ? sp + ' <span class="lang">mindestens</span><span class="kurz">ab</span> 3 min zu spät'
    : 'Keine Verspätung ab 3 min';
  if (stand) {
    inhalt('#lage', `${Z.length || 'Keine'} ${Z.length > 1 ? 'Fahrten' : 'Fahrt'}${wo}`);
    inhalt('#stand', `${verspaetet}, ${uhr(stand)} Uhr${fehler ? '. ' + esc(fehler) : ''}`);
  } else {
    inhalt('#lage', esc(fehler || 'Fahrten werden geladen'));
    inhalt(
      '#stand',
      fehler ? 'Neuer Versuch in einer Minute' : '<span class="lang">Verbindung wird aufgebaut</span>',
    );
  }
  const arten = Object.entries(ART).map(([k, [name, c]]) => {
    // Verkehrsmittel, die auf dieser Zoomstufe nicht geladen sind, bekommen einen Strich statt einer Null
    const zahl = STUFEN[stufe()].includes(k) || hw?.T ? S.filter((x) => x.v.g === k).length : '–';
    return `<button type="button" data-a="${k}" aria-pressed="${!aus.includes(k)}">` +
      `<b><i style="--c:${c}"></i>${zahl}</b>${name}</button>`;
  });
  inhalt('#arten', arten.join(''));
}

function zeichnen() {
  const g = karte.getSize(), d = Math.min(devicePixelRatio || 1, 2.5), z = karte.getZoom(), t = Date.now();
  if (cv.width !== Math.round(g.x * d) || cv.height !== Math.round(g.y * d)) {
    cv.width = Math.round(g.x * d);
    cv.height = Math.round(g.y * d);
    cv.style.width = g.x + 'px';
    cv.style.height = g.y + 'px';
  }
  cx.setTransform(d, 0, 0, d, 0, 0);
  cx.clearRect(0, 0, g.x, g.y);
  cx.textAlign = 'center';
  cx.textBaseline = 'middle';
  if (z >= 13.5) {
    for (const h of halte) {
      const q = karte.latLngToContainerPoint(h.p);
      h.x = q.x;
      h.y = q.y;
      cx.beginPath();
      cx.arc(q.x, q.y, z >= 15 ? 8 : 5.5, 0, 7);
      cx.fillStyle = '#ffd800';
      cx.fill();
      cx.lineWidth = 2;
      cx.strokeStyle = '#00632f';
      cx.stroke();
      if (z >= 15) {
        cx.fillStyle = '#00632f';
        cx.font = '700 10px "Istok Web",sans-serif';
        cx.fillText('H', q.x, q.y + .5);
      }
    }
  }
  if (hw && !wahl) wegHalte(z);
  P = [];
  // Weit draußen haben Fernzüge Vorrang, sonst S-Bahnen und Regionalzüge
  const weit = z < 8.5, R = { bus: 0, tram: 1, fern: weit ? 4 : 2, bahn: 3 }, K = [], punkte = [], schilder = [];
  for (const v of F.filter(passt).sort((a, b) => (b.id === wahl) - (a.id === wahl) || R[b.g] - R[a.g])) {
    const o = ort(v, t), q = karte.latLngToContainerPoint(o.p);
    if (q.x < -30 || q.y < -30 || q.x > g.x + 30 || q.y > g.y + 30) continue;
    const an = v.id === wahl || rT.has(v.id), fs = z < 11 && !an ? 10.5 : 13;
    cx.font = `700 ${fs}px "Istok Web",sans-serif`;
    const w = Math.max(cx.measureText(v.n).width + 8, fs + 7),
      h = fs + 6,
      x = { v, o, x: q.x, y: q.y, w, h, fs, an, sp: v.rt && o.v >= 3 ? (o.v >= 10 ? '#c4122f' : '#e87500') : '' };
    let gross = an || nur || hw?.T || z >= 12.5 || v.g === 'bahn' || v.g === 'fern' && (weit || z >= 10.5);
    if (
      gross && !an && z < 14.5 &&
      K.some((k) => Math.abs(k.x - x.x) < (k.w + w) / 2 && Math.abs(k.y - x.y) < (k.h + h) / 2)
    ) gross = false;
    if (gross) K.push(x);
    x.punkt = !gross;
    (gross ? schilder : punkte).push(x);
  }
  for (const x of punkte.reverse()) {
    P.push(x);
    cx.globalAlpha = x.v.rt ? 1 : .6;
    cx.beginPath();
    cx.arc(x.x, x.y, z < 11 ? 3.6 : 5, 0, 7);
    cx.fillStyle = x.v.c;
    cx.fill();
    cx.lineWidth = x.sp ? 2.2 : 1.2;
    cx.strokeStyle = x.sp || '#fff';
    cx.stroke();
  }
  for (const x of schilder.reverse()) {
    P.push(x);
    const { v, o, w, h, fs, an, sp } = x, q = x;
    cx.globalAlpha = v.rt || an ? 1 : .6;
    cx.font = `700 ${fs}px "Istok Web",sans-serif`;
    if (an) {
      cx.beginPath();
      cx.arc(q.x, q.y, Math.max(w, h) * .5 + 9, 0, 7);
      cx.lineWidth = 4;
      cx.strokeStyle = '#1a73e8';
      cx.stroke();
    }
    // Richtungspfeil: ausgefüllt in Fahrt, nur der Umriss im Stehen
    if (o.r !== null && z >= 11.5) {
      const e = Math.abs(Math.cos(o.r)) * w / 2 + Math.abs(Math.sin(o.r)) * h / 2 + 7;
      cx.save();
      cx.translate(q.x, q.y);
      cx.rotate(o.r);
      cx.beginPath();
      cx.moveTo(e + 1, 0);
      cx.lineTo(e - 7, -5);
      cx.lineTo(e - 7, 5);
      cx.closePath();
      cx.strokeStyle = '#fff';
      cx.lineWidth = o.h ? 5 : 1.5;
      cx.stroke();
      if (o.h) {
        cx.strokeStyle = v.c;
        cx.lineWidth = 2;
        cx.stroke();
      }
      cx.fillStyle = o.h ? '#fff' : v.c;
      cx.fill();
      cx.restore();
    }
    cx.beginPath();
    cx.roundRect(q.x - w / 2, q.y - h / 2, w, h, 4);
    cx.fillStyle = v.c;
    cx.fill();
    cx.lineWidth = 1.6;
    cx.strokeStyle = '#fff';
    cx.stroke();
    cx.fillStyle = hell(v.c) ? '#111' : '#fff';
    cx.fillText(v.n, q.x, q.y + .8);
    if (sp) {
      if (z >= 12 || an) {
        const s = '+' + o.v;
        cx.font = '700 11px "Istok Web",sans-serif';
        const u = cx.measureText(s).width + 6;
        cx.beginPath();
        cx.roundRect(q.x + w / 2 - 5, q.y - h / 2 - 9, u, 14, 7);
        cx.fillStyle = sp;
        cx.fill();
        cx.strokeStyle = '#fff';
        cx.lineWidth = 1.2;
        cx.stroke();
        cx.fillStyle = '#fff';
        cx.fillText(s, q.x + w / 2 - 5 + u / 2, q.y - h / 2 - 1.6);
      } else {
        cx.beginPath();
        cx.arc(q.x + w / 2, q.y - h / 2, 4, 0, 7);
        cx.fillStyle = sp;
        cx.fill();
        cx.strokeStyle = '#fff';
        cx.lineWidth = 1.2;
        cx.stroke();
      }
    }
    cx.globalAlpha = 1;
  }
  cx.globalAlpha = 1;
  if (hw && !wahl) wegNamen(g, K);
}

let raf = 0;

const bald = () => {
  if (!raf) {
    raf = requestAnimationFrame(() => {
      raf = 0;
      zeichnen();
    });
  }
};

// Was auf der jetzigen Stufe noch fehlt
const erstNaeher = () => stufe() === 6 ? 'Regionalzüge, Bahnen und Busse' : 'Busse, Trams und U-Bahnen';

let letzteStufe = 11;

karte.on('move resize', bald).on('zoomanim', () => cv.style.opacity = 0).on('zoomend', () => {
  cv.style.opacity = 1;
  bald();
  const neu = stufe();
  if (neu < letzteStufe && !hw) {
    sag(`${erstNaeher()} erscheinen beim Heranzoomen`);
  }
  letzteStufe = neu;
});

let warte;

function nachladenPruefen() {
  const s = rechteck(karte.getBounds()), k = geladen?.k;
  if (
    !k || Date.now() - geladen.t > 65e3 || genau() > geladen.pr || artLaden() !== geladen.art ||
    s[0] < k[0] - 1e-4 || s[1] < k[1] - 1e-4 || s[2] > k[2] + 1e-4 || s[3] > k[3] + 1e-4
  ) fahrzeuge();
  haltLaden();
}

karte.on('moveend', () => {
  zaehlen();
  clearTimeout(warte);
  // Beim Folgen bewegt sich die Karte jede Sekunde, da gäbe es keine Pause zum Abwarten
  if (folgt) nachladenPruefen();
  else warte = setTimeout(nachladenPruefen, 700);
});

// Nächstgelegenes Zeichen aus L zum Punkt q, höchstens r Pixel entfernt
const nah = (L, q, r) =>
  L.reduce((m, x) => {
    const d = Math.hypot(x.x - q.x, x.y - q.y);
    return d < (m?.d ?? r) ? { d, x } : m;
  }, null)?.x;

// Tippen auf eine freie Stelle schließt, was offen ist, aber erst wenn kein zweiter Tipp folgt: Der zoomt nur
let leer;

karte.on('dblclick', () => clearTimeout(leer));

karte.on('click', (e) => {
  clearTimeout(leer);
  const q = e.containerPoint, f = nah([...P].reverse(), q, 22), h = karte.getZoom() >= 13.5 && nah(halte, q, 22);
  // Wer auf das Schild tippt, meint das Fahrzeug. Sonst gewinnt, was näher am Finger liegt
  const abstand = (x) => Math.hypot(x.x - q.x, x.y - q.y);
  const schild = f && !f.punkt && Math.abs(f.x - q.x) <= f.w / 2 && Math.abs(f.y - q.y) <= f.h / 2;
  if (f && (!h || schild || abstand(f) <= abstand(h))) return fahrt(f.v.id);
  if (h) {
    setze(h);
    tab('ab');
    wege(hier);
  } else {
    leer = setTimeout(() => {
      if (wahl) zu();
      else if (hw) wegeZu(true);
    }, 300);
  }
});

karte.on('mousemove', (e) => {
  $('#map').style.cursor = nah(P, e.containerPoint, 14) || karte.getZoom() >= 13.5 && nah(halte, e.containerPoint, 12)
    ? 'pointer'
    : '';
});

// Haltestellen auf der Karte
// Gleicher Name und höchstens 500 m Abstand gilt als eine Haltestelle, Bahnsteige haben Vorrang
const stops = async (s, w, n, o) => {
  const L = [];
  for (
    const h of await hol(
      `${T}v6/map/stops?zoom=15&min=${s.toFixed(4)},${w.toFixed(4)}&max=${n.toFixed(4)},${o.toFixed(4)}`,
    )
  ) {
    if (!(h.modes || []).some(gruppe) || !imLand([h.lat, h.lon])) continue;
    const x = { id: h.parentId || h.stopId, name: h.name, p: [h.lat, h.lon] },
      i = L.findIndex((m) => m.name === x.name && km(m.p, x.p) < .5);
    if (i < 0) L.push(x);
    else if (h.modes.some((x) => gruppe(x) === 'bahn')) L[i] = x;
  }
  return L;
};

// Lädt etwas mehr als sichtbar und erst dann neu, wenn der Ausschnitt den geladenen Bereich verlässt
// Nach einem Fehler ist eine halbe Minute Pause: Beim Folgen käme sonst jede Sekunde ein neuer Versuch
let hB = null, haltPause = 0;

async function haltLaden() {
  if (karte.getZoom() < 13.5 || hB?.contains(karte.getBounds()) || Date.now() < haltPause) return;
  const b = hB = ladeBereich(.3);
  try {
    const L = await stops(b.getSouth(), b.getWest(), b.getNorth(), b.getEast());
    if (hB === b) {
      halte = L;
      bald();
    }
  } catch {
    if (hB === b) {
      hB = null;
      haltPause = Date.now() + 3e4;
    }
  }
}
