// Server-side pass-through to Föli's open data (follows its redirects, avoids CORS).
const json = (status, body, headers = {}) =>
  new Response(body, { status, headers: { 'content-type': 'application/json', ...headers } });

export async function GET(req) {
  const path = new URL(req.url).searchParams.get('path') || '';
  if (!/^(gtfs\/stops|siri\/sm\/[\w-]+)$/.test(path)) return json(400, '{"error":"Bad path"}');
  try {
    const r = await fetch('https://data.foli.fi/' + path, { cache: 'no-store' });
    const maxAge = path === 'gtfs/stops' ? 86400 : 10;
    return json(r.status, await r.text(), { 'cache-control': `public, s-maxage=${maxAge}` });
  } catch {
    return json(502, '{"error":"Could not reach Föli."}');
  }
}
