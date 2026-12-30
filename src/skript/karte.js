// Karte
const karte = L.map('map', {
  zoomControl: false,
  preferCanvas: true,
  zoomSnap: .25,
  minZoom: 5.25,
  maxBounds: [[46.6, 4.6], [55.8, 16.2]],
});

karte.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
L.control.zoom({ position: 'bottomleft', zoomInTitle: 'Vergrößern', zoomOutTitle: 'Verkleinern' }).addTo(karte);

// Startausschnitt: Karlsruhe bis Heidelberg
const HEIM = [49.2, 8.6];

const heim = () =>
  karte.fitBounds([[48.95, 8.34], [49.5, 8.74]], {
    animate: false,
    paddingTopLeft: [0, matchMedia('(max-width:859px)').matches ? 66 : 0],
  });

heim();

L.tileLayer(
  'https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_grau/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png',
  { maxZoom: 18, attribution: '© <a href="https://basemap.de">basemap.de</a> / BKG' },
).addTo(karte);

// Leaflet verwirft Kartensprünge, solange eine Zoom-Animation läuft. springe() wartet dann bis zu deren Ende
let zoomt = false;

karte.on('zoomanim', () => {
  zoomt = true;
}).on('zoomend', () => {
  zoomt = false;
});

const springe = (f) => zoomt ? karte.once('zoomend', () => setTimeout(() => springe(f))) : f();

// Ortssuche bevorzugt Treffer nahe der Kartenmitte, bei sehr großem Ausschnitt nahe der Startregion.
// Die Koordinate gehört in place, placeBias ist nur die Gewichtung
const umgebung = () => {
  const c = karte.getCenter(), p = karte.getZoom() < 7 ? HEIM : [c.lat, c.lng];
  return `place=${p[0].toFixed(2)},${p[1].toFixed(2)}&placeBias=3`;
};

const weg = L.layerGroup().addTo(karte);
const cv = document.createElement('canvas');
cv.id = 'fz';
$('#map').append(cv);
const cx = cv.getContext('2d');
