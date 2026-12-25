const http = require('http');
const dgram = require('dgram');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');

const HTTP_PORT = 45454;
const UDP_PORT = 45455;

function getLocalIPs() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

function ensureSaveDir() {
  const dir = path.join(os.homedir(), 'Downloads', 'FlickDrop');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function sanitizeFilename(name) {
  const base = path.basename(name || `flick_${Date.now()}`).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  return base || `flick_${Date.now()}`;
}

function uniquePath(dir, filename) {
  const ext = path.extname(filename);
  const stem = path.basename(filename, ext);
  let candidate = path.join(dir, filename);
  let idx = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${stem} (${idx})${ext}`);
    idx += 1;
  }
  return candidate;
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-File-Name, X-File-Type, X-Flick-Edge, X-Device-Name');
}

function startServer({ onReceiveItem, onClientCount }) {
  const saveDir = ensureSaveDir();
  const hostName = os.hostname().replace(/\.local$/, '');

  const server = http.createServer((req, res) => {
    setCorsHeaders(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url, `http://localhost:${HTTP_PORT}`);

    if (req.method === 'GET' && url.pathname === '/ping') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        app: 'FlickDrop',
        name: hostName,
        ips: getLocalIPs(),
        port: HTTP_PORT,
        version: '1.0.0'
      }));
      return;
    }

    if (req.method === 'GET' && url.pathname.startsWith('/files/')) {
      const requested = sanitizeFilename(decodeURIComponent(url.pathname.slice('/files/'.length)));
      const filePath = path.join(saveDir, requested);
      if (!filePath.startsWith(saveDir) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const stat = fs.statSync(filePath);
      res.writeHead(200, { 'Content-Length': stat.size });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/upload') {
      const rawName = req.headers['x-file-name'] ? decodeURIComponent(req.headers['x-file-name']) : `flick_${Date.now()}`;
      const mimeType = req.headers['x-file-type'] || 'application/octet-stream';
      const edge = req.headers['x-flick-edge'] || 'right';
      const deviceName = req.headers['x-device-name'] ? decodeURIComponent(req.headers['x-device-name']) : 'Phone';
      const safeName = sanitizeFilename(rawName);
      const destPath = uniquePath(saveDir, safeName);

      const writeStream = fs.createWriteStream(destPath);
      let bytes = 0;
      req.on('data', (chunk) => {
        bytes += chunk.length;
      });
      req.pipe(writeStream);

      writeStream.on('finish', () => {
        const finalName = path.basename(destPath);
        const payload = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          kind: mimeType.startsWith('image/') ? 'image' : mimeType.startsWith('video/') ? 'video' : mimeType.startsWith('audio/') ? 'audio' : 'file',
          filename: finalName,
          filePath: destPath,
          fileUrl: `http://127.0.0.1:${HTTP_PORT}/files/${encodeURIComponent(finalName)}`,
          mimeType,
          size: bytes,
          edge,
          deviceName,
          receivedAt: Date.now()
        };
        onReceiveItem(payload);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, filename: finalName, size: bytes }));
      });

      writeStream.on('error', (err) => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/handoff') {
      let body = '';
      req.on('data', (chunk) => { body += chunk.toString(); });
      req.on('end', () => {
        try {
          const data = JSON.parse(body || '{}');
          const payload = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            kind: 'handoff',
            title: data.title || 'Media Handoff',
            url: data.url || '',
            currentTime: Number(data.currentTime) || 0,
            playing: data.playing !== false,
            edge: data.edge || 'right',
            deviceName: data.deviceName || 'Phone',
            receivedAt: Date.now()
          };
          onReceiveItem(payload);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: err.message }));
        }
      });
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  const wss = new WebSocketServer({ server });
  wss.on('connection', (ws) => {
    onClientCount(wss.clients.size);
    ws.on('close', () => onClientCount(wss.clients.size));
  });

  server.listen(HTTP_PORT, '0.0.0.0');

  const udp = dgram.createSocket('udp4');
  udp.on('message', (msg, rinfo) => {
    if (msg.toString().trim() === 'FLICKDROP_DISCOVER') {
      const reply = JSON.stringify({
        app: 'FlickDrop',
        name: hostName,
        ips: getLocalIPs(),
        port: HTTP_PORT
      });
      udp.send(reply, rinfo.port, rinfo.address);
    }
  });
  udp.bind(UDP_PORT);

  return {
    port: HTTP_PORT,
    saveDir,
    hostName,
    getLocalIPs,
    close: () => {
      try { udp.close(); } catch (_) {}
      try { wss.close(); } catch (_) {}
      try { server.close(); } catch (_) {}
    }
  };
}

module.exports = { startServer, HTTP_PORT };
