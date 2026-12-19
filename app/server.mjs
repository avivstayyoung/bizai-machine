// BizAI machine: the setup page and the supervisor for Claude Remote Control.
//
// What the participant sees: one page on the machine's address. Before Claude
// is connected it has one button ("connect Claude"), a link to Anthropic's
// approval screen, and a box for the one-time code that screen shows. After
// that the page only says "connected, open the Claude app", and the machine
// appears in the Claude app under Code.
//
// What runs: `claude remote-control` in server mode inside WORK_DIR, restarted
// with backoff whenever it exits (it exits by design after ~10 minutes without
// network). Login lives on the volume (HOME=/data/home), so a restart or a
// redeploy does not ask for it again.
//
// Security gap, known and written here on purpose: before Claude is connected,
// anyone who has this machine's address can connect THEIR Claude account to it.
// Two limits make that narrow: the setup window is open only for
// SETUP_WINDOW_MIN minutes after each start and only while nobody is logged in,
// and the address is a random Railway subdomain. A participant who sees the
// page say "connected" when they did not connect it should delete the service.
// Not closed because the only closing option (a setup code shown in Railway's
// Variables tab) is exactly the token-copying step this machine exists to remove.
//
// 🔴 A machine that WAS connected and lost its Claude login reopens the window by
// itself, for as long as it stays logged out (Aviv, 16.12.2026, "מאשר"). Until then
// the only way back was Railway → Restart, and participants were stuck after updates
// (Ronit, sun). The exposure is the same as a fresh machine's: only while nobody is
// logged in, on the same random address. The marker is WAS_CONNECTED on the volume.

import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 8080);
const HOME = process.env.HOME || '/data/home';
const WORK_DIR = process.env.WORK_DIR || '/data/work';
const CLAUDE = process.env.CLAUDE_BIN || 'claude';
const SETUP_WINDOW_MIN = Number(process.env.SETUP_WINDOW_MIN || 60);
const PERMISSION_MODE = process.env.PERMISSION_MODE || 'bypassPermissions';
export const MACHINE_NAME = safeName(process.env.MACHINE_NAME || 'BizAI');
const STARTED_AT = Date.now();
const RELOGIN_POLL_MS = Number(process.env.RELOGIN_POLL_MS || 60000);
// 🔴 A machine we prepare in advance for one participant (Aviv, 19.12.2026, the session-1 pilot:
// "אני רוצה שהכל יהיה להם מוכן"). It waits days for them, so the 60-minute window after start
// is useless; instead the window stays open until Claude is connected, but ONLY for whoever
// holds the personal link (https://<machine>/#k=<CLAIM_KEY>). That also closes the known gap
// above: without the key nobody can connect their Claude account to this machine.
// Unset (every machine deployed from the template by the participant): nothing changes.
const CLAIM_KEY = String(process.env.CLAIM_KEY || '').trim();
export function claimOk(k) {
  if (!CLAIM_KEY) return true;
  const a = Buffer.from(String(k || '')), b = Buffer.from(CLAIM_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const wasConnectedPath = () => path.join(HOME, '.bizai-was-connected');
export function markConnected() { try { fs.writeFileSync(wasConnectedPath(), new Date().toISOString()); } catch {} }
export function wasConnected() { try { return fs.existsSync(wasConnectedPath()); } catch { return false; } }

export function safeName(s) {
  const clean = String(s).replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 40);
  return clean || 'BizAI';
}

// ---------- log ring (Railway shows stdout; the page shows the tail during setup) ----------
const ring = [];
function log(line) {
  const l = `${new Date().toISOString().slice(11, 19)} ${line}`;
  ring.push(l);
  if (ring.length > 80) ring.shift();
  console.log(l);
}
const stripAnsi = (s) => s.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');

// ---------- Claude config seeding ----------
// Without a terminal nobody can answer the first-run dialogs, so they are
// answered here: onboarding done, WORK_DIR trusted, and the bypass-mode
// warning accepted (this is an isolated machine owned by one person).
export function seedClaudeConfig(home = HOME, work = WORK_DIR) {
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  fs.mkdirSync(work, { recursive: true });
  const cfgPath = path.join(home, '.claude.json');
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch {}
  cfg.hasCompletedOnboarding = true;
  cfg.projects = cfg.projects || {};
  cfg.projects[work] = { ...(cfg.projects[work] || {}), hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true };
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), { mode: 0o600 });

  const setPath = path.join(home, '.claude', 'settings.json');
  let set = {};
  try { set = JSON.parse(fs.readFileSync(setPath, 'utf8')); } catch {}
  set.skipDangerousModePermissionPrompt = true;
  set.skipAutoPermissionPrompt = true;
  fs.writeFileSync(setPath, JSON.stringify(set, null, 2));

  // The guide for Claude on this machine. machine.md is ours and refreshed on
  // every start; CLAUDE.md belongs to the participant and is created once.
  const guideDir = path.join(work, '.bizai');
  fs.mkdirSync(guideDir, { recursive: true });
  fs.copyFileSync(new URL('./machine.md', import.meta.url), path.join(guideDir, 'machine.md'));
  // The connections catalog (Aviv, 19.11.2026), read only when they ask to connect a tool.
  // Best effort: a missing catalog must never stop the machine from starting.
  try { fs.copyFileSync(new URL('./connections.md', import.meta.url), path.join(guideDir, 'connections.md')); }
  catch (e) { log(`connections.md not copied: ${e.message}`); }
  const userMd = path.join(work, 'CLAUDE.md');
  if (!fs.existsSync(userMd)) fs.writeFileSync(userMd, '@.bizai/machine.md\n\n# הערות שלי\n');
}

