// Server-side pass-through to Föli's open data (follows its redirects, avoids CORS).
module.exports = async (req, res) => {
  const path = new URL(req.url, 'http://x').searchParams.get('path') || '';
  const send = (code, body) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(body); };
  if (!/^(gtfs\/stops|siri\/sm\/[\w-]+)$/.test(path)) return send(400, '{"error":"Bad path"}');
  try {
    const r = await fetch('https://data.foli.fi/' + path);
    if (path === 'gtfs/stops') res.setHeader('cache-control', 'public, s-maxage=86400');
    else res.setHeader('cache-control', 'public, s-maxage=10');
    send(r.status, await r.text());
  } catch { send(502, '{"error":"Could not reach Föli."}'); }
};
