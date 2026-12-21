// Server-side reads of the live feeds. Bets and check-ins use these, never times or
// stop positions sent by the browser.
import { foliStop, foliDeparture, HSL_STOPTIMES, hslStop, hslDeparture } from './departures.js';

export class FeedError extends Error {}

async function getJson(url, opts) {
  let r;
  try { r = await fetch(url, { cache: 'no-store', ...opts }); } catch { throw new FeedError('Could not reach the bus data service.'); }
  if (r.status === 401 || r.status === 403) throw new FeedError('Digitransit rejected the key.');
  if (!r.ok) throw new FeedError(`Bus data service error (${r.status}).`);
  return r.json();
}

let foliStops, foliStopsAt = 0;
async function foliStopById(id) {
  if (!foliStops || Date.now() - foliStopsAt > 86400e3) {
    foliStops = await getJson('https://data.foli.fi/gtfs/stops');
    foliStopsAt = Date.now();
  }
  const s = foliStops[id];
  return s ? foliStop(id, s) : null;
}

// Returns { stop, departures } or throws FeedError. `from` (unix s) applies to HSL only;
// Föli's feed only has what is coming up now.
export async function departures(city, stopId, { from, key } = {}) {
  if (city === 'foli') {
    if (!/^[\w-]+$/.test(stopId)) throw new FeedError('Unknown stop.');
    const [stop, data] = await Promise.all([foliStopById(stopId), getJson('https://data.foli.fi/siri/sm/' + stopId)]);
    if (!stop) throw new FeedError('Unknown stop.');
    if (data.status !== 'OK') throw new FeedError('Föli live data is unavailable right now.');
    return { stop, departures: (data.result || []).map(v => foliDeparture(stopId, v)) };
  }
  if (city === 'hsl') {
    key ||= process.env.DIGITRANSIT_KEY;
    if (!key) throw new FeedError('Add your free Digitransit key under HSL key setup.');
    const query = `query($id:String!,$t:Long){stop(id:$id){gtfsId name code lat lon ${HSL_STOPTIMES}}}`;
    const body = await getJson('https://api.digitransit.fi/routing/v2/hsl/gtfs/v1', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'digitransit-subscription-key': key },
      body: JSON.stringify({ query, variables: { id: stopId, t: from || Math.floor(Date.now() / 1000) } }),
    });
    if (body.errors) throw new FeedError(body.errors[0].message);
    const s = body.data?.stop;
    if (!s) throw new FeedError('Unknown stop.');
    return { stop: hslStop(s), departures: s.stoptimesWithoutPatterns.map(t => hslDeparture(stopId, t)) };
  }
  throw new FeedError('Unknown city.');
}
