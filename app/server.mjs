// BizAI machine: the setup page and the supervisor for Claude Remote Control,
// and, from 2.12.2026, for Codex remote control (Aviv: the whole setup of the
// cloud computer must work for a participant who uses ChatGPT's Codex and never
// installs Claude). The Codex side is at the bottom of each section below and
// changes nothing on the Claude side.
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
const CODEX = process.env.CODEX_BIN || 'codex';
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

// ---------- Codex config seeding (2.12.2026) ----------
// The same three things the Claude seeding does, in Codex's own files:
// - config.toml: no approval prompts and no sandbox (the Codex words for
//   bypassPermissions: this is an isolated machine owned by one person, and a
//   participant on a phone cannot answer a prompt for every command), WORK_DIR
//   trusted, and the login kept in a file on the volume, not in a keyring the
//   container does not have. Only keys that are missing are added, so a value
//   the participant or Codex itself changed later is never put back.
// - ~/.codex/AGENTS.md: the guide. Codex has no `@file` import, so the file is
//   the Codex notes (codex.md) followed by machine.md itself. It is ours and
//   rewritten on every start, like .bizai/machine.md. It is the global file,
//   read in every conversation whatever folder it starts in.
// - WORK_DIR/AGENTS.md: the participant's own notes, created once.
export function seedCodexConfig(home = HOME, work = WORK_DIR) {
  const dir = path.join(home, '.codex');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(work, { recursive: true });
  const cfgPath = path.join(dir, 'config.toml');
  let cfg = '';
  try { cfg = fs.readFileSync(cfgPath, 'utf8'); } catch {}
  const top = [
    ['approval_policy', '"never"'],
    ['sandbox_mode', '"danger-full-access"'],
    ['cli_auth_credentials_store', '"file"'],
    // machine.md alone is about 27 KB and the default limit for instruction files is 32 KiB.
    ['project_doc_max_bytes', '262144'],
  ];
  // Top-level keys must come before the first [table], so missing ones go to the top.
  const missing = top.filter(([k]) => !new RegExp(`^\\s*${k}\\s*=`, 'm').test(cfg)).map(([k, v]) => `${k} = ${v}`);
  if (missing.length) cfg = `${missing.join('\n')}\n${cfg ? '\n' : ''}${cfg}`;
  const table = `[projects.${JSON.stringify(work)}]`;
  if (!cfg.includes(table)) cfg = `${cfg.replace(/\n*$/, '\n')}\n${table}\ntrust_level = "trusted"\n`;
  fs.writeFileSync(cfgPath, cfg, { mode: 0o600 });

  try {
    const notes = fs.readFileSync(new URL('./codex.md', import.meta.url), 'utf8');
    const guide = fs.readFileSync(new URL('./machine.md', import.meta.url), 'utf8');
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), `${notes}\n\n---\n\n${guide}`);
  } catch (e) { log(`codex guide not written: ${e.message}`); }
  const userMd = path.join(work, 'AGENTS.md');
  if (!fs.existsSync(userMd)) fs.writeFileSync(userMd, '# הערות שלי\n');
}

