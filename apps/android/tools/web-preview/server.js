// Tiny static server: serves the app assets at / and the mock harness at /mock/.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ASSETS = require('path').resolve(__dirname, '../../app/src/main/assets');
const MOCK = __dirname;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0]);
  let file;
  if (url.startsWith('/mock/')) file = path.join(MOCK, url.slice(6));
  else if (url === '/' || url === '/index.html') {
    // Inject the mock bridge into the live HTML so the preview never goes stale.
    const html = fs.readFileSync(path.join(ASSETS, 'crystal_stream_mobile.html'), 'utf8')
      .replace('<script src="js/app.js"></script>', '<script src="js/app.js"></script><script src="/mock/mock.js"></script>');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
    return;
  }
  else file = path.join(ASSETS, url);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found ' + file); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(8765, () => console.log('preview on http://localhost:8765/'));
