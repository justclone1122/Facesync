const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { handle } = require('./lib/signaling');
const ice = require('./api/ice');
const renderSession = require('./api/render-session');
const root = path.join(__dirname, 'public');
const port = Number(process.env.PORT || 4173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/signal') { handle(req, res); return; }
  if (url.pathname === '/api/ice') { ice(req, res); return; }
  if (url.pathname === '/api/render-session') {
    let body = '';
    req.on('data', chunk => { body += chunk; if(body.length > 4096) req.destroy(); });
    req.on('end', () => { try { req.body = JSON.parse(body); } catch { req.body = {}; } renderSession(req,res); });
    return;
  }
  if (req.method !== 'GET') { res.writeHead(405).end(); return; }
  const name = url.pathname === '/' ? 'index.html' : url.pathname === '/output' ? 'output.html' : url.pathname.slice(1);
  const file = path.resolve(root, name);
  if (!file.startsWith(root + path.sep)) { res.writeHead(404).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(port, '0.0.0.0', () => console.log('Mimic Studio is running on port ' + port));
