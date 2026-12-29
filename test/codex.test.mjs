// The Codex side of the machine (2.12.2026), against a fake `codex` whose outputs
// are copied from the real CLI's source. What these tests cannot say: whether
// OpenAI's device login and remote control behave on a real machine as their
// source reads. That is checked on the first real machine, not here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const fakeClaude = path.join(root, 'test', 'fake-claude.sh');
const fakeCodex = path.join(root, 'test', 'fake-codex.sh');

async function boot(extraEnv = {}, { codexIn = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bizai-cx-'));
  const state = path.join(dir, 'state');
  fs.mkdirSync(state);
  if (codexIn) fs.writeFileSync(path.join(state, 'cx-loggedin'), '');
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOME: path.join(dir, 'home'), WORK_DIR: path.join(dir, 'work'), CLAUDE_BIN: fakeClaude, CODEX_BIN: fakeCodex, FAKE_STATE: state, NO_PTY: '1', BRAIN_ZIP: path.join(dir, 'no.zip'), ...extraEnv };
  const proc = spawn(process.execPath, [path.join(root, 'app', 'server.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  proc.stdout.on('data', (b) => { out += b; });
  proc.stderr.on('data', (b) => { out += b; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try { await fetch(base + '/healthz'); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  return { base, dir, state, env, proc, out: () => out, stop: () => proc.kill('SIGKILL') };
}
const post = (base, p) => fetch(base + p, { method: 'POST' });
const state = async (m) => (await fetch(m.base + '/api/state')).json();
const cxLog = (m) => fs.readFileSync(path.join(m.state, 'cx.log'), 'utf8');
const until = async (pred, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await pred()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

test('fresh machine: the page offers ChatGPT next to Claude, and Codex is pre-answered like Claude', async (t) => {
  const m = await boot(); t.after(m.stop);
  const page = await (await fetch(m.base + '/')).text();
  assert.match(page, /התחברות ל-Claude/);
  assert.match(page, /התחברות ל-ChatGPT/);
  assert.doesNotMatch(page, /—/, 'no long dash in text a participant reads');
  const s = await state(m);
  assert.deepEqual(s.codex, { loggedIn: false, remote: 'off', name: null });
  const cfg = fs.readFileSync(path.join(m.env.HOME, '.codex', 'config.toml'), 'utf8');
  assert.match(cfg, /^approval_policy = "never"$/m);
  assert.match(cfg, /^sandbox_mode = "danger-full-access"$/m);
  assert.ok(cfg.indexOf('approval_policy') < cfg.indexOf('[projects.'), 'top-level keys come before the first table');
  assert.ok(cfg.includes(`[projects.${JSON.stringify(m.env.WORK_DIR)}]\ntrust_level = "trusted"`));
  // The guide: Codex's notes first, then machine.md itself, whole.
  const guide = fs.readFileSync(path.join(m.env.HOME, '.codex', 'AGENTS.md'), 'utf8');
  assert.match(guide, /^# You are Codex on this machine/);
  assert.ok(guide.includes(fs.readFileSync(path.join(root, 'app', 'machine.md'), 'utf8')));
  assert.equal(fs.readFileSync(path.join(m.env.WORK_DIR, 'AGENTS.md'), 'utf8'), '# הערות שלי\n');
});

test('restart: a changed config value and the participant\'s AGENTS.md are kept, nothing is added twice', async (t) => {
  const m = await boot(); m.stop();
  const cfgPath = path.join(m.env.HOME, '.codex', 'config.toml');
  fs.writeFileSync(cfgPath, fs.readFileSync(cfgPath, 'utf8').replace('approval_policy = "never"', 'approval_policy = "on-request"'));
  fs.writeFileSync(path.join(m.env.WORK_DIR, 'AGENTS.md'), 'my notes');
  const m2 = await boot({ HOME: m.env.HOME, WORK_DIR: m.env.WORK_DIR }); t.after(m2.stop);
  const cfg = fs.readFileSync(cfgPath, 'utf8');
  assert.match(cfg, /approval_policy = "on-request"/);
  assert.equal(cfg.match(/approval_policy/g).length, 1);
  assert.equal(cfg.match(/\[projects\./g).length, 1);
  assert.equal(fs.readFileSync(path.join(m.env.WORK_DIR, 'AGENTS.md'), 'utf8'), 'my notes');
});

test('login: the page gets the address and the code, and approval on ChatGPT\'s side connects the machine', async (t) => {
  const m = await boot(); t.after(m.stop);
  const r = await post(m.base, '/api/codex/login/start');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { url: 'https://auth.openai.com/codex/device', code: 'WXYZ-12345' });
  assert.equal((await state(m)).codex.loggedIn, false, 'a code on the screen is not a login');
  assert.equal((await post(m.base, '/api/codex/pair')).status, 409, 'no pairing code before a login');

  fs.writeFileSync(path.join(m.state, 'cx-approve'), '');
  assert.ok(await until(async () => (await state(m)).codex.remote === 'connected'), m.out());
  const s = await state(m);
  assert.deepEqual(s.codex, { loggedIn: true, remote: 'connected', name: 'a1b2c3d4' });
  assert.equal(s.loggedIn, false, 'Claude is not connected and nothing claims it is');
  assert.match(cxLog(m), /codex remote-control start --json/);
  assert.ok(!fs.existsSync(path.join(m.state, 'rc.log')), 'Claude Remote Control was not started');

  assert.equal((await post(m.base, '/api/codex/login/start')).status, 409, 'once connected, nobody can start a new login');
});

test('pairing: a connected machine gives the manual code, never the long one', async (t) => {
  const m = await boot({}, { codexIn: true }); t.after(m.stop);
  assert.ok(await until(async () => (await state(m)).codex.remote === 'connected'), 'remote control starts at boot when already logged in');
  const r = await post(m.base, '/api/codex/pair');
  assert.equal(r.status, 200);
  const body = await r.text();
  assert.deepEqual(JSON.parse(body), { code: 'ABCD-EFGH', expiresAt: 1700000000, name: 'a1b2c3d4' });
  assert.doesNotMatch(body, /long-secret/);
});

test('setup window closed: no ChatGPT login and no pairing code', async (t) => {
  const m = await boot({ SETUP_WINDOW_MIN: '0' }, { codexIn: true }); t.after(m.stop);
  assert.equal((await post(m.base, '/api/codex/pair')).status, 403);
  fs.rmSync(path.join(m.state, 'cx-loggedin'));
  assert.equal((await post(m.base, '/api/codex/login/start')).status, 403);
});

test('device-code login switched off in the ChatGPT account: the page is told why', async (t) => {
  const m = await boot({ FAKE_CX_DEVICE_OFF: '1' }); t.after(m.stop);
  const r = await post(m.base, '/api/codex/login/start');
  assert.equal(r.status, 500);
  assert.equal((await r.json()).error, 'device_login_off');
});

test('remote control fails: the state says error and no pairing code is promised', async (t) => {
  const m = await boot({ FAKE_CX_RC_FAIL: '1' }, { codexIn: true }); t.after(m.stop);
  assert.ok(await until(async () => (await state(m)).codex.remote === 'error'));
  const r = await post(m.base, '/api/codex/pair');
  assert.equal(r.status, 500);
  assert.equal((await r.json()).error, 'remote_control_failed');
});

test('remote control errored: the page log says why, from Codex\'s own log, and asks only once per failure', async (t) => {
  const m = await boot({ FAKE_CX_RC_FAIL: '1' }, { codexIn: true }); t.after(m.stop);
  assert.ok(await until(async () => (await state(m)).codex.reason === 'PermissionDenied'), m.out());
  const s = await state(m);
  assert.equal(s.codex.remote, 'error');
  assert.ok(s.log.some((l) => l.includes('codex remote-control reason: remote control requires ChatGPT authentication (PermissionDenied)')), s.log.join('\n'));
  assert.ok(!s.log.some((l) => /installation_id|websocket_url/.test(l)), 'only the reason, not the whole line');
  const r = await post(m.base, '/api/codex/pair');
  assert.equal(r.status, 500);
  assert.equal((await r.json()).reason, 'PermissionDenied');
  assert.equal(cxLog(m).match(/remote-control --no-daemon/g).length, 1, 'the foreground run is once per failure streak');
  assert.match(cxLog(m), /remote-control stop[\s\S]*remote-control --no-daemon/);
  const page = await (await fetch(m.base + '/')).text();
  assert.match(page, /הסיבה כתובה בפרטים הטכניים למטה/);
});

test('remote control connected: no reason in the state', async (t) => {
  const m = await boot({}, { codexIn: true }); t.after(m.stop);
  assert.ok(await until(async () => (await state(m)).codex.remote === 'connected'));
  assert.equal((await state(m)).codex.reason, undefined);
  assert.doesNotMatch(cxLog(m), /--no-daemon/);
});

test('a machine without codex at all (an image from before 2.12): Claude side is untouched', async (t) => {
  const m = await boot({ CODEX_BIN: path.join(os.tmpdir(), 'no-such-codex') }); t.after(m.stop);
  const s = await state(m);
  assert.equal(s.windowOpen, true);
  assert.deepEqual(s.codex, { loggedIn: false, remote: 'off', name: null });
  const r = await post(m.base, '/api/login/start');
  assert.equal(r.status, 200);
  assert.equal((await post(m.base, '/api/codex/login/start')).status, 500);
});

test('the brain on Codex: installed from the same folder, plain `mind` works, and it does not wipe a Claude install', async () => {
  const { installBrain, installBrainCodex } = await import('../app/server.mjs');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'brain-cx-'));
  assert.equal(installBrainCodex(home, path.join(home, 'missing.zip')), 'no_zip');
  assert.ok(!fs.existsSync(path.join(home, '.mind-plugin', '.installed-codex')));

  // A tiny zip with the brain's layout and a `mind` that records how it was called.
  const src = path.join(home, 'src', 'mind', 'plugin', 'bin');
  fs.mkdirSync(src, { recursive: true });
  fs.writeFileSync(path.join(src, 'mind'), `#!/bin/sh\necho "$*" >> "${home}/mind.log"\n`);
  const { spawnSync } = await import('node:child_process');
  const zip = path.join(home, 'mind.zip');
  assert.equal(spawnSync('python3', ['-m', 'zipfile', '-c', zip, 'mind'], { cwd: path.join(home, 'src') }).status, 0);

  const st = path.join(home, 'state'); fs.mkdirSync(st);
  process.env.FAKE_STATE = st;
  // installBrain/installBrainCodex use the CLAUDE/CODEX the module was loaded with; in this
  // process neither is a real one, so the Claude install fails at its first command and the
  // Codex one is exercised only when CODEX_BIN points at the fake.
  if (process.env.CODEX_BIN === fakeCodex) {
    assert.equal(installBrainCodex(home, zip), 'installed');
    assert.ok(fs.existsSync(path.join(st, 'cx-brain')));
    // Plain `mind` on PATH reaches the brain's own launcher, with its arguments (a symlink did not: 2.12.2026).
    assert.equal(spawnSync(path.join(home, '.local', 'bin', 'mind'), ['me', 'show', 'business.md']).status, 0);
    assert.match(fs.readFileSync(path.join(home, 'mind.log'), 'utf8'), /^me show business\.md$/m);
    assert.match(fs.readFileSync(path.join(home, 'mind.log'), 'utf8'), new RegExp(`^init --vault ${path.join(home, 'Mind')} --lang he$`, 'm'));
    assert.equal(installBrainCodex(home, zip), 'already');
    // Claude connects later: the folder Codex runs from is still there afterwards.
    fs.writeFileSync(path.join(home, '.mind-plugin', 'mind', 'plugin', 'bin', 'keep'), 'x');
    installBrain(home, zip);
    assert.ok(fs.existsSync(path.join(home, '.mind-plugin', 'mind', 'plugin', 'bin', 'keep')), 'a second install must not wipe the first');
  }
});

test('🔴 a machine prepared for one participant (CLAIM_KEY): ChatGPT connects only through the personal link, like Claude', async (t) => {
  const m = await boot({ CLAIM_KEY: 'k-123456', SETUP_WINDOW_MIN: '0' }); t.after(m.stop);
  assert.equal((await post(m.base, '/api/codex/login/start')).status, 403, 'no key, no ChatGPT login');
  const wrong = await fetch(m.base + '/api/codex/login/start', { method: 'POST', headers: { 'x-claim-key': 'wrong' } });
  assert.equal(wrong.status, 403);
  assert.equal((await wrong.json()).error, 'need_personal_link');
  const H = { 'x-claim-key': 'k-123456' };
  const r = await fetch(m.base + '/api/codex/login/start', { method: 'POST', headers: H });
  assert.equal(r.status, 200, 'the key holder connects past SETUP_WINDOW_MIN');
  fs.writeFileSync(path.join(m.state, 'cx-approve'), '');
  assert.ok(await until(async () => (await (await fetch(m.base + '/api/state', { headers: H })).json()).codex.remote === 'connected'), m.out());
  assert.equal((await post(m.base, '/api/codex/pair')).status, 403, 'no pairing code without the key');
  assert.equal((await fetch(m.base + '/api/codex/pair', { method: 'POST', headers: H })).status, 200);
});
