/**
 * Runs every game and the landing page together, each as its own process, from their builds.
 *
 * The landing page and the games in `games/` stand or fall together: one of them gone means a broken
 * site. Adrian's games (`adriangames/`) are guests: one that has no build, crashes or eats too much
 * memory is started again a few times and then left asleep, and nobody else notices.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { discoverAll, probe, type Manifest } from './games.js';

const HUB_DIR = process.cwd();
const GAMES_DIR = path.resolve(HUB_DIR, process.env.GAMES_DIR ?? '../games');
const HUB_PORT = Number(process.env.PORT ?? 8081);
const ENTRY = path.join('dist', 'server', 'src', 'index.js');

/** How often a guest is started again before it is left asleep. */
const GUEST_RETRIES = 5;
/** The wait before the first of those; each one after waits twice as long. */
const GUEST_WAIT_MS = Number(process.env.GUEST_WAIT_MS ?? 1000);
/** A guest that ran this long was well: its next crash counts as its first. */
const GUEST_WELL_MS = 60_000;
/** The most memory a guest's own objects may take, in MB. Past it the guest crashes, not the machine. */
const GUEST_HEAP_MB = 256;
/** How long the guests wait for the rest of the site to be up. */
const SETTLE_MS = 20_000;

const children = new Set<ChildProcess>();
let stopping = false;

function stop(code: number): void {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  // anything still alive after a moment is not going to leave by itself
  setTimeout(() => {
    for (const child of children) child.kill('SIGKILL');
    process.exit(code);
  }, 3000).unref();
  process.exitCode = code;
}

const built = (dir: string): boolean => fs.existsSync(path.join(dir, ENTRY));

/** Starts one server and labels each line it prints. `gone` is called once, when it has stopped. */
function start(name: string, dir: string, env: NodeJS.ProcessEnv, flags: string[], gone: (why: string) => void): void {
  const child = spawn(process.execPath, [...flags, ENTRY], { cwd: dir, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  for (const stream of [child.stdout, child.stderr]) {
    let rest = '';
    stream.setEncoding('utf8').on('data', (chunk: string) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) console.log(`[${name}] ${line}`);
    });
  }
  let told = false;
  const leave = (why: string): void => {
    if (told) return;
    told = true;
    children.delete(child);
    gone(why);
  };
  child.on('error', (err) => leave(err.message)); // it never started
  child.on('exit', (code, signal) => leave(String(signal ?? code)));
}

/** One of the servers the site cannot do without. */
function run(name: string, dir: string, env: NodeJS.ProcessEnv): void {
  if (!built(dir)) {
    console.error(`${name}: no build in ${dir}. Run "npm install && npm run build" there first.`);
    stop(1);
    return;
  }
  // one server gone means a broken shelf: stop the lot and let whoever started us decide
  start(name, dir, env, [], (why) => {
    if (!stopping) console.error(`[${name}] stopped (${why}); shutting everything down`);
    stop(1);
  });
}

/** One of Adrian's games: whatever becomes of it, the others carry on. */
function host(game: Manifest, crashes = 0): void {
  if (stopping) return;
  if (!built(game.dir)) {
    console.error(`[${game.id}] WARNING: no build in ${game.dir}, so it stays asleep; the others carry on`);
    return;
  }
  const since = Date.now();
  start(game.id, game.dir, { PORT: String(game.port) }, [`--max-old-space-size=${GUEST_HEAP_MB}`], (why) => {
    if (stopping) return;
    const n = Date.now() - since >= GUEST_WELL_MS ? 1 : crashes + 1;
    if (n > GUEST_RETRIES) {
      console.error(`[${game.id}] WARNING: stopped (${why}) ${n} times in a row; it stays asleep, the others carry on`);
      return;
    }
    const wait = GUEST_WAIT_MS * 2 ** (n - 1);
    console.error(`[${game.id}] stopped (${why}); starting it again in ${wait} ms (${n} of ${GUEST_RETRIES}), the others carry on`);
    setTimeout(() => host(game, n), wait).unref();
  });
}

/** Resolves when everything on these ports answers, or after `SETTLE_MS`. */
async function settled(ports: number[]): Promise<void> {
  const until = Date.now() + SETTLE_MS;
  while (!stopping && Date.now() < until) {
    const states = await Promise.all(ports.map((p) => probe(p)));
    if (states.every((s) => s.up)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

const { games } = discoverAll(GAMES_DIR, [HUB_PORT]); // the landing page logs what was left out
const ours = games.filter((g) => !g.by);
const guests = games.filter((g) => g.by);
if (!games.length) console.error(`No games found in ${GAMES_DIR}`);
for (const g of ours) {
  if (stopping) break;
  run(g.id, g.dir, { PORT: String(g.port) });
}
if (!stopping) run('main', HUB_DIR, { GAMES_DIR });
// the guests come last, once every port the site needs is held: a game that ignores PORT and
// takes another's finds it in use, and is the one to fail
if (guests.length && !stopping) void settled([...ours.map((g) => g.port), HUB_PORT]).then(() => guests.forEach((g) => host(g)));
