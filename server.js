const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = __dirname;

// Загружаем .env локально (в продакшене переменные задаются в Vercel Environment Variables)
const ENV_PATH = path.join(ROOT_DIR, '.env');
if (fs.existsSync(ENV_PATH)) {
  for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function getLanAddress() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

const server = http.createServer((req, res) => {
  const rawPath = (req.url || '/').split('?')[0];
  let safeRelPath;
  try {
    safeRelPath = decodeURIComponent(rawPath);
  } catch (_err) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('400 Bad Request');
    return;
  }

  if (safeRelPath === '/' || safeRelPath === '') {
    safeRelPath = '/index.html';
  }

  // Локальная эмуляция Vercel-функций (/api/order, /api/aqi, /api/collect)
  if (safeRelPath === '/api/order' || safeRelPath === '/api/aqi' || safeRelPath === '/api/collect') {
    const fnMap = {
      '/api/order': './api/order.js',
      '/api/aqi': './api/aqi.js',
      '/api/collect': './api/collect.js'
    };
    const fnPath = fnMap[safeRelPath];
    Promise.resolve()
      .then(() => require(fnPath)(req, res))
      .catch((err) => {
        console.error(`[server] ${safeRelPath} failed:`, err);
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        }
        res.end(JSON.stringify({ ok: false }));
      });
    return;
  }

  const segments = safeRelPath.split(/[\\/]+/).filter(Boolean);
  if (segments.some((seg) => seg.startsWith('.'))) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  const resolvedPath = path.resolve(ROOT_DIR, '.' + safeRelPath);
  if (resolvedPath !== ROOT_DIR && !resolvedPath.startsWith(ROOT_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  let targetPath = resolvedPath;
  if (fs.existsSync(targetPath) && fs.statSync(targetPath).isDirectory()) {
    if (!safeRelPath.endsWith('/')) {
      res.writeHead(302, { Location: safeRelPath + '/' });
      res.end();
      return;
    }
    targetPath = path.join(targetPath, 'index.html');
  } else if (!fs.existsSync(targetPath) && !path.extname(targetPath) && fs.existsSync(targetPath + '.html')) {
    targetPath = targetPath + '.html';
  }

  if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }

  const ext = path.extname(targetPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': 'no-cache'
  });
  fs.createReadStream(targetPath)
    .on('error', () => res.destroy())
    .pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  const lanIp = getLanAddress();
  console.log(`AERA Bishkek server running:`);
  console.log(`  Local:   http://localhost:${PORT}`);
  if (lanIp) {
    console.log(`  Network: http://${lanIp}:${PORT}`);
  }
});
