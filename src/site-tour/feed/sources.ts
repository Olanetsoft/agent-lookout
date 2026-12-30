import { remoteSourceId, type SourceCapabilities, type SourceHealth } from "@core/sessions/session";
import { MACHINE } from "@site-tour/feed/hour";

/**
 * The sources of the landing page's hour, as each adapter reports itself
 * when it reads its sessions with nothing wrong: what it reads, how often, and
 * what its agent can report. This computer's sources come first, in the
 * collector's order: Claude Code, Codex, the Antigravity CLI, Antigravity,
 * Mistral Vibe, Gemini CLI, OpenCode, Qwen Code, Hermes Agent, Cline, Goose, Pi,
 * Kimi Code, Continue, Crush, Kilo Code, MiMo Code, Kimchi, Prime Agent, fx,
 * Unreal Agent, Autohand Code, DeepSeek Harness, Droid, Grok Build, Oh My Pi,
 * Muse Code, Copilot CLI and Kiro CLI, none of the twenty-seven installed
 * here, and status files. Then the other machine, connected over SSH.
 *
 * The adapters run in Node, so their declarations cannot be bundled into the
 * page. Their words are written here in their place, and a test holds each
 * table of capabilities to the adapter's own, so the page cannot say more than
 * the app does.
 */

export const CLAUDE_CODE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": { level: "yes" },
  "needs-you": { level: "yes" },
  finished: {
    level: "partly",
    reason: "Only background jobs. Any other session leaves the list when it ends.",
  },
  failed: {
    level: "partly",
    reason: "Only background jobs. Any other session leaves the list without saying how it ended.",
  },
  names: { level: "yes" },
  jump: {
    level: "partly",
    reason:
      "In VS Code, in tmux, and in a tab of Terminal or iTerm2 on a Mac. Not in the desktop app or another terminal.",
  },
  "quiet-for": {
    level: "no",
    reason: "The file Agent Lookout reads is not rewritten as a session works.",
  },
  tokens: {
    level: "partly",
    reason: "On the computer it runs on, from its newest reply, read while its details are open.",
  },
  stop: {
    level: "partly",
    reason: "In a terminal, in VS Code and for background jobs. Not in the desktop app.",
  },
  answer: {
    level: "partly",
    reason:
      "With the Agent Lookout plugin, by Allow, Deny or a permission rule. Allow only if all is shown: never edits, plans or questions.",
  },
};

export const CODEX_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": { level: "yes" },
  "needs-you": {
    level: "partly",
    reason:
      "With the opt-in Codex hook, after a 2s grace. Session-approved commands that run longer can still show briefly.",
  },
  finished: {
    level: "partly",
    reason: "From Codex 0.155 on, once no Codex program has the session open.",
  },
  failed: { level: "no", reason: "Codex does not record errors in its files." },
  names: {
    level: "partly",
    reason:
      "Codex's names file or state database on macOS and Linux, else the folder's. First-prompt names are left out.",
  },
  jump: {
    level: "no",
    reason: "Codex's files name no process to find, and Codex documents no link to a session.",
  },
  "quiet-for": { level: "yes" },
  tokens: { level: "yes" },
  stop: {
    level: "no",
    reason: "Codex's files name no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason:
      "Codex prompts are answered in Codex itself; the opt-in hook only reports waits and never holds Codex's prompt.",
  },
};

export const STATUS_FILE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": { level: "partly", reason: "If the agent writes working and idle." },
  "needs-you": { level: "partly", reason: "If the agent writes waiting." },
  finished: { level: "partly", reason: "If the agent writes finished." },
  failed: { level: "partly", reason: "If the agent writes failed." },
  names: {
    level: "partly",
    reason: "If the agent writes a name. Otherwise the folder's or the file's name is used.",
  },
  jump: { level: "no", reason: "Nothing in a status file is used to reach a session." },
  "quiet-for": { level: "partly", reason: "If the agent writes its file again as it works." },
  tokens: { level: "no", reason: "A status file has no field for token counts." },
  stop: {
    level: "no",
    reason: "Any program can write a status file, so nothing in one is used to stop a session.",
  },
  answer: {
    level: "no",
    reason:
      "A status file only says a session waits, and holds nothing to answer it through, by hand or by a permission rule.",
  },
};

export const ANTIGRAVITY_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": { level: "yes" },
  "needs-you": {
    level: "partly",
    reason:
      "While agy asks you to approve a tool, from its own log, not under agy acp. A question it asks you shows as working.",
  },
  finished: {
    level: "partly",
    reason:
      "Once ps shows no agy program running that could have the conversation open. Not on Windows.",
  },
  failed: {
    level: "partly",
    reason:
      "Only when agy records an error of its own or a failed reply. A tool that fails shows as working.",
  },
  names: {
    level: "partly",
    reason:
      "The title agy gives a conversation, else its folder's name, else its ID. Its folder is the one its program's log names.",
  },
  jump: {
    level: "no",
    reason:
      "The transcripts name no terminal or editor, and agy documents only links that need Remote Control to be on.",
  },
  "quiet-for": { level: "yes" },
  tokens: { level: "yes" },
  stop: {
    level: "no",
    reason:
      "No agy program is tied to one conversation surely enough for Agent Lookout to confirm it and stop it.",
  },
  answer: {
    level: "no",
    reason:
      "An answer is taken in agy's terminal, an editor or Remote Control, and Agent Lookout reaches none of them.",
  },
};

export const ANTIGRAVITY_APP_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": { level: "yes" },
  "needs-you": {
    level: "partly",
    reason:
      "While a chat waits for you to approve a step, read from its database with sqlite3, on macOS and Linux. What it asks is not shown.",
  },
  finished: {
    level: "partly",
    reason: "Once ps shows the app is closed, on macOS. Not on Linux or Windows yet.",
  },
  failed: {
    level: "partly",
    reason:
      "Only when Antigravity records an error of its own or a failed reply. A tool that fails shows as working.",
  },
  names: {
    level: "partly",
    reason:
      "The title Antigravity gives a chat, else its folder's name, else its ID. The folder comes from its list of chats, via sqlite3.",
  },
  jump: {
    level: "no",
    reason: "Antigravity documents no link that opens one of its chats.",
  },
  "quiet-for": { level: "yes" },
  tokens: { level: "yes" },
  stop: {
    level: "no",
    reason: "The app runs every chat in one program, so no chat can be stopped alone.",
  },
  answer: {
    level: "no",
    reason:
      "Antigravity documents no way to answer one of its approvals but in the app or through Remote Control.",
  },
};

export const MISTRAL_VIBE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": { level: "yes" },
  "needs-you": {
    level: "partly",
    reason:
      "While Vibe waits for your approval or an answer. A session whose subagent waits for you shows as working.",
  },
  finished: {
    level: "partly",
    reason:
      "Once no Vibe program holds it, or one took it in the last 30 seconds and wrote nothing. The desktop app lets go after each turn.",
  },
  failed: {
    level: "partly",
    reason:
      "When a turn ends on an error Vibe records. A Vibe that stops mid-turn without closing shows as finished.",
  },
  names: {
    level: "partly",
    reason:
      "The title Vibe or you give a session. Until it has one, or with Vibe's titles turned off, its folder's name.",
  },
  jump: {
    level: "no",
    reason:
      "Vibe's files name no terminal or window, and Vibe documents no link that opens a session.",
  },
  "quiet-for": { level: "yes" },
  tokens: { level: "yes" },
  stop: {
    level: "no",
    reason:
      "The process holding a Vibe session can hold others too, so none can be confirmed and stopped alone.",
  },
  answer: {
    level: "no",
    reason: "Vibe takes its answers only in its own terminal, editor or app.",
  },
};

