# Agent Lookout plugin for Droid

This opt-in Droid hook bundle tells [Agent Lookout](https://github.com/Olanetsoft/agent-lookout) when a Droid session is working, idle, waiting for your approval or answer, or finished.

Without it, Droid writes no live status to its session files, so Droid sessions show as unknown while any `droid` process runs. The hook script, `hooks/notify-agent-lookout.sh`, handles `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Notification`, `Stop` and `SessionEnd`. Before sending anything, it strips stdin to only `hook_event_name`, `session_id` and `notification_type` (never sending `prompt`, `tool_input`, `tool_response`, `message` or `transcript_path`), posts that JSON object over Agent Lookout's local Unix socket (`~/.agent-lookout/answer.sock`, or the path in `AGENT_LOOKOUT_ANSWER_SOCKET`), prints nothing, and always exits 0 so Droid behaves as before.

When Agent Lookout is not running, or on Windows, with `AGENT_LOOKOUT_ANSWER=off`, or with `AGENT_LOOKOUT_CLAUDE_HOME` set without `AGENT_LOOKOUT_ANSWER_SOCKET` (where Agent Lookout opens no local Unix socket), the script exits 0 with no output and Droid sessions show as before.

## Setup

Copy `hooks/notify-agent-lookout.sh` to a location you keep, such as `~/.factory/hooks/notify-agent-lookout.sh`, make sure it is executable (`chmod +x`), and add the entries from `hooks/hooks.json` to `~/.factory/hooks.json` pointing `command` to that path. Then review and approve the hooks in Droid with `/hooks`.

To remove it, delete the entries from `~/.factory/hooks.json` (and the script copy).

[docs/adapters/droid.md](../../docs/adapters/droid.md) and [PRIVACY.md](../../PRIVACY.md#droids-files) describe what the hook sends and what Agent Lookout keeps.
