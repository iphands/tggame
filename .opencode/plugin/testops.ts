// testops: the blessed game-testing process operations for this repo, as one tool that never prompts.
//
// Why this exists
// ---------------
// The global config allows every shell command, but jev's F3 `permission.evaluate` hook re-scores
// each `shell` call that is about to be allowed and flips the ones it judges risky (kill, curl,
// network, system-ish) back to `ask` — every single run. Answering "Always" saves a per-command
// rule that never changes the outcome, because F3 decides again each time. So the process-hunting
// commands game testing keeps hitting — find the lagcheck headless Chrome, stop the PORT=18xxx test
// servers, clear what a lag/smoke run left behind — prompted over and over.
//
// This tool moves those blessed operations out of the `shell` tool entirely:
//   * it declares its own permission action, `testops` (allowed in opencode.json), so the call
//     resolves to allow and never prompts;
//   * F3 only ever touches `action === "shell"`, so it never sees this tool;
//   * each operation is a fixed command template run via child_process / node APIs — the model can
//     never inject a command or a path.
//
// Adding an operation
// -------------------
// Edit the OPERATIONS list and add a handler in `runOperation`. Ask the user first — they bless what
// is added. Once it is on the list, using it is frictionless like the rest.
//
// Safety envelope (what it can NEVER do)
// --------------------------------------
//   * `operation` is a fixed enum; there is no free-text command and no path argument.
//   * `port` is validated to the private test range 18000-18999, so nothing outside it is touched.
//   * cleanup/scan delegate to scripts/kill-test-leftovers.sh, which only ever matches the lagcheck
//     driver, lagcheck's headless Chrome (its `lagcheck-` profile) and test servers whose env says
//     PORT=18… — never a real browser, never a game on its own port. No `pkill -f` anywhere.
//   * kill_server kills ONLY a process that runs server/src/index.ts AND whose environment carries
//     exactly PORT=<port>, one targeted PID at a time (SIGTERM, then SIGKILL).

import { execFile } from "node:child_process"
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import * as net from "node:net"
import * as http from "node:http"

// ---- constants -----------------------------------------------------------------------------

const SCRIPT_REL = join("scripts", "kill-test-leftovers.sh")
const PORT_MIN = 18000
const PORT_MAX = 18999
const SCRIPT_TIMEOUT_MS = 30_000
const PROBE_CONNECT_TIMEOUT_MS = 1_000
const PROBE_HEALTH_TIMEOUT_MS = 2_500
const KILL_GRACE_MS = 1_000

const OPERATIONS = ["cleanup", "scan", "probe", "kill_server"] as const
type Operation = (typeof OPERATIONS)[number]

const LOG_FILE = join(
  process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"),
  "opencode",
  "log",
  "testops.log",
)

const log = (msg: string) => {
  try {
    appendFileSync(LOG_FILE, `[testops ${new Date().toISOString()}] ${msg}\n`)
  } catch {
    /* logging must never break a call */
  }
}