export const GEMINI_CLI_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "Before 0.69.0, a reply with text whose tool waits or runs shows as idle. Since then, one quiet for 30 minutes shows as unknown.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "With the opt-in Gemini CLI hook, while a tool waits for approval until the batch ends. Not under ACP front ends.",
  },
  finished: {
    level: "no",
    reason:
      "With no end mark, a closed session keeps its status a day after its last update, or, from 0.69.0, 30 minutes with a tool open.",
  },
  failed: {
    level: "partly",
    reason:
      "When a request ends on an error Gemini CLI records. One that fails under gemini -p records none, so it shows as idle or working.",
  },
  names: {
    level: "partly",
    reason:
      "The title Gemini CLI saves once a later start in the same folder sums the session up. Until then, the folder's name.",
  },
  jump: {
    level: "no",
    reason:
      "Gemini CLI's files name no process or terminal, and it documents no link that opens a session.",
  },
  "quiet-for": { level: "yes" },
  tokens: { level: "yes" },
  stop: {
    level: "no",
    reason: "Gemini CLI's files name no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason:
      "Gemini CLI prompts are answered in Gemini CLI itself; the opt-in hook only reports waits and never holds prompts.",
  },
};

export const OPENCODE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "Read with sqlite3 on macOS and Linux. Agent Lookout reads nothing of OpenCode's on Windows.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "While OpenCode 1.x asks you a question or to approve a plan. Tool approvals, and all of OpenCode 2's waits, show as working.",
  },
  finished: {
    level: "partly",
    reason:
      "Once ps shows no OpenCode program, on macOS and Linux. OpenCode 2's sessions stay idle until its background service stops.",
  },
  failed: {
    level: "partly",
    reason:
      "When a reply ends on an error OpenCode records, or an OpenCode 2 turn fails. With 1.x, one that fails sooner shows as working.",
  },
  names: { level: "yes" },
  jump: {
    level: "no",
    reason:
      "OpenCode's database names no process or terminal, and OpenCode documents no link to a session.",
  },
  "quiet-for": {
    level: "no",
    reason:
      "OpenCode keeps every session in one database, so no file shows when one session was last written.",
  },
  tokens: {
    level: "partly",
    reason:
      "For OpenCode 1.x. An OpenCode 2 session shows none: only running totals are on its row, and its last message is not read.",
  },
  stop: {
    level: "no",
    reason: "OpenCode's database names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason:
      "Agent Lookout makes no request to OpenCode's server, and OpenCode keeps a wait for a tool's approval in memory.",
  },
};

export const QWEN_CODE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "A request that fails for good, and some replies stopped with Esc, such as between retries, show as working until the next prompt.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "While Qwen Code 0.25.1 or newer asks you a question or to approve a plan. A wait for a tool's approval shows as working.",
  },
  finished: {
    level: "partly",
    reason:
      "Once its Qwen Code closes or moves on with /clear or /resume, if Agent Lookout saw it open or Qwen Code left its record behind.",
  },
  failed: {
    level: "no",
    reason:
      "Qwen Code records each failed try but not when it gives up, so a session whose request failed shows as working.",
  },
  names: {
    level: "partly",
    reason:
      "The title Qwen Code gives a session, or one set with /rename. Until then, or without its fast model, the folder's name.",
  },
  jump: {
    level: "partly",
    reason:
      "In tmux, and in a tab of Terminal or iTerm2 on a Mac. Not in another terminal or on Windows.",
  },
  "quiet-for": { level: "yes" },
  tokens: { level: "yes" },
  stop: {
    level: "no",
    reason: "Agent Lookout stops Claude Code sessions only so far.",
  },
  answer: {
    level: "no",
    reason:
      "Agent Lookout never connects to a Qwen Code session's socket, and Qwen Code records no wait for a tool's approval.",
  },
};

export const HERMES_AGENT_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "Read from Hermes Agent's turn leases with sqlite3 on macOS and Linux. Nothing of Hermes Agent's is read on Windows.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "From an open question, and from an approval label Hermes Agent saves at most once a minute, so that wait shows late.",
  },
  finished: {
    level: "partly",
    reason:
      "When Hermes Agent ends a session. One whose gateway was killed or stopped shows as idle.",
  },
  failed: {
    level: "partly",
    reason:
      "When a turn ends on an error Hermes Agent records. One that overflows the model's context shows as idle.",
  },
  names: {
    level: "partly",
    reason:
      "A model's title or yours, but not a scheduled run's. Without one, or with Hermes Agent's model titles off, its folder's name.",
  },
  jump: {
    level: "no",
    reason:
      "Hermes Agent's database names no terminal or tab, and its turns run in a gateway shared by other sessions.",
  },
  "quiet-for": {
    level: "no",
    reason:
      "Hermes Agent keeps every session in one database, so no file shows when one session was last written.",
  },
  tokens: { level: "no", reason: "Agent Lookout does not read Hermes Agent's token counts yet." },
  stop: {
    level: "no",
    reason:
      "A Hermes Agent turn runs in a gateway process other sessions share, so no session can be stopped alone.",
  },
  answer: {
    level: "no",
    reason:
      "Hermes Agent keeps approvals and questions in its own memory, and Agent Lookout does not talk to its gateway.",
  },
};

export const CLINE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "From each session's manifest. Cline's hub holds a session on, so it stays idle after its window closes.",
  },
  "needs-you": {
    level: "partly",
    reason: "While Cline waits for a tool's approval. A question it asks you shows as working.",
  },
  finished: {
    level: "partly",
    reason:
      "Once Cline says so or its process goes. A session resumed in a new process shows as finished as it runs.",
  },
  failed: {
    level: "partly",
    reason:
      "When Cline writes it. An open session whose turn ended on an error shows as idle until it closes.",
  },
  names: {
    level: "partly",
    reason:
      "The folder's name. Cline's own title is by default the start of your first prompt, which is never kept.",
  },
  jump: {
    level: "no",
    reason:
      "The process a session names can be Cline's hub, shared by many sessions and in no terminal.",
  },
  "quiet-for": { level: "yes" },
  tokens: {
    level: "no",
    reason:
      "The manifest holds a session's running totals. A reply's own counts are in a file that is never opened.",
  },
  stop: {
    level: "no",
    reason: "Agent Lookout stops Claude Code sessions only so far.",
  },
  answer: {
    level: "no",
    reason:
      "Agent Lookout does not talk to Cline's hub or its runtime, so it cannot send an answer.",
  },
};

export const GOOSE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "no",
    reason:
      "Nothing ties a Goose session to a process, so a turn a crash cut off looks like one under way.",
  },
  "needs-you": {
    level: "no",
    reason:
      "Goose writes a tool's approval inside a message, which is not read, and a crash leaves it there.",
  },
  finished: {
    level: "partly",
    reason:
      "Every session at once, when ps shows no Goose program, on macOS and Linux. Goose writes no end to one.",
  },
  failed: { level: "no", reason: "Goose writes no field that says a turn failed." },
  names: {
    level: "partly",
    reason:
      "The folder's, or one you gave the session or an ACP client sent. Goose's title can be the start of your first prompt.",
  },
  jump: { level: "no", reason: "Goose's database names no process or terminal." },
  "quiet-for": {
    level: "no",
    reason: "It is shown for a working session, and a Goose session never shows as working.",
  },
  tokens: { level: "no", reason: "Agent Lookout does not read the counts on a session's row." },
  stop: {
    level: "no",
    reason: "Goose's database names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to Goose, so it cannot send an answer.",
  },
};

export const PI_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "no",
    reason:
      "Nothing ties a Pi session to a process, so a turn a crash cut off looks like one under way.",
  },
  "needs-you": {
    level: "no",
    reason:
      "Pi itself asks for no approval before a tool runs, and nothing on disk says when it waits for you.",
  },
  finished: {
    level: "partly",
    reason:
      "Every session at once, when ps shows no pi program, on macOS and Linux. Pi writes no end to one.",
  },
  failed: { level: "no", reason: "Pi writes a failed turn inside a message, which is not parsed." },
  names: {
    level: "partly",
    reason: "One you or an extension gave the session, else the folder's. Pi gives it none itself.",
  },
  jump: { level: "no", reason: "A Pi session's file names no process or terminal." },
  "quiet-for": {
    level: "no",
    reason: "It is shown for a working session, and a Pi session never shows as working.",
  },
  tokens: {
    level: "no",
    reason: "A reply's counts are on the line with its text, which is not parsed.",
  },
  stop: {
    level: "no",
    reason: "A Pi session's file names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to Pi, so it cannot send an answer.",
  },
};

