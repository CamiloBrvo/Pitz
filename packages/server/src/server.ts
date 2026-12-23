import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { initPhysics } from '@pitz/game-core';
import { WebSocketServer, type WebSocket } from 'ws';
import { Hub, type Client, type HubOptions } from './hub.ts';
import { PORT } from './protocol.ts';

export interface ServerOptions extends HubOptions {
  /** 5185 par défaut, 0 pour un port libre. */
  port?: number;
  /** Cette machine seulement par défaut ; 0.0.0.0 ouvre au réseau local. */
  host?: string;
  /** Sert aussi le jeu construit (dist/), s'il existe. */
  static?: boolean;
  maxPerAddress?: number;
}
export interface RunningServer { url: string; port: number; hub: Hub; serving: boolean; close(): Promise<void> }

const DIST = fileURLToPath(new URL('../../../dist', import.meta.url));
const MAX_CLIENTS = 400;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.ktx2': 'image/ktx2',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};

async function serve(req: IncomingMessage, res: ServerResponse, root: string | null): Promise<void> {
  try {
    if (!root || (req.method !== 'GET' && req.method !== 'HEAD')) throw new Error('refusé');
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
    const file = await realpath(join(root, path.endsWith('/') ? `${path}index.html` : path));
    if (!file.startsWith(root + sep)) throw new Error('hors du dossier');
    const info = await stat(file);
    if (!info.isFile()) throw new Error('pas un fichier');
    // L'empreinte évite de renvoyer un fichier que le navigateur a déjà.
    const etag = `"${info.size.toString(36)}-${Math.trunc(info.mtimeMs).toString(36)}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, { etag, 'cache-control': 'no-cache' }); res.end(); return; }
    res.writeHead(200, {
      etag, 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': info.size,
      'cache-control': 'no-cache', 'x-content-type-options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end(); else pipeline(createReadStream(file), res, () => { /* téléchargement interrompu : le fichier est refermé */ });
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Introuvable');
  }
}

export async function startServer(options: ServerOptions = {}): Promise<RunningServer> {
  await initPhysics();
  const root = options.static ? await realpath(DIST).catch(() => null) : null;
  const http = createServer((req, res) => void serve(req, res, root));
  const wss = new WebSocketServer({ server: http, maxPayload: 1024, perMessageDeflate: false });
  const hub = new Hub(options, performance.now());
  const perAddress = new Map<string, number>();
  const alive = new WeakSet<WebSocket>();

  wss.on('connection', (ws, req) => {
    // L'adresse ne sert qu'à ce compteur, en mémoire ; elle n'est ni gardée ni écrite.
    const address = req.socket.remoteAddress ?? '';
    const count = (perAddress.get(address) ?? 0) + 1;
    perAddress.set(address, count);
    let client: Client | null = null;
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      const left = perAddress.get(address)! - 1;
      if (left > 0) perAddress.set(address, left); else perAddress.delete(address);
      client?.disconnected();
    });
    if (count > (options.maxPerAddress ?? 12) || wss.clients.size > MAX_CLIENTS) {
      ws.send(JSON.stringify({ t: 'err', code: 'tooManyConnections' })); ws.close(1008);
      return;
    }
    hub.now = performance.now();
    client = hub.connect({
      send: (data) => { if (ws.readyState === ws.OPEN) ws.send(data); },
      get backlog() { return ws.bufferedAmount; },
      close: () => ws.close(1000),
    });
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    ws.on('message', (data, binary) => {
      hub.now = performance.now();
      const bytes = data as Buffer;
      client!.receive(binary ? bytes : bytes.toString('utf8'));
    });
  });

  // Coupe les connexions muettes depuis 5 à 10 s, ou trop en retard.
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws) || ws.bufferedAmount > 1 << 20) { ws.terminate(); continue; }
      alive.delete(ws); ws.ping();
    }
  }, 5000);
  let timer: NodeJS.Timeout;
  const loop = (): void => { hub.update(performance.now()); timer = setTimeout(loop, hub.playing ? 4 : 50); };

  await new Promise<void>((ok, no) => {
    http.once('error', no);
    http.listen(options.port ?? PORT, options.host ?? '127.0.0.1', ok);
  });
  loop();
  const { port } = http.address() as AddressInfo;
  return {
    url: `http://${options.host ?? 'localhost'}:${port}`, port, hub, serving: root !== null,
    close: async () => {
      clearInterval(beat); clearTimeout(timer);
      for (const ws of wss.clients) ws.terminate();
      for (const r of hub.rooms.values()) r.dispose();
      await new Promise<void>((ok) => { wss.close(() => http.close(() => ok())); });
    },
  };
}
