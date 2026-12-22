// Calls this app's own API from the browser. Throws Error with the server's message and `status`.
export async function api(path, { body, ...opts } = {}) {
  const r = await fetch(path, { ...opts, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-digitransit-key': localStorage.getItem('hslKey') || '' } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `Request failed (${r.status})`), { status: r.status });
  return data;
}
