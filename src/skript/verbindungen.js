// Verbindungen: gemeinsames Format, Anzeige, Karte
let offen = 'sv';
const VB = { sv: { I: null, t: 0 }, ro: { I: null, t: 0 } };

const NAH = 'TRAM,SUBWAY,FERRY,BUS,REGIONAL_RAIL,REGIONAL_FAST_RAIL,SUBURBAN,FUNICULAR,AERIAL_LIFT,OTHER',
  FERN = NAH + ',HIGHSPEED_RAIL,LONG_DISTANCE,NIGHT_RAIL';

// Verbindungen von/nach. o: n Anzahl, um höchste Zahl der Umstiege, t Zeitpunkt, an Ankunft statt Abfahrt, fern mit
// Fernzügen
// Ergebnis I: k Schlüssel, tk Fahrten, a/b Beginn/Ende, L alle Abschnitte, V nur die Fahrten, um Umstiege
async function plane(von, nach, o = {}) {
  const q = (a, b) =>
      `${T}v6/plan?fromPlace=${enc(a)}&toPlace=${enc(b)}&numItineraries=${o.n || 5}&maxTransfers=${
        o.um ?? 6
      }&maxPreTransitTime=1200&maxPostTransitTime=1200&transitModes=${o.fern ? FERN : NAH}&language=de${
        o.t ? '&time=' + enc(new Date(o.t).toISOString()) : ''
      }${o.an ? '&arriveBy=true' : ''}`,
    xy = (x) => x.p.map((z) => z.toFixed(5)).join(',');
  let j;
  try {
    j = await hol(q(von.id || xy(von), nach.id || xy(nach)));
  } catch (e) {
    if (!/HTTP/.test(e.message) || !von.id && !nach.id) throw e;
    j = await hol(q(xy(von), xy(nach)));
  }
  const d = j.direct?.[0];
  return {
    I: (j.itineraries || []).map((i) => {
      const V = i.legs.filter((l) => l.tripId);
      return V.length
        ? {
          k: V.map((l) => l.tripId).join('|') + i.startTime,
          tk: V.map((l) => l.tripId).join('|'),
          a: Date.parse(i.startTime),
          b: Date.parse(i.endTime),
          L: i.legs,
          V,
          um: Math.max(0, V.length - 1),
          von: von.name,
          nach: nach.name,
        }
        : null;
    }).filter(Boolean),
    fuss: d && d.legs.every((l) => l.mode === 'WALK') ? Math.round(d.duration / 60) : 0,
  };
}

const Z = Date.parse,
  dt = (ist, plan) => {
    const d = min(Z(ist), Z(plan));
    return uhr(Z(plan)) + (Z(ist) - Z(plan) >= 6e4 || zuFrueh(d) ? ' ' + plus(d) : '');
  };

const gleis = (h, g) => {
  const t = h.track || h.scheduledTrack;
  return t
    ? `${g === 'bahn' || g === 'fern' ? 'Gleis' : 'Steig'} ${esc(t)}${
      h.track && h.scheduledTrack && h.track !== h.scheduledTrack
        ? ` <span class="sp">statt ${esc(h.scheduledTrack)}</span>`
        : ''
    }`
    : '';
};

const ausfall = (v) => v.V.some((l) => l.cancelled || l.from.cancelled || l.to.cancelled);
const lin = (l) => nameVon(l.mode, l), orte = (n) => n === 'START' ? 'Start' : n === 'END' ? 'Ziel' : n;

// Umstiege, bei denen nach dem Fußweg (1,2 m/s) höchstens 2 min bleiben. Die Dauer des Fußwegs in den Daten enthält
// schon eine Mindestumsteigezeit
const knapp = (v) =>
  v.V.slice(1).map((l, i) => {
    const a = v.L.indexOf(v.V[i]), m = v.L.slice(a + 1, v.L.indexOf(l)).reduce((s, w) => s + (w.distance || 0), 0);
    return {
      ort: v.V[i].to.name,
      min: min(Z(l.startTime), Z(v.V[i].endTime)),
      m,
      rest: (Z(l.startTime) - Z(v.V[i].endTime)) / 6e4 - m / 72,
    };
  }).filter((u) => u.rest <= 2).sort((a, b) => a.rest - b.rest)[0];

