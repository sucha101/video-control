// Máy chủ tĩnh tối giản để xem trực tiếp: node serve.mjs → http://localhost:8080
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.ttf': 'font/ttf', '.json': 'application/json', '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg' };

export function startServer(port = 0) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0]);
      const file = path.normalize(path.join(root, url === '/' ? 'index.html' : url));
      if (!file.startsWith(root)) { res.statusCode = 403; return res.end(); }
      fs.readFile(file, (err, data) => {
        if (err) { res.statusCode = 404; return res.end('not found'); }
        res.setHeader('content-type', MIME[path.extname(file)] || 'application/octet-stream');
        res.end(data);
      });
    });
    srv.listen(port, () => resolve({ srv, port: srv.address().port }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { port } = await startServer(+process.env.PORT || 8080);
  console.log(`Xem trực tiếp: http://localhost:${port}/`);
}