// ---- helpers -------------------------------------------------------------------------------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// The repo root is the nearest ancestor of the session directory that holds the blessed script. The
// plugin is project-local (.opencode/plugin/), so it only loads inside this repo, but resolving from
// the session dir (rather than the plugin's own path) keeps it correct from any subdirectory.
function findRepoRoot(start: string): string | null {
  let dir = resolve(start)
  for (;;) {
    if (existsSync(join(dir, SCRIPT_REL))) return dir
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

type ScriptResult = { exit: number; stdout: string; stderr: string; timedOut: boolean; error?: string }

function runKillScript(repoRoot: string, args: string[]): Promise<ScriptResult> {
  const script = join(repoRoot, SCRIPT_REL)
  return new Promise((res) => {
    execFile(script, args, { timeout: SCRIPT_TIMEOUT_MS, cwd: repoRoot, encoding: "utf8" }, (err, stdout, stderr) => {
      const timedOut = !!(err && (err as any).killed)
      const exit = err ? (typeof (err as any).code === "number" ? (err as any).code : 1) : 0
      res({ exit, stdout: stdout ?? "", stderr: stderr ?? "", timedOut, error: err && !timedOut ? err.message : undefined })
    })
  })
}

function isPortListening(port: number, timeoutMs = PROBE_CONNECT_TIMEOUT_MS): Promise<boolean> {
  return new Promise((res) => {
    const sock = net.connect({ host: "127.0.0.1", port })
    const done = (v: boolean) => {
      clearTimeout(t)
      sock.destroy()
      res(v)
    }
    const t = setTimeout(() => done(false), timeoutMs)
    sock.on("connect", () => done(true))
    sock.on("error", () => done(false))
  })
}

type Health = { ok: boolean; status?: number; body?: string; error?: string }

function checkHealth(port: number, timeoutMs = PROBE_HEALTH_TIMEOUT_MS): Promise<Health> {
  return new Promise((res) => {
    const req = http.get({ host: "127.0.0.1", port, path: "/health", timeout: timeoutMs }, (r) => {
      let body = ""
      r.setEncoding("utf8")
      r.on("data", (c) => {
        body += c
        if (body.length > 240) body = body.slice(0, 240)
      })
      r.on("end", () => res({ ok: !!r.statusCode && r.statusCode >= 200 && r.statusCode < 300, status: r.statusCode, body: body.trim() }))
      r.on("error", (e) => res({ ok: false, error: e.message }))
    })
    req.on("timeout", () => req.destroy(new Error("timeout")))
    req.on("error", (e) => res({ ok: false, error: e.message }))
  })
}

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

// A test server is a process whose command line runs a game's server/src/index.ts and whose
// environment pins it to this exact private port. Same guard the kill script uses, narrowed to one
// port, so kill_server can only ever stop a private test server — never a real game or browser.
function findTestServerPids(port: number): number[] {
  const pids: number[] = []
  let entries: string[]
  try {
    entries = readdirSync("/proc")
  } catch {
    return pids
  }
  for (const name of entries) {
    if (!/^\d+$/.test(name)) continue
    const pid = Number(name)
    let cmdline = ""
    try {
      cmdline = readFileSync(`/proc/${name}/cmdline`, "utf8").replace(/\0/g, " ")
    } catch {
      continue
    }
    if (!cmdline.includes("server/src/index.ts")) continue
    let env: string[]
    try {
      env = readFileSync(`/proc/${name}/environ`, "utf8").split("\0")
    } catch {
      continue
    }
    if (env.some((v) => v === `PORT=${port}`)) pids.push(pid)
  }
  return pids
}

async function killServerByPort(port: number): Promise<{ killed: number[]; forced: number[] }> {
  const pids = findTestServerPids(port)
  const killed: number[] = []
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGTERM")
      killed.push(pid)
    } catch {
      /* already gone */
    }
  }
  if (!killed.length) return { killed, forced: [] }
  await sleep(KILL_GRACE_MS)
  const forced: number[] = []
  for (const pid of killed) {
    if (isAlive(pid)) {
      try {
        process.kill(pid, "SIGKILL")
        forced.push(pid)
      } catch {
        /* gone */
      }
    }
  }
  return { killed, forced }
}

// ---- operation dispatch --------------------------------------------------------------------

type TestopsInput = { operation: Operation; port?: number; dry_run?: boolean }
type TestopsCall = { sessionID?: string; signal?: AbortSignal }

function invalid(msg: string) {
  return { content: `testops: ${msg}`, metadata: { error: msg } }
}

