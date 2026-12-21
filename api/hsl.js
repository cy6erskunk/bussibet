// Forwards GraphQL queries to Digitransit (HSL).
// Key: DIGITRANSIT_KEY on the server, or the player's own key in a header.
module.exports = async (req, res) => {
  const send = (code, body) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(body); };
  if (req.method !== 'POST') return send(405, '{"error":"POST only"}');
  const key = req.headers['x-digitransit-key'] || process.env.DIGITRANSIT_KEY;
  if (!key) return send(401, '{"error":"Add your free Digitransit key under HSL key setup."}');
  try {
    let body = req.body;
    if (body === undefined) {
      body = '';
      for await (const c of req) { body += c; if (body.length > 5000) return send(413, '{"error":"Too large"}'); }
    } else if (typeof body !== 'string') body = JSON.stringify(body);
    const r = await fetch('https://api.digitransit.fi/routing/v2/hsl/gtfs/v1', {
      method: 'POST', headers: { 'content-type': 'application/json', 'digitransit-subscription-key': key }, body,
    });
    if (r.status === 401 || r.status === 403) return send(401, '{"error":"Digitransit rejected the key."}');
    send(r.status, await r.text());
  } catch { send(502, '{"error":"Could not reach Digitransit."}'); }
};