export const KIMI_CODE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "Working from Kimi Code's lock on a busy session or, from 2.6.0, one just opened. Idle only after that, while that process runs.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "While Kimi Code waits for your approval or an answer. A session whose subagent waits for you shows as working.",
  },
  finished: {
    level: "partly",
    reason:
      "Once its process goes. A session idle since before Agent Lookout saw its lock also shows as finished.",
  },
  failed: {
    level: "partly",
    reason: "When a turn ends on an error Kimi Code records. A crash mid-turn shows as finished.",
  },
  names: {
    level: "partly",
    reason:
      "The title you or a model set, else the folder's. The default title is the start of your first prompt, never kept.",
  },
  jump: {
    level: "no",
    reason:
      "A session's lock names a process, which can serve many sessions, and no terminal or window.",
  },
  "quiet-for": {
    level: "partly",
    reason: "From the main agent's event file, so a session whose subagent works can look quiet.",
  },
  tokens: {
    level: "no",
    reason:
      "Kimi Code writes its counts into the event file, of which only approvals and questions are parsed.",
  },
  stop: {
    level: "no",
    reason:
      "The process holding a Kimi Code session can hold others too, so none can be confirmed and stopped alone.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout does not talk to Kimi Code, so it cannot send an answer.",
  },
};

export const CONTINUE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "no",
    reason: "Continue writes nothing that says a session runs, and ps shows cn only as node.",
  },
  "needs-you": {
    level: "no",
    reason:
      "A tool call waiting for approval is written as one a crash left behind is, with nothing to tell them apart.",
  },
  finished: {
    level: "no",
    reason: "Continue writes no end to a session, and ps shows cn only as node.",
  },
  failed: { level: "no", reason: "Continue writes nothing that says a turn failed." },
  names: {
    level: "partly",
    reason: "The folder's name. Continue's own title can be a line of your first prompt.",
  },
  jump: { level: "no", reason: "Continue's files name no process or terminal." },
  "quiet-for": {
    level: "no",
    reason: "It is shown for a working session, and a Continue session never shows as working.",
  },
  tokens: {
    level: "no",
    reason: "A reply's counts are in the session's file, which is never opened.",
  },
  stop: {
    level: "no",
    reason: "Continue's files name no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to Continue, so it cannot send an answer.",
  },
};

/** The sentence the Codex adapter says of waits, beside its sessions. */
export const CODEX_NEEDS_YOU_NOTE =
  "Without the opt-in Codex hook, a session waiting for your approval shows as working.";

export const CRUSH_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "no",
    reason:
      "Nothing ties a Crush session to a process, so a turn a crash cut off looks like one under way.",
  },
  "needs-you": {
    level: "no",
    reason: "Crush holds a permission request in its memory, and writes nothing of it to disk.",
  },
  finished: {
    level: "partly",
    reason:
      "Every session at once, when ps shows no Crush program, on macOS and Linux. Crush writes no end to one.",
  },
  failed: {
    level: "no",
    reason: "Crush writes how a turn ended inside a message, which is not read.",
  },
  names: {
    level: "partly",
    reason: "The folder's. Crush's title can be the start of your first prompt.",
  },
  jump: { level: "no", reason: "Crush's database names no process or terminal." },
  "quiet-for": {
    level: "no",
    reason: "It is shown for a working session, and a Crush session never shows as working.",
  },
  tokens: { level: "no", reason: "Agent Lookout does not read the counts on a session's row." },
  stop: {
    level: "no",
    reason: "Crush's database names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to Crush, so it cannot send an answer.",
  },
};

export const KILO_CODE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "Read with sqlite3 on macOS and Linux. Agent Lookout reads nothing of Kilo Code's on Windows.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "While Kilo Code asks you a question. Tool approvals show as working, and a plan's approval as idle.",
  },
  finished: {
    level: "partly",
    reason:
      "Once ps shows no Kilo Code program, on macOS and Linux. Its editor server and daemon keep every session open while they run.",
  },
  failed: {
    level: "partly",
    reason:
      "When a reply ends on an error Kilo Code records. One that fails before its first step shows as working.",
  },
  names: { level: "yes" },
  jump: {
    level: "no",
    reason:
      "Kilo Code's database names no process or terminal, and Kilo Code documents no link to a session.",
  },
  "quiet-for": {
    level: "no",
    reason:
      "Kilo Code keeps every session in one database, so no file shows when one session was last written.",
  },
  tokens: { level: "yes" },
  stop: {
    level: "no",
    reason: "Kilo Code's database names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason:
      "Agent Lookout makes no request to Kilo Code's server, and Kilo Code keeps a wait for a tool's approval in memory.",
  },
};

export const MIMO_CODE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "Read with sqlite3 on macOS and Linux. Agent Lookout reads nothing of MiMo Code's on Windows.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "While MiMo Code asks you a question or to approve a plan. Tool approvals, and a subagent's questions, show as working.",
  },
  finished: {
    level: "partly",
    reason:
      "Once ps shows no MiMo Code program, on macOS and Linux. Any program named mimo keeps every session open.",
  },
  failed: {
    level: "partly",
    reason:
      "When a reply ends on an error MiMo Code records. One that fails before its first step shows as working.",
  },
  names: {
    level: "partly",
    reason:
      "A model's title or your rename, else the folder's. MiMo Code's first title is the first line of your prompt, never read.",
  },
  jump: {
    level: "no",
    reason: "MiMo Code's database names no process or terminal.",
  },
  "quiet-for": {
    level: "no",
    reason:
      "MiMo Code keeps every session in one database, so no file shows when one session was last written.",
  },
  tokens: { level: "yes" },
  stop: {
    level: "no",
    reason: "MiMo Code's database names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason:
      "Agent Lookout makes no request to MiMo Code's server, and MiMo Code keeps a wait for a tool's approval in memory.",
  },
};

export const KIMCHI_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "no",
    reason:
      "Nothing ties a Kimchi session to a process, so a turn a crash cut off looks like one under way.",
  },
  "needs-you": {
    level: "no",
    reason:
      "Kimchi keeps its approvals and questions in memory, and writes nothing while it waits.",
  },
  finished: {
    level: "partly",
    reason: "Every session at once, when ps shows no kimchi program, on macOS and Linux.",
  },
  failed: {
    level: "no",
    reason: "Kimchi writes a failed turn inside a message, which is not parsed.",
  },
  names: {
    level: "partly",
    reason: "The folder's. Kimchi names a session from your first messages, which is never read.",
  },
  jump: { level: "no", reason: "A Kimchi session's file names no process or terminal." },
  "quiet-for": {
    level: "no",
    reason: "It is shown for a working session, and a Kimchi session never shows as working.",
  },
  tokens: {
    level: "no",
    reason: "A reply's counts are on the line with its text, which is not parsed.",
  },
  stop: {
    level: "no",
    reason: "A Kimchi session's file names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to Kimchi, so it cannot send an answer.",
  },
};

export const PRIME_AGENT_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "From its worker's journal, on macOS and Linux. Unknown before its first prompt, or while work waits in a parked queue.",
  },
  "needs-you": {
    level: "no",
    reason: "Prime Agent puts no question or approval to you mid-turn.",
  },
  finished: {
    level: "partly",
    reason:
      "When no running prime-agent holds the session's lease, as also after Prime Agent stops an idle worker.",
  },
  failed: {
    level: "no",
    reason: "Prime Agent writes a failed turn inside a message, which is not parsed.",
  },
  names: {
    level: "partly",
    reason: "One you gave with /name or /new --name, or its model gave, else the folder's.",
  },
  jump: { level: "no", reason: "Prime Agent's files name no terminal." },
  "quiet-for": {
    level: "partly",
    reason:
      "The time since the session's file was last written. A long reply or Python call writes nothing until it ends.",
  },
  tokens: {
    level: "no",
    reason: "A reply's counts are on the line with its text, which is not parsed.",
  },
  stop: {
    level: "no",
    reason: "Agent Lookout sends a Prime Agent process no signal but signal 0.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to Prime Agent's sockets, so it cannot send an answer.",
  },
};

