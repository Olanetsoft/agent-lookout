# Agent Lookout hook for Codex

This opt-in hook tells [Agent Lookout](https://github.com/Olanetsoft/agent-lookout) when a Codex session is waiting for your approval, so the session shows in Needs you and triggers your notifications.

Codex does not write approval requests to its session files, so without this hook a waiting Codex session shows as working. The hook script, `hooks/notify-agent-lookout.sh`, sends `PermissionRequest`, `PostToolUse` and `Stop` events over Agent Lookout's local Unix socket (`~/.agent-lookout/answer.sock`, or the path in `AGENT_LOOKOUT_ANSWER_SOCKET`) and returns at once with no output. Codex's own approval prompt is never held up or answered by the hook.

Agent Lookout reads only `hook_event_name` and `session_id` from each event and discards all other fields (such as tool names, commands, arguments and paths). Because Codex also runs `PermissionRequest` for commands and patches already approved for the session, Agent Lookout waits 2 seconds with no end signal before showing Needs you; a session-approved command that runs longer than 2 seconds can still show briefly until it finishes or the rollout file moves on.

When Agent Lookout is not running, or on Windows, with `AGENT_LOOKOUT_ANSWER=off`, or with `AGENT_LOOKOUT_CLAUDE_HOME` set without `AGENT_LOOKOUT_ANSWER_SOCKET` (where Agent Lookout opens no local Unix socket), the script exits 0 with no output and no Codex approval waits are shown.

## Setup

Copy `hooks/notify-agent-lookout.sh` to a location you keep, such as `~/.codex/hooks/notify-agent-lookout.sh`, make sure it is executable (`chmod +x`), and add the three entries from `hooks/hooks.json` to `~/.codex/hooks.json` pointing `command` to that path. Then trust the hook in Codex with `/hooks`.

To remove it, delete the entries from `~/.codex/hooks.json` (and the script copy).

[docs/adapters/codex.md](../../docs/adapters/codex.md) and [PRIVACY.md](../../PRIVACY.md#codexs-files) describe what the hook sends and what Agent Lookout keeps.
