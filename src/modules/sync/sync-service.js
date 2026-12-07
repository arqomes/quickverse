// src/modules/sync/sync-service.js - Sincronização com o celular pela rede local (Wi-Fi)
//
// Sem servidor na internet: enquanto a sincronização está ligada, o desktop escuta numa
// porta da rede local. O celular emparelha-se lendo o QR das Configurações do QuickWord
// (endereços, porta e uma chave) e depois envia os seus dados; aqui faz-se a junção a três
// (src/shared/utils/sync-merge.js), gravam-se as alterações e devolve-se o resultado.
//
// Estado em userData/quickverse-sync.json: { enabled, key, port, devices: { id: { name, platform, lastSync, base } } }.
// Todas as chamadas levam a chave no cabeçalho X-QV-Key; tentativas erradas a mais bloqueiam o endereço.

const { app, ipcMain, BrowserWindow } = require('electron');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const QRCode = require('qrcode');

const Sync = require('../../shared/utils/sync-merge');

const STATE_FILE = 'quickverse-sync.json';
const DEFAULT_PORT = 47615;
const MAX_BODY = 80 * 1024 * 1024;
const MAX_FAILURES = 20;
const FAILURE_WINDOW_MS = 10 * 60 * 1000;

function newKey() {
  const bytes = crypto.randomBytes(12);
  return [...bytes].map((b) => Sync.KEY_ALPHABET[b % Sync.KEY_ALPHABET.length]).join('');
}

/** Endereços IPv4 da rede local (Wi-Fi/cabo), os privados primeiro */
function lanAddresses() {
  const out = [];
  Object.values(os.networkInterfaces()).forEach((list) => (list || []).forEach((net) => {
    const family = typeof net.family === 'string' ? net.family : (net.family === 4 ? 'IPv4' : 'IPv6');
    if (family !== 'IPv4' || net.internal || net.address.startsWith('169.254.')) return;
    out.push(net.address);
  }));
  const isPrivate = (ip) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  return [...new Set(out)].sort((a, b) => Number(isPrivate(b)) - Number(isPrivate(a)) || (a.startsWith('192.168.') ? -1 : 1)).slice(0, 4);
}