export const FX_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "Working while fx's log has an open turn and an fx program that could hold it runs. Idle never shows: fx writes nothing for it.",
  },
  "needs-you": {
    level: "no",
    reason:
      "Approvals and questions stay in fx's memory, so a session waiting for you shows as working.",
  },
  finished: {
    level: "partly",
    reason:
      "Once ps shows no fx, or ps missed every fx running over 2 seconds after a cut-off turn's last write. Another fx can hold it off.",
  },
  failed: {
    level: "partly",
    reason:
      "When fx ends a turn as failed. fx records a turn a crash cut off as a crash, which does not show as failed.",
  },
  names: {
    level: "partly",
    reason:
      "The folder's. Most fx titles are the first line of your prompt, and no line says which, so none is read.",
  },
  jump: { level: "no", reason: "The log fx keeps names no process or terminal." },
  "quiet-for": {
    level: "partly",
    reason:
      "From each session's own log, for up to 30 minutes: after that a working session shows as unknown.",
  },
  tokens: {
    level: "no",
    reason:
      "The log keeps a session's running totals, not a reply's counts, and they are not read.",
  },
  stop: {
    level: "no",
    reason: "The log fx keeps names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to fx, and fx keeps its approvals in memory.",
  },
};

export const UNREAL_AGENT_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "From its file, on macOS and Linux. Unknown after 30 quiet minutes, or when more sessions look open than programs run.",
  },
  "needs-you": {
    level: "no",
    reason:
      "Unreal Agent asks no approval before a command runs and has no tool that asks you anything, so it never waits for you.",
  },
  finished: {
    level: "partly",
    reason:
      "On Ctrl+C, when a runner ends idle, or once ps shows no Unreal Agent program that started before the last write.",
  },
  failed: {
    level: "partly",
    reason:
      "When the newest reply failed, was refused or hit its token limit. A request that fails outright shows working, then finished.",
  },
  names: {
    level: "partly",
    reason:
      "The folder's, once a command has run in it, else the session's id. Unreal Agent gives a session no name.",
  },
  jump: { level: "no", reason: "A session's file names no process or terminal." },
  "quiet-for": { level: "yes" },
  tokens: {
    level: "no",
    reason: "A reply's counts are on its line, after its text, and are not read.",
  },
  stop: {
    level: "no",
    reason: "A session's file names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Unreal Agent never asks for an approval, so there is nothing to answer.",
  },
};

export const AUTOHAND_CODE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "From the heartbeat Autohand Code rewrites every 5 seconds, so not for a run with --no-daemon or with its heartbeats moved.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "While Autohand Code asks you to approve a tool or answer a question. Some of its other prompts show as working.",
  },
  finished: {
    level: "partly",
    reason:
      "When closed, or soon after its process ends or leaves it. One left open whose heartbeat went before Agent Lookout ran is unknown.",
  },
  failed: {
    level: "partly",
    reason:
      "Marked crashed and not saved since, soon after its process ends or leaves it, or with no heartbeat. A failed -p run is finished.",
  },
  names: {
    level: "partly",
    reason:
      "Your /rename or autohand --rename, else the folder's. Autohand Code's own title can be your first words and is never looked for.",
  },
  jump: {
    level: "partly",
    reason:
      "In tmux, and in a tab of Terminal or iTerm2 on a Mac, while its heartbeat is fresh, so not for a run with --no-daemon.",
  },
  "quiet-for": {
    level: "partly",
    reason:
      "When Autohand Code last saved the session. Nothing is saved while a prompt waits or a tool runs.",
  },
  tokens: {
    level: "no",
    reason:
      "Autohand Code's files hold a session's running totals. A reply's own counts are in its conversation file, which is never opened.",
  },
  stop: {
    level: "no",
    reason: "Agent Lookout stops Claude Code sessions only so far.",
  },
  answer: {
    level: "no",
    reason:
      "Agent Lookout never connects to Autohand Code's peer socket or its RPC client, so it cannot send an answer.",
  },
};

export const DEEPSEEK_HARNESS_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "From its own turn, or a subagent's written in the last 30 minutes. Its own, quiet for 30 minutes, can show as unknown.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "While a turn waits for an approval, question or plan review. One a crash left can show 30 minutes, or while the desktop app runs.",
  },
  finished: {
    level: "partly",
    reason:
      "When DeepSeek Harness closed it mid-turn, or no program that could write its log runs, by ps or since the computer started.",
  },
  failed: {
    level: "partly",
    reason:
      "When its last turn ended on an error, until a new turn starts or it is reopened. A closing DeepSeek Harness can lose that end.",
  },
  names: {
    level: "partly",
    reason:
      "A title its model gave or one marked as yours, else the folder's. Its first title, the start of your prompt, is never decoded.",
  },
  jump: { level: "no", reason: "DeepSeek Harness's logs name no terminal or window." },
  "quiet-for": {
    level: "partly",
    reason:
      "The time since its log, or a subagent's, was last written, while it works. A long command can write nothing until it ends.",
  },
  tokens: {
    level: "no",
    reason: "A reply's counts are on its line, after its text, and are never turned into text.",
  },
  stop: {
    level: "no",
    reason: "A log names no process Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to DeepSeek Harness, so it cannot send an answer.",
  },
};

export const DROID_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "With the opt-in Droid plugin, from its hooks. Without it, a session shows as unknown while any droid runs.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "With the opt-in Droid plugin, while Droid asks for approval or answers. Without it, waits show as unknown.",
  },
  finished: {
    level: "partly",
    reason:
      "With the opt-in Droid plugin on SessionEnd, or every session once ps shows no droid program, on macOS and Linux.",
  },
  failed: {
    level: "no",
    reason:
      "Nothing on a Droid session's first line says a turn failed, and nothing after it is parsed.",
  },
  names: {
    level: "partly",
    reason:
      "The folder's. Droid names a session from your first prompt, or you rename it, and that title is never kept.",
  },
  jump: { level: "no", reason: "A Droid session's file names no process or terminal." },
  "quiet-for": {
    level: "partly",
    reason:
      "With the opt-in Droid plugin, while a session shows as working, from its session file's modified time.",
  },
  tokens: {
    level: "no",
    reason:
      "Droid keeps a session's counts in its settings file, of which only whether archivedAt is set is kept.",
  },
  stop: {
    level: "no",
    reason: "A Droid session's file names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to Droid, so it cannot send an answer.",
  },
};

export const GROK_BUILD_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "Sessions in its terminal app only. Idle can mean background work still runs. On Linux and Windows, a crash can leave one open.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "While it asks a question or to approve a plan. Waits for a tool's approval, a subagent or an MCP server show as working or idle.",
  },
  finished: {
    level: "partly",
    reason:
      "Once Grok Build closes it or its process ends, if Agent Lookout saw it open or it was left behind. After /new, once its turn ends.",
  },
  failed: {
    level: "partly",
    reason:
      "When its last turn ended on an error, or was cut off by a crash and the session reopened, until a new turn starts.",
  },
  names: {
    level: "partly",
    reason:
      "A title marked as set by you, as with /rename, else the folder's. Grok Build's own titles are not shown: one can be your prompt.",
  },
  jump: {
    level: "partly",
    reason:
      "In tmux, and in a tab of Terminal or iTerm2 on a Mac. Not in another terminal or on Windows.",
  },
  "quiet-for": {
    level: "partly",
    reason:
      "The time since its event log was last written. A long reply or command writes nothing until it ends.",
  },
  tokens: {
    level: "no",
    reason:
      "Grok Build counts tokens by turn, not by reply, and Agent Lookout does not read its usage file.",
  },
  stop: {
    level: "no",
    reason: "Agent Lookout stops Claude Code sessions only so far.",
  },
  answer: {
    level: "no",
    reason:
      "Agent Lookout never connects to Grok Build's socket or ACP server, so it cannot send an answer.",
  },
};

