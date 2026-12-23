// Data sources. Each returns stops {id,name,code,lat,lon} and departures
// {id,line,headsign,scheduled,expected,expectedDep,live,cancelled} (unix seconds).
import * as Core from './core.js';
import { foliStop, foliDeparture, HSL_STOP, HSL_STOPTIMES, hslStop, hslDeparture } from './departures.js';

const now = () => Math.floor(Date.now() / 1000);
async function json(url, opts) {
  const r = await fetch(url, opts);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `Request failed (${r.status})`);
  return body;
}
const near = (stops, pos) => stops.map(s => ({ ...s, distance: Core.distance(pos, s) }))
  .sort((a, b) => a.distance - b.distance).slice(0, 12);

let foliCache;
const foliStops = () => foliCache || (foliCache = json('/api/foli?path=gtfs/stops').then(o =>
  Object.entries(o).map(([id, s]) => foliStop(id, s)))
  .catch(e => { foliCache = null; throw e; }));

const foli = {
  name: 'Turku (Föli)', credit: 'Data: Turku region public transport, data.foli.fi',
  nearby: async pos => near(await foliStops(), pos),
  area: async box => Core.stopsInArea(await foliStops(), box, Infinity).stops,
  search: async q => (await foliStops()).filter(s => `${s.name} ${s.code}`.toLowerCase().includes(q.toLowerCase())).slice(0, 20),
  stop: async id => (await foliStops()).find(s => s.id === id),
  async departures(stop) {
    const data = await json('/api/foli?path=siri/sm/' + encodeURIComponent(stop.id));
    if (data.status !== 'OK') throw new Error('Föli live data is unavailable right now.');
    return data.result.map(v => foliDeparture(stop.id, v));
  },
};

const gql = (query, variables) => json('/api/hsl', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-digitransit-key': localStorage.getItem('hslKey') || '' },
  body: JSON.stringify({ query, variables }),
}).then(r => { if (r.errors) throw new Error(r.errors[0].message); return r.data; });
const STOP = HSL_STOP;
const hsl = {
  name: 'Helsinki (HSL)', credit: () => `© Digitransit ${new Date().getFullYear()}, fetched ${new Date().toLocaleString()}`,
  async nearby(pos) {
    const d = await gql(`query($lat:Float!,$lon:Float!){stopsByRadius(lat:$lat,lon:$lon,radius:700){edges{node{stop{${STOP}}}}}}`, pos);
    return near(d.stopsByRadius.edges.map(e => e.node.stop).filter(s => s.vehicleMode === 'BUS').map(hslStop), pos);
  },
  async area(b) {
    const d = await gql(`query($s:Float!,$w:Float!,$n:Float!,$e:Float!){stopsByBbox(minLat:$s,minLon:$w,maxLat:$n,maxLon:$e){${STOP}}}`,
      { s: b.south, w: b.west, n: b.north, e: b.east });
    return d.stopsByBbox.filter(s => s.vehicleMode === 'BUS').map(hslStop);
  },
  async search(q) {
    const d = await gql(`query($q:String){stops(name:$q){${STOP}}}`, { q });
    return d.stops.filter(s => s.vehicleMode === 'BUS').slice(0, 20).map(hslStop);
  },
  async stop(id) {
    const d = await gql(`query($id:String!){stop(id:$id){${STOP}}}`, { id });
    return d.stop ? hslStop(d.stop) : null;
  },
  async departures(stop, from) {
    const d = await gql(`query($id:String!,$t:Long){stop(id:$id){${HSL_STOPTIMES}}}`, { id: stop.id, t: from || now() });
    return (d.stop?.stoptimesWithoutPatterns || []).map(s => hslDeparture(stop.id, s));
  },
};

// Invented buses so the game can be tried anywhere. Kept in a separate score.
const demoStop = pos => ({ id: 'demo', code: 'DEMO', name: 'Practice Stop', lat: pos?.lat ?? 60.4518, lon: pos?.lon ?? 22.2666 });
const demo = {
  name: 'Practice mode', credit: 'Practice buses are invented. GPS can be faked here only.',
  nearby: async pos => [demoStop(pos)],
  search: async () => [demoStop()],
  area: async () => [demoStop()],
  stop: async () => demoStop(),
  async departures(stop) {
    const step = 660, first = Math.ceil((now() + Core.MIN_LEAD) / step) * step;
    return [0, 1, 2, 4, 6, 12, 24].map(i => {
      const t = first + i * step, n = (t / step) % 4;
      return { id: `demo|${t}`, line: ['7', '14', '99', '221'][n], headsign: ['Harbour', 'University', 'Moomin Valley', 'Airport'][n],
        scheduled: t, expected: t, expectedDep: t + 20, live: false, cancelled: false };
    });
  },
};
export const Providers = { foli, hsl, demo };
