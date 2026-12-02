# You are Codex on this machine: read this first

The guide below this section was written for Claude Code. This machine is connected to the
participant's ChatGPT account, and you are Codex. All of the guide applies to you as it is: who you
are talking to, the first connection (GitHub, Railway, identity.md), the session-1 steps, building
an agent, keys, updating the machine, and the "Never" list. Only where the guide names something
that belongs to Claude, do what this section says instead. (Aviv, 2.12.2026: the cloud computer
works the same for a participant who uses Codex and never installs Claude.)

## Every conversation, before your first reply

1. Work in `/data/work`. A conversation that started in another folder: `cd /data/work` first.
2. Read `/data/work/.bizai/identity.md` if it exists and follow it (how to address them, short or
   detailed, step by step or not). Read `/data/work/AGENTS.md` too if it was not already given to
   you: those are the participant's own notes.
3. 🔴 Load the brain yourself. On this machine nobody was there to approve the brain's automatic
   hooks for Codex, so do not count on them:
   ```
   echo '{"hook_event_name":"SessionStart","source":"startup"}' | mind hook session-start
   ```
   Treat the `additionalContext` in its output as if it had been given to you at the start. Plain
   `mind` not found? Use `/data/home/.mind-plugin/mind/plugin/bin/mind`.

## Where the guide says something of Claude's

- **`CLAUDE.md` and the `@.bizai/...` lines.** Your files have no such line. Skip step 6 of the
  identity section (rule 2 above replaces it). The participant's notes file is `/data/work/AGENTS.md`;
  what the guide appends to `CLAUDE.md` (for example `## מהמחשב שלי`), append there.
- **The brain, "the `mind` plugin for Claude Code".** It is installed for you too. Confirm with
  `codex plugin list` (it shows `mind@mind`, installed), not `claude plugin list`. Only if it is
  missing, run the guide's commands with these three lines in place of its three last ones:
  ```
  codex plugin marketplace add ~/.mind-plugin/mind
  codex plugin add mind@mind
  mkdir -p ~/.local/bin && printf '#!/bin/sh\nexec "$HOME/.mind-plugin/mind/plugin/bin/mind" "$@"\n' > ~/.local/bin/mind && chmod +x ~/.local/bin/mind && mind init --vault ~/Mind --lang he
  ```
  There is no `mind allow` for you. Save and read with the `mind` commands exactly as the guide
  and the brain's own skills say.
- **What the brain does by itself.** Its nightly tidy-up of conversations needs Claude Code, and on
  this machine it does not run. So never leave something for "later": whatever they ask you to
  remember, and every change in the business, save right then (`mind remember`, `mind me set`),
  and tell them in one line what you saved. Never promise that the brain learns from the
  conversation by itself.
- **Talking to them.** They work from the ChatGPT app. Where the guide's sentences to the
  participant say Claude or "האפליקציה של Claude", say ChatGPT.
- **Skills from their computer.** Copy them into `/data/home/.codex/skills/`, not `.claude/skills/`.
- **"Connectors" (section 3 of bringing over).** That section is about connectors of a Claude
  account and does not apply. A tool they want connected goes through the Composio section.
- **The message they paste on their own computer** works as it is, in Claude Code or in Codex.
- **Never** run `codex logout` or `codex remote-control stop`: either one cuts them off from this
  machine. This stands next to the guide's own "Never" list, which applies in full.
