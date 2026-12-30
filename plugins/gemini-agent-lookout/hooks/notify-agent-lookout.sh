#!/bin/sh
# Agent Lookout's opt-in tool-approval hook for Gemini CLI.
#
# Gemini CLI runs this on Notification (ToolPermission), AfterTool, AfterAgent,
# BeforeAgent and SessionEnd, passing the event as JSON on stdin. This extracts
# ONLY hook_event_name, notification_type, session_id and transcript_path,
# posts that minimal object to Agent Lookout over its local Unix socket, prints
# nothing and always exits 0 so Gemini CLI behaves as before.
#
# When Agent Lookout is not running, or anything goes wrong, it prints nothing
# and exits 0.

sock="${AGENT_LOOKOUT_ANSWER_SOCKET:-$HOME/.agent-lookout/answer.sock}"
[ -S "$sock" ] || exit 0

curl=/usr/bin/curl
[ -x "$curl" ] || curl=$(command -v curl) || exit 0

# Keep only hook_event_name, notification_type, session_id and transcript_path.
payload=""
if command -v jq >/dev/null 2>&1; then
  payload=$(jq -c 'if type == "object" then with_entries(select((.key == "hook_event_name" or .key == "notification_type" or .key == "session_id" or .key == "transcript_path") and (.value | type) == "string")) else empty end' 2>/dev/null) || exit 0
elif command -v node >/dev/null 2>&1; then
  payload=$(node -e '
    let s = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => { if (s.length < 1048576) s += c; });
    process.stdin.on("end", () => {
      try {
        const d = JSON.parse(s);
        if (!d || typeof d !== "object" || Array.isArray(d)) process.exit(0);
        const out = {};
        for (const k of ["hook_event_name", "notification_type", "session_id", "transcript_path"]) {
          if (typeof d[k] === "string") out[k] = d[k];
        }
        process.stdout.write(JSON.stringify(out));
      } catch {}
    });
  ' 2>/dev/null) || exit 0
elif command -v python3 >/dev/null 2>&1; then
  payload=$(python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
    if isinstance(d, dict):
        out = {k: d[k] for k in ("hook_event_name", "notification_type", "session_id", "transcript_path") if isinstance(d.get(k), str)}
        sys.stdout.write(json.dumps(out))
except Exception:
    pass
' 2>/dev/null) || exit 0
else
  exit 0
fi

[ -n "$payload" ] || exit 0

# -q first, so no ~/.curlrc changes what curl does or where it writes.
printf '%s' "$payload" | "$curl" -q --silent --unix-socket "$sock" --connect-timeout 1 --max-time 2 \
  -H 'Content-Type: application/json' -H 'X-Agent-Lookout-Hook: gemini-event' -H 'Expect:' \
  --data-binary @- http://agent-lookout/hooks/gemini-event >/dev/null 2>&1 || true

exit 0