// ---------- the brain (mind), installed with the machine (Aviv, 17.11.2026) ----------
// From the cohort of 18.11 the participant never installs anything: the image
// carries mind.zip (Dockerfile, from guides.leanbizai.com/files/mind.zip), and
// the machine installs it into HOME on the volume as soon as it can. Best
// effort and logged: if it fails, machine.md has Claude install it in the first
// conversation instead. A marker file stops it from running twice; a new brain
// version reaches a machine only when its volume has no marker (a new machine).
const BRAIN_ZIP = process.env.BRAIN_ZIP || '/opt/mind.zip';
const brainRun = (home, cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', timeout: 120000, env: { ...process.env, HOME: home } });
const brainDir = (home) => path.join(home, '.mind-plugin');
const brainBin = (home) => path.join(brainDir(home), 'mind', 'plugin', 'bin');

// The files of the brain, unpacked once and shared by both installs. Whoever
// connects second (Claude after Codex, or the other way) must not wipe the
// folder the first one is already running from.
function unpackBrain(home, zip) {
  const dir = brainDir(home);
  const live = ['.installed', '.installed-codex'].some((m) => fs.existsSync(path.join(dir, m)));
  if (live && fs.existsSync(path.join(brainBin(home), 'mind'))) return 'ok';
  if (!fs.existsSync(zip)) return 'no_zip';
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const r = brainRun(home, 'python3', ['-m', 'zipfile', '-e', zip, dir]);
  if (r.status !== 0) { log(`brain: unzip failed ${String(r.stderr).slice(0, 200)}`); return 'unzip_failed'; }
  try { for (const f of fs.readdirSync(brainBin(home))) fs.chmodSync(path.join(brainBin(home), f), 0o755); } catch {}
  return 'ok';
}

export function installBrain(home = HOME, zip = BRAIN_ZIP) {
  const dir = brainDir(home);
  const marker = path.join(dir, '.installed');
  if (fs.existsSync(marker)) return 'already';
  const u = unpackBrain(home, zip);
  if (u === 'no_zip') { log('brain: no mind.zip in the image, Claude installs it in the first chat'); return 'no_zip'; }
  if (u !== 'ok') return u;
  const bin = brainBin(home);
  let r = brainRun(home, CLAUDE, ['plugin', 'marketplace', 'add', path.join(dir, 'mind')]);
  if (r.status !== 0 && !/already/i.test(`${r.stdout}${r.stderr}`)) { log(`brain: marketplace add failed ${String(r.stderr || r.stdout).slice(0, 200)}`); return 'marketplace_failed'; }
  r = brainRun(home, CLAUDE, ['plugin', 'install', 'mind@mind']);
  if (r.status !== 0 && !/already/i.test(`${r.stdout}${r.stderr}`)) { log(`brain: install failed ${String(r.stderr || r.stdout).slice(0, 200)}`); return 'install_failed'; }
  r = brainRun(home, path.join(bin, 'mind'), ['allow']);
  if (r.status !== 0) log(`brain: allow failed ${String(r.stderr || r.stdout).slice(0, 200)}`);
  fs.writeFileSync(marker, new Date().toISOString());
  log('brain: installed');
  return 'installed';
}

// ---------- the brain on Codex (Aviv, 2.12.2026: whatever the machine builds for Claude is built for Codex too) ----------
// Checked by running it on 2.12.2026 against Codex CLI 0.173.0: Codex reads the
// brain's Claude marketplace as it is (`.claude-plugin/marketplace.json`), so
// the same folder installs with `codex plugin marketplace add` + `codex plugin add`.
// Three things differ from the Claude install, and each is handled here:
// 1. On Claude the brain's hooks create the notes folder in the first session.
//    Codex runs a plugin's hooks only after its user has trusted them, and on a
//    machine with no screen nobody is asked, so the notes folder is created here
//    (`mind init`, which is safe on an existing folder).
// 2. For the same reason the guide (codex.md) has Codex load the brain itself at
//    the start of a conversation, and a `mind` wrapper is written to ~/.local/bin,
//    which is on PATH, so the plain command the brain's skills use is found.
// 3. `mind allow` writes Claude's permission file. Codex has none; skipped.
// Not solved here, and it cannot be from this repo: the brain's nightly tidy-up
// calls the `claude` command (the mind binary says "the daily consolidation
// needs Claude Code"). On a machine connected only to Codex, saving and reading
// work, and the nightly tidy-up does not run until the brain supports Codex.
export function installBrainCodex(home = HOME, zip = BRAIN_ZIP) {
  const dir = brainDir(home);
  const marker = path.join(dir, '.installed-codex');
  if (fs.existsSync(marker)) return 'already';
  const u = unpackBrain(home, zip);
  if (u === 'no_zip') { log('brain (codex): no mind.zip in the image, Codex installs it in the first chat'); return 'no_zip'; }
  if (u !== 'ok') return u;
  const bin = brainBin(home);
  let r = brainRun(home, CODEX, ['plugin', 'marketplace', 'add', path.join(dir, 'mind')]);
  if (r.status !== 0 && !/already/i.test(`${r.stdout}${r.stderr}`)) { log(`brain (codex): marketplace add failed ${String(r.stderr || r.stdout || r.error?.message).slice(0, 200)}`); return 'marketplace_failed'; }
  r = brainRun(home, CODEX, ['plugin', 'add', 'mind@mind']);
  if (r.status !== 0 && !/already/i.test(`${r.stdout}${r.stderr}`)) { log(`brain (codex): install failed ${String(r.stderr || r.stdout).slice(0, 200)}`); return 'install_failed'; }
  try {
    const local = path.join(home, '.local', 'bin');
    fs.mkdirSync(local, { recursive: true });
    // A wrapper, not a symlink: the brain's launcher finds its binary from its own
    // path, and through a link it looks for it in ~/.local/bin (seen 2.12.2026).
    fs.writeFileSync(path.join(local, 'mind'), `#!/bin/sh\nexec "${path.join(bin, 'mind')}" "$@"\n`, { mode: 0o755 });
  } catch (e) { log(`brain (codex): mind not put on PATH: ${e.message}`); }
  r = brainRun(home, path.join(bin, 'mind'), ['init', '--vault', path.join(home, 'Mind'), '--lang', 'he']);
  if (r.status !== 0) log(`brain (codex): init failed ${String(r.stderr || r.stdout).slice(0, 200)}`);
  fs.writeFileSync(marker, new Date().toISOString());
  log('brain (codex): installed');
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

// ---------- Codex: login (2.12.2026) ----------
// `codex login --device-auth` prints a fixed address and a one-time code, and
// then waits by itself until the participant has typed the code on that page
// (up to 15 minutes). Nothing is pasted back here, so there is no nonce: the
// page shows the code and polls /api/state until the login exists.
// The same known gap as on the Claude side, with the same two limits: while
// nobody is connected and the window is open, whoever has this address can
// connect THEIR ChatGPT account.
export function codexStatus() {
  const r = spawnSync(CODEX, ['login', 'status'], { encoding: 'utf8', timeout: 20000, env: process.env });
  return { loggedIn: r.status === 0 };
}

let cxLogin = null; // { proc, url, code, out, done, ok }

function startCodexLogin() {
  if (cxLogin && !cxLogin.done) cxLogin.proc.kill('SIGKILL');
  const proc = spawn(CODEX, ['login', '--device-auth'], { cwd: WORK_DIR, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  const state = { proc, url: null, code: null, out: '', done: false, ok: false };
  cxLogin = state;
  const onData = (b) => {
    state.out += stripAnsi(b.toString());
    const u = state.out.match(/https:\/\/\S+\/codex\/device\S*/);
    if (u && !state.url) state.url = u[0];
    // The code is alone on the line after "Enter this one-time code (expires in 15 minutes)".
    const c = state.out.match(/one-time code[^\n]*\n\s*([A-Z0-9]{3,}(?:-[A-Z0-9]{3,})+)\s*(?:\n|$)/i);
    if (c && !state.code) state.code = c[1];
  };
  proc.stdout.on('data', onData);
  proc.stderr.on('data', onData);
  proc.on('error', (e) => { state.done = true; state.out += String(e.message); log(`codex login did not start: ${e.message}`); });
  proc.on('exit', (code) => {
    state.done = true; state.ok = code === 0;
    log(`codex login exited ${code}`);
    if (state !== cxLogin || !state.ok) return;
    log('codex login ok');
    installBrainCodex();
    startCodexRemote();
  });
  setTimeout(() => { if (!state.done) proc.kill('SIGKILL'); }, 16 * 60000).unref();
  return state;
}

// ---------- Codex: remote control (2.12.2026) ----------
// `codex remote-control start` starts Codex's own background server with remote
// control on and saves that choice under ~/.codex, on the volume. It is safe to
// run again (it answers "already running"), so the machine does not supervise a
// process here: it asks again every two minutes, which also brings the server
// back after it died. `codex remote-control pair` then gives a short-lived code
// the participant types into the ChatGPT app to add this machine to it.
// 🔴 Experimental on OpenAI's side (the CLI itself marks the command so), and
// not run end to end by us before this was written: the first real machine is
// the test. Every answer is logged, and the page shows the log during setup.
const cx = { status: 'off', name: null, busy: false, timer: null, lastError: null, reason: null, diagnosed: false };

function runCodexJson(args, ms = 90000) {
  return new Promise((resolve) => {
    let out = '', err = '';
    let proc;
    try { proc = spawn(CODEX, args, { cwd: WORK_DIR, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { return resolve({ code: -1, json: null, err: e.message }); }
    const kill = setTimeout(() => proc.kill('SIGKILL'), ms);
    proc.stdout.on('data', (b) => { out += b; });
    proc.stderr.on('data', (b) => { err += b; });
    proc.on('error', (e) => { clearTimeout(kill); resolve({ code: -1, json: null, err: e.message }); });
    // 'close', not 'exit': stdout can still be arriving after the process exits.
    proc.on('close', (code) => {
      clearTimeout(kill);
      let json = null;
      // One JSON object on stdout; warnings may come before it.
      for (const l of stripAnsi(out).split('\n').reverse()) { try { json = JSON.parse(l); break; } catch {} }
      resolve({ code, json, err: stripAnsi(err || out).trim().slice(-300) });
    });
  });
}

// Why remote control is errored (29.12.2026). The daemon answers only "the
// connection is errored"; the reason (OpenAI's answer) goes to Codex's internal
// log, which the page never showed. Run in the foreground for a moment with the
// remote-control transport logging, Codex prints that reason on stderr, e.g.
// "failed to connect to app-server remote control websocket ... error=remote
// control requires ChatGPT authentication error_kind=PermissionDenied" (seen on
// codex-cli 0.180.0). Once per failure streak, not every two minutes: the
// background server is stopped for it, and the next round brings it back.
export function codexRemoteReason(text) {
  for (const l of stripAnsi(text).split('\n')) {
    if (/remote_control/.test(l) && /next_status=Connected\b/.test(l)) return { connected: true };
    if (!/remote_control/.test(l) || !/\b(WARN|ERROR)\b/.test(l)) continue;
    const m = l.match(/\berror=(.+?)(?: error_kind=(\S+)| reconnect_attempt=| has_enrollment=|$)/);
    if (m) return { error: m[1].trim().slice(0, 200), kind: m[2] || null };
  }
  return null;
}

function diagnoseCodexRemote(ms = 20000) {
  return new Promise((resolve) => {
    let proc = null, buf = '', done = false;
    const finish = (found) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { proc?.kill('SIGKILL'); } catch {}
      if (found?.error) { cx.reason = found.kind || 'other'; log(`codex remote-control reason: ${found.error}${found.kind ? ` (${found.kind})` : ''}`); }
      else if (found?.connected) { cx.reason = null; log('codex remote-control reason: none, it connected in the foreground; the background server is tried again'); }
      else log('codex remote-control reason: not found in Codex\'s log');
      resolve();
    };
    const timer = setTimeout(() => finish(null), ms);
    runCodexJson(['remote-control', 'stop'], 15000).then(() => {
      if (done) return;
      try {
        proc = spawn(CODEX, ['remote-control', '--no-daemon'], { cwd: WORK_DIR, env: { ...process.env, RUST_LOG: 'warn,codex_app_server_transport=info' }, stdio: ['ignore', 'pipe', 'pipe'] });
      } catch { return finish(null); }
      const read = (b) => { buf += b; const f = codexRemoteReason(buf); if (f) finish(f); };
      proc.stdout.on('data', read);
      proc.stderr.on('data', read);
      proc.on('error', () => finish(null));
      proc.on('close', () => finish(codexRemoteReason(buf)));
    });
  });
}

export async function startCodexRemote() {
  if (cx.busy) return cx.status;
  cx.busy = true;
  try {
    const r = await runCodexJson(['remote-control', 'start', '--json']);
    const status = r.json?.status || null;
    if (r.code === 0 && (status === 'connected' || status === 'connecting')) {
      if (cx.status !== status) log(`codex remote-control: ${status} as ${r.json.serverName || '?'}`);
      cx.status = status; cx.name = r.json.serverName || cx.name; cx.lastError = null;
      cx.reason = null; cx.diagnosed = false;
    } else {
      if (cx.lastError !== r.err) log(`codex remote-control failed (${r.code}): ${r.err}`);
      cx.status = 'error'; cx.lastError = r.err;
      if (!cx.diagnosed) { cx.diagnosed = true; await diagnoseCodexRemote(); }
    }
  } finally { cx.busy = false; }
  if (!cx.timer) cx.timer = setInterval(() => { if (codexStatus().loggedIn) startCodexRemote(); else cx.status = 'off'; }, 120000).unref();
  return cx.status;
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
  const codexIn = codexStatus().loggedIn;
  return {
    loggedIn: !!auth.loggedIn,
    lost: !auth.loggedIn && wasConnected(),
    machine: MACHINE_NAME,
    remoteControl: rc.running,
    windowOpen: open,
    needLink: !!CLAIM_KEY && !auth.loggedIn && !claimOk(key),
    // remote: off | connecting | connected | error. name: what the ChatGPT app calls this machine.
    // reason: what OpenAI answered when remote control is errored (e.g. PermissionDenied), only then.
    codex: { loggedIn: codexIn, remote: codexIn ? cx.status : 'off', name: cx.name, reason: codexIn && cx.status === 'error' && cx.reason ? cx.reason : undefined },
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

  if (req.method === 'POST' && url.pathname === '/api/codex/login/start') {
    if (codexStatus().loggedIn) return send(res, 409, { error: 'already_connected' });
    if (!claimOk(req.headers['x-claim-key'])) return send(res, 403, { error: 'need_personal_link' });
    if (!setupWindowOpen()) return send(res, 403, { error: 'window_closed' });
    const s = startCodexLogin();
    await waitFor(() => (s.url && s.code) || s.done, 30000);
    if (!s.url || !s.code) {
      if (!s.done) s.proc.kill('SIGKILL');
      // ChatGPT accounts and workspaces can have device-code login switched off.
      const off = /device code login is not enabled|not enabled/i.test(s.out);
      return send(res, 500, { error: off ? 'device_login_off' : 'no_login_code', detail: s.out.slice(-400) });
    }
    return send(res, 200, { url: s.url, code: s.code });
  }

  // A pairing code adds a device that can then run anything on this machine, so
  // it is given only where a login is: inside the setup window. A second phone
  // later = Restart in Railway, the same answer as for a new login.
  if (req.method === 'POST' && url.pathname === '/api/codex/pair') {
    if (!codexStatus().loggedIn) return send(res, 409, { error: 'not_connected' });
    if (!claimOk(req.headers['x-claim-key'])) return send(res, 403, { error: 'need_personal_link' });
    if (!setupWindowOpen()) return send(res, 403, { error: 'window_closed' });
    const st = await startCodexRemote();
    if (st === 'error') return send(res, 500, { error: 'remote_control_failed', detail: cx.lastError, reason: cx.reason });
    const r = await runCodexJson(['remote-control', 'pair', '--json'], 45000);
    const code = r.json?.manualPairingCode || r.json?.manual_pairing_code;
    if (r.code !== 0 || !code) { log(`codex pair failed (${r.code}): ${r.err}`); return send(res, 500, { error: 'pair_failed', detail: r.err }); }
    log('codex pairing code issued');
    return send(res, 200, { code, expiresAt: r.json.expiresAt || r.json.expires_at || null, name: cx.name });
  }

  send(res, 404, { error: 'not_found' });
});

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  seedClaudeConfig();
  installBrain();
  // The Codex side never stops the machine from starting: a participant on Claude must not notice it.
  try { seedCodexConfig(); installBrainCodex(); } catch (e) { log(`codex setup skipped: ${e.message}`); }
  server.listen(PORT, '0.0.0.0', () => log(`BizAI machine "${MACHINE_NAME}" listening on ${PORT}`));
  if (authStatus().loggedIn) { markConnected(); startRemoteControl(); }
  else { log('waiting for Claude login on the setup page'); if (wasConnected()) watchForLogin(); }
  if (codexStatus().loggedIn) startCodexRemote();
  const stop = () => { rc.stopped = true; rc.proc?.kill('SIGTERM'); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
