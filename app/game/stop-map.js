'use client';
// Map of the listed stops. Tapping a pin opens that stop. The list still works if the map library fails to load.
// Pan or zoom anywhere, then "Stops in this area" lists the stops in view, so far-off stops can be bet on too.
import { useEffect, useRef, useState } from 'react';

const CITY_CENTRE = { hsl: [60.1699, 24.9384], foli: [60.4518, 22.2666] };
export const AREA_ZOOM = 14;

export default function StopMap({ city, stops, me, fit, starred, onStop, onArea, busy }) {
  const box = useRef(null), map = useRef(null), pins = useRef(null), L = useRef(null), last = useRef(null);
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(false);
  const pick = useRef(onStop); pick.current = onStop;

  // Leaflet touches `window` when it loads, so it is imported here, in the browser only.
  useEffect(() => {
    let gone = false;
    import('leaflet').then(m => {
      if (gone) return;
      const lib = L.current = m.default, c = CITY_CENTRE[city] || CITY_CENTRE.foli;
      map.current = lib.map(box.current).setView(c, AREA_ZOOM);
      lib.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map.current);
      pins.current = lib.layerGroup().addTo(map.current);
      setReady(true);
    }).catch(() => setFailed(true));
    // Stop any pan or zoom first: Leaflet's animation would go on without its map.
    return () => { gone = true; map.current?.stop().remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ready) return;
    const lib = L.current;
    pins.current.clearLayers();
    for (const s of stops) {
      const m = lib.marker([s.lat, s.lon], { title: `${s.name} ${s.code}`, alt: `${s.name} ${s.code}`, icon: lib.divIcon({ className: `pin ${starred(s) ? 'fav' : ''}`, iconSize: [30, 36], iconAnchor: [15, 34], html: '<i></i>' }) });
      m.on('click', () => pick.current(s)).addTo(pins.current);
    }
    if (me) lib.marker([me.lat, me.lon], { interactive: false, keyboard: false, icon: lib.divIcon({ className: 'me-dot', iconSize: [20, 20] }) }).addTo(pins.current);
    if (!fit || last.current === fit) return;
    last.current = fit;
    const points = stops.map(s => [s.lat, s.lon]);
    // Frame you and the five closest stops, so the pins stay easy to tap.
    if (me) { points.splice(5); points.push([me.lat, me.lon]); }
    if (points.length) map.current.fitBounds(points, { padding: [40, 40], maxZoom: 17, animate: false });
    else map.current.setView(CITY_CENTRE[city] || CITY_CENTRE.foli, AREA_ZOOM, { animate: false });
  }, [ready, stops, me, fit, city]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return null;
  const area = () => {
    const b = map.current.getBounds();
    onArea({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() }, map.current.getZoom());
  };
  return (
    <div className="map-box">
      <div ref={box} className="map" role="region" aria-label="Map of bus stops" />
      {ready && city !== 'demo' && <button className="map-area" onClick={area} disabled={busy}>{busy ? 'Looking…' : 'Stops in this area'}</button>}
    </div>
  );
}
