// Turns raw feed records into departures {id,line,headsign,scheduled,expected,expectedDep,live,cancelled}
// (unix seconds). Shared by the browser and the server, so both read the feeds the same way.

export const foliStop = (id, s) => ({ id, code: s.stop_code, name: s.stop_name, lat: s.stop_lat, lon: s.stop_lon });
export const foliDeparture = (stopId, v) => ({
  id: `foli|${stopId}|${v.__tripref}|${v.aimedarrivaltime}`, line: v.lineref, headsign: v.destinationdisplay,
  scheduled: v.aimedarrivaltime, expected: v.expectedarrivaltime || v.aimedarrivaltime,
  expectedDep: v.expecteddeparturetime, live: !!v.monitored, cancelled: false,
});

export const HSL_STOP = 'gtfsId name code lat lon vehicleMode';
export const HSL_STOPTIMES = `stoptimesWithoutPatterns(startTime:$t,timeRange:86400,numberOfDepartures:60,omitCanceled:false){
  serviceDay scheduledArrival realtimeArrival realtimeDeparture realtime realtimeState headsign trip{gtfsId route{shortName}}}`;
export const hslStop = s => ({ id: s.gtfsId, name: s.name, code: s.code || '', lat: s.lat, lon: s.lon });
export const hslDeparture = (stopId, s) => ({
  id: `hsl|${stopId}|${s.trip.gtfsId}|${s.serviceDay + s.scheduledArrival}`,
  line: s.trip.route.shortName, headsign: s.headsign || '', scheduled: s.serviceDay + s.scheduledArrival,
  expected: s.serviceDay + s.realtimeArrival, expectedDep: s.serviceDay + s.realtimeDeparture,
  live: s.realtime, cancelled: s.realtimeState === 'CANCELED',
});

// A departure id is `city|stopId|trip|scheduled`. Stop ids never contain "|".
export function parseDepartureId(id) {
  const parts = String(id).split('|');
  if (parts.length < 4) return null;
  const [city, stopId] = parts, scheduled = Number(parts[parts.length - 1]);
  if (!['foli', 'hsl'].includes(city) || !stopId || !Number.isInteger(scheduled)) return null;
  return { city, stopId, scheduled };
}
