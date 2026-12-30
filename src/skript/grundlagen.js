// Grundlagen: Adressen, Speicher, Abruf, Namen, Farben und Zeiten
const T = 'https://api.transitous.org/api/',
  D = 'de-DELFI_de:',
  KVV =
    'https://projekte.kvv-efa.de/sl3-alone/XML_ADDINFO_REQUEST?outputFormat=rapidJSON&filterPublicationStatus=current';

const $ = (s) => document.querySelector(s),
  esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'),
  enc = encodeURIComponent;

// Merkt sich Einstellungen im Browser. Ohne Speicher (privater Modus) läuft die Seite trotzdem
const mem = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem('oepnv-' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('oepnv-' + k, JSON.stringify(v));
    } catch {}
  },
};

const hol = async (u, ms = 25e3) => {
  const c = new AbortController(), k = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(u, { signal: c.signal });
    if (!r.ok) throw Error('HTTP ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(k);
  }
};

// Liegt der Punkt p im Vieleck r?
const drin = (p, r) => {
  let i = 0;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    if (
      r[a][0] > p[0] !== r[b][0] > p[0] && p[1] < (r[b][1] - r[a][1]) * (p[0] - r[a][0]) / (r[b][0] - r[a][0]) + r[a][1]
    ) i = !i;
  }
  return i;
};

const imGebiet = (p) => KREIS.some((k) => drin(p, k[1])),
  km = (a, b) => Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 72.6);

const ART = {
  bahn: ['S-Bahn, Regio', '#2f7d32'],
  tram: ['Straßenbahn', '#c8102e'],
  bus: ['Bus', '#7b2d8b'],
  fern: ['Fernzug', '#4a5560'],
};

const gruppe = (m) =>
  /^(SUBURBAN|REGIONAL|RAIL)/.test(m)
    ? 'bahn'
    : /^(TRAM|SUBWAY|METRO|CABLE|AERIAL|FUNICULAR)/.test(m)
    ? 'tram'
    : m === 'BUS'
    ? 'bus'
    : /^(HIGHSPEED|LONG_DIST|NIGHT)/.test(m)
    ? 'fern'
    : '';

const linie = (n) => String(n || '').replace(/\s*\(\d+\)$/, '').replace(/^RNV\s*/i, '').replace(/_+$/, '').trim();

// Name einer Fahrt. Die Heidelberger Bergbahn heißt in den Daten „20“, wie eine Buslinie
const nameVon = (m, x) => /^(AERIAL|FUNICULAR)/.test(m) ? 'Bergbahn' : linie(x.displayName || x.routeShortName);

const ziel = (z, n) => {
  z = String(z || '').trim();
  return n && z.toLowerCase().startsWith(n.toLowerCase() + ' ') ? z.slice(n.length + 1) : z;
};

const farbe = (c, g) => /^[0-9a-f]{6}$/i.test(c || '') ? '#' + c : ART[g]?.[1] || '#555';

const hell = (c) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  return r * .299 + g * .587 + b * .114 > 150;
};

const schild = (n, c) =>
  `<span class="l" style="background:${c};color:${hell(c) ? '#111' : '#fff'}">${esc(n || '?')}</span>`;

const uhr = (t) =>
  new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });

// Unterschied in Minuten, „+3“ als farbiger Text
const min = (a, b) => Math.round((a - b) / 6e4),
  plus = (d) => d > 0 ? `<span class="${d >= 10 ? 'ro' : d >= 3 ? 'sp' : 'ok'}">+${d}</span>` : '';

// Entpackt eine kodierte Linie (Encoded Polyline) zu [Breite, Länge]
const dek = (s, pr) => {
  const f = 10 ** pr, o = [];
  let i = 0, a = 0, b = 0;
  const z = () => {
    let r = 0, h = 0, c;
    do {
      c = s.charCodeAt(i++) - 63;
      r |= (c & 31) << h;
      h += 5;
    } while (c >= 32);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < s.length) {
    a += z();
    b += z();
    o.push([a / f, b / f]);
  }
  return o;
};
