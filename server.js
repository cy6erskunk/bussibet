// Local server: `node server.js`, then open http://localhost:3000
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const apis = { '/api/foli': require('./api/foli'), '/api/hsl': require('./api/hsl') };
http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (apis[p]) return apis[p](req, res);
  const file = path.join(root, p === '/' ? 'index.html' : p);
  if (!file.startsWith(root + path.sep)) { res.statusCode = 403; return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
}).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
