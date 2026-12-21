// Data sources. Each returns stops {id,name,code,lat,lon} and departures
// {id,line,headsign,scheduled,expected,expectedDep,live,cancelled} (unix seconds).
(function () {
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
    Object.entries(o).map(([id, s]) => ({ id, code: s.stop_code, name: s.stop_name, lat: s.stop_lat, lon: s.stop_lon })))
    .catch(e => { foliCache = null; throw e; }));

  const foli = {
    name: 'Turku (Föli)', credit: 'Data: Turku region public transport, data.foli.fi',
    nearby: async pos => near(await foliStops(), pos),
    search: async q => (await foliStops()).filter(s => `${s.name} ${s.code}`.toLowerCase().includes(q.toLowerCase())).slice(0, 20),
    async departures(stop) {
      const data = await json('/api/foli?path=siri/sm/' + encodeURIComponent(stop.id));
      if (data.status !== 'OK') throw new Error('Föli live data is unavailable right now.');
      return data.result.map(v => ({
        id: `foli|${stop.id}|${v.__tripref}|${v.aimedarrivaltime}`, line: v.lineref, headsign: v.destinationdisplay,
        scheduled: v.aimedarrivaltime, expected: v.expectedarrivaltime || v.aimedarrivaltime,
        expectedDep: v.expecteddeparturetime, live: !!v.monitored, cancelled: false,
      }));
    },
  };

  const gql = (query, variables) => json('/api/hsl', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-digitransit-key': localStorage.getItem('hslKey') || '' },
    body: JSON.stringify({ query, variables }),
  }).then(r => { if (r.errors) throw new Error(r.errors[0].message); return r.data; });
  const STOP = 'gtfsId name code lat lon vehicleMode';
  const hslStop = s => ({ id: s.gtfsId, name: s.name, code: s.code || '', lat: s.lat, lon: s.lon });
  const hsl = {
    name: 'Helsinki (HSL)', credit: () => `© Digitransit ${new Date().getFullYear()}, fetched ${new Date().toLocaleString()}`,
    async nearby(pos) {
      const d = await gql(`query($lat:Float!,$lon:Float!){stopsByRadius(lat:$lat,lon:$lon,radius:700){edges{node{stop{${STOP}}}}}}`, pos);
      return near(d.stopsByRadius.edges.map(e => e.node.stop).filter(s => s.vehicleMode === 'BUS').map(hslStop), pos);
    },
    async search(q) {
      const d = await gql(`query($q:String){stops(name:$q){${STOP}}}`, { q });
      return d.stops.filter(s => s.vehicleMode === 'BUS').slice(0, 20).map(hslStop);
    },
    async departures(stop, from) {
      const d = await gql(`query($id:String!,$t:Long){stop(id:$id){stoptimesWithoutPatterns(startTime:$t,timeRange:86400,numberOfDepartures:60,omitCanceled:false){
        serviceDay scheduledArrival realtimeArrival realtimeDeparture realtime realtimeState headsign trip{gtfsId route{shortName}}}}}`,
        { id: stop.id, t: from || now() });
      return (d.stop?.stoptimesWithoutPatterns || []).map(s => ({
        id: `hsl|${stop.id}|${s.trip.gtfsId}|${s.serviceDay + s.scheduledArrival}`,
        line: s.trip.route.shortName, headsign: s.headsign || '', scheduled: s.serviceDay + s.scheduledArrival,
        expected: s.serviceDay + s.realtimeArrival, expectedDep: s.serviceDay + s.realtimeDeparture,
        live: s.realtime, cancelled: s.realtimeState === 'CANCELED',
      }));
    },
  };

  // Invented buses so the game can be tried anywhere. Kept in a separate score.
  const demoStop = pos => ({ id: 'demo', code: 'DEMO', name: 'Practice Stop', lat: pos?.lat ?? 60.4518, lon: pos?.lon ?? 22.2666 });
  const demo = {
    name: 'Practice mode', credit: 'Practice buses are invented. GPS can be faked here only.',
    nearby: async pos => [demoStop(pos)],
    search: async () => [demoStop()],
    async departures(stop) {
      const step = 660, first = Math.ceil((now() + Core.MIN_LEAD) / step) * step;
      return [0, 1, 2, 4, 6, 12, 24].map(i => {
        const t = first + i * step, n = (t / step) % 4;
        return { id: `demo|${t}`, line: ['7', '14', '99', '221'][n], headsign: ['Harbour', 'University', 'Moomin Valley', 'Airport'][n],
          scheduled: t, expected: t, expectedDep: t + 20, live: false, cancelled: false };
      });
    },
  };
  window.Providers = { foli, hsl, demo };
})();
