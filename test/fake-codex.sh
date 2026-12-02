#!/bin/sh
# Fake `codex` for tests. FAKE_STATE dir holds "cx-loggedin" when logged in.
# Outputs are copied from the real CLI (0.173.0): the device-code prompt from
# codex-rs/login/src/device_code_auth.rs, the JSON from remote_control_cmd.rs.
echo "codex $*" >> "$FAKE_STATE/cx.log"
case "$1 $2" in
  "login status") if [ -f "$FAKE_STATE/cx-loggedin" ]; then echo "Logged in using ChatGPT" >&2; exit 0; else echo "Not logged in" >&2; exit 1; fi ;;
  "login --device-auth")
    if [ -n "$FAKE_CX_DEVICE_OFF" ]; then echo "Error logging in with device code: device code login is not enabled for this Codex server. Use the browser login or verify the server URL." >&2; exit 1; fi
    printf '\nWelcome to Codex [v\033[90m0.173.0\033[0m]\n\033[90mOpenAI'"'"'s command-line coding agent\033[0m\n'
    printf '\nFollow these steps to sign in with ChatGPT using device code authorization:\n'
    printf '\n1. Open this link in your browser and sign in to your account\n   \033[94mhttps://auth.openai.com/codex/device\033[0m\n'
    printf '\n2. Enter this one-time code \033[90m(expires in 15 minutes)\033[0m\n   \033[94mWXYZ-12345\033[0m\n'
    printf '\n\033[90mContinue only if you started this login in Codex. If a website or another person gave you this code, cancel.\033[0m\n\n'
    # The participant approves on ChatGPT's page: the test does it by creating "cx-approve".
    i=0; while [ $i -lt 100 ]; do
      if [ -f "$FAKE_STATE/cx-approve" ]; then touch "$FAKE_STATE/cx-loggedin"; echo "Successfully logged in"; exit 0; fi
      sleep 0.1; i=$((i+1))
    done
    echo "device auth timed out after 15 minutes" >&2; exit 1 ;;
  "remote-control start")
    if [ -n "$FAKE_CX_RC_FAIL" ]; then echo "Error: Remote control is enabled on vm but the connection is errored." >&2; exit 1; fi
    echo "WARNING: something unrelated on stdout first"
    echo '{"mode":"daemon","status":"connected","serverName":"a1b2c3d4","environmentId":"env_test","timedOut":false,"daemon":{"status":"started"}}'; exit 0 ;;
  "remote-control pair")
    echo '{"pairingCode":"long-secret","manualPairingCode":"ABCD-EFGH","environmentId":"env_test","expiresAt":1700000000}'; exit 0 ;;
  "plugin marketplace") exit 0 ;;
  "plugin add") touch "$FAKE_STATE/cx-brain"; exit 0 ;;
esac
exit 2