async function runOperation(input: TestopsInput, call: TestopsCall, loc: { directory?: string } | undefined) {
  const op = input?.operation
  if (!OPERATIONS.includes(op)) return invalid(`unknown operation "${String(input?.operation)}"; expected one of: ${OPERATIONS.join(", ")}`)

  // port is only meaningful for probe / kill_server, and must be a private test port
  const wantsPort = op === "probe" || op === "kill_server"
  let port: number | undefined
  if (wantsPort) {
    const p = input.port
    if (typeof p !== "number" || !Number.isInteger(p) || p < PORT_MIN || p > PORT_MAX)
      return invalid(`${op} needs an integer \`port\` in ${PORT_MIN}-${PORT_MAX} (got ${JSON.stringify(p)})`)
    port = p
  } else if (input.port !== undefined) {
    return invalid(`\`port\` is only used by probe and kill_server (got ${JSON.stringify(input.port)})`)
  }

  const repoRoot = findRepoRoot(loc?.directory || process.cwd())
  if (!repoRoot) return invalid(`could not find ${SCRIPT_REL} above ${loc?.directory || process.cwd()}; is this the tggame repo?`)

  log(`${op}${port ? ` port=${port}` : ""}${input.dry_run ? " dry_run" : ""} in ${repoRoot}`)

  if (op === "cleanup" || op === "scan") {
    const dry = op === "scan" ? true : input.dry_run === true
    const args = dry ? ["-n"] : []
    const r = await runKillScript(repoRoot, args)
    const out = [r.stdout.trim(), r.stderr.trim()].filter(Boolean).join("\n")
    let head: string
    if (op === "scan") head = "scan (list only, nothing killed):"
    else head = dry ? "cleanup dry-run (list only, nothing killed):" : "cleanup (killed):"
    const statusLine = r.timedOut ? "script timed out after " + SCRIPT_TIMEOUT_MS + "ms" : "exit " + r.exit
    const content = [head, statusLine, out].filter(Boolean).join("\n")
    return { content, metadata: { operation: op, dry, exit: r.exit, timedOut: r.timedOut } }
  }

  if (op === "probe") {
    const listening = await isPortListening(port!)
    const health = listening ? await checkHealth(port!) : { ok: false, error: "port not listening" }
    const lines = ["probe " + port + ":", "  listening: " + (listening ? "yes" : "no")]
    if (listening) {
      let h = "  /health: "
      if (health.ok) h += "ok (" + health.status + ")"
      else h += "not ok" + (health.status ? " (" + health.status + ")" : "")
      if (health.body) h += " — " + health.body
      if (health.error) h += " — " + health.error
      lines.push(h)
    }
    return { content: lines.join("\n"), metadata: { operation: op, port, listening, health } }
  }

  // kill_server
  const { killed, forced } = await killServerByPort(port!)
  let content: string
  if (killed.length) {
    content = "kill_server " + port + ": sent SIGTERM to " + killed.join(", ")
    if (forced.length) content += "; SIGKILL to " + forced.join(", ")
  } else {
    content =
      "kill_server " + port + ": no test server found on that port (nothing running server/src/index.ts with PORT=" + port + ")"
  }
  return { content, metadata: { operation: op, port, killed, forced } }
}

// ---- tool definition -----------------------------------------------------------------------

const DESCRIPTION =
  "Blessed tggame game-testing process operations — the ones that kept hitting permission prompts during lag/smoke runs. " +
  "Call this instead of shelling out to find or kill test leftovers. `operation` is fixed: " +
  "'cleanup' runs scripts/kill-test-leftovers.sh (kills the lagcheck headless Chrome, lagcheck/smoke drivers and PORT=18xxx test servers; dry_run:true lists instead); " +
  "'scan' is the same script with -n (list only, kills nothing); " +
  "'probe' checks a private test port — is it listening and does /health answer (needs `port`, 18000-18999); " +
  "'kill_server' stops only the test server on `port` — a process running server/src/index.ts with PORT=<port> (needs `port`, 18000-18999). " +
  "It never touches a real browser, a game server on its own port, or anything outside 18000-18999."

const INPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["operation"],
  properties: {
    operation: {
      type: "string",
      enum: [...OPERATIONS],
      description:
        "cleanup = kill test leftovers; scan = list leftovers, kill nothing; probe = check a test port + /health; kill_server = stop the test server on a port.",
    },
    port: {
      type: "integer",
      minimum: PORT_MIN,
      maximum: PORT_MAX,
      description: "Required for probe and kill_server: a private test port (18000-18999). Ignored elsewhere.",
    },
    dry_run: {
      type: "boolean",
      description: "cleanup only: true lists what would be killed without killing it (same as scan).",
    },
  },
}

export default {
  id: "tggame.testops",
  setup: async (ctx: any) => {
    if (typeof ctx?.tool?.transform !== "function") {
      log("not registered: this OpenCode has no tool.transform")
      return
    }
    const loc = ctx.location as { directory?: string } | undefined
    await ctx.tool.transform((tools: any) => {
      tools.add({
        name: "testops",
        description: DESCRIPTION,
        input: INPUT_SCHEMA,
        options: { codemode: false, permission: "testops" },
        execute: (input: TestopsInput, call: TestopsCall) => runOperation(input, call, loc),
      })
    })
    log("testops tool registered")
  },
}

// For tests / introspection only; the plugin loader reads `default` alone.
export const __test = {
  findRepoRoot,
  runKillScript,
  isPortListening,
  checkHealth,
  findTestServerPids,
  killServerByPort,
  runOperation,
  OPERATIONS,
  PORT_MIN,
  PORT_MAX,
}