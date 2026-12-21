// Forwards GraphQL queries to Digitransit (HSL).
// Key: DIGITRANSIT_KEY on the server, or the player's own key in a header.
const json = (status, body) => new Response(body, { status, headers: { 'content-type': 'application/json' } });

export async function POST(req) {
  const key = req.headers.get('x-digitransit-key') || process.env.DIGITRANSIT_KEY;
  if (!key) return json(401, '{"error":"Add your free Digitransit key under HSL key setup."}');
  const body = await req.text();
  if (body.length > 5000) return json(413, '{"error":"Too large"}');
  try {
    const r = await fetch('https://api.digitransit.fi/routing/v2/hsl/gtfs/v1', {
      method: 'POST', cache: 'no-store',
      headers: { 'content-type': 'application/json', 'digitransit-subscription-key': key }, body,
    });
    if (r.status === 401 || r.status === 403) return json(401, '{"error":"Digitransit rejected the key."}');
    return json(r.status, await r.text());
  } catch {
    return json(502, '{"error":"Could not reach Digitransit."}');
  }
}