export const OH_MY_PI_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "Working while a turn is open and an omp that could have written it runs, on macOS and Linux. Idle never shows.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "While its ask tool or, from omp 19.1.0, an approval waits, not an ACP editor's, for up to 30 quiet minutes, on macOS and Linux.",
  },
  finished: {
    level: "partly",
    reason:
      "When omp writes that the session ended, or once no omp started before its last write runs, on macOS and Linux.",
  },
  failed: {
    level: "partly",
    reason:
      "When omp writes that it stopped on an error of its own, though not always after a turn it cut off. A failed reply is not read.",
  },
  names: {
    level: "partly",
    reason:
      "Your title or a model's, else the folder's. A model's title on a Codex import, which can be your first prompt there, is not shown.",
  },
  jump: {
    level: "no",
    reason:
      "An Oh My Pi session's file names no process, and the terminal records Oh My Pi keeps are not read.",
  },
  "quiet-for": {
    level: "partly",
    reason:
      "From the session file's last write, while it is working, for up to 30 minutes: after that it shows as unknown.",
  },
  tokens: {
    level: "no",
    reason:
      "Oh My Pi keeps counts beside the prompt and reply text of each request, and that is not parsed.",
  },
  stop: {
    level: "no",
    reason:
      "An Oh My Pi session's file names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to Oh My Pi, so it cannot send an answer.",
  },
};

export const MUSE_CODE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "From its log while a Muse Code that could hold it runs, on macOS and Linux, whatever session that one holds.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "On macOS and Linux: its questions, and approvals that wait for you or that the reviewer holds past 2 minutes. Not a subagent's.",
  },
  finished: {
    level: "partly",
    reason:
      "When Muse Code writes that it let the session go, or once no Muse Code that could hold it runs, by ps.",
  },
  failed: {
    level: "partly",
    reason:
      "When Muse Code writes that the last turn failed, until a new turn starts. A turn cut off by a crash may not be written so.",
  },
  names: {
    level: "partly",
    reason:
      "The workspace folder's. A session's name and title are typed by you or made from your words, and are never read.",
  },
  jump: {
    level: "no",
    reason:
      "Nothing Agent Lookout turns into text names a Muse Code session's process or terminal.",
  },
  "quiet-for": {
    level: "partly",
    reason:
      "The time since its log was last written, while it works. A long command, or a subagent with a log of its own, may write nothing.",
  },
  tokens: {
    level: "no",
    reason: "Muse Code's counts are on lines Agent Lookout steps over without reading them.",
  },
  stop: {
    level: "no",
    reason: "A Muse Code session's log names no process that Agent Lookout could confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to Muse Code, so it cannot send an answer.",
  },
};

export const COPILOT_CLI_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "Idle is read from a last turn that asked for no tools, as Copilot never writes it. A wait it never writes can show as working.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "Permission prompts and ask_user questions only. Plan approval, MCP prompts and sign-ins, and limit prompts are never written.",
  },
  finished: {
    level: "partly",
    reason:
      "From its lock and that process. Off a Mac, signal 0 alone decides, so a crashed session can look open.",
  },
  failed: {
    level: "partly",
    reason:
      "When Copilot writes that the session shut down on an error. A crash writes nothing and shows as finished.",
  },
  names: {
    level: "partly",
    reason:
      "The working folder's. Copilot's own session name can be your first prompt, so it is never read.",
  },
  jump: {
    level: "no",
    reason: "Nothing Agent Lookout reads names a Copilot CLI session's terminal or window.",
  },
  "quiet-for": {
    level: "partly",
    reason:
      "The time since its event log was last written, while it works. A long command may write nothing.",
  },
  tokens: {
    level: "no",
    reason: "Copilot's counts are on lines Agent Lookout steps over without reading them.",
  },
  stop: {
    level: "no",
    reason: "A lock names a process that can hold other sessions too, so Agent Lookout stops none.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout makes no request to Copilot CLI, so it cannot send an answer.",
  },
};

export const KIRO_CLI_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": {
    level: "partly",
    reason:
      "From V3's turn rows. A V2 turn with no tool shows as idle, as V2 writes nothing until it ends.",
  },
  "needs-you": {
    level: "partly",
    reason:
      "While a V3 session waits for your approval or an answer. V2 writes no wait, so one shows as working.",
  },
  finished: {
    level: "partly",
    reason:
      "Once its lock is gone or names a process that has ended. A Kiro IDE session with no lock shows as finished too.",
  },
  failed: {
    level: "no",
    reason: "Kiro's files are not read for errors, so a session never shows as failed.",
  },
  names: {
    level: "partly",
    reason:
      "The title Kiro gives a V3 session, or one you set, else the folder's name. V2's title is your first prompt, so it is not read.",
  },
  jump: {
    level: "no",
    reason: "A session's lock names Kiro's own process, and no terminal or window.",
  },
  "quiet-for": {
    level: "partly",
    reason: "From the session's log, which V2 writes only once each step is done.",
  },
  tokens: { level: "no", reason: "Agent Lookout reads no counts from Kiro's files." },
  stop: {
    level: "no",
    reason: "The process in a session's lock is not one Agent Lookout can confirm and stop.",
  },
  answer: {
    level: "no",
    reason: "Agent Lookout does not talk to Kiro, so it cannot send an answer.",
  },
};

/**
 * What Claude Code on the other machine can report, as it is seen from here:
 * what its Agent Lookout says, with Jump, Stop and Answer as no, since each
 * acts on this computer only, and Tokens as no, since its counts are read
 * only on that machine.
 */
export const CLAUDE_CODE_THERE_CAPABILITIES: SourceCapabilities = {
  ...CLAUDE_CODE_CAPABILITIES,
  jump: { level: "no", reason: `Jump acts on this computer only, not on ${MACHINE.name}.` },
  tokens: {
    level: "no",
    reason: `Read only on ${MACHINE.name}, while a session's details are open there.`,
  },
  stop: { level: "no", reason: `Stop acts on this computer only, not on ${MACHINE.name}.` },
  answer: { level: "no", reason: `Answer acts on this computer only, not on ${MACHINE.name}.` },
};

/** The command the tunnel to the other machine runs, as its card shows it. */
export const MACHINE_COMMAND = [
  "/usr/bin/ssh",
  "-W",
  `127.0.0.1:${MACHINE.port}`,
  "-o",
  "BatchMode=yes",
  "-o",
  "ClearAllForwardings=yes",
  "-o",
  "PermitLocalCommand=no",
  "-o",
  "LogLevel=INFO",
  "-o",
  "ServerAliveInterval=15",
  "-o",
  "ControlMaster=no",
  "-o",
  "ControlPath=none",
  "--",
  MACHINE.target,
].join(" ");

/**
 * Each source's health, checked a moment before `now`. `filesRead` is how many
 * status files there are, and `version` the version of Agent Lookout, which the
 * other machine runs too.
 */