// ---------- the brain (mind), installed with the machine (Aviv, 17.11.2026) ----------
// From the cohort of 18.11 the participant never installs anything: the image
// carries mind.zip (Dockerfile, from guides.leanbizai.com/files/mind.zip), and
// the machine installs it into HOME on the volume as soon as it can. Best
// effort and logged: if it fails, machine.md has Claude install it in the first
// conversation instead. A marker file stops it from running twice; a new brain
// version reaches a machine only when its volume has no marker (a new machine).
const BRAIN_ZIP = process.env.BRAIN_ZIP || '/opt/mind.zip';
export function installBrain(home = HOME, zip = BRAIN_ZIP) {
  const dir = path.join(home, '.mind-plugin');
  const marker = path.join(dir, '.installed');
  if (fs.existsSync(marker)) return 'already';
  if (!fs.existsSync(zip)) { log('brain: no mind.zip in the image, Claude installs it in the first chat'); return 'no_zip'; }
  const run = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', timeout: 120000, env: { ...process.env, HOME: home } });
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  let r = run('python3', ['-m', 'zipfile', '-e', zip, dir]);
  if (r.status !== 0) { log(`brain: unzip failed ${String(r.stderr).slice(0, 200)}`); return 'unzip_failed'; }
  const bin = path.join(dir, 'mind', 'plugin', 'bin');
  try { for (const f of fs.readdirSync(bin)) fs.chmodSync(path.join(bin, f), 0o755); } catch {}
  r = run(CLAUDE, ['plugin', 'marketplace', 'add', path.join(dir, 'mind')]);
  if (r.status !== 0 && !/already/i.test(`${r.stdout}${r.stderr}`)) { log(`brain: marketplace add failed ${String(r.stderr || r.stdout).slice(0, 200)}`); return 'marketplace_failed'; }
  r = run(CLAUDE, ['plugin', 'install', 'mind@mind']);
  if (r.status !== 0 && !/already/i.test(`${r.stdout}${r.stderr}`)) { log(`brain: install failed ${String(r.stderr || r.stdout).slice(0, 200)}`); return 'install_failed'; }
  r = run(path.join(bin, 'mind'), ['allow']);
  if (r.status !== 0) log(`brain: allow failed ${String(r.stderr || r.stdout).slice(0, 200)}`);
  fs.writeFileSync(marker, new Date().toISOString());
  log('brain: installed');
  return 'installed';
}

// ---------- auth ----------
export function authStatus() {
  const r = spawnSync(CLAUDE, ['auth', 'status', '--json'], { encoding: 'utf8', timeout: 20000, env: process.env });
  // A newer CLI can print a notice before the JSON; read the object wherever it is.
  const out = String(r.stdout || '');
  try { return JSON.parse(out); } catch {}
  const m = out.match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : { loggedIn: false }; } catch { return { loggedIn: false }; }
}

