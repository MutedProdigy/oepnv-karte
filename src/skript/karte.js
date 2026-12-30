// Karte
const karte = L.map('map', {
  zoomControl: false,
  preferCanvas: true,
  zoomSnap: .25,
  minZoom: 8.5,
  maxBounds: [[48.3, 7.2], [50.1, 10.2]],
});

karte.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
L.control.zoom({ position: 'bottomleft', zoomInTitle: 'Vergrößern', zoomOutTitle: 'Verkleinern' }).addTo(karte);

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

KREIS.forEach((k) =>
  L.polygon(k[1], { color: '#5b8f72', weight: 1.4, opacity: .7, fill: false, interactive: false }).addTo(karte)
);

const weg = L.layerGroup().addTo(karte);
const cv = document.createElement('canvas');
cv.id = 'fz';
$('#map').append(cv);
const cx = cv.getContext('2d');