const tagVor = (t) => {
  const f = (x) =>
    new Date(x).toLocaleDateString('de-DE', {
      weekday: 'short',
      day: 'numeric',
      month: 'numeric',
      timeZone: 'Europe/Berlin',
    });
  return f(t) === f(Date.now()) ? '' : f(t) + ' ';
};

// Eine Verbindung in der Liste, aufgeklappt mit allen Abschnitten
function karteV(v, wo) {
  const erste = v.V[0], letzte = v.V.at(-1), aus = ausfall(v), an = rv?.k === v.k && rv.wo === wo;
  const zeiten = `${dt(erste.startTime, erste.scheduledStartTime)} – ${dt(letzte.endTime, letzte.scheduledEndTime)}`;
  const linien = v.V.map((l) => schild(lin(l), farbe(l.routeColor, gruppe(l.mode)))).join('<small>›</small>');
  const angaben = [
    gleis(erste.from, gruppe(erste.mode)),
    min(v.b, v.a) + ' min',
    v.um ? v.um + (v.um > 1 ? ' Umstiege' : ' Umstieg') : 'direkt',
    v.V.every((l) => l.realTime) ? '' : v.V.some((l) => l.realTime) ? 'teils ohne Echtzeit' : 'nach Fahrplan',
  ].filter(Boolean).join(', ');
  return [
    `<div class="v ${an ? 'an ' : ''}${aus ? 'aus' : ''}">`,
    `<button type="button" data-k="${esc(v.k)}" aria-expanded="${an}">`,
    `<span class="ze">${tagVor(v.a)}${zeiten}</span>`,
    `<span class="m">${aus ? '<span class="ro">fällt aus</span>' : restVerbindung(v, an)}</span>`,
    `<span class="li">${linien}<small>${angaben}</small></span>`,
    fusswege(v, wo),
    aus ? '' : umstiegWarnung(v),
    `</button>${an ? detail(v) : ''}</div>`,
  ].join('');
}

// Nur die gewählte Verbindung heißt nach der Abfahrt „unterwegs“, die anderen sind „weg“
const restVerbindung = (v, an) =>
  `<span data-r="${v.a}"${an ? ` data-b="${v.b}"` : ''}>${rest(v.a, an ? v.b : 0)}</span>`;

function fusswege(v, wo) {
  const hin = v.L[0], zurueck = v.L.at(-1);
  const geh = hin.mode === 'WALK' ? Math.round(hin.duration / 60) : 0;
  const text = [
    geh ? `Losgehen um ${uhr(v.a)} Uhr, ${geh} min zu Fuß` : '',
    wo === 'ro' && zurueck.mode === 'WALK' && zurueck.duration >= 60 ? `am Ziel um ${uhr(v.b)} Uhr` : '',
  ].filter(Boolean).join(', ');
  return text && `<small class="li">${text}</small>`;
}

function umstiegWarnung(v) {
  const u = knapp(v);
  if (!u) return '';
  // Unterwegs kann der erste Zug so spät sein, dass der nächste schon weg ist
  if (u.min < 0) return `<small class="li ro">Anschluss in ${esc(u.ort)} voraussichtlich verpasst</small>`;
  const strecke = u.m >= 50 ? ` für ${Math.round(u.m / 10) * 10} m Weg` : '';
  return `<small class="li sp">Knapper Umstieg, ${Math.max(0, u.min)} min${strecke}</small>`;
}

function detail(v) {
  const teile = v.L.map((l, i) =>
    l.tripId ? fahrtTeil(l) : fussTeil(l, i === v.L.length - 1 ? v.nach : orte(l.to.name))
  );
  return `<div class="vd">${teile.join('')}</div>`;
}

function fussTeil(l, ziel) {
  if (l.duration < 60 && !(l.distance > 60)) return '';
  const dauer = Math.max(1, Math.round(l.duration / 60));
  const laenge = l.distance >= 950
    ? (l.distance / 1000).toFixed(1).replace('.', ',') + ' km'
    : Math.round(l.distance / 10) * 10 + ' m';
  return [
    `<div><span>${uhr(Z(l.startTime))}</span>`,
    `<span>${dauer} min zu Fuß${l.distance ? ', ' + laenge : ''}<small>bis ${esc(ziel)}</small></span></div>`,
  ].join('');
}

