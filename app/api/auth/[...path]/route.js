// Proxies Neon Auth through this app, so the session cookie is first-party (works in Safari).
import { getAuth } from '../../../../lib/auth/server.js';

let handlers;
const handle = method => (req, ctx) => {
  try {
    handlers ??= getAuth().handler();
  } catch (e) {
    return Response.json({ code: 'NOT_CONFIGURED', message: e.message }, { status: 503 });
  }
  return handlers[method](req, ctx);
};
export const GET = handle('GET'), POST = handle('POST'), PUT = handle('PUT'), PATCH = handle('PATCH'), DELETE = handle('DELETE');
