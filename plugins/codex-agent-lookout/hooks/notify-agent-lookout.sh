#!/bin/sh
# Agent Lookout's opt-in approval-wait hook for Codex.
#
# Codex runs this on PermissionRequest, PostToolUse and Stop, passing the event
# as JSON on stdin. This forwards the event to Agent Lookout on this computer
# over its local Unix socket and returns at once with no output, so Codex's own
# approval prompt is never held up or answered by the hook.
#
# When Agent Lookout is not running, or anything goes wrong, it prints nothing
# and exits 0. It sends nothing anywhere else and changes nothing on this
# computer.

sock="${AGENT_LOOKOUT_ANSWER_SOCKET:-$HOME/.agent-lookout/answer.sock}"
[ -S "$sock" ] || exit 0

curl=/usr/bin/curl
[ -x "$curl" ] || curl=$(command -v curl) || exit 0

# -q first, so no ~/.curlrc changes what curl does or where it writes.
"$curl" -q --silent --unix-socket "$sock" --connect-timeout 1 --max-time 2 \
  -H 'Content-Type: application/json' -H 'X-Agent-Lookout-Hook: codex-event' -H 'Expect:' \
  --data-binary @- http://agent-lookout/hooks/codex-event >/dev/null 2>&1 || true

exit 0