function register({ collect, apply }) {
  const file = path.join(app.getPath('userData'), STATE_FILE);
  let state = load();
  let server = null;
  let listening = false;
  let lastError = '';
  let busy = false;
  const failures = new Map();

  function load() {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      return {
        enabled: raw.enabled === true,
        key: /^[A-Z2-9]{12}$/.test(raw.key) ? raw.key : '',
        port: Number(raw.port) > 0 ? Number(raw.port) : DEFAULT_PORT,
        devices: raw.devices && typeof raw.devices === 'object' ? raw.devices : {}
      };
    } catch (error) {
      return { enabled: false, key: '', port: DEFAULT_PORT, devices: {} };
    }
  }

  function save() {
    const tmp = `${file}.tmp`;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(state), 'utf8');
    fs.renameSync(tmp, file);
  }

  function status() {
    const hosts = lanAddresses();
    return {
      enabled: state.enabled,
      running: listening,
      port: state.port,
      hosts,
      key: Sync.formatKey(state.key),
      code: hosts.length && state.key ? `${hosts[0]}:${state.port} ${Sync.formatKey(state.key)}` : '',
      error: lastError,
      devices: Object.entries(state.devices)
        .map(([id, d]) => ({ id, name: d.name || '', platform: d.platform || '', lastSync: d.lastSync || null }))
        .sort((a, b) => String(b.lastSync).localeCompare(String(a.lastSync)))
    };
  }

  function broadcast() {
    const payload = status();
    BrowserWindow.getAllWindows().forEach((win) => {
      if (win && !win.isDestroyed()) win.webContents.send('sync-state', payload);
    });
  }

  // ---------- servidor ----------
  function send(res, code, body) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  function blocked(address) {
    const entry = failures.get(address);
    if (!entry) return false;
    if (Date.now() - entry.since > FAILURE_WINDOW_MS) { failures.delete(address); return false; }
    return entry.count >= MAX_FAILURES;
  }

  function authorized(req) {
    const given = Buffer.from(String(req.headers['x-qv-key'] || '').replace(/-/g, '').toUpperCase());
    const expected = Buffer.from(state.key);
    return state.key && given.length === expected.length && crypto.timingSafeEqual(given, expected);
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY) { reject(Object.assign(new Error('too large'), { code: 413 })); req.destroy(); return; }
        chunks.push(chunk);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }

  async function handle(req, res) {
    // CORS: o app Android usa o HTTP nativo; isto serve para testar no navegador
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-QV-Key');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

    const address = req.socket.remoteAddress || '';
    if (blocked(address)) { send(res, 429, { ok: false, reason: 'blocked' }); return; }
    if (!authorized(req)) {
      const entry = failures.get(address) || { count: 0, since: Date.now() };
      entry.count += 1;
      failures.set(address, entry);
      send(res, 401, { ok: false, reason: 'key' });
      return;
    }
    failures.delete(address);

    const url = String(req.url || '').split('?')[0];
    if (req.method === 'GET' && url === '/qv/hello') {
      send(res, 200, { ok: true, app: 'QuickVerse', name: os.hostname(), version: app.getVersion() });
      return;
    }
    if (req.method === 'POST' && url === '/qv/sync') {
      if (busy) { send(res, 409, { ok: false, reason: 'busy' }); return; }
      busy = true;
      try {
        const packet = JSON.parse(await readBody(req));
        const deviceId = String(packet?.device?.id || '').slice(0, 80);
        if (!Sync.isPacket(packet) || !deviceId) { send(res, 400, { ok: false, reason: 'invalid' }); return; }
        const device = state.devices[deviceId] || {};
        const result = Sync.merge(device.base || {}, collect(), packet.data);
        if (result.changedLocal) apply(result.data);
        state.devices[deviceId] = {
          name: String(packet.device.name || '').slice(0, 80),
          platform: String(packet.device.platform || '').slice(0, 20),
          lastSync: new Date().toISOString(),
          base: result.base
        };
        save();
        // Do ponto de vista do celular: o que muda lá e o que mudou cá
        send(res, 200, { ok: true, name: os.hostname(), data: result.data, changedRemote: result.changedRemote, changedHere: result.changedLocal });
        broadcast();
      } catch (error) {
        console.error('[SYNC] Falha:', error.message);
        send(res, error.code === 413 ? 413 : 500, { ok: false, reason: error.code === 413 ? 'too-large' : 'failed' });
      } finally {
        busy = false;
      }
      return;
    }
    send(res, 404, { ok: false, reason: 'not-found' });
  }

  function start() {
    if (server) return Promise.resolve(listening);
    return new Promise((resolve) => {
      server = http.createServer((req, res) => { handle(req, res).catch(() => send(res, 500, { ok: false })); });
      server.requestTimeout = 120000;
      const listen = (port) => server.listen(port, '0.0.0.0');
      server.on('listening', () => {
        listening = true;
        lastError = '';
        const port = server.address().port;
        if (port !== state.port) { state.port = port; save(); }
        console.log(`[SYNC] À escuta na porta ${port}`);
        broadcast();
        resolve(true);
      });
      server.on('error', (error) => {
        // Porta ocupada: escolhe outra (fica gravada e o QR passa a levá-la)
        if (error.code === 'EADDRINUSE' && !listening && !server.retried) {
          server.retried = true;
          listen(0);
          return;
        }
        console.error('[SYNC] Servidor:', error.message);
        lastError = error.code || error.message;
        listening = false;
        server = null;
        broadcast();
        resolve(false);
      });
      listen(state.port || DEFAULT_PORT);
    });
  }

  function stop() {
    if (!server) return;
    server.close();
    server = null;
    listening = false;
  }

  // ---------- canais IPC (Configurações do QuickWord) ----------
  ipcMain.handle('sync-state', () => status());

  // Liga a sincronização e devolve o QR de emparelhamento
  ipcMain.handle('sync-pair', async () => {
    if (!state.key) state.key = newKey();
    state.enabled = true;
    save();
    await start();
    const current = status();
    const hosts = current.hosts;
    const qr = hosts.length
      ? await QRCode.toDataURL(Sync.pairingText({ hosts, port: state.port, key: state.key, name: os.hostname() }), { margin: 1, width: 240, errorCorrectionLevel: 'M' })
      : '';
    return { ...current, qr };
  });

  ipcMain.handle('sync-disable', () => {
    state.enabled = false;
    save();
    stop();
    broadcast();
    return status();
  });

  // Chave nova: os celulares emparelhados deixam de conseguir sincronizar até lerem o QR novo
  ipcMain.handle('sync-new-key', () => {
    state.key = newKey();
    state.devices = {};
    save();
    broadcast();
    return status();
  });

  ipcMain.handle('sync-forget-device', (_event, id) => {
    delete state.devices[String(id || '')];
    save();
    broadcast();
    return status();
  });

  app.whenReady().then(() => { if (state.enabled && state.key) start(); });
  app.on('before-quit', stop);

  return { status, start, stop };
}

module.exports = { register, lanAddresses };