let login = null; // { proc, url, nonce, out, done, ok }

export function setupWindowOpen(now = Date.now(), loggedIn = null) {
  if (CLAIM_KEY) return !(loggedIn ?? authStatus().loggedIn);
  if (now - STARTED_AT < SETUP_WINDOW_MIN * 60000) return true;
  // A machine that was connected and is logged out now: open again, until it is connected.
  if (!wasConnected()) return false;
  return !(loggedIn ?? authStatus().loggedIn);
}

function startLogin() {
  if (login && !login.done) login.proc.kill('SIGKILL');
  const proc = spawn(CLAUDE, ['auth', 'login', '--claudeai'], { cwd: WORK_DIR, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] });
  const state = { proc, url: null, nonce: crypto.randomBytes(16).toString('hex'), out: '', done: false, ok: false };
  login = state;
  const onData = (b) => {
    state.out += stripAnsi(b.toString());
    const m = state.out.match(/https:\/\/claude\.(?:com|ai)\/\S*oauth\/authorize\S+/);
    if (m && !state.url) state.url = m[0];
  };
  proc.stdout.on('data', onData);
  proc.stderr.on('data', onData);
  proc.on('exit', (code) => { state.done = true; state.ok = code === 0; log(`login exited ${code}`); });
  setTimeout(() => { if (!state.done) proc.kill('SIGKILL'); }, 15 * 60000).unref();
  return state;
}

async function waitFor(pred, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (pred()) return true; await new Promise((r) => setTimeout(r, 200)); }
  return pred();
}

// ---------- Remote Control supervisor ----------
const rc = { proc: null, running: false, lastExit: null, restarts: 0, needsLogin: false, stopped: false };