function fahrtTeil(l) {
  const g = gruppe(l.mode), h = (l.intermediateStops || []).length;
  const halt = h ? h + (h > 1 ? ' Zwischenhalte' : ' Zwischenhalt') : 'Ohne Zwischenhalt';
  const ort = (o) => `<span><b>${esc(o.name)}</b> <small>${gleis(o, g)}</small></span>`;
  return [
    `<div><span>${dt(l.startTime, l.scheduledStartTime)}</span>${ort(l.from)}`,
    `<span></span><span>${schild(lin(l), farbe(l.routeColor, g))} ${esc(ziel(l.headsign, lin(l)))}`,
    `<small>${halt}${l.cancelled ? ' <span class="ro">fällt aus</span>' : ''}</small>`,
    `<button class="kn" type="button" data-f="${esc(l.tripId)}">Alle Halte</button></span>`,
    `<span>${dt(l.endTime, l.scheduledEndTime)}</span>${ort(l.to)}</div>`,
  ].join('');
}

function ergebnis(wo) {
  const x = VB[wo], E = $(`#${wo}E`);
  if (x.fehler && !x.I) {
    E.innerHTML = `<p class="leer">${esc(x.fehler)}</p>`;
    return;
  }
  if (!x.I) {
    E.innerHTML = x.laedt ? '<p class="leer">Verbindungen werden gesucht</p>' : '';
    return;
  }
  const I = x.I.filter((v) => v.a > Date.now() - 12e4 || wo === 'ro' || rv?.wo === wo && rv.k === v.k);
  E.innerHTML = (x.fehler ? `<p class="leer">${esc(x.fehler)}</p>` : '') +
    (x.fuss ? `<p class="leer">Ganz zu Fuß: ${x.fuss} min</p>` : '') +
    (I.length
      ? I.map((v) => karteV(v, wo)).join('') +
        `<p class="leer"><button class="kn" type="button" data-mehr="1">Spätere Verbindungen</button></p>`
      : `<p class="leer">${
        wo === 'ro'
          ? 'Keine Verbindung gefunden. Andere Zeit oder Fernzüge zulassen.'
          : 'Zurzeit keine Verbindung gefunden.'
      }</p>`);
}

function routeKarte(v, fit) {
  weg.clearLayers();
  const alle = [];
  v.L.forEach((l) => {
    const p = dek(l.legGeometry?.points || '', l.legGeometry?.precision || 6);
    if (!p.length) p.push([l.from.lat, l.from.lon], [l.to.lat, l.to.lon]);
    alle.push(...p);
    const w = !l.tripId, c = w ? '#3d4a55' : farbe(l.routeColor, gruppe(l.mode));
    L.polyline(p, { color: '#fff', weight: 9, opacity: .85, interactive: false }).addTo(weg);
    L.polyline(p, { color: c, weight: w ? 4 : 5.5, dashArray: w ? '2 8' : null, interactive: false }).addTo(weg);
    if (!w) {
      for (const h of [l.from, l.to]) {
        L.circleMarker([h.lat, h.lon], {
          radius: 6,
          color: c,
          weight: 3,
          fillColor: '#fff',
          fillOpacity: 1,
          interactive: false,
        }).addTo(weg);
      }
    }
  });
  L.circleMarker(alle.at(-1), {
    radius: 9,
    color: '#fff',
    weight: 3,
    fillColor: '#c4122f',
    fillOpacity: 1,
    interactive: false,
  }).addTo(weg);
  if (fit) springe(() => karte.fitBounds(L.latLngBounds(alle).pad(.08), { maxZoom: 16, paddingTopLeft: [0, 50] }));
}

function routeWeg() {
  const wo = rv?.wo;
  rv = null;
  rT = new Set();
  if (!wahl) weg.clearLayers();
  if (wo) ergebnis(wo);
  bald();
}

function waehle(wo, k) {
  const v = VB[wo].I?.find((v) => v.k === k);
  if (!v || rv?.k === k && rv.wo === wo) return routeWeg();
  if (wahl) zu();
  rv = { ...v, wo };
  rT = new Set(v.V.map((l) => l.tripId));
  ergebnis(wo);
  routeKarte(v, true);
  bald();
}

document.querySelectorAll('.erg').forEach((E) =>
  E.addEventListener('click', (e) => {
    const wo = E.id.slice(0, 2), f = e.target.closest('[data-f]'), b = e.target.closest('[data-k]');
    if (f) fahrt(f.dataset.f, true);
    else if (b) {
      const k = b.dataset.k;
      waehle(wo, k);
      E.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
    } else if (e.target.dataset.mehr) wo === 'sv' ? strecke(true) : suche(false, true);
  })
);

const nachladen = (x) => Math.max(...x.I.map((v) => v.a)) + 6e4,
  anzahl = (x, n) => x.mehr ? Math.min(24, Math.max(n, x.I?.filter((v) => v.a > Date.now()).length || 0)) : n;

// mehr: spätere Verbindungen anhängen. Sonst auffrischen: Nach „Spätere Verbindungen“ bleibt stehen, was hinter der
// letzten neu geladenen liegt
function uebernimm(wo, neu, mehr, fuss) {
  const x = VB[wo],
    alt = x.I || [],
    ende = Math.max(0, ...neu.map((v) => v.a)),
    M = new Map(
      (mehr ? alt : x.mehr ? alt.filter((o) => o.a > ende && !neu.some((v) => v.tk === o.tk)) : []).map(
        (v) => [v.k, v],
      ),
    );
  neu.forEach((v) => {
    if (!mehr || !alt.some((o) => o.tk === v.tk)) M.set(v.k, v);
  });
  x.I = [...M.values()].sort((a, b) => a.a - b.a);
  x.mehr = mehr || x.mehr;
  x.fuss = fuss || 0;
  x.t = Date.now();
  x.fehler = '';
  if (rv?.wo !== wo) return;
  const v = x.I.find((v) => v.tk === rv.tk);
  if (v) {
    rv = { ...v, wo };
    if (!wahl) routeKarte(v);
  } else if (rv.b > Date.now()) {
    // Der Dienst nennt nur künftige Abfahrten. Die gewählte Verbindung bleibt trotzdem bis zur Ankunft stehen
    x.I.push(rv);
    x.I.sort((a, b) => a.a - b.a);
    unterwegsAuffrischen(wo);
  } else routeWeg();
}

// Holt die Zeiten einer schon abgefahrenen Verbindung einzeln je Fahrt
async function unterwegsAuffrischen(wo) {
  // stopId gehört zum Gleis und ändert sich bei einem Gleiswechsel, parentId bleibt
  const alt = rv,
    gleich = (h, o) =>
      h.stopId && h.stopId === o.stopId || h.parentId && h.parentId === o.parentId || h.name === o.name;
  const V = await Promise.all(alt.V.map(async (l) => {
    try {
      const f = (await hol(T + 'v6/trip?tripId=' + enc(l.tripId) + '&language=de')).legs[0];
      const H = [f.from, ...f.intermediateStops || [], f.to];
      const i = H.findIndex((h) => gleich(h, l.from) && h.scheduledDeparture === l.scheduledStartTime);
      const j = H.findIndex((h, k) => k > i && gleich(h, l.to));
      if (i < 0 || j < 0) return l;
      const [von, bis] = [H[i], H[j]];
      return {
        ...l,
        from: von,
        to: bis,
        startTime: von.departure,
        endTime: bis.arrival,
        realTime: f.realTime,
        cancelled: f.cancelled,
      };
    } catch {
      return l;
    }
  }));
  if (rv?.wo !== wo || rv.tk !== alt.tk) return;
  const x = VB[wo], verschiebung = (feld, i) => Z(V.at(i)[feld]) - Z(alt.V.at(i)[feld]);
  const v = {
    ...alt,
    V,
    L: alt.L.map((l) => V[alt.V.indexOf(l)] || l),
    a: alt.a + verschiebung('startTime', 0),
    b: alt.b + verschiebung('endTime', -1),
  };
  rv = v;
  x.I = x.I?.map((o) => o.tk === v.tk ? v : o);
  ergebnis(wo);
  if (!wahl) routeKarte(v);
}

// Beim Wechsel des Reiters verschwindet die gewählte Verbindung von der Karte, bleibt aber gemerkt (x.gemerkt)
function routeParken() {
  VB[rv.wo].gemerkt = rv;
  const wo = rv.wo;
  rv = null;
  rT = new Set();
  if (!wahl) weg.clearLayers();
  ergebnis(wo);
  bald();
}

// Zurück im Reiter wird sie wieder gezeigt, auch wenn sie schon abgefahren ist. Nach der Ankunft nicht mehr
function routeHolen(wo) {
  const x = VB[wo], v = x.gemerkt;
  x.gemerkt = null;
  if (!v || v.b <= Date.now()) return;
  rv = { ...(x.I?.find((o) => o.tk === v.tk) || v), wo };
  rT = new Set(rv.V.map((l) => l.tripId));
  if (!x.I?.some((o) => o.tk === v.tk)) x.I = [...x.I || [], rv].sort((a, b) => a.a - b.a);
  ergebnis(wo);
  if (!wahl) routeKarte(rv, true);
  bald();
}

// Meine Strecken
const BS = { id: D + '08215:1863', name: 'Bad Schönborn-Kronau', p: [49.2196, 8.6471] },
  KA = { id: D + '08212:90', name: 'Karlsruhe Hbf', p: [48.9935, 8.4022] },
  HD = { id: D + '08221:1160', name: 'Heidelberg Hbf', p: [49.4039, 8.6755] },
  WW = { id: D + '08226:4252', name: 'Wiesloch-Walldorf', p: [49.2910, 8.6642] };

const STR = [
  ['Bad Schönborn', 'Karlsruhe', BS, KA],
  ['Karlsruhe', 'Bad Schönborn', KA, BS],
  ['Bad Schönborn', 'Heidelberg', BS, HD],
  ['Heidelberg', 'Bad Schönborn', HD, BS],
  ['Bad Schönborn', 'Wiesloch-Walldorf', BS, WW],
  ['Wiesloch-Walldorf', 'Bad Schönborn', WW, BS],
];

let sN = mem.get('strecke', 0);

function strKopf() {
  $('#str').innerHTML = STR.map((x, i) =>
    `<button type="button" data-s="${i}" aria-pressed="${i === sN}">${x[0]}<br>→ ${x[1]}</button>`
  ).join('');
}

let sL = 0;

async function strecke(mehr) {
  const nr = ++sL, x = VB.sv, [, , von, nach] = STR[sN], t = mehr && x.I?.length ? nachladen(x) : 0;
  let I;
  x.laedt = true;
  if (!x.I) ergebnis('sv');
  try {
    I = (await plane(von, nach, { um: 1, n: mehr ? 6 : anzahl(x, 6), t })).I;
  } catch {
    if (nr !== sL) return;
    x.laedt = false;
    x.fehler = 'Verbindungen sind gerade nicht abrufbar. Neuer Versuch in zwei Minuten.';
    x.t = Date.now();
    ergebnis('sv');
    return;
  }
  if (nr !== sL) return;
  x.laedt = false;
  I = [...new Map(I.map((v) => [v.tk, { ...v, k: v.tk }])).values()];
  I = I.filter((v) =>
    !v.um || !I.some((o) => o !== v && !ausfall(o) && o.um < v.um && o.a >= v.a - 6e4 && o.b <= v.b + 6e4)
  );
  uebernimm('sv', I, !!mehr);
  ergebnis('sv');
}

const neuStrecke = () => {
  if (rv) routeWeg();
  VB.sv.I = VB.sv.gemerkt = null;
  VB.sv.mehr = false;
  strKopf();
  strecke();
};

$('#str').addEventListener('click', (e) => {
  const b = e.target.closest('[data-s]');
  if (b) {
    sN = +b.dataset.s;
    mem.set('strecke', sN);
    neuStrecke();
  }
});