export function sourcesAt(now: number, filesRead: number, version: string): SourceHealth[] {
  const checkedAt = now - 1_500;
  return [
    {
      // The adapter's card on a Mac with tmux and sessions running, once one has been stopped.
      id: "claude-code",
      label: "Claude Code",
      state: "ok",
      detail:
        "Sessions are read from Claude Code's session registry and checked against its own list of sessions.",
      watching: [
        { label: "Registry folder", value: "~/.claude/sessions" },
        { label: "Registry read", value: "every 2 seconds" },
        { label: "Command", value: "claude agents --json --all" },
        { label: "Command run", value: "every 30 seconds" },
        { label: "Process check", value: "ps -o pid=,lstart= -p <pids>" },
        {
          label: "Process check run",
          value: "every 30 seconds while a session's process runs, and sooner when another appears",
        },
        {
          label: "Pane check",
          value:
            "tmux -u list-panes -a -F '#{pane_pid} #{pane_id} #{window_index} #{pane_index} #{session_name}'",
        },
        {
          label: "Pane check run",
          value:
            "every 30 seconds while a session's process runs, and sooner when another appears or a Jump finds its pane gone",
        },
        { label: "Pane parent check", value: "ps -A -o pid=,ppid=" },
        {
          label: "Pane parent check run",
          value: "with each pane check while tmux lists a pane",
        },
        { label: "Tab check", value: "ps -A -o pid=,ppid=,tty=,comm=" },
        { label: "Tab check run", value: "once for each new process, every 5 seconds at most" },
        { label: "Stop check", value: "ps -A -o pid=,ppid= and ps -o pid=,lstart= -p <pid>" },
        { label: "Stop check run", value: "when you stop a session" },
        {
          label: "Transcript read",
          value: "last message of a waiting session, and of one whose details are open",
        },
      ],
      capabilities: CLAUDE_CODE_CAPABILITIES,
      checkedAt,
    },
    {
      id: "codex",
      label: "Codex",
      state: "ok",
      detail: `Sessions are read from the files Codex saves in ~/.codex/sessions. ${CODEX_NEEDS_YOU_NOTE}`,
      watching: [
        { label: "Sessions folder", value: "~/.codex/sessions" },
        { label: "Read", value: "every 2 seconds" },
        { label: "Open-sessions folder", value: "~/.codex/thread-writer-locks" },
        { label: "Names file", value: "~/.codex/session_index.jsonl" },
        {
          label: "Last message read",
          value: "end of a session's file, while its details are open",
        },
      ],
      capabilities: CODEX_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when agy is not installed: its folder is looked for, and nothing more.
      id: "antigravity-cli",
      label: "Antigravity CLI",
      state: "unavailable",
      detail:
        "The Antigravity CLI was not found: there is no ~/.gemini/antigravity-cli folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Conversations folder", value: "~/.gemini/antigravity-cli/brain" },
        { label: "Read", value: "not found" },
        { label: "Command", value: "ps -A -o pid=,ppid=,lstart=,comm=" },
        { label: "Command run", value: "every 10 seconds at most" },
        {
          label: "Last message read",
          value: "end of a conversation's transcript, while its details are open",
        },
      ],
      capabilities: ANTIGRAVITY_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when Antigravity 2.0 is not installed: its folder is looked for, and nothing more.
      id: "antigravity-app",
      label: "Antigravity",
      state: "unavailable",
      detail:
        "Antigravity was not found: there is no ~/.gemini/antigravity folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Conversations folder", value: "~/.gemini/antigravity/brain" },
        { label: "Read", value: "not found" },
        { label: "Command", value: "ps -A -o comm=" },
        { label: "Command run", value: "every 10 seconds at most" },
        { label: "Folders file", value: "~/.gemini/antigravity/conversation_summaries.db" },
        { label: "Folders read", value: "with sqlite3, when the file changes" },
        { label: "Waits read", value: "with sqlite3, when a chat's database changes" },
        {
          label: "Last message read",
          value: "end of a chat's transcript, while its details are open",
        },
      ],
      capabilities: ANTIGRAVITY_APP_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac without Mistral Vibe: its folder is looked for, and `ps` would run only while a lease could be left behind.
      id: "mistral-vibe",
      label: "Mistral Vibe",
      state: "unavailable",
      detail:
        "Mistral Vibe was not found: there is no ~/.vibe/logs/session folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.vibe/logs/session/unified" },
        { label: "Read", value: "not found" },
        { label: "Open-sessions folder", value: "~/.vibe/logs/session/active" },
        { label: "Process check", value: "ps -o pid=,lstart= -p <pids>" },
        {
          label: "Process check run",
          value:
            "once for each lease, after a minute with nothing written or as soon as its session waits, then every 30 seconds while it waits or until ps answers",
        },
        {
          label: "Last message read",
          value: "end of a session's journal and history, while its details are open",
        },
      ],
      capabilities: MISTRAL_VIBE_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac without Gemini CLI: its two folders are looked for, and nothing more.
      id: "gemini-cli",
      label: "Gemini CLI",
      state: "unavailable",
      detail:
        "Gemini CLI was not found: there is no ~/.gemini/tmp or ~/.cache/.gemini/tmp folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.gemini/tmp" },
        { label: "Seatbelt sessions folder", value: "~/.cache/.gemini/tmp" },
        { label: "Read", value: "not found" },
        { label: "Files read", value: "chats/session-*.jsonl and .project_root in each project" },
        {
          label: "Subagent files",
          value: "chats/<session id>/*.jsonl, looked up and never opened",
        },
        { label: "Programs run", value: "None" },
        {
          label: "Last message read",
          value: "end of a session's file, while its details are open",
        },
      ],
      capabilities: GEMINI_CLI_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when OpenCode is not installed: its folder is looked for, and nothing more.
      id: "opencode",
      label: "OpenCode",
      state: "unavailable",
      detail:
        "OpenCode was not found: there is no ~/.local/share/opencode folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Data folder", value: "~/.local/share/opencode" },
        { label: "Database", value: "~/.local/share/opencode/opencode.db" },
        { label: "Read", value: "not found" },
        {
          label: "Command",
          value:
            'sqlite3 -init /dev/null -batch -json -cmd "PRAGMA trusted_schema=OFF" <database> <fixed query>',
        },
        { label: "Command run", value: "when the database changes" },
        { label: "Process check", value: "ps -A -o comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no OpenCode",
        },
        {
          label: "Last message read",
          value: "an OpenCode 1.x session's newest reply, with sqlite3, while its details are open",
        },
      ],
      capabilities: OPENCODE_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac with tmux, when Qwen Code is not installed: its folders and tmux's program are looked for, and nothing more.
      id: "qwen-code",
      label: "Qwen Code",
      state: "unavailable",
      detail:
        "Qwen Code was not found: there is no ~/.qwen/sessions or ~/.qwen/projects folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.qwen/sessions" },
        { label: "Chats folder", value: "~/.qwen/projects" },
        { label: "Read", value: "not found" },
        { label: "Process check", value: "ps -o pid=,lstart= -p <pids>" },
        {
          label: "Process check run",
          value: "every 30 seconds while a session's process runs, and sooner when another appears",
        },
        {
          label: "Pane check",
          value:
            "tmux -u list-panes -a -F '#{pane_pid} #{pane_id} #{window_index} #{pane_index} #{session_name}'",
        },
        { label: "Pane check run", value: "not run" },
        { label: "Pane parent check", value: "ps -A -o pid=,ppid=" },
        { label: "Pane parent check run", value: "not run" },
        { label: "Tab check", value: "ps -A -o pid=,ppid=,tty=,comm=" },
        { label: "Tab check run", value: "not run" },
        {
          label: "Last message read",
          value: "end of a session's chat file, while its details are open",
        },
      ],
      capabilities: QWEN_CODE_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when Hermes Agent is not installed: its folder is looked for, and nothing more.
      id: "hermes-agent",
      label: "Hermes Agent",
      state: "unavailable",
      detail:
        "Hermes Agent was not found: there is no ~/.hermes folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Hermes folder", value: "~/.hermes" },
        { label: "Profiles", value: "none found" },
        { label: "Read", value: "not found" },
        {
          label: "Command",
          value:
            'sqlite3 -init /dev/null -batch -json [-cmd ".timeout 1000"] -cmd "PRAGMA trusted_schema=OFF" <database> <fixed query>',
        },
        { label: "Command run", value: "when a database changes" },
        { label: "sqlite3 for a live -wal", value: "not needed yet" },
        { label: "Process check", value: "signal 0 to a running turn's process, every 2 seconds" },
      ],
      capabilities: HERMES_AGENT_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when Cline is not installed: its folder is looked for, and nothing more.
      id: "cline",
      label: "Cline",
      state: "unavailable",
      detail:
        "Cline was not found: there is no ~/.cline/data/sessions folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.cline/data/sessions" },
        { label: "Read", value: "not found" },
        { label: "Process check", value: "ps -o pid=,lstart= -p <pids>" },
        {
          label: "Process check run",
          value: "every 30 seconds while a session's process runs, and sooner when another appears",
        },
      ],
      capabilities: CLINE_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when Goose is not installed: its folder is looked for, and nothing more.
      id: "goose",
      label: "Goose",
      state: "unavailable",
      detail:
        "Goose was not found: there is no ~/.local/share/goose folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Data folder", value: "~/.local/share/goose" },
        { label: "Database", value: "~/.local/share/goose/sessions/sessions.db" },
        { label: "Read", value: "not found" },
        {
          label: "Command",
          value:
            'sqlite3 -init /dev/null -batch -json -cmd "PRAGMA trusted_schema=OFF" <database> <fixed query>',
        },
        { label: "Command run", value: "when the database changes" },
        { label: "Process check", value: "ps -A -o comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no Goose",
        },
      ],
      capabilities: GOOSE_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when Pi is not installed: its folder is looked for, and nothing more.
      id: "pi",
      label: "Pi",
      state: "unavailable",
      detail:
        "Pi was not found: there is no ~/.pi/agent/sessions folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.pi/agent/sessions" },
        { label: "Read", value: "not found" },
        { label: "Process check", value: "ps -A -o comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no pi",
        },
      ],
      capabilities: PI_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when Kimi Code is not installed: its folder is looked for, and nothing more.
      id: "kimi-code",
      label: "Kimi Code",
      state: "unavailable",
      detail:
        "Kimi Code was not found: there is no ~/.kimi-code folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.kimi-code/sessions" },
        { label: "Session index", value: "~/.kimi-code/session_index.jsonl" },
        { label: "Locks folder", value: "~/.kimi-code/locks/sessions" },
        { label: "Read", value: "not found" },
        { label: "Process check", value: "ps -o pid=,lstart= -p <pids>" },
        {
          label: "Process check run",
          value: "every 30 seconds while a session's process runs, and sooner when another appears",
        },
      ],
      capabilities: KIMI_CODE_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when Continue is not installed: its folder is looked for, and nothing more.
      id: "continue",
      label: "Continue",
      state: "unavailable",
      detail:
        "Continue was not found: there is no ~/.continue/sessions folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.continue/sessions" },
        { label: "Read", value: "not found" },
      ],
      capabilities: CONTINUE_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when Crush is not installed: its folder is looked for, and nothing more.
      id: "crush",
      label: "Crush",
      state: "unavailable",
      detail:
        "Crush was not found: there is no ~/.local/share/crush folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Data folder", value: "~/.local/share/crush" },
        { label: "Project list", value: "~/.local/share/crush/projects.json" },
        { label: "Projects", value: "none found" },
        { label: "Database", value: "<project>/.crush/crush.db" },
        { label: "Read", value: "not found" },
        {
          label: "Command",
          value:
            'sqlite3 -init /dev/null -batch -json -cmd "PRAGMA trusted_schema=OFF" <database> <fixed query>',
        },
        { label: "Command run", value: "when a database changes" },
        { label: "Process check", value: "ps -A -o comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no Crush",
        },
      ],
      capabilities: CRUSH_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when Kilo Code is not installed: its folder is looked for, and nothing more.
      id: "kilo-code",
      label: "Kilo Code",
      state: "unavailable",
      detail:
        "Kilo Code was not found: there is no ~/.local/share/kilo folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Data folder", value: "~/.local/share/kilo" },
        { label: "Database", value: "~/.local/share/kilo/kilo.db" },
        { label: "Read", value: "not found" },
        {
          label: "Command",
          value:
            'sqlite3 -init /dev/null -batch -json -cmd "PRAGMA trusted_schema=OFF" <database> <fixed query>',
        },
        { label: "Command run", value: "when the database changes" },
        { label: "Process check", value: "ps -A -o comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no Kilo Code",
        },
        {
          label: "Last message read",
          value: "a Kilo Code session's newest reply, with sqlite3, while its details are open",
        },
      ],
      capabilities: KILO_CODE_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when MiMo Code is not installed: its folder is looked for, and nothing more.
      id: "mimo-code",
      label: "MiMo Code",
      state: "unavailable",
      detail:
        "MiMo Code was not found: there is no ~/.local/share/mimocode folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Data folder", value: "~/.local/share/mimocode" },
        { label: "Database", value: "~/.local/share/mimocode/mimocode.db" },
        { label: "Read", value: "not found" },
        {
          label: "Command",
          value:
            'sqlite3 -init /dev/null -batch -json -cmd "PRAGMA trusted_schema=OFF" <database> <fixed query>',
        },
        { label: "Command run", value: "when the database changes" },
        { label: "Process check", value: "ps -A -o comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no MiMo Code",
        },
        {
          label: "Last message read",
          value: "a MiMo Code session's newest reply, with sqlite3, while its details are open",
        },
      ],
      capabilities: MIMO_CODE_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card when Kimchi is not installed: its folder is looked for, and nothing more.
      id: "kimchi",
      label: "Kimchi",
      state: "unavailable",
      detail:
        "Kimchi was not found: there is no ~/.config/kimchi/harness/sessions folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.config/kimchi/harness/sessions" },
        { label: "Read", value: "not found" },
        { label: "Process check", value: "ps -A -o comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no kimchi",
        },
      ],
      capabilities: KIMCHI_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac when Prime Agent is not installed: its folder is looked for, and nothing more.
      id: "prime-agent",
      label: "Prime Agent",
      state: "unavailable",
      detail:
        "Prime Agent was not found: there is no ~/.prime/agent/sessions folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.prime/agent/sessions" },
        { label: "Read", value: "not found" },
        { label: "Leases folder", value: "~/.prime/agent/session-leases" },
        { label: "Workers folder", value: "~/.prime/agent/daemon-workers" },
        { label: "Process check", value: "signal 0, and ps -o pid=,lstart=,comm= -p <pids>" },
        { label: "Process check run", value: "every 30 seconds at most, and when a lease appears" },
      ],
      capabilities: PRIME_AGENT_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac when fx is not installed: its folder is looked for, and nothing more.
      id: "fx",
      label: "fx",
      state: "unavailable",
      detail:
        "fx was not found: there is no ~/.fx/sessions/v2 folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.fx/sessions/v2" },
        { label: "Read", value: "not found" },
        { label: "Process check", value: "ps -A -o pid=,comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no fx",
        },
      ],
      capabilities: FX_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac when Unreal Agent is not installed: its folder is looked for, and nothing more.
      id: "unreal-agent",
      label: "Unreal Agent",
      state: "unavailable",
      detail:
        "Unreal Agent was not found: there is no ~/.local/state/unreal-agent/sessions folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.local/state/unreal-agent/sessions" },
        { label: "Read", value: "not found" },
        { label: "Process check", value: "ps -A -o lstart=,comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no Unreal Agent",
        },
      ],
      capabilities: UNREAL_AGENT_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac with tmux, when Autohand Code is not installed: its folders and tmux's program are looked for, and nothing more.
      id: "autohand-code",
      label: "Autohand Code",
      state: "unavailable",
      detail:
        "Autohand Code was not found: there is no ~/.autohand/sessions or ~/.autohand/active-agents folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Heartbeats folder", value: "~/.autohand/active-agents" },
        { label: "Sessions folder", value: "~/.autohand/sessions" },
        { label: "Read", value: "not found" },
        { label: "Process check", value: "signal 0 alone, every 2 seconds" },
        {
          label: "Pane check",
          value:
            "tmux -u list-panes -a -F '#{pane_pid} #{pane_id} #{window_index} #{pane_index} #{session_name}'",
        },
        { label: "Pane check run", value: "not run" },
        { label: "Pane parent check", value: "ps -A -o pid=,ppid=" },
        { label: "Pane parent check run", value: "not run" },
        { label: "Tab check", value: "ps -A -o pid=,ppid=,tty=,comm=" },
        { label: "Tab check run", value: "not run" },
      ],
      capabilities: AUTOHAND_CODE_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac when DeepSeek Harness is not installed: its sessions folder is looked for, and nothing more.
      id: "deepseek-harness",
      label: "DeepSeek Harness",
      state: "unavailable",
      detail:
        "DeepSeek Harness was not found: there is no ~/.dsh/sessions folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.dsh/sessions" },
        { label: "Read", value: "not found" },
        { label: "Zstandard", value: "node:zlib" },
        { label: "Process check", value: "ps -A -o pid=,lstart=,comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no node or DeepSeek Harness",
        },
      ],
      capabilities: DEEPSEEK_HARNESS_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac when Droid is not installed: its sessions folder is looked for, and nothing more.
      id: "droid",
      label: "Droid",
      state: "unavailable",
      detail:
        "Droid was not found: there is no ~/.factory/sessions folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.factory/sessions" },
        { label: "Read", value: "not found" },
        {
          label: "Files read",
          value:
            "The first line of each <id>.jsonl, and archivedAt from the <id>.settings.json beside it",
        },
        { label: "Process check", value: "ps -A -o comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no droid",
        },
      ],
      capabilities: DROID_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac with tmux, when Grok Build is not installed: its list, its sessions folder and tmux's program are looked for, and nothing more.
      id: "grok-build",
      label: "Grok Build",
      state: "unavailable",
      detail:
        "Grok Build was not found: there is no ~/.grok/active_sessions.json or ~/.grok/sessions folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Session list", value: "~/.grok/active_sessions.json" },
        { label: "Read", value: "not found" },
        { label: "Sessions folder", value: "~/.grok/sessions" },
        {
          label: "Event logs",
          value: "events.jsonl in each listed session's folder, when it changes",
        },
        { label: "Process IDs", value: "signal 0, every 2 seconds" },
        { label: "Process check", value: "ps -o pid=,lstart= -p <pids>" },
        {
          label: "Process check run",
          value: "every 30 seconds while a session's process runs, and sooner when another appears",
        },
        {
          label: "Pane check",
          value:
            "tmux -u list-panes -a -F '#{pane_pid} #{pane_id} #{window_index} #{pane_index} #{session_name}'",
        },
        { label: "Pane check run", value: "not run" },
        { label: "Pane parent check", value: "ps -A -o pid=,ppid=" },
        { label: "Pane parent check run", value: "not run" },
        { label: "Tab check", value: "ps -A -o pid=,ppid=,tty=,comm=" },
        { label: "Tab check run", value: "not run" },
      ],
      capabilities: GROK_BUILD_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac, when Oh My Pi is not installed: its sessions folder is looked for, and nothing more.
      id: "oh-my-pi",
      label: "Oh My Pi",
      state: "unavailable",
      detail:
        "Oh My Pi was not found: there is no ~/.omp/agent/sessions folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.omp/agent/sessions" },
        { label: "Read", value: "not found" },
        {
          label: "Files read",
          value:
            "Line 1 and line 2 of each .jsonl, the start of line 3, and its newest lines back to the newest exit, at most 8 MiB, as bytes. Only the title, line 2 and four times become text",
        },
        { label: "Process check", value: "ps -A -o pid=,lstart=,comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no omp, .omp-wrapped or bun",
        },
      ],
      capabilities: OH_MY_PI_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac, when Muse Code is not installed: its sessions folder is looked for, and nothing more.
      id: "muse-code",
      label: "Muse Code",
      state: "unavailable",
      detail:
        "Muse Code was not found: there is no ~/.local/share/muse/sessions folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.local/share/muse/sessions" },
        { label: "Read", value: "not found" },
        {
          label: "Files read",
          value:
            "session.jsonl of each session, as bytes: its first 64 KiB and its newest lines back to the newest turn's start, at most 8 MiB. Only its workspace folder and record IDs become text",
        },
        { label: "Process check", value: "ps -A -o pid=,lstart=,comm=" },
        {
          label: "Process check run",
          value:
            "every 10 seconds at most, every 2 seconds at most while sessions are written and ps shows no Muse Code program",
        },
      ],
      capabilities: MUSE_CODE_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac, when Copilot CLI is not installed: its sessions folder is looked for, and nothing more.
      id: "copilot-cli",
      label: "Copilot CLI",
      state: "unavailable",
      detail:
        "Copilot CLI was not found: there is no ~/.copilot/session-state folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.copilot/session-state" },
        { label: "Read", value: "not found" },
        {
          label: "Event logs",
          value:
            "events.jsonl of each session, as bytes, only as far as it grew: at most 8 MiB, or its first 64 KiB and last 8 MiB. Only its working folder, times and IDs become text",
        },
        {
          label: "Locks",
          value: "the names of inuse.<pid>.lock in each session's folder, by lstat, never opened",
        },
        { label: "Process IDs", value: "signal 0, every 2 seconds" },
        { label: "Process check", value: "ps -o pid=,lstart= -p <pids>" },
        {
          label: "Process check run",
          value: "every 30 seconds while a session's process runs, and sooner when another appears",
        },
      ],
      capabilities: COPILOT_CLI_CAPABILITIES,
      checkedAt,
    },
    {
      // The adapter's card on a Mac, when Kiro CLI is not installed: its folder is looked for, and nothing more.
      id: "kiro-cli",
      label: "Kiro CLI",
      state: "unavailable",
      detail:
        "Kiro CLI was not found: there is no ~/.kiro folder. Agent Lookout looks again every minute.",
      watching: [
        { label: "Sessions folder", value: "~/.kiro/sessions" },
        { label: "Read", value: "not found" },
        {
          label: "Files read",
          value:
            "session.json, .lock and the end of messages.jsonl of each V3 session; <uuid>.json, <uuid>.lock and the end of <uuid>.jsonl of each V2 one",
        },
        { label: "Process check", value: "ps -o pid=,lstart= -p <pids>" },
        {
          label: "Process check run",
          value: "every 30 seconds while a session's lock names a process that runs",
        },
      ],
      capabilities: KIRO_CLI_CAPABILITIES,
      checkedAt,
    },
    {
      id: "status-files",
      label: "Status files",
      state: "ok",
      detail:
        "Each file ending in .json in ~/.agent-lookout/sessions is one session, written by the agent it belongs to.",
      watching: [
        { label: "Folder", value: "~/.agent-lookout/sessions" },
        { label: "Read", value: "every 2 seconds" },
        { label: "Files read", value: String(filesRead) },
        { label: "Files skipped", value: "0" },
        { label: "Process check", value: "ps -o pid=,stat=,lstart= -p <pids>" },
        {
          label: "Process check run",
          value: "every 30 seconds while a file's process runs, and sooner when another appears",
        },
      ],
      capabilities: STATUS_FILE_CAPABILITIES,
      checkedAt,
    },
    {
      id: remoteSourceId(MACHINE.name),
      label: MACHINE.name,
      machine: MACHINE.name,
      state: "ok",
      detail: `Sessions are read from Agent Lookout ${version} on ${MACHINE.name}, through ssh to ${MACHINE.target}. Jump, Stop, Allow and Deny act on this computer only.`,
      watching: [
        { label: "Connects to", value: MACHINE.target },
        { label: "Command", value: MACHINE_COMMAND },
        { label: "Asks for", value: "/api/health and /api/sessions" },
        { label: "Read", value: "every 2 seconds" },
        { label: "Agent Lookout there", value: version },
        { label: "Claude Code there", value: "Watching" },
        { label: "Codex there", value: "Not found" },
        { label: "Antigravity CLI there", value: "Not found" },
        { label: "Antigravity there", value: "Not found" },
        { label: "Mistral Vibe there", value: "Not found" },
        { label: "Gemini CLI there", value: "Not found" },
        { label: "OpenCode there", value: "Not found" },
        { label: "Qwen Code there", value: "Not found" },
        { label: "Hermes Agent there", value: "Not found" },
        { label: "Cline there", value: "Not found" },
        { label: "Goose there", value: "Not found" },
        { label: "Pi there", value: "Not found" },
        { label: "Kimi Code there", value: "Not found" },
        { label: "Continue there", value: "Not found" },
        { label: "Crush there", value: "Not found" },
        { label: "Kilo Code there", value: "Not found" },
        { label: "MiMo Code there", value: "Not found" },
        { label: "Kimchi there", value: "Not found" },
        { label: "Prime Agent there", value: "Not found" },
        { label: "fx there", value: "Not found" },
        { label: "Unreal Agent there", value: "Not found" },
        { label: "Autohand Code there", value: "Not found" },
        { label: "DeepSeek Harness there", value: "Not found" },
        { label: "Droid there", value: "Not found" },
        { label: "Grok Build there", value: "Not found" },
        { label: "Oh My Pi there", value: "Not found" },
        { label: "Muse Code there", value: "Not found" },
        { label: "Copilot CLI there", value: "Not found" },
        { label: "Kiro CLI there", value: "Not found" },
        { label: "Status files there", value: "Not set up" },
      ],
      agents: [{ label: "Claude Code", capabilities: CLAUDE_CODE_THERE_CAPABILITIES }],
      checkedAt,
    },
  ];
}