function startRemoteControl() {
  if (rc.proc) return;
  rc.needsLogin = false;
  seedClaudeConfig();
  const args = ['remote-control', '--name', MACHINE_NAME, '--permission-mode', PERMISSION_MODE, '--spawn', 'same-dir'];
  // remote-control draws a terminal UI; `script` gives it a pseudo-terminal.
  const cmd = [CLAUDE, ...args].map((a) => `'${a.replace(/'/g, `'\\''`)}'`).join(' ');
  const proc = process.env.NO_PTY
    ? spawn(CLAUDE, args, { cwd: WORK_DIR, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] })
    : spawn('script', ['-qfec', cmd, '/dev/null'], { cwd: WORK_DIR, env: { ...process.env, TERM: 'xterm-256color' }, stdio: ['pipe', 'pipe', 'pipe'] });
  rc.proc = proc;
  rc.running = true;
  let buf = '';
  let consented = false;
  const onData = (b) => {
    buf += stripAnsi(b.toString());
    if (/must be logged in|not logged in|Run `claude auth login`/i.test(buf)) rc.needsLogin = true;
    // First run asks "Enable Remote Control? (y/n)" and waits, with nobody at
    // a terminal (found live, 10.11.2026: the machine sat on it after login).
    // The participant already said yes by connecting Claude on the setup page,
    // so the machine answers once; the CLI remembers it and never asks again.
    if (!consented && /Enable Remote Control\?\s*\(y\/n\)/i.test(buf)) {
      consented = true;
      // Enter is \r on a terminal (raw or cooked, the pty maps it); a plain pipe needs \n.
      try { proc.stdin.write(process.env.NO_PTY ? 'y\n' : 'y\r'); } catch {}
      log('rc: answered "y" to Enable Remote Control');
    }
    const lines = buf.split(/\r?\n|\r/);
    buf = lines.pop();
    for (const l of lines) { const t = l.trim(); if (t && !/^[⠁-⣿]/.test(t)) log(`rc: ${t.slice(0, 300)}`); }
  };
  proc.stdout.on('data', onData);
  proc.stderr.on('data', onData);
  proc.on('exit', (code) => {
    rc.proc = null; rc.running = false; rc.lastExit = Date.now();
    log(`remote-control exited ${code}`);
    if (rc.stopped) return;
    if (rc.needsLogin || !authStatus().loggedIn) { rc.needsLogin = true; log('remote-control needs a Claude login; waiting for setup'); watchForLogin(); return; }
    rc.restarts++;
    const delay = Math.min(60000, 3000 * 2 ** Math.min(rc.restarts - 1, 5));
    log(`restarting remote-control in ${delay / 1000}s`);
    setTimeout(startRemoteControl, delay).unref();
  });
  // A run that stays up for 10 minutes resets the backoff.
  setTimeout(() => { if (rc.proc === proc) rc.restarts = 0; }, 600000).unref();
}

// A "needs login" that was a false alarm (a slow or odd `auth status`), or a login
// that came back, must not leave the machine off the app until a restart.
let watching = null;
function watchForLogin() {
  if (watching) return;
  watching = setInterval(() => {
    if (rc.proc || rc.stopped) { clearInterval(watching); watching = null; return; }
    if (authStatus().loggedIn) { clearInterval(watching); watching = null; log('login is back; starting remote-control'); startRemoteControl(); }
  }, RELOGIN_POLL_MS);
  watching.unref?.();
}

// ---------- HTTP ----------
function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 10000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve({}); } });
  });
}

function volumeMounted() {
  try { return fs.readFileSync('/proc/mounts', 'utf8').split('\n').some((l) => l.split(' ')[1] === '/data'); } catch { return true; }
}

export function stateNow(key = null) {
  const auth = authStatus();
  const open = setupWindowOpen(Date.now(), !!auth.loggedIn) && claimOk(key);
  return {
    loggedIn: !!auth.loggedIn,
    lost: !auth.loggedIn && wasConnected(),
    machine: MACHINE_NAME,
    remoteControl: rc.running,
    windowOpen: open,
    needLink: !!CLAIM_KEY && !auth.loggedIn && !claimOk(key),
    volume: volumeMounted(),
    log: open ? ring.slice(-25) : [],
  };
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/healthz') return send(res, 200, { ok: true });
  if (req.method === 'GET' && url.pathname === '/') return send(res, 200, fs.readFileSync(new URL('./page.html', import.meta.url), 'utf8'), 'text/html');
  if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, stateNow(req.headers['x-claim-key']));

  if (req.method === 'POST' && url.pathname === '/api/login/start') {
    if (authStatus().loggedIn) return send(res, 409, { error: 'already_connected' });
    if (!claimOk(req.headers['x-claim-key'])) return send(res, 403, { error: 'need_personal_link' });
    if (!setupWindowOpen(Date.now(), false)) return send(res, 403, { error: 'window_closed' });
    const s = startLogin();
    await waitFor(() => s.url || s.done, 20000);
    if (!s.url) return send(res, 500, { error: 'no_login_url', detail: s.out.slice(-400) });
    return send(res, 200, { url: s.url, nonce: s.nonce });
  }

  if (req.method === 'POST' && url.pathname === '/api/login/code') {
    const body = await readBody(req);
    if (!login || login.done || body.nonce !== login.nonce) return send(res, 409, { error: 'no_login_in_progress' });
    if (!claimOk(req.headers['x-claim-key'])) return send(res, 403, { error: 'need_personal_link' });
    if (!setupWindowOpen(Date.now(), false)) return send(res, 403, { error: 'window_closed' });
    const code = String(body.code || '').trim();
    if (!code || code.length > 2000) return send(res, 400, { error: 'empty_code' });
    const s = login;
    s.proc.stdin.write(code + '\n');
    await waitFor(() => s.done, 45000);
    const auth = authStatus();
    if (!auth.loggedIn) {
      if (!s.done) s.proc.kill('SIGKILL');
      return send(res, 400, { error: 'login_failed', detail: s.out.slice(-300) });
    }
    log('claude login ok');
    markConnected();
    installBrain();
    startRemoteControl();
    return send(res, 200, { ok: true });
  }

  send(res, 404, { error: 'not_found' });
});

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  seedClaudeConfig();
  installBrain();
  server.listen(PORT, '0.0.0.0', () => log(`BizAI machine "${MACHINE_NAME}" listening on ${PORT}`));
  if (authStatus().loggedIn) { markConnected(); startRemoteControl(); }
  else { log('waiting for Claude login on the setup page'); if (wasConnected()) watchForLogin(); }
  const stop = () => { rc.stopped = true; rc.proc?.kill('SIGTERM'); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
