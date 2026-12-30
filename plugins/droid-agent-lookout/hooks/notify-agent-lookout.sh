#!/bin/sh
# Agent Lookout's opt-in status and notification hook for Droid.
#
# Droid runs this on SessionStart, UserPromptSubmit, PreToolUse, PostToolUse,
# Notification, Stop and SessionEnd, passing the event as JSON on stdin. This
# extracts ONLY hook_event_name, session_id and notification_type (never
# prompt, tool_input, tool_response, message or transcript_path), posts that
# minimal object to Agent Lookout over its local Unix socket, prints nothing
# and always exits 0.
#
# When Agent Lookout is not running, or anything goes wrong, it prints nothing
# and exits 0 so Droid behaves as before.

sock="${AGENT_LOOKOUT_ANSWER_SOCKET:-$HOME/.agent-lookout/answer.sock}"
[ -S "$sock" ] || exit 0

curl=/usr/bin/curl
[ -x "$curl" ] || curl=$(command -v curl) || exit 0

# Keep only hook_event_name, session_id and notification_type before sending.
payload=""
if command -v jq >/dev/null 2>&1; then
  payload=$(jq -c '{
    hook_event_name: (if (.hook_event_name | type) == "string" then .hook_event_name else empty end),
    session_id: (if (.session_id | type) == "string" then .session_id else empty end),
    notification_type: (if (.notification_type | type) == "string" then .notification_type else empty end)
  }' 2>/dev/null) || exit 0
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
        for (const k of ["hook_event_name", "session_id", "notification_type"]) {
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
        out = {k: d[k] for k in ("hook_event_name", "session_id", "notification_type") if isinstance(d.get(k), str)}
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
  -H 'Content-Type: application/json' -H 'X-Agent-Lookout-Hook: droid-event' -H 'Expect:' \
  --data-binary @- http://agent-lookout/hooks/droid-event >/dev/null 2>&1 || true

exit 0
