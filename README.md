# BizAI machine

One always-on cloud computer per BizAI workshop participant, on Railway.

Claude Code runs on it in Remote Control server mode, so the participant works
from the Claude app (phone or desktop, under Code) and everything they build
lives on this machine: no local install, no token copied anywhere.

A participant who works with ChatGPT and not with Claude connects Codex instead
(2.12.2026): the same machine, the same guide and the same brain, from the
ChatGPT app. See "Codex" below.

## Participant flow
1. Open GitHub and Railway accounts (browser; Railway needs the Hobby plan so the machine stays on).
2. Click the BizAI template link: Railway creates the machine with a disk at `/data`.
3. Open the machine's address, tap "connect Claude", approve, paste the one-time code.
   With ChatGPT: tap "connect ChatGPT (Codex)", type the code the page shows on ChatGPT's screen.
4. Open the Claude app, Code: the machine "BizAI" is there.
   With ChatGPT: tap "pairing code" on the page and type it in the ChatGPT app, under Codex.
5. In the chat: "connect me to GitHub and Railway". Two browser approvals, no tokens.

## Template settings (Railway)
- Source: this repo. Volume mounted at `/data`. Public HTTP networking on.
- Optional variables: `MACHINE_NAME` (shown in the Claude app), `SETUP_WINDOW_MIN` (default 60),
  `PERMISSION_MODE` (default `bypassPermissions`).
- `CLAIM_KEY` (only on a machine we prepare in advance for one participant): the setup window
  stays open until Claude is connected, but only through the personal link
  `https://<machine>/#k=<CLAIM_KEY>`. Without it the page says to open the personal link.

## Files
- `app/server.mjs`: setup page + Remote Control supervisor (restart with backoff, stops when logged out).
- `app/machine.md`: the guide Claude reads on the machine (copied to `/data/work/.bizai/`).
- `app/codex.md`: what Codex does differently. The machine writes it, followed by machine.md, to `~/.codex/AGENTS.md`.
- `test/`: `npm test`, against a fake `claude` and a fake `codex`.

## Codex
What the machine does for Codex, each next to what it does for Claude:

| | Claude | Codex |
|---|---|---|
| Login | `claude auth login`, a code pasted back into the page | `codex login --device-auth`, a code typed on ChatGPT's page |
| The app reaches the machine | `claude remote-control`, supervised | `codex remote-control start`, asked again every two minutes |
| The machine in the app | appears by itself, as BizAI | added once with a pairing code (`codex remote-control pair`) |
| No prompts | `bypassPermissions` | `approval_policy = "never"`, `sandbox_mode = "danger-full-access"` |
| The guide | `CLAUDE.md` imports `.bizai/machine.md` | `~/.codex/AGENTS.md` = codex.md + machine.md |
| The brain | `claude plugin install mind@mind` | `codex plugin add mind@mind`, `mind` on PATH, `mind init` |

Checked by running, 2.12.2026, Codex CLI 0.173.0: the config passes Codex's strict check, the brain
installs from the same zip and plain `mind` works, the guide is written. Read from Codex's source and
not run: the device-code prompt and the JSON of `remote-control start` and `pair`.

🔴 Not checked at all, because it needs a real ChatGPT account on a real machine: the login itself,
whether `codex remote-control` connects from a Railway container, the pairing in the ChatGPT app, and
which name and folder a conversation from the app gets. OpenAI marks `codex remote-control` as
experimental. The first real machine is the test; the setup page shows the log while the window is open.

29.12.2026, first real machine: the login passed and `remote-control start` answered only "the connection
is errored". The reason is in Codex's internal log, not in that answer. On the first failure the machine
now stops the background server, runs `codex remote-control --no-daemon` for up to 20 seconds with
`RUST_LOG=warn,codex_app_server_transport=info`, and writes the `error=` and `error_kind=` of the failed
connection to the log as `codex remote-control reason: ...` (format checked on Codex CLI 0.180.0 without a
login: "remote control requires ChatGPT authentication (PermissionDenied)"). Once per failure streak.

Known limit, not ours to fix: the brain's nightly tidy-up calls `claude`. On a machine connected only
to Codex the brain saves and reads, and the nightly tidy-up does not run (codex.md tells Codex so).
