/** What every game server does besides its game: serve the built client, answer /health, host the WebSocket. */
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';

export type GameServerOptions = {
  /** Shown in the log line and on the placeholder page. */
  title: string;
  port: number;
  /** The built client, relative to the working directory unless absolute. Left out: `STATIC_DIR`, or `client/dist`. */
  staticDir?: string;
  /** The Vite dev port the placeholder page points at. */
  devPort: number;
  /** Placeholder page colours. */
  bg: string;
  fg: string;
  /** Largest WebSocket message accepted, in bytes. */
  maxPayload: number;
  /** What `/health` reports besides `ok`: `phase`, `players`, `bots`, `capacity`. The landing page reads it. */
  health: () => Record<string, unknown>;
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

/**
 * Names the client this server is handing out: a short hash of its index.html, which lists the
 * hashed script and style files, so it changes exactly when the client does. A page compares it
 * across reconnects to notice that it has been left behind by an update (see `SocketClient`).
 */
export function buildId(staticDir: string): string {
  try {
    return createHash('sha1').update(fs.readFileSync(path.join(staticDir, 'index.html'))).digest('hex').slice(0, 12);
  } catch {
    return 'none';
  }
}

/** Builds the HTTP server and its WebSocket server. Nothing listens until `listen()` is called. */
export function createGameServer(opts: GameServerOptions) {
  const STATIC_DIR = path.resolve(process.cwd(), opts.staticDir ?? process.env.STATIC_DIR ?? path.join('client', 'dist'));
  const BUILD = buildId(STATIC_DIR);

  const server = http.createServer((req, res) => {
    try {
      serveHttp(req, res);
    } catch {
      // never let one bad request take the game down
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }
  });

  function serveHttp(req: http.IncomingMessage, res: http.ServerResponse): void {
    let route: string;
    try {
      route = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (route.includes('\0')) {
      res.writeHead(400).end();
      return;
    }

    if (route === '/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, build: BUILD, ...opts.health() }));
      return;
    }

    if (!fs.existsSync(STATIC_DIR)) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(`<!doctype html><html><head><meta charset="utf-8"><title>${opts.title}</title></head>
  <body style="background:${opts.bg};color:${opts.fg};font-family:sans-serif;padding:40px;max-width:640px">
  <h1>${opts.title}: server online</h1>
  <p>The game server is running and accepting WebSocket clients on port <b>${opts.port}</b>.</p>
  <p><b>Static client not found</b> at <code>${STATIC_DIR}</code>. Run <code>npm run dev</code>
  (then open port ${opts.devPort}) or <code>npm run build</code> then <code>npm start</code>.</p>
  </body></html>`);
      return;
    }

    const rel = route === '/' ? 'index.html' : route.replace(/^\/+/, '');
    const filePath = path.join(STATIC_DIR, rel);
    if (!filePath.startsWith(STATIC_DIR + path.sep)) {
      res.writeHead(403).end();
      return;
    }

    // LAN-friendly caching: the HTML shell is never stored; other files
    // revalidate each load (a cheap 304 when unchanged).
    const isHtml = rel.toLowerCase().endsWith('.html');
    const cacheControl = isHtml ? 'no-store' : 'no-cache, must-revalidate';

    fs.stat(filePath, (statErr, st) => {
      if (statErr || !st.isFile()) {
        // SPA fallback: unknown routes get the shell
        fs.readFile(path.join(STATIC_DIR, 'index.html'), (err, html) => {
          if (err) {
            res.writeHead(404).end('not found');
            return;
          }
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          res.end(html);
        });
        return;
      }
      const ims = req.headers['if-modified-since'];
      if (!isHtml && ims && Math.floor(st.mtime.getTime() / 1000) <= Math.floor(Date.parse(ims) / 1000)) {
        res.writeHead(304, { 'cache-control': cacheControl, 'last-modified': st.mtime.toUTCString() });
        res.end();
        return;
      }
      fs.readFile(filePath, (err, buf) => {
        if (err) {
          res.writeHead(500).end();
          return;
        }
        res.writeHead(200, {
          'content-type': MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
          'cache-control': cacheControl,
          'last-modified': st.mtime.toUTCString(),
        });
        res.end(buf);
      });
    });
  }

  // Repetitive JSON deflates ~4-5x, which matters for many phones on Wi-Fi.
  const wss = new WebSocketServer({
    server,
    maxPayload: opts.maxPayload,
    perMessageDeflate: { threshold: 1024, zlibDeflateOptions: { level: 3 } },
  });

  // Ping/pong lives below the games (see `client/net.ts`): answered here, at once, with this
  // server's clock. The game's own listener also sees the ping and ignores it as unknown.
  wss.on('connection', (ws) => {
    // A frame that is too big or malformed makes `ws` emit 'error' and close the socket. With no
    // listener Node throws it, and one bad message from anybody would take the server down.
    ws.on('error', () => {});
    // The server's own measure of each line: a WebSocket ping frame, which the browser answers
    // by itself. A page cannot stretch this one to look slower than it is.
    let sentAt = 0;
    const recent: number[] = [];
    const beat = (): void => {
      if (ws.readyState !== ws.OPEN) return;
      sentAt = performance.now();
      ws.ping();
    };
    const timer = setInterval(beat, SERVER_PING_MS);
    ws.on('pong', () => {
      if (!sentAt) return;
      recent.push(performance.now() - sentAt);
      sentAt = 0;
      if (recent.length > 5) recent.shift();
      measured.set(ws, Math.min(...recent)); // the quickest of the last few: the wire, not the queues
    });
    ws.on('close', () => clearInterval(timer));
    beat();
    ws.on('message', (raw, isBinary) => {
      if (isBinary || !Buffer.isBuffer(raw) || raw.length > 96 || raw[0] !== 0x7b) return;
      const text = raw.toString();
      if (!text.startsWith('{"type":"ping"')) return;
      let msg: { t?: unknown; rtt?: unknown };
      try {
        msg = JSON.parse(text) as { t?: unknown; rtt?: unknown };
      } catch {
        return;
      }
      if (typeof msg.t !== 'number' || !Number.isFinite(msg.t)) return;
      if (typeof msg.rtt === 'number' && msg.rtt >= 0 && msg.rtt < 10_000) pings.set(ws, msg.rtt);
      if (ws.readyState === ws.OPEN) ws.send(`{"type":"pong","t":${msg.t},"now":${Date.now()}}`);
    });
  });

  const listen = (): void => {
    server.listen(opts.port, () => {
      console.log(`${opts.title}: listening on http://0.0.0.0:${opts.port} (static dir: ${STATIC_DIR})`);
    });
  };

  return { server, wss, listen };
}

/** How often the server pings each socket itself. */
const SERVER_PING_MS = 2000;
/** What each page says its round trip is (for show). */
const pings = new WeakMap<WebSocket, number>();
/** What the server measured it to be. */
const measured = new WeakMap<WebSocket, number>();
/**
 * `TRUST_CLIENT_PING=1` makes the server believe the page's own figure. That is for testing with
 * the pretend bad line (`?lag=`), whose delay happens inside the page where the server cannot see
 * it. Never set it where strangers play: a page could then claim any ping it liked.
 */
const TRUST_CLIENT_PING = process.env.TRUST_CLIENT_PING === '1';

/**
 * This socket's round trip in ms, as the server measured it; 0 until the first answer. This is
 * the number rules may rest on (who reached first, what a player could have seen).
 */
export const pingOf = (ws: WebSocket): number => (TRUST_CLIENT_PING ? pings.get(ws) : undefined) ?? measured.get(ws) ?? 0;

/** The round trip the page itself reports, in ms: includes its own delays, so only fit for showing. */
export const shownPingOf = (ws: WebSocket): number => pings.get(ws) ?? measured.get(ws) ?? 0;
