# BizAI machine: one always-on cloud computer per workshop participant.
# Claude Code runs here in Remote Control server mode, so the participant
# talks to it from the Claude app (phone or desktop) and every agent they
# build lives, runs and keeps its keys on this machine and its Railway project.
# A participant who works with ChatGPT connects Codex instead (remote control,
# from the ChatGPT app). The image carries both; the setup page asks which.
FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl git gosu jq ripgrep python3 procps less nano openssh-client unzip tini \
 && install -d -m 0755 /etc/apt/keyrings \
 && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o /etc/apt/keyrings/githubcli-archive-keyring.gpg \
 && chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg \
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" > /etc/apt/sources.list.d/github-cli.list \
 && apt-get update && apt-get install -y --no-install-recommends gh \
 && rm -rf /var/lib/apt/lists/*

# Updates arrive by redeploying (a rebuild pulls the latest), never by a
# self-updater writing into a root-owned global prefix it cannot write.
# Codex is here from 2.12.2026 (Aviv): a participant who works with ChatGPT
# connects Codex on the setup page and never uses Claude. The npm package is a
# complete Codex package (binary, rg, bwrap), which is what its remote-control
# server needs in order to install itself under ~/.codex on the volume.
RUN npm install -g @anthropic-ai/claude-code@latest @openai/codex@latest @railway/cli@latest && npm cache clean --force

ENV HOME=/data/home \
    WORK_DIR=/data/work \
    DISABLE_AUTOUPDATER=1 \
    NPM_CONFIG_PREFIX=/data/home/.npm-global \
    PATH=/data/home/.npm-global/bin:/data/home/.local/bin:$PATH

# The brain (mind), installed into HOME on the volume by server.mjs at start
# (Aviv, 17.11.2026: participants install nothing). A rebuild takes the latest.
RUN curl -fsSL https://guides.leanbizai.com/files/mind.zip -o /opt/mind.zip

COPY app /app
RUN chmod +x /app/entrypoint.sh

EXPOSE 8080
# 🔴 tini is PID 1, not node (26.11.2026). With node as PID 1, every process
# orphaned by a finished command (Claude Code runs shells all day) was
# reparented to node, which never reaps children it did not spawn. The zombies
# piled up to the container's ~1,000 process limit and the machine restarted
# mid-work, several times a day. Found by a participant, Sagiv (tue2), who
# traced it to PID 1. tini reaps every orphan and forwards signals to node.
ENTRYPOINT ["/usr/bin/tini", "--", "/app/entrypoint.sh"]
