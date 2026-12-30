# Agent Lookout hook for Gemini CLI

This opt-in hook tells [Agent Lookout](https://github.com/Olanetsoft/agent-lookout) when a Gemini CLI session is waiting for your approval on a tool call, so the session shows in Needs you and triggers your notifications.

Gemini CLI keeps tool approval waits in memory alone and writes nothing to its session files while waiting. The hook script, `hooks/notify-agent-lookout.sh`, handles `Notification` (`ToolPermission`), `AfterTool`, `AfterAgent`, `BeforeAgent` and `SessionEnd`. Before sending anything, it strips stdin to only `hook_event_name`, `notification_type`, `session_id` and `transcript_path` (never sending prompts, tool arguments, tool output or messages), posts that JSON object over Agent Lookout's local Unix socket (`~/.agent-lookout/answer.sock`, or the path in `AGENT_LOOKOUT_ANSWER_SOCKET`), prints nothing, and always exits 0.

Known limits:

- No Gemini CLI hook fires the instant you press Allow, so Needs you lasts until `AfterTool`, `AfterAgent`, or the next write to the session's chat file clears it.
- Front ends that drive Gemini CLI over ACP (such as Zed) do not run these hooks.
- Because this uses Agent Lookout's local Unix socket, it does not apply on Windows, with `AGENT_LOOKOUT_ANSWER=off`, or with `AGENT_LOOKOUT_CLAUDE_HOME` set without `AGENT_LOOKOUT_ANSWER_SOCKET`, and under macOS Seatbelt the sandbox may block connecting to `~/.agent-lookout/answer.sock`.

## Setup

Copy `hooks/notify-agent-lookout.sh` to a location you keep, such as `~/.gemini/hooks/notify-agent-lookout.sh`, make sure it is executable (`chmod +x`), and merge the `hooks` entries from `hooks/hooks.json` into `~/.gemini/settings.json` (or an extension's `hooks/hooks.json`), replacing `/path/to/notify-agent-lookout.sh` with that path.

To remove it, delete the entries from `~/.gemini/settings.json` (and the script copy).

[docs/adapters/gemini-cli.md](../../docs/adapters/gemini-cli.md) and [PRIVACY.md](../../PRIVACY.md#gemini-clis-files) describe what the hook sends and what Agent Lookout keeps.
