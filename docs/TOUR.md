# A tour of Agent Lookout

This tour walks through the whole project in plain language: what each part does, where its code is, which issue asked for it, and why it works the way it does. It is for a new contributor, and for anyone coming back to a part they have not read in a while.

## What Agent Lookout is

Agent Lookout is a control panel for AI agent sessions that are already running on your computer. It finds Claude Code, Codex, Antigravity, Antigravity CLI, Mistral Vibe, Gemini CLI, OpenCode, Qwen Code, Hermes Agent, Cline, Goose, Pi, Kimi Code, Continue, Crush, Kilo Code, MiMo Code, Kimchi, Prime Agent, fx, Unreal Agent, Autohand Code, DeepSeek Harness, Droid, Grok Build, Oh My Pi, Muse Code, Copilot CLI and Kiro CLI sessions where those tools already keep them, plus any agent that writes a small status file. It works out whether each one is working, idle, finished, failed or waiting for you, and shows them all on one page.

It starts no agent and installs nothing into one. By default it sends nothing off the computer. The one exception is the Mac app's daily check on GitHub for a newer version, which Settings turns off. It can act on a session, but only when you ask: bring its tab forward, stop it, or answer its permission prompt.

You can see it in four places:

- a browser tab, served by `npx agent-lookout`
- the Mac app
- the terminal, with `agent-lookout status`
- another agent, through `agent-lookout mcp`

## How to read this tour

- The tour follows a session's data. First how sessions are found, then how they are served, where you see them, how you are told, how you act on them, and last how the project is built and shipped.
- Each part says what it does, where its code is, where it came from and why it works that way. Each ends with things you would not guess.
- An issue number such as #57 is an issue or pull request on GitHub: `https://github.com/Olanetsoft/agent-lookout/issues/57`. A short hash such as `f5d196f` is a commit, so `git show f5d196f` shows it. A release such as 0.2.5 is a heading in [CHANGELOG.md](../CHANGELOG.md).
- Paths are from the repository root, unless a part says otherwise.
- The tour describes the code just after 0.2.9, on 8 October 2026.
- It explains why. For every detail, read [ARCHITECTURE.md](ARCHITECTURE.md). For every route, read [API.md](API.md). For how a person uses Agent Lookout, read [GUIDE.md](GUIDE.md).

## The whole picture

```mermaid
flowchart LR
  subgraph tools["Agent tools on this computer"]
    cc["Claude Code<br/>~/.claude/sessions<br/>claude agents --json --all"]
    cx["Codex<br/>~/.codex session files"]
    ag["Antigravity CLI<br/>~/.gemini/antigravity-cli, ps"]
    aa["Antigravity<br/>~/.gemini/antigravity, ps, sqlite3"]
    mv["Mistral Vibe<br/>~/.vibe/logs/session"]
    gc["Gemini CLI<br/>~/.gemini/tmp and ~/.cache/.gemini/tmp session files"]
    oc["OpenCode<br/>~/.local/share/opencode, sqlite3, ps"]
    qw["Qwen Code<br/>~/.qwen sessions and chat files"]
    ha["Hermes Agent<br/>~/.hermes state.db, sqlite3"]
    cl["Cline<br/>~/.cline/data/sessions manifests"]
    gs["Goose<br/>~/.local/share/goose sessions.db, sqlite3, ps"]
    pi["Pi<br/>~/.pi/agent/sessions files, ps"]
    kc["Kimi Code<br/>~/.kimi-code index, locks, state.json, wire.jsonl"]
    cn["Continue<br/>~/.continue/sessions list"]
    cr["Crush<br/>~/.local/share/crush projects.json, each .crush/crush.db, sqlite3, ps"]
    kl["Kilo Code<br/>~/.local/share/kilo/kilo.db, sqlite3, ps"]
    mm["MiMo Code<br/>~/.local/share/mimocode/mimocode.db, sqlite3, ps"]
    km["Kimchi<br/>~/.config/kimchi/harness/sessions files, ps"]
    pa["Prime Agent<br/>~/.prime/agent sessions, leases, journals, ps"]
    fx["fx<br/>~/.fx/sessions/v2 logs, ps"]
    ua["Unreal Agent<br/>~/.local/state/unreal-agent/sessions files, ps"]
    ah["Autohand Code<br/>~/.autohand heartbeats, metadata.json"]
    ds["DeepSeek Harness<br/>~/.dsh/sessions logs, node:zlib, ps"]
    dr["Droid<br/>~/.factory/sessions first lines, ps"]
    gb["Grok Build<br/>~/.grok list, event logs, ps"]
    op["Oh My Pi<br/>~/.omp/agent/sessions files, ps"]
    mc["Muse Code<br/>~/.local/share/muse/sessions logs, ps"]
    cp["Copilot CLI<br/>~/.copilot/session-state event logs, locks, ps"]
    kr["Kiro CLI<br/>~/.kiro/sessions headers, locks, logs, ps"]
    sf["Your own agents<br/>~/.agent-lookout/sessions"]
  end
  remote["Agent Lookout on another machine<br/>over your ssh"]
  plugin["Claude Code plugin hook"]
  subgraph collector["Collector, src/collector/"]
    adapters["Adapters, one per tool"]
    poller["Poller, every 2 s"]
    snap["Snapshot, events, history"]
    api["Local API, handler.ts"]
    held["Held permission requests"]
  end
  cc --> adapters
  cx --> adapters
  ag --> adapters
  aa --> adapters
  mv --> adapters
  gc --> adapters
  oc --> adapters
  qw --> adapters
  ha --> adapters
  cl --> adapters
  gs --> adapters
  pi --> adapters
  kc --> adapters
  cn --> adapters
  cr --> adapters
  kl --> adapters
  mm --> adapters
  km --> adapters
  pa --> adapters
  fx --> adapters
  ua --> adapters
  ah --> adapters
  ds --> adapters
  dr --> adapters
  gb --> adapters
  op --> adapters
  mc --> adapters
  cp --> adapters
  kr --> adapters
  sf --> adapters
  remote --> adapters
  plugin -->|"Unix socket"| held
  adapters --> poller --> snap --> api
  held --> api
  api --> page["Dashboard in a browser tab"]
  api --> mac["Mac app window"]
  api --> status["agent-lookout status"]
  api --> mcp["agent-lookout mcp"]
  snap --> channels["Notifications: osascript or the Mac app,<br/>email, webhook, ntfy, Pushover"]
```

The collector is Node code. One adapter per agent tool reads that tool's files, and sometimes runs one of its programs. The poller asks every adapter every two seconds and turns the answers into one snapshot. The snapshot feeds the local API, the notifications and the history. The dashboard is a React page that reads the API. The Mac app runs the same collector and the same page inside one app. `src/core/` holds the rules both halves share, with no Node and no DOM code.

## How sessions are found

Agent Lookout finds sessions by reading what each agent tool already keeps on disk. For Claude Code it also runs one listing command that Claude Code documents. Nothing in this part writes to a tool's files. [PRIVACY.md](../PRIVACY.md) lists every file and command named here.

### The poller

**What it does.** `createPoller` in `src/collector/poller.ts` asks every adapter for its sessions every 2 seconds (`POLL_INTERVAL_MS`). It makes a `SessionsSnapshot`, works out what changed since the last poll, records the changes as events and adds a point to the history behind the charts. `createCollector` in `src/collector/collector.ts` builds the thirty local adapters (Claude Code, Codex, the Antigravity CLI, Antigravity, Mistral Vibe, Gemini CLI, OpenCode, Qwen Code, Hermes Agent, Cline, Goose, Pi, Kimi Code, Continue, Crush, Kilo Code, MiMo Code, Kimchi, Prime Agent, fx, Unreal Agent, Autohand Code, DeepSeek Harness, Droid, Grok Build, Oh My Pi, Muse Code, Copilot CLI, Kiro CLI and status files), adds one adapter for each other machine, and hands them all to the poller.

**Where it came from.** It was in the first commit, 042ec3e, on 4 October 2026. Later work added reading history back after a restart (#21), an idle time you can set (#12), marking a wait Agent Lookout answered (#9, #11) and other machines over SSH (#57).

**How a poll goes, and why.**

- Polls never overlap. If the last poll is still running, the next tick does nothing (`pollOnce`).
- Each adapter gets 15 seconds (`POLL_DEADLINE_MS`). One that takes longer shows as an error, "has not answered for N seconds", and is not asked again until it answers. The next poll uses its late answer. This is for a stuck read, such as a home folder on a network drive that went away. Asking again every 2 seconds would pile up reads that never end.
- An adapter's `poll()` promises never to throw. `pollSafely` catches it if one does anyway, so one broken adapter cannot stop the others.
- Before the snapshot is made, an `annotate` step adds each session's git branch. Events are worked out from the sessions as the adapters gave them, so a branch change is not an event.
- Events come from `diffSessions` in `src/core/sessions/diff.ts`: a session appeared, changed status or ended. Arriving at needs-you is a warning, arriving at failed is critical, and the rest are advisory (`severityFor`).
- The first good poll of each source is a baseline and makes no events, because those sessions were already running. After a restart with history on disk, `resume` hands the poller the kept events. The first poll is compared with them instead, so a change made while Agent Lookout was stopped still shows up (#21). A part of a source that poll did not read, which its health names in `notRead`, such as a Hermes Agent profile or a Crush project that could not be read, is left out of that compare and compared at the first poll that reads it instead (#304, #306). A way of reading's baseline makes no events either, with one exception: `waitMoves` in `src/core/sessions/diff.ts` reports a wait that ends or begins again on any poll, so a wait that ends when its agent closes does not run on in Waits (#190). Only the way that last listed a session in a wait ends it by no longer listing it. Left out by any other way, or on a source that turned unavailable, the session gets no event, since absence proves nothing: `followWaits` notes where it was lost, and Waits stops there (#255).
- Each poll is compared only with the last poll read the same way, its `basis`, and another machine's source in parts, each of its sources there by the way that machine read it (`readWays`). An adapter that falls back to another way of reading sees slightly different sessions, and comparing the two would announce sessions ending and appearing that never did. `withoutRepeats` drops a change the log already holds.
- A history point is added only when no source that answered before has stopped answering (`measuredEverySource`). Otherwise a failed read would draw a dip in the chart that never happened.
- `staleBy` works out `stale` again at the poll's moment, with the idle time in force, whatever the adapter said. `sortSessions` then puts needs-you first.
- Until the first poll ends, `getSnapshot` answers with every source `searching` and the adapter's `lookingIn` sentence, so the page can say where it is looking.
- The baselines it keeps hold no `waitingText` and no `ask` (`withoutWaitingText`). Both belong to a wait and must not outlive it.

The event store keeps the last 1,000 events (`EVENT_CAPACITY` in `src/collector/eventStore.ts`). The history store keeps the last 10,800 points, six hours at one every 2 seconds (`HISTORY_CAPACITY` in `src/collector/historyStore.ts`).

### The session model and its statuses

**Where.** `src/core/sessions/session.ts` defines what every adapter produces, and what the dashboard, `agent-lookout status` and the MCP server read. Fields may be added. Existing fields are never renamed or removed, because older pages, the command, the MCP server and another machine's Agent Lookout all read them.

**A session** has:

- an `id` that stays the same from poll to poll, and begins with the source: `claude-code:<session id>`, `codex:<thread id>`, `antigravity-cli:<conversation id>`, `antigravity-app:<conversation id>`, `mistral-vibe:<session id>`, `gemini-cli:<session id>.<hash of its project folder>`, with `.seatbelt` after it for a session in `~/.cache/.gemini`, `opencode:<session id>`, `qwen-code:<session id>`, `hermes-agent:<profile>/<session id>`, `cline:<session id>`, `goose:<session id>`, `pi:<session id>`, `kimi-code:<session id>`, `continue:<session id>`, `crush:<hash of its folder>/<session id>`, `kilo-code:<session id>`, `mimo-code:<session id>`, `status-files:<file name>`, or `remote:<machine>:…` for another machine
- its `source`, the app it runs in (`surface`) and a `name`
- its folder, `cwd`, and `project`, the folder's last part (`projectOf` in `src/core/sessions/project.ts`)
- a `status`, and when it started and last changed status (`startedAt`, `statusSince`)
- optional fields for what only some sources know: `pid` and `alive`, `lastWriteAt` for Quiet for (#48), `tokens` (#55), `tokensNotRead` (#189), `waitingText`, `jump`, `stop`, `ask` and `git`

**Six statuses**, in the order the list shows them: `needs-you`, `working`, `idle`, `finished`, `failed` and `unknown` (`SESSION_STATUSES`). A session that needs you also has a `waitingReason`, which is `permission`, `question` or `other`, and the tool's own words in `waitingDetail`.

One rule matters more than it looks: `statusSince` must not move while a session keeps needing you. A later time on a session that is still waiting reads as a new wait, which means a second notification.

**Mapping.** Each tool's own words become these six in a pure function under `src/core/mapping/`: `claudeCodeMapping.ts`, `codexMapping.ts`, `antigravityMapping.ts` (with `antigravityLiveness.ts` and `antigravityLog.ts`), `mistralVibeMapping.ts`, `geminiCliMapping.ts`, `opencode/opencodeMapping.ts` (with `opencode/opencode2Mapping.ts`, and for Kilo Code and MiMo Code too), `qwen-code/qwenCodeMapping.ts`, `hermes-agent/hermesAgentMapping.ts`, `cline/clineMapping.ts`, `goose/gooseMapping.ts`, `pi/piMapping.ts` (for Kimchi too), `prime-agent/primeAgentMapping.ts`, `fx/fxMapping.ts`, `unreal-agent/unrealAgentMapping.ts`, `autohand-code/autohandCodeMapping.ts`, `deepseek-harness/deepseekHarnessMapping.ts`, `droid/droidMapping.ts`, `grok-build/grokBuildMapping.ts`, `kimi-code/kimiCodeMapping.ts`, `crush/crushMapping.ts` and `statusFileMapping.ts`. Continue has none, as no state of its is read, and every session of its is `unknown`. A word a mapping does not know becomes `unknown`, never a guess. A status a tool does not record is never shown. Codex never writes that it waits for approval, so a Codex session is never `needs-you`.

**Times from other tools.** Every time read from another tool goes through `plausibleTime` in `src/core/time.ts`. A time before 2020, or more than a minute ahead of the clock, is taken as unknown, so nothing shows as idle since 1970.

**Source health.** With its sessions, each adapter returns a `SourceHealth`. Its state is one of:

- `ok`
- `searching`
- `unavailable`: the tool is not on this computer
- `not-set-up`: nothing to read until the person sets it up
- `error`

It also carries a plain-language `detail`, the `watching` rows the Sources cards show (what is read or run, and how often), an optional `advice`, the `basis`, and the `capabilities` described below.

### Staleness, and how long an ended session stays

`isStale` in `src/core/sessions/staleness.ts` marks a session stale once it has been idle for 24 hours (`STALE_THRESHOLD_MS`). Only an idle session whose source says when it became idle can be stale. A start time days ago says nothing about when the session last worked.

The idle rule in Settings (#12) changes the threshold, through `staleAfterMs` in `src/core/time-rules/timeRules.ts`. Stale sessions are left out of the Idle count and its chart. They are what Left running offers to end: the sessions a closed VS Code tab leaves running (#6).

A session that is over leaves the list after a day. `FINISHED_RETENTION_MS` and `isWithinRetention` in `src/core/sessions/retention.ts` hold the 24 hours. Each adapter applies it in its own way, because each knows "over" differently:

- Claude Code counts a finished background job from when it was first seen over (`finishedJobs.ts`).
- Codex counts from the session file's last line.
- Status files count from the file's status time, or its last write.
- The Antigravity CLI lists a conversation whose transcript, or that of one it started, was written in the last day, or that an agy program may still have open, and leaves out one another conversation started, unless an agy program running was started with it.
- Antigravity lists a chat whose transcript, or that of one it started, was written in the last day, and leaves out one another chat started.
- Mistral Vibe lists a session Vibe wrote to in the last day, or one a Vibe program has held for 30 seconds.
- Gemini CLI lists a session last active in the last day, by the times inside its file.
- OpenCode lists a root session anything of which was written in the last day, by the times in its rows.
- Qwen Code counts a closed session from the poll that found it closed, or, for a record a crash left behind, from when its chat file was last written (`finishedSessions.ts`).
- Hermes Agent lists a conversation anything of which was written in the last day, by the times in its rows.
- Cline first lists a session whose manifest was written in the last day, unless the desktop app imported it and it was never resumed, keeps it for a day after its manifest or, while that says it is open, its messages file was last written, and keeps one that works or waits for as long as its process runs.
- Goose lists a session for a day after Goose last wrote it.
- Pi lists a session for a day after its file was last written.
- Kimi Code lists a session for a day after its `state.json` was last written, and for as long as a process that runs holds its lock or last held it.
- Continue lists a session for a day after its file was last written.
- Crush lists a session for a day after Crush last wrote it.
- Kilo Code lists a root session as OpenCode does, for a day after anything of it was written.
- MiMo Code does the same, counting a write of a subagent of it that is still at work.
- Kimchi lists a session as Pi does, for a day after its file was last written.
- Prime Agent lists a session as Pi does, for a day after its file was last written.
- fx lists a session for a day after its log was last written, when the newest time read from it is in that day too, and leaves a subagent's session out.
- Unreal Agent lists a session for a day after its file was last written.
- Autohand Code lists a session while it has a fresh heartbeat, and for a day after its heartbeat or its `metadata.json` was last written. A session with no folder in `sessions`, as of a run with `--ephemeral`, and a copy of another tool's session never resumed are left out.
- DeepSeek Harness lists a session for a day after its log was last written, of format 4 alone. A subagent's session is not listed, and counts for its own.
- Droid lists a session as Pi does, for a day after its file was last written, and leaves out an archived one and a file with nothing after its first line.
- Grok Build lists each session its terminal app lists, one a crash left listed as finished for a day after its end, and one it lists no more, as after `/new`, while its process runs and for a day after it ends.
- Oh My Pi lists each session whose file was written in the last day and has a line that says what it does, the newest 200.
- Muse Code lists each session whose log was written in the last day and holds a turn's start, the newest 200, and one that needs you however old.
- Copilot CLI lists each session whose event log or folder changed in the last day, the newest 200, and one that was open or needed you at the last poll however old. A session with no event log yet, before its first message, is not listed.
- Kiro CLI lists each session of its V3 and V2 stores while its lock names a process that runs, and for a day after it was last written or last seen open, and leaves a subagent's session out.

### Branches and pull requests

**What it does.** Each session shows the git branch, or the commit, its folder has checked out (#49). With pull requests turned on, it also shows that branch's pull request and its checks (#51).

**Where the code is.**

- `createBranchFinder` in `src/collector/git/branchFinder.ts` reads the `.git` files of each session's folder itself. It never runs git and never writes. It reads a folder's `HEAD` again at most every 10 seconds (`BRANCH_READ_MS`). It came in 5bc0718 on 5 October.
- `repositoryOf` in `src/collector/git/repository.ts` tells which worktrees belong to one repository, for the Repos layout (eae01a7).
- With `AGENT_LOOKOUT_PULL_REQUESTS=on`, `createPullRequestFinder` in `src/collector/github/pullRequestFinder.ts` asks the person's own `gh` for each branch's pull request (`src/collector/github/gh.ts`), at most every 2 minutes (`PULL_REQUEST_CHECK_MS`). It came in 1208b36, out in 0.2.4.

**Why.** Several sessions often run in worktrees of one repository, and folder names do not say which. Pull requests are off by default because `gh` asks GitHub, and by default Agent Lookout sends nothing anywhere.

### Claude Code

**Where.** `src/collector/adapters/claude-code/`, with the status mapping in `src/core/mapping/claudeCodeMapping.ts`. It was in the first commit. [The Claude Code adapter](ARCHITECTURE.md#the-claude-code-adapter) in ARCHITECTURE.md has every detail.

**It reads two places, and here is why.**

1. **The session registry**, `~/.claude/sessions/<pid>.json`: one small file per running session, read on every poll (`registry.ts`). Reading it starts no process and sends nothing anywhere. It also gives two things the command does not: the app a session runs in, and when its status last changed. But it is undocumented, so every field is optional and a bad file is skipped. Only names ending in `.json` are read, and links are not followed, so the `.key` files beside them are never opened. A file that parsed last time and does not now was probably caught half written, so its last reading stands for one poll (9188714).
2. **`claude agents --json --all`**, the listing Claude Code documents for other tools (`feed.ts`). It runs on the first poll and every 30 seconds after that (`FEED_INTERVAL_MS`). It runs seldom on purpose: each run starts Claude Code's own program, which costs CPU and may contact Anthropic. `feedEnvironment` sets two variables to cut that program's own traffic and stop it updating itself. `childEnvironment` in `src/collector/processes/childEnvironment.ts` first removes every `AGENT_LOOKOUT_*` setting, so `claude` never sees a password or token of Agent Lookout's. `AGENT_LOOKOUT_CLAUDE_FEED=off` stops the command for good.

**The command's answer wins.**

- It supplies the background jobs that finished or failed and have no process left. The registry has no file for them.
- It supplies the `state` of a background job whose process is idle, which the registry file does not hold, while the file has said idle since before the command was asked (`jobStateOf`).
- A registry session the command did not list is dropped, unless it started in the last 10 seconds (`NEW_SESSION_GRACE_MS`). So is a second process of a session it lists under another live one's.
- The registry is not trusted when the command lists a running session the registry lacks, when a registry status is one the mapping does not know, or when the folder cannot be read. Sessions then come from the command, run every 5 seconds (`FEED_FALLBACK_INTERVAL_MS`) until the two agree.
- When the command is missing or fails, the registry is used alone, and the card says so. When neither works, the source is `unavailable`.

Those are the adapter's three bases: `registry+feed`, `feed` and `registry`.

**Reading the command's output.** Shell wrappers can print around the list, and some of what they print is valid JSON too. `pickSessionList` takes the first array that holds something that reads as a session. An array in which nothing reads as a session is never taken as "no sessions", because that would announce every session as ended. A Claude Code older than 2.1.169 does not know `--all`. The adapter then asks without it, and tries `--all` again after ten reads (`RETRY_ALL_AFTER_READS`).

**Finding the program.** `findBinary.ts` looks on `PATH`, then in fixed places such as `~/.local/bin` and `/opt/homebrew/bin`, because an app started from the Finder does not get the shell's `PATH`. On Windows it runs `claude.exe` directly, never a `.cmd`, which would need a shell (#22). `runProgram` starts it with no shell, stdin closed and a 5-second timeout.

**Leftover files.** A registry file can outlive a crashed session. The adapter checks that the process exists (`isProcessAlive`). It also asks `ps` when the process started, to catch a process ID that has since gone to another program (`createProcessStartCheck` in `src/collector/processes/processStart.ts`). This is not done on Windows, where Claude Code records no start time.

**Two processes on one session.** Each has a registry file. `uniqueById` makes them one row: the copy that needs you, then one that works, then the rest, the newest first. Jump, Stop and an answer act on that copy's process. A request held for the other is kept, and shown when that copy is.

**Statuses.**

- `busy`, and the registry's `shell`, are working. `waiting` is needs-you. `idle` is idle.
- A background job's `state` adds `blocked` (needs-you), `done` and `stopped` (finished) and `failed`. A live busy or waiting wins over the state. A live idle gives way to a state that says more.
- `waitingFor` gives the reason: `permission prompt` is permission, and `input needed` is question.
- Only the kinds `interactive` and `bg` are sessions. `daemon` and `daemon-worker` are Claude Code's helpers (`isClaudeCodeSessionKind`).
- The app comes from `entrypoint`, and only a VS Code session gets a link (`claudeCodeOpenLink`).

**When the command reads differently.** The command's answer can be a few seconds behind the registry. `sessionFromFeed` takes the registry's status time only when both say the same status. Otherwise a waiting session's time would move and read as a new wait (7944618).

**Pointing it at another folder.** Claude Code's own `CLAUDE_CONFIG_DIR`, set where Agent Lookout starts, moves the one folder it reads, as it moves what `claude` lists (`claudeHomeFor`). `AGENT_LOOKOUT_CLAUDE_HOME` wins over it and, on its own, stops the command running. `claude` would list the usual folder's sessions, and Agent Lookout pointing it elsewhere with `CLAUDE_CONFIG_DIR` would make it write account details there. Set `AGENT_LOOKOUT_CLAUDE_BIN` as well to run the program it names.

**Transcripts are read only when needed.** A transcript holds everything a session said, so no poll reads one for its own sake.

- For a session that needs you, and only then, `transcript/waitingTexts.ts` reads the last 256 KB of `~/.claude/projects/<folder>/<session id>.jsonl`. The folder is the session's folder with every character that is not a letter or digit made a `-`. `lastAsk.ts` turns the newest tool use with no result into one line, such as `Run: npm test` (#56). A parse that fails gives no text, never a guess. Nor does a wait that something else may be asking in: a background agent, another tool of the same message, or a second process with the session open. The file is read again only when it changes, and everything kept is dropped on the first poll the session is not waiting. Where the text may go is under [What is never sent](#what-is-never-sent).
- What a session last said is read only when a page asks for it. [A session's last message](#a-sessions-last-message) covers it.
- `AGENT_LOOKOUT_WAITING_TEXT=off` stops any transcript being opened.

**What it hands on.** On each poll it gives its live process IDs to the tmux pane finder and the Terminal tab finder, which also notes the editor a VS Code session runs under, for [Jump](#jump). It also tells the stop routes what each session would be stopped by, for [Stop](#stop-and-clean-up).

### Codex

**Where.** `src/collector/adapters/codex/`, with the status mapping in `src/core/mapping/codexMapping.ts`. [adapters/codex.md](adapters/codex.md) is the full reference. It came from #14 and was in the first commit.

**Why it reads files alone.** Codex documents no listing a passive reader can use. Its app server writes to Codex's folder when it starts, and its hooks need the person to edit Codex's config. So the adapter runs no program. It reads three undocumented things under `~/.codex`, or `CODEX_HOME`, or `AGENT_LOOKOUT_CODEX_HOME`:

- **The session files**, which Codex calls rollouts: `sessions/YYYY/MM/DD/rollout-*.jsonl`. On each poll, `rollouts.ts` lists only today's and yesterday's folders. A file once found is kept past them while it is written to within a day or its session is open (`tracked` in `index.ts`). It lists every folder on the first poll, and then only while a session Codex has open is not found, and then at most every 30 seconds (`INDEX_REFRESH_MS`), or after 5 seconds for a session Codex has only just opened (`INDEX_PROMPT_REFRESH_MS`). `rolloutFile.ts` reads the first `session_meta` line, the last line that says a turn started or ended, and the newest `token_count` line. It reads within 2 MiB of the start and 8 MiB of the end, and after that only what was added. What a session last said is read from the end of the same file only when it is asked for (`lastMessages.ts`), as [A session's last message](#a-sessions-last-message) says.
- **The lock folder** `thread-writer-locks/`, listed and never opened, for which sessions a Codex program has open (`writerLocks.ts`).
- **`session_index.jsonl`**, for the names of sessions (`sessionIndex.ts`).

Every file is opened by `openRegularFile` in `src/collector/files/readOnlyIo.ts`, so a link, a pipe or a folder is never read.

**Statuses.** A turn under way is working. A turn that is over is idle. A session whose lock has gone is finished. Codex does not write approval waits to its files, so a Codex session waiting for approval shows as working, never needs-you. Quiet for (#48) is there largely for this: it says how long the file has gone unwritten. A Codex older than 0.155 keeps no locks (`WRITER_LOCKS_SINCE`), so its sessions never show as finished. While the lock folder cannot be listed, the basis is `files-without-locks`, so a poll without locks is not compared with one that had them.

**Other details.**

- A session is listed while its lock exists, and for 24 hours after its last line.
- Subagents and Codex's own internal threads are left out. A subagent's writes still count toward its parent's `lastWriteAt`, because a parent waiting on subagents writes nothing itself.
- When Codex is not installed, the source is `unavailable`, and the folder is looked for again once a minute with one `stat` (`RECHECK_MS`).
- The token counts of the newest reply came with #83, the first part of #55.
- A name that is the first prompt, whole or cut with `…`, as Codex 0.170 and later make one when their model gives no title, is passed over. The two are compared as bytes in the start of the file, read again when the name changes, with the prompt cut to its first 2,000 characters as Codex cuts it, with HTML tags and comments, whitespace and every ASCII character but a letter left out, or fewer when that leaves nothing of the prompt, along with the prompt's code fence lines, paired as CommonMark pairs them, and, in a second comparison, its list markers, and again in copies with more of what Codex takes out or changes left out or undone, such as HTML blocks, links' addresses and entities. A name cut with `…` after 58 or 59 characters, as Codex cuts one, is passed over too when its letters come in order in the prompt (`firstPrompt.ts`, #410).

**How sure it is.** The adapter notes say it was checked against Codex's source at `rust-v0.160.0` and against the Codex desktop app, but not yet against the Codex CLI or the IDE extension.

### The Antigravity CLI

**Where.** `src/collector/adapters/antigravity/cli/`, with the readers it shares with Antigravity in `shared/`. Three files in `src/core/mapping/` hold its rules: `antigravityMapping.ts` (the status from the last step), `antigravityLiveness.ts` (which conversations may be open) and `antigravityLog.ts` (what a program's log says). [adapters/antigravity.md](adapters/antigravity.md) is the full reference. It covers the CLI, `agy`, and in a part of its own Antigravity 2.0, the desktop app, but not the Antigravity IDE.

**Where it came from.** Someone asked whether Agent Lookout works with Antigravity (#69). The research for #45 found that `agy` is the Antigravity CLI's command. Transcripts came in 915992d, and needs-you, titles and folders in ce2337e, both on 7 October. Reading the line agy 1.3.1 writes when you answer came in 5f8496e on 8 October. It first shipped in 0.2.8.

**Why files and `ps`.** agy's hooks and its status line each need a change to its settings. Its SQLite databases hold prompt text, and would need a SQLite library. `agy` itself lists its conversations only to an editor that runs it, and running it signs in. So the adapter reads files under `~/.gemini/antigravity-cli`, or `AGENT_LOOKOUT_ANTIGRAVITY_HOME`, and asks `ps`.

**The pieces.**

- `conversations.ts` lists `brain/` and `conversations/` and looks up three modified times for each conversation. It never opens a database.
- `subagents.ts` tells a subagent's or swarm worker's conversation by name alone (#440): another conversation's `.system_generated/subagents/` holds a file `<id>.json`, which is never opened. Such a conversation has no row. What it writes counts as a write of the one it comes from (`rowsOf` in `conversations.ts`), so a coordinator stays listed and open while its workers work.
- `transcriptFile.ts` reads the end of `brain/<id>/.system_generated/logs/transcript.jsonl`. It keeps four fields of a step, and three token counts of the newest reply, and drops the content at once. agy rewrites the file when it compacts a conversation. That is noticed, and the file is read afresh.
- `antigravityMapping.ts` turns the last step into a status. A prompt, a tool, or a reply that asks for a tool is working. A reply that asks for none is idle. An error step agy writes, or a failed reply, is failed.
- `agyProcesses.ts` asks `ps` which agy programs run, at most every 10 seconds (`PROCESS_CHECK_MS`). It asks sooner, after 2 seconds (`PROMPT_PROCESS_CHECK_MS`), when a conversation that no known agy program could have open is written after the last ask, or up to 2 seconds before. It reads the command line only of an agy program it has not seen before.
- `antigravityLiveness.ts` holds a conversation open while any running agy program could have it: one the program names with `--conversation`, `--resume` or `-r`, one written since the program started, or one written since `ps` was last asked, or up to 2 seconds before. Only a conversation no program could have open is finished. This errs towards open: one agy left open all day holds every conversation it wrote to.
- `agyLogs.ts` ties each running program to its own log in `log/`, by the start time in the log's name. A log that a program started with `--remote-agent` may have written is tied to none. An editor's `agy acp` logs elsewhere, so it is given none and its approvals are not seen (#439). `antigravityLog.ts` keeps only the folder, the conversation opened, and an approval asked for and not yet answered. The transcript never records an approval wait, but the log does. So a session needs you while the log says agy asked, and the transcript has no step yet after the one that waits (`waitsForApproval`).
- `annotations.ts` reads the title agy gives a conversation, from `annotations/<id>.pbtxt`.
- `lastMessages.ts` reads what a session last said, the `content` of its newest reply, from the end of the same transcript, only when it is asked for, as [A session's last message](#a-sessions-last-message) says. No poll reads it.
- `cli/otherFolders.ts` checks whether the Antigravity IDE's folder is beside the CLI's, with one `lstat`, at most once a minute, so the card can say it is there and not read yet (#100). It opens nothing in it. Antigravity 2.0's folder has a source of its own, in `app/`, which shares the CLI's readers in `shared/`.

**Bases.** `files` is the usual one. `files-without-processes` is used when `ps` cannot be asked, as on Windows. `files-unmatched` is used while an agy program runs that could have any conversation open. In both of the last two, no conversation is shown as finished, so the poller keeps them apart.

**How sure it is.** It was written from agy 1.3.1's program and documentation, then checked against one real conversation that waited for approval. The card says so (`UNCHECKED_NOTE`). The adapter notes list what is not yet checked, such as `/resume`, a denied prompt and the records of subagents, which come from agy's changelog and open-source readers of its files.

### Mistral Vibe

**Where.** `src/collector/adapters/mistral-vibe/`, with its rules in `src/core/mapping/mistral-vibe/mistralVibeMapping.ts`. [adapters/mistral-vibe.md](adapters/mistral-vibe.md) is its reference.

**Where it came from.** #70 asked for Mistral Vibe. Vibe 2.26.0 made its unified engine the default, which keeps each session as a store of its own under `~/.vibe/logs/session/unified/`.

**Why files.** Vibe documents no listing of its sessions for another program: `--resume` is a picker for a person. So the adapter reads the files Vibe's own list is built from, and runs no Vibe program.

**The pieces.**

- `leases.ts` lists `active/` and reads the `<id>.lock.json` beside each `<id>.lock`, for the process that holds the session. It never opens a lock: Vibe's own programs try the lock, and this adapter takes a lease as held while its process exists. On a Mac, once a session has gone a minute with nothing written, and while it waits, `index.ts` asks `ps` when the lease's process started, so that a pid given to another program holds no session open (#258).
- `stores.ts` reads `CURRENT` when it changes, and the manifest, public state and runtime state of the generation it names once each while it follows the session. It also looks through `unified/` for sessions no program holds, dating each by its `CURRENT` and its journal segments, at most every 30 seconds while it changes.
- `journal.ts` reads the journal segment from its end, then as it grows, and parses only the public state at the end of each `projection_delta` record, never the history before it. The journal's newest state wins over the generation's, which is often older.
- `callbacks.ts` reads the first bytes of the `callback_registered` and `callback_resolved` records, and the pending `callbacks` of a generation's runtime state, for the id, kind and time of each approval or question Vibe has open, never what it says. `vibeWaitOf` in the mapping decides which of those a session waits on: an open callback on disk is not enough, since a killed Vibe, a question an earlier program left and an action Vibe abandoned all leave one. It counts only under a lease of a process that runs, with a turn in flight, and when it is newer than the lease and the turn (#70).
- `envelope.ts` keeps the title, the status, a few times and the newest reply's token counts of a state, and `toSession.ts` makes the session.
- `history/lastMessages.ts` reads what a session last said, only when it is asked for: the end of the journal, and, when that holds no reply, the newest pieces of the history the manifest names in `chunks/`, at most 256 KB of the two together, as [A session's last message](#a-sessions-last-message) says (#259). `history/replies.ts` applies the journal's steps over those pieces as Vibe does. No poll reads it, and `stores.ts` keeps only the names of the pieces.

**Bases.** `files` is the usual one. `files-without-leases` is used while `active/` cannot be listed, when no session is shown as finished.

**How sure it is.** It was built from the source of Vibe 2.26.1 and 3.0.4, with what a session last said read from 3.1.4's, and has not yet been checked on a computer running Vibe. The card says so (`UNCHECKED_NOTE`), and says too that a subagent's wait is not read (`NEEDS_YOU_NOTE`).

### Gemini CLI

**Where.** `src/collector/adapters/gemini-cli/`, with the replay and the status mapping in `src/core/mapping/gemini-cli/geminiCliMapping.ts`. [adapters/gemini-cli.md](adapters/gemini-cli.md) is the full reference. It is the first slice of #17.

**Why it reads files alone.** Gemini CLI documents no listing of every project's sessions for another program: `gemini --list-sessions` lists one project's, and starting Gemini CLI writes under its folder. Its hooks need a change to its settings. So the adapter runs no program. It reads `~/.gemini/tmp`, or `tmp/` in the folder `AGENT_LOOKOUT_GEMINI_CLI_HOME` names, or in `.gemini` under Gemini CLI's own `GEMINI_CLI_HOME`. On a Mac, without `AGENT_LOOKOUT_GEMINI_CLI_HOME`, it reads `tmp/` in `.cache/.gemini` in the same home folder too, `~/.cache/.gemini/tmp` unless `GEMINI_CLI_HOME` is set, where Gemini CLI keeps its sessions under macOS Seatbelt.

**The pieces.**

- `projects.ts` lists `tmp/`, one folder for each project, and reads each one's `.project_root`, one line naming the folder the project is for.
- `chats.ts` lists each project's `chats/` when its time moves, or every 30 seconds, and looks up the `session-*.jsonl` files written in the last day. It never looks into a subagent's folder.
- `subagentWrites.ts` looks into that folder, `chats/<session id>/`, for each session a poll lists, on the same rule, for when its subagents last wrote, which Quiet for goes by when it is newer than the session's own file. It opens none of their files.
- `chatFile.ts` reads a session file's first line, then at most its last 8 MiB, then only what was added, and turns each line into a small record of ids, kinds, times and a few facts, such as whether a message calls a tool, and three token counts of a reply. It keeps no text but the session's title. A line longer than 8 MiB is told apart from its first 512 bytes, or is unknown.
- `geminiCliMapping.ts` replays the records by Gemini CLI's own rules, since a later line can replace, take back or reorder messages, and maps the newest message that says how the session stands to working, idle, failed or unknown. It also takes the token counts of the newest reply left that has them (#177).
- `lastMessages.ts` reads what a session last said from the end of its file, only when the route asks, as [A session's last message](#a-sessions-last-message) says.

**Statuses.** A prompt, a tool's result or a reply that only calls tools is working. A reply with text, an error of another kind, or a prompt Gemini CLI took back is idle. From 0.69.0, an error of another kind after a reply whose tool call has not ended, with only such errors between, as when no editor is found to change a call, is passed over (#377). So is one before that reply once it is written again in place with its calls ended at times no earlier than the error's: the reply is then read as that batch. The error of a failed request is failed. Gemini CLI keeps an approval wait in memory alone. From 0.69.0 it writes a reply's tool calls as `scheduled` as soon as the reply ends, so a session whose tool waits or runs is working, and unknown once neither it nor a subagent of it has written for 30 minutes (#371). Before 0.69.0 it writes a tool call only once it ends, so a session waiting for approval after a reply with text shows as idle. With no lock or end mark, nothing is ever finished: a session leaves the list a day after its last update.

**How sure it is.** It was built from Gemini CLI 0.64.0's source, with its tool calls checked again at 0.70.0, and has not yet been checked on a machine running it. The card says so (`UNCHECKED_NOTE`).

### OpenCode

**Where.** `src/collector/adapters/opencode/`, with the mappings in `src/core/mapping/opencode/opencodeMapping.ts` and, for OpenCode 2, `opencode2Mapping.ts`. [adapters/opencode.md](adapters/opencode.md) is the full reference. The [Kilo Code](#kilo-code) and [MiMo Code](#mimo-code) adapters share these modules, each with a profile of its own.

**Where it came from.** Issue #18 asked for OpenCode. It reads OpenCode 1.x's sessions, and, since #189, OpenCode 2's, from `session_v2` in the same file. It was built from OpenCode's source at v1.19.0, with `session_v2` read at v2.2.5, checked again at v1.19.6 and v2.3.2, and has not yet been checked on a computer running OpenCode. The card says so (`UNCHECKED_NOTE`).

**Why `sqlite3`.** OpenCode keeps every session, message and part in one SQLite database, `opencode.db`. Starting `opencode` makes OpenCode's folders, and `opencode session list`, the command checked, also opens that database to write. A plugin needs a change to OpenCode's config. So the adapter reads the database alone, with the system's `sqlite3`, started as for Antigravity, and never on Windows.

**The pieces.**

- `database.ts` looks at `opencode.db`, `opencode.db-wal` and `opencode.db-shm` with `lstat` on every poll, and runs `sqlite3` only when the database or its `-wal` changed, or the `-wal` came or went, or 10 seconds after a read that did not work. With no `-wal`, or an empty one, it opens the database with `immutable=1`. With a `-wal` that holds something and the `-shm` it uses `readonly_shm=1`, which reads OpenCode's newest work in the `-wal` and writes to neither file. A test with the real `sqlite3` holds the database open from a second `sqlite3`, then kills it, and checks that nothing changes on disk. When a program closes the database between the `lstat` and the read, a `sqlite3` built from SQLite's own source can make an empty `-wal`, and the test checks what is left then ([adapters/opencode.md](adapters/opencode.md#how-sqlite3-opens-the-database)).
- `processes.ts` asks `ps -A -o comm=` whether a program of one of OpenCode's names runs: `opencode`, `opencode.exe`, `opencode2` or `opencode-cli`. OpenCode 2's background service starts under the name of the file its client runs from: `opencode` from the install script or Homebrew, `opencode.exe` from npm's package, `opencode-cli` from the desktop app. `opencode2` is npm's second link, which a window shows. `index.ts` asks it at most every 10 seconds (`PROCESS_CHECK_MS`), and sooner, after 2 seconds (`PROMPT_PROCESS_CHECK_MS`), when a session is written after `ps` showed none, and holds no session open until then. OpenCode never closes its database, so it leaves its `-wal` full when it quits, and the files cannot say.
- `sessionRows.ts` holds the two fixed questions of a poll, a probe of the tables and the query of root sessions that are not archived, in three forms, one for each layout the probe tells, and checks each answer field by field. No text of a message is asked for on a poll. For a session of 1.x the query also prints the six token counts of the newest step that ended with counts, among the session's newest 10 messages, and `replyTokensOf` keeps three of them (#191).
- `lastMessages.ts` asks what a session last said, the text of its newest reply, with one more fixed question of the database, `lastTextQuery`, only when it is asked for, as [A session's last message](#a-sessions-last-message) says (#192). `askOnce` in `database.ts` opens the database for it as a poll does. No poll asks it.
- `opencodeMapping.ts` turns each session's newest message into a status. A prompt or a step under way is working. A step under way with a `question` or `plan_exit` part in the state `running`, which `m_asked_at` in the query tells by the tool's name and state alone, needs you, with the reason question, since the step's oldest such call began (#190). A part older than the last `ps` that showed no OpenCode was left by a killed one, and is no wait. A step that asked for tools is working for 10 seconds after it ended (`STEP_GAP_MS`), since OpenCode starts the next step at once. A reply that ended is idle, and one that ended on an error OpenCode records is failed.
- `opencode2Mapping.ts` turns a row of `session_v2` into a status. A row with `time_suspended` set has a turn holding its claim, so it is working. Otherwise `idle_outcome` says idle or failed. Nothing there marks a session closed, so a session of OpenCode 2's is finished only once `ps` shows no OpenCode program: while the background service runs, one with no window shows as idle.
- `toSession.ts` names a session by its title, unless it is still OpenCode's placeholder, or for a row of `session_v2` its slug, and lists it for a day after anything of it was written.

**Bases.** `database` is the usual one. `database-closed` is used while `ps` shows no OpenCode program, when every session is finished, unless it failed or cannot be read, and `database-without-processes` while `ps` cannot say, when none is.

**How sure it is.** Not checked against OpenCode yet. A wait for a tool's approval is kept in OpenCode's memory, so a session in one shows as working. OpenCode 2 keeps every wait in memory, so its sessions never need you. They have no token counts and no last message, since `session_message` and `session_part` are not read. The card says so while one is listed (`OPENCODE_2_SESSIONS_NOTE`).

### Qwen Code

**Where.** `src/collector/adapters/qwen-code/`, with the status mapping in `src/core/mapping/qwen-code/qwenCodeMapping.ts`. [adapters/qwen-code.md](adapters/qwen-code.md) is the full reference. It came from #30.

**Why files.** Qwen Code documents a list of its running sessions for other programs to read, one small JSON file per session in `~/.qwen/sessions`. Its own `qwen sessions ps` deletes the records whose process has gone, so running it would write in Qwen Code's folder, and its hooks need a change to its settings. So the adapter reads files alone, and runs no program of Qwen Code's. For Jump it shares the tmux and `ps` looks of Claude Code's adapter. To tell a session's process from another program given its pid after a crash, it compares the record's start token with the process's own from `/proc` on Linux, and asks `ps` when the process started on a Mac, an answer that serves Jump too (#183). On Linux it asks `ps` that only about a process found in a pane.

**The pieces.**

- `registry.ts` reads the records named `<pid>.json` or `<pid>-<8 hex>.json`, keeps seven fields of each, the start token and pid namespace Qwen Code writes on Linux among them, and whether it was written on Linux. It leaves out a Linux record on a Mac or Windows and, on Linux, one from another pid namespace or that names none, and lists only terminal sessions. Each record also holds a token for sending to the session, which is dropped with the parsed record.
- Whether each process runs is asked with signal 0, which sends it nothing. Every 30 seconds `processCheck.ts` also asks whether the process with the pid is the one that wrote the record: on Linux by its start token, read from `/proc` by `src/collector/processes/linuxProcesses.ts`, and on a Mac by when `ps` says it started. One that is not counts as gone (#183). Of two records of one session, the newest whose process runs is kept.
- `transcriptFile.ts` finds each session's chat file, `projects/<folder>/chats/<id>.jsonl`, and `chatRecords.ts` reads its last 8 MiB, then only what was added. It keeps a few marks of each line, the title, three token counts of a reply and which of `ask_user_question` and `exit_plan_mode` it calls, by name alone, and drops the content at once.
- `qwenCodeMapping.ts` folds those marks in order. A prompt, a reply that calls tools, their results or a request to the model under way is working. A reply that calls `ask_user_question` or `exit_plan_mode` right after the end of its request, which Qwen Code writes from 0.25.1, needs you, with the reason question, until a newer line says something, most often its results (#185). A reply that calls none, or a stopped tool or request, is idle. A tool's approval prompt writes nothing, so a session waiting for one shows as working. It also keeps the token counts of the newest reply that has them (#184).
- `finishedSessions.ts` shows a session whose record or process has gone as finished for a day, from the poll that found it so.
- `lastMessages.ts` reads what a session last said, the text of its newest reply that is not a thought, from the end of the chat file the adapter last found, only when it is asked for, as [A session's last message](#a-sessions-last-message) says (#187). No poll reads it.
- On each poll the adapter gives its open sessions' process IDs to the tmux pane finder and the Terminal tab finder it shares with Claude Code's adapter, for [Jump](#jump) (#186). Only a process that started by its record's `startedAt`, give or take a minute, gets a `jump`, since a later one was given the pid after a crash. On a Mac that comes from the `ps` answer the poll already has for every open session. On Linux `processCheck.ts` asks `ps` only about each process found in a pane.

**How sure it is.** It was built from Qwen Code's source at v0.28.3 and has not yet been checked on a machine running Qwen Code. The card says so (`UNCHECKED_NOTE`).

### Hermes Agent

**Where.** `src/collector/adapters/hermes-agent/`, with the mapping in `src/core/mapping/hermes-agent/hermesAgentMapping.ts`. [adapters/hermes-agent.md](adapters/hermes-agent.md) is the full reference.

**Where it came from.** Issue #149 asked for Hermes Agent, Nous Research's open-source agent. It reads Hermes Agent v0.21.6 and later. It was built from Hermes Agent's source at v0.23.3 and has not yet been checked on a computer running Hermes Agent. The card says so (`UNCHECKED_NOTE`).

**Why `sqlite3`.** Hermes Agent keeps each profile's sessions in one SQLite database, `state.db`, in its root, `~/.hermes`, and in `profiles/<name>`. Its `hermes` command runs Hermes Agent's own code and can start its gateway, its gateway's API is a request to Hermes Agent, and its JSON files of running sessions hold chat and user ids. So the adapter reads the databases alone, with the system's `sqlite3`, started as for OpenCode, and never on Windows.

**The pieces.**

- `home.ts` works out the root as Hermes Agent does from `HERMES_HOME`, unless `AGENT_LOOKOUT_HERMES_HOME` names it, and lists the named profiles at most once a minute.
- `database.ts` keeps one reader for each profile. It looks at `state.db`, `state.db-wal` and `state.db-shm` with `lstat` on every poll, reads the database's first 20 bytes when it changed, to tell rollback-journal mode from WAL mode, and runs `sqlite3` only when the database or its `-wal` changed, or 10 seconds after a read that did not work. Hermes Agent keeps a database in either mode, so each has its own address: a shared lock with a one-second wait in rollback-journal mode, `immutable=1` in WAL mode with nothing in the `-wal`, and `readonly_shm=1` with a `-wal` that holds something.
- `sqlite.ts` finds `sqlite3` at the fixed places, with Homebrew's own two added for Hermes Agent alone, and asks each its version once, and again only when the program there changes or a poll's time for reading cut that run short. A live `-wal` is read only with one that passes Hermes Agent's own test for SQLite's WAL-reset bug, copied from `hermes_cli/sqlite_runtime.py`.
- `sessionRows.ts` holds the two fixed questions, a probe of three tables and their columns and the query of conversations, which follows each row through Hermes Agent's compressions to its root and lists the roots as Hermes Agent lists them. No text of a message is asked for, and a title Hermes Agent made from one is left out inside SQLite, as is the title its scheduler gives a run, which can be the start of the run's prompt. `src/core/mapping/hermes-agent/scheduledRuns.ts` holds the form of that title, which the history and the answers of other computers are read with too.
- `toSession.ts` folds a conversation's rows into one session, `hermes-agent:<profile>/<root id>`, named and placed by its newest row, and `processes.ts` checks a live turn lease's process with signal 0, by Hermes Agent's own rule for pid namespaces.
- `hermesAgentMapping.ts` turns the newest row and the turn lease into a status on every poll. A live lease is working, or needs you while a `clarify` question of that turn has no answer, or Hermes Agent's label, saved since the turn's newest tool call, says an approval or an answer waits. A turn Hermes Agent closed on an error, or took back after a safety refusal, is failed, a session it ended is finished, and the rest are idle.

**Basis and parts.** `database` is the one basis. Each profile read on a poll, or found with no database, is named in the health's `parts`, so the sessions of a profile that could not be read drop out of the list without being told as ended, and their waits are not announced again when it is read once more. Another machine's Hermes Agent keeps its profiles' parts here too.

**How sure it is.** Not checked against Hermes Agent yet. An approval shows 10 to 70 seconds late, since Hermes Agent saves its label at most once a minute, and a session whose gateway was killed stays idle.

### Cline

**Where.** `src/collector/adapters/cline/`, with the mapping in `src/core/mapping/cline/clineMapping.ts`. [adapters/cline.md](adapters/cline.md) is the full reference.

**Where it came from.** Issue #34 asked for Cline. It reads the folder Cline's newer runtime keeps, which its CLI, its desktop app and the VS Code builds that run the runtime write. The older VS Code extension keeps its tasks in the editor's own storage, which is not read. It was built from Cline's source at cli-v3.0.75 and has not yet been checked on a computer running Cline. The card says so (`UNCHECKED_NOTE`).

**Why the manifests.** Each session has a small file that says its status, its folder and the process that hosts it. Cline's commands write when they list sessions, its database holds the same status beside the prompts, and its hub needs a token. So the adapter reads the manifests alone.

**How it works.**

- `index.ts` works out the folder as Cline does, lists it on every poll, and looks up only the manifests of the sessions it shows and of any new folder, and any other written in the last day. Every other manifest is looked up once a minute, since Cline keeps every session it ever ran.
- `manifests.ts` opens a manifest only when it changed, and was written in the last day or belongs to a session still shown, without following a link, reads it only when it is 1 MiB or less, and keeps the id, pid, status, folder and two times. The first prompt and the title are in the same file, and go with the parsed text. A manifest caught half written keeps what was read before, once.
- `clineMapping.ts` turns the status and whether the process runs into a session's status. `running`, `idle` and `pending` hold only while the process runs, so a crash left behind is finished, and a manifest with no pid is unknown.
- `toSession.ts` makes the session, `cline:<session id>`, named after its folder.

**Needs you.** The issue said a pending tool approval is not on disk. At cli-v3.0.75 it is: the runtime writes `pending` around each approval, and nothing else writes it. A question writes nothing, so it shows as working.

**The hub.** The CLI and the desktop app usually run sessions in Cline's hub, one background process, so `pid` can be shared and in no terminal. A session closed in the CLI stays in the hub, so it shows as idle for as long as the hub runs. That is why it has no Jump, and why an idle session leaves the list a day after it was last written.

**How sure it is.** Not checked against Cline yet. A session resumed in a new process without a prompt keeps the pid before it, so it shows as finished while it runs.

### Goose

**Where.** `src/collector/adapters/goose/`, with the mapping in `src/core/mapping/goose/gooseMapping.ts`. [adapters/goose.md](adapters/goose.md) is the full reference.

**Where it came from.** Issue #38 asked for Goose. It reads the one SQLite database Goose keeps for its command and its desktop app. It was built from Goose's source at v1.60.2 and has not yet been checked on a computer running Goose. The card says so (`UNCHECKED_NOTE`).

**Why the database, and why so little of it.** Goose's own listing is its `goose` command, which opens that database for writing and migrates it, and its server takes commands. So the adapter asks `sqlite3` one fixed question, read-only, and takes five named things: an id, a folder, two times and a name only where the person set it.

**How it works.**

- `index.ts` works out the data folder as Goose does, and looks for it once a minute while it is missing.
- `database.ts` looks at the two folders and the three files of the database with `lstat` on every poll, follows no link, and runs `sqlite3` only when the database or its `-wal` changed, with the address OpenCode's reader uses. The probe of the tables runs only when the question fails.
- `sessionRows.ts` holds the two questions, and checks each field of the answer.
- `processes.ts` asks `ps -A -o comm=` whether a program named `goose`, `goosed` or `goose-acp` runs.
- `gooseMapping.ts` makes a session `unknown` while one may run, and `finished` once none does.
- `toSession.ts` makes the session, `goose:<session id>`, named by the person's name, else its folder.

**The status.** The issue said nothing marks a session as running or waiting. That holds for a session's row. It is half true of the file: a tool's approval is written as a message. It is not read, because a crash leaves it there, and nothing ties a session to a process to rule that out. So a session never shows as working or as needing you, and a crash left behind can never look as if it runs.

**The name.** Goose has a model write a title, but with a provider that runs its own program, or any run through ACP, the title is the first four words of the first prompt, word for word. No column says which it is, and `provider_name` can have changed since. So the title stays inside SQLite, a session is named after its folder, as a Cline session is, and only `user_set_name` lets a name out.

**How sure it is.** Not checked against Goose yet. While any Goose runs, every listed session shows as unknown, even one closed an hour ago.

### Pi

**Where.** `src/collector/adapters/pi/`, with the mapping in `src/core/mapping/pi/piMapping.ts`. [adapters/pi.md](adapters/pi.md) is the full reference.

**Where it came from.** Issue #36 asked for Pi. It reads the JSONL file Pi keeps for each session. It was built from Pi's source at v1.6.0 and has not yet been checked on a computer running Pi. The card says so (`UNCHECKED_NOTE`).

**Why so little of each file.** A session file holds the whole conversation, and Pi removes no old session by itself. So a poll looks up files and opens only those written in the last day, when they change, and turns only two kinds of line into text: the header, and a line that names the session. Those are found in the bytes, so no prompt or reply is ever read as text.

**How it works.**

- `index.ts` works out the sessions folder as Pi does, and looks for it once a minute while it is missing, or on every poll when `AGENT_LOOKOUT_PI_HOME` is set.
- `sessionFiles.ts` finds the files: one `lstat` for each project folder and each file written in the last day on every poll, and a look at everything once a minute.
- `sessionFile.ts` reads the header from the first 64 KiB and the newest name from the two ends, then only what Pi added, and follows no link.
- `processes.ts` asks `ps -A -o comm=` whether a program named `pi` or `pi-rpc` runs.
- `piMapping.ts` makes a session `unknown` while one may run, and `finished` once none does.
- `toSession.ts` makes the session, `pi:<session id>`, named by the name it was given, else its folder.

**The status.** The issue said nothing on disk marks a session as running, and that holds. The newest lines hint at a turn under way, but a crash leaves the same lines, and nothing ties a session to a process to rule that out. So they are not parsed, a session never shows as working or as needing you, and a crash left behind can never look as if it runs. The wait for the next prompt is written nowhere: Pi tells it only to extensions, a program that drives Pi and a terminal that supports its status reports.

**The name.** Pi names no session by itself. Its own list shows the first prompt where there is no name, and never writes that as one. So a name on a `session_info` line came from a person, a program that drives Pi or an extension, and is kept.

**How sure it is.** Not checked against Pi yet. While any `pi` runs, every listed session shows as unknown, even one closed an hour ago, and on Windows every session does.

### Kimi Code

**Where.** `src/collector/adapters/kimi-code/`, with the mapping in `src/core/mapping/kimi-code/kimiCodeMapping.ts`. [adapters/kimi-code.md](adapters/kimi-code.md) is the full reference.

**Where it came from.** Issue #32 asked for Kimi Code. It reads the files of the TypeScript Kimi Code in `~/.kimi-code`, not the older Python Kimi CLI's in `~/.kimi`. It was built from Kimi Code's source at 2.7.2 and has not yet been checked on a computer running Kimi Code. The card says so (`UNCHECKED_NOTE`).

**Why the lock.** The issue said nothing marks a terminal session as running. Since 2.3.0 something does, while a session is busy: `locks/sessions/<id>.lock` names the process using it, so that two processes do not write one session at once. Nothing marks a session idle between turns, as Kimi Code lets the lock go 3 seconds after it stops being busy. So the adapter keeps, in memory, the process it last saw hold a lock, and a session is idle while that runs. The notes say what that leaves out.

**How it works.**

- `index.ts` works out the folder as Kimi Code does, looks for it once a minute while it is missing, and looks up most sessions once a minute.
- `sessionIndex.ts` reads `session_index.jsonl` when it changes, and takes a session's bucket from `sessionDir` without following it.
- `locks.ts` lists the folder of locks on every poll, and takes `pid` and `startedAt`.
- `sessionState.ts` reads each `state.json` when it changes, and keeps a title only when a model or a person set it.
- `wireFile.ts` reads the end of `agents/main/wire.jsonl`, only while a process that runs holds the lock, and turns only lines that begin `{"type":"interaction.` into text.
- `kimiCodeMapping.ts` makes a session `working`, `needs-you`, `idle`, `finished` or `failed`.
- `toSession.ts` makes the session, `kimi-code:<session id>`, named by the title it kept, else its folder.

**The wait.** An event file records each approval and question asked and answered, but a crash writes no answer. So a wait counts only while a process that runs holds the lock, and only when it was asked since that lock was taken.

**The name.** Kimi Code's default title is the first 200 characters of the first prompt, word for word, marked `replaceable`. It is dropped. A title marked `generated` or `custom` is kept, unless the session was brought over from another program, which keeps its old title marked `generated`.

**How sure it is.** Not checked against Kimi Code yet. A session left idle in a Kimi Code opened before Agent Lookout saw its lock shows as finished until its next turn.

### Continue

**Where.** `src/collector/adapters/continue/`. It has no mapping in `src/core/mapping/`. [adapters/continue.md](adapters/continue.md) is the full reference.

**Where it came from.** Issue #42 asked for Continue. It reads the list `cn` and Continue's editor extensions share, `~/.continue/sessions/sessions.json`. It was built from Continue's source at v1.5.45 and has not yet been checked on a computer running Continue. The card says so (`UNCHECKED_NOTE`).

**Why it opens one file.** A session's own file holds the whole conversation, and nothing in it could be used without guessing. So the adapter opens only the list, when it changes, and looks up each session's file for when it was written.

**How it works.**

- `index.ts` works out the folder as Continue does, and looks for it once a minute while it is missing, or on every poll when `AGENT_LOOKOUT_CONTINUE_HOME` is set.
- `sessionIndex.ts` reads the list, up to 8 MiB, follows no link, and keeps each session's id, folder and start. It turns an editor's `file:` URI into a path.
- `sessionFiles.ts` makes one `lstat` for each file written in the last day on every poll, and looks at every other session's once a minute.
- `toSession.ts` makes the session, `continue:<session id>`, named by its folder, as `unknown`.

**The status.** The issue said nothing marks a session as running, and that holds. It also said `cn` writes a tool call waiting for approval as `generated`. That holds too, and cannot be used: every tool call is written so first, and a crash leaves one so, with nothing to tell the two apart. `cn` is a Node script with no process title, so `ps -A -o comm=` shows only `node`, and `ps` is not run. So a session is always unknown, and a crash left behind can never look as if it runs or needs you.

**The name.** A model or a person sets most titles, but an editor falls back to the last line of the first message, word for word, and no field says which. So the title is dropped with the parsed file, and a session takes its folder's name.

**How sure it is.** Not checked against Continue yet. Every listed session shows as unknown, even one closed an hour ago.

### Crush

**Where.** `src/collector/adapters/crush/`, with the mapping in `src/core/mapping/crush/crushMapping.ts`. [adapters/crush.md](adapters/crush.md) is the full reference.

**Where it came from.** Issue #39 asked for Crush. It reads the SQLite database Crush keeps in each project, and the list of projects that says where they are. It was built from Crush's source at v0.99.0, which is under the FSL-1.1-MIT licence, and has not yet been checked on a computer running Crush. The card says so (`UNCHECKED_NOTE`).

**Why the list, and why so little of it.** A project's database holds no folder, and nothing else says where the databases are. So a file decides which folders are read, and a path from a file is the risk. Of each entry only `path` is taken, and only when it is an absolute path with no `.` or `..` in it. `data_dir` can name any folder, so it is never taken. Only `.crush/crush.db` in a listed folder is read, and the file is the same for every project. Only the newest 20 are taken.

**How it works.**

- `index.ts` works out the data folder as Crush does, and looks for it once a minute while it is missing. It reads the projects one after another, within 5 seconds of a poll, and starts the next poll where that ran out.
- `projects.ts` reads `projects.json` when it changes, at most 1 MiB, without following a link, and keeps the folders.
- `database.ts` looks at the listed folder, its `.crush` and the three files with `lstat` on every poll, reads none through a link, and picks the address as Goose's reader does. A project that has gone is nothing to read, and a database written in neither of its files for two days starts no `sqlite3`.
- `sessionRows.ts` holds the one question, for an id and two times, and checks each field.
- `processes.ts` asks `ps -A -o comm=` whether a program named `crush` runs.
- `crushMapping.ts` makes a session `unknown` while one may run, and `finished` once none does.
- `toSession.ts` makes the session, `crush:<hash of its folder>/<session id>`, named by its folder. The hash lets the poller compare each project apart through `health.parts`, and keeps a copied folder's sessions apart.

**The name.** A model writes Crush's title, but when it answers with nothing the title is the first 50 characters of the first prompt, word for word, and no column says which it is. A rename goes in the same column. So the title stays inside SQLite, a session is named after its folder, as a Cline session is, and a name a person gave is lost with it.

**How sure it is.** Not checked against Crush yet. While any Crush runs, every listed session shows as unknown, even one closed an hour ago in another project.

### Kilo Code

**Where.** `src/collector/adapters/kilo-code/index.ts`, which is the OpenCode adapter with a profile of Kilo Code's own, and the mapping in `src/core/mapping/opencode/opencodeMapping.ts`. [adapters/kilo-code.md](adapters/kilo-code.md) is the full reference.

**Where it came from.** Issue #43 asked for Kilo Code. Kilo Code's command is built from OpenCode's source, and its `kilo.db` keeps OpenCode 1.x's tables, `session`, `message` and `part`, with the same columns and JSON. So it reads them the way the OpenCode adapter does. It was built from Kilo Code's source at v7.8.27, which is under the MIT licence, and has not yet been checked on a computer running Kilo Code. The card says so (`UNCHECKED_NOTE`). The issue thought status would need Kilo Code's server, but the rows say it, as they do for OpenCode, and no request is made to that server.

**Why a profile.** A copy of the OpenCode adapter would drift from it. `OpencodeProfile` in `opencode/profile.ts` holds what differs: the source, the name, the folder `kilo`, the file `kilo.db`, the variables `AGENT_LOOKOUT_KILO_HOME` and `KILO_DB`, the programs, the tools and every sentence of the card. `createOpencodeFamilyAdapter` in `opencode/index.ts` is the shared body, and `createOpencodeAdapter` calls it with `OPENCODE_PROFILE`. A change to those modules changes Kilo Code too.

**What differs from OpenCode.**

- `ps` is asked for `kilo`, `.kilo`, the copy npm's launcher starts, and `.kilo-wrapped`, Nix's. npm's `kilocode` link runs as `node`, so it is not one.
- Only `question` asks. Kilo Code's `plan_exit` asks nothing, and the plan's approval comes after it, from memory.
- Kilo Code's `suggest` waits inside its call while Kilo Code shows the session as idle, so a step whose one call not yet over is its `suggest` is idle here too. Only Kilo Code's question asks for it, `m_idle_call`, so OpenCode's questions are as they were.
- `session_v2` is never read. A database with one is a version Agent Lookout does not read.
- Its last message is read with OpenCode 1.x's question, unchanged (issue #328). Its token counts come from the poll, as for OpenCode 1.x.

**How sure it is.** Not checked against Kilo Code yet. A pre-release writes `kilo-rc.db` and a build from source `kilo-<branch>.db` or `kilo-local.db`, which are read only when `KILO_DB` names one. An editor's `kilo serve`, or `kilo daemon`, keeps every session from showing as finished while it runs.

### MiMo Code

**Where.** `src/collector/adapters/mimo-code/index.ts`, which is the OpenCode adapter with a profile of MiMo Code's own, and the mapping in `src/core/mapping/opencode/opencodeMapping.ts`. [adapters/mimo-code.md](adapters/mimo-code.md) is the full reference.

**Where it came from.** Issue #77 asked for MiMo Code, Xiaomi's agent. Its command, `mimo`, is built from OpenCode's source, and its `mimocode.db` keeps OpenCode 1.x's tables with the same JSON. So it reads them the way the OpenCode adapter does, through the profile Kilo Code's adapter added. It was built from MiMo Code's source at v0.1.17, which is under the MIT licence, and has not yet been checked on a computer running MiMo Code. The card says so (`UNCHECKED_NOTE`).

**Why extras.** MiMo Code's database is not quite OpenCode's. Its subagents work in the session itself, so their messages sit beside the main agent's, told apart by `message.agent_id`, and each has a row of `actor_registry`, as the main agent does. A new session's title is the first line of the person's prompt until a model names it, and a fork's is copied from the session it came from. `V1Extras` in `opencode/sessionRows.ts` says what a profile's layout has beyond OpenCode's, and `MIMO_EXTRAS` asks for all three: the main agent's messages alone, the newest write of a subagent at work, and a title only when `title_source` says a model wrote it, or `title_revision` says the person renamed it. Without extras, OpenCode's and Kilo Code's questions are as they were.

**What differs from OpenCode.**

- The data folder is `data` in `MIMOCODE_HOME` when that is an absolute path, before `XDG_DATA_HOME` (`ownHome` in the profile).
- `ps` is asked for `mimo`. npm's launcher runs as `node`, and starts `mimo` itself.
- `question` and `plan_exit` ask, as in OpenCode.
- A session with a subagent `pending` or `running` is working where the main agent's step says idle, unless the subagent's row was last written before `ps` last showed no `mimo`.
- Eleven error names fail a reply, four of them MiMo Code's own (`MIMO_FAILED_ERRORS`).
- `session_v2` is never read. Its last message is the main agent's newest reply, read with OpenCode 1.x's question (issue #328).

**How sure it is.** Not checked against MiMo Code yet. A question a subagent asks shows as working, as a wait for a tool's approval does. MiMo Desktop's program is not known, so its sessions can show as finished while it runs.

### Kimchi

**Where.** `src/collector/adapters/kimchi/index.ts`, which is the Pi adapter with a profile of Kimchi's own, and the mapping in `src/core/mapping/pi/piMapping.ts`. [adapters/kimchi.md](adapters/kimchi.md) is the full reference.

**Where it came from.** Issue #73 asked for Kimchi, a coding agent built on Pi's. Kimchi v1.35.0 runs Pi's coding agent 1.3.0, which writes Pi's session files, in `~/.config/kimchi/harness/sessions`. So it reads them the way the Pi adapter does. It was built from Kimchi's source at v1.35.0, which is under the Apache-2.0 licence, and has not yet been checked on a computer running Kimchi. The card says so (`UNCHECKED_NOTE`). The issue thought the last message line could tell working from idle, but a crash leaves the same lines, so the status is Pi's.

**Why a profile.** A copy of the Pi adapter would drift from it. `PiProfile` in `pi/profile.ts` holds what differs: the source, the name, the folder, the variables `AGENT_LOOKOUT_KIMCHI_HOME` and `KIMCHI_CODING_AGENT_SESSION_DIR`, the program, whether names are read, the markers and every sentence of the card. `createPiFamilyAdapter` in `pi/index.ts` is the shared body, and `createPiAdapter` calls it with `PI_PROFILE`. A change to those modules changes Kimchi too.

**What differs from Pi.**

- `ps` is asked for `kimchi`, the title Kimchi gives its process and the name of its program.
- No name is read. Kimchi names every session from the person's first messages, and a rename cannot be told from that, so a session takes its folder's name and no `session_info` line is turned into text. So only a file's first 64 KiB are read, and a file a session was found in is not opened again while it only grows.
- A file whose second line marks a subagent's or Ferment's evaluator's session is left out. The line is compared as bytes. A branch names its parent as a subagent does, so the parent alone hides nothing.
- Side chats, in a folder of their own, are never looked at.

**How sure it is.** Not checked against Kimchi yet. Sessions an ACP client starts stay in the default folder when `KIMCHI_CODING_AGENT_SESSION_DIR` moves the others.

### Prime Agent

**Where.** `src/collector/adapters/prime-agent/`, which is the Pi adapter with a profile and a reader of status of Prime Agent's own, and the mapping in `src/core/mapping/prime-agent/primeAgentMapping.ts`. [adapters/prime-agent.md](adapters/prime-agent.md) is the full reference.

**Where it came from.** Issue #74 asked for Prime Agent, Prime Intellect's coding agent, a Rust port of its TypeScript product. Its session files are in Pi's format, all in one folder, `~/.prime/agent/sessions`. It was built from Prime Agent's source at v0.10.3, which is under the MIT licence, and has not yet been checked on a computer running Prime Agent. The card says so (`UNCHECKED_NOTE`).

**What differs from Pi.**

- The profile says the layout is flat, so no project folder is looked for, and names the older `PRIME_AGENT_CODING_AGENT_SESSION_DIR` after `PRIME_AGENT_SESSION_DIR`.
- The status is its own (`status.ts`), passed to `createPiFamilyAdapter` as its third argument. A process that opens a session takes its lease, `session-leases/<hash>.lock/owner.json`, which names the process and the worker. The worker's recovery journal, which the lease names by the worker's ID, says each step it takes. So a session is working or idle while a running `prime-agent` holds its lease, on macOS and Linux, and finished once none does.
- A lease's process is told from another program with signal 0, the start Prime Agent wrote, compared with `/proc` on Linux or `ps -o pid=,lstart=,comm= -p <pids>` on a Mac, and the program's name.
- A worker's record is never opened: it holds the token that controls the worker. Of a queued-message line only the worker's ID, the time and whether the queue is parked are read, as bytes.
- With none of this given, Pi and Kimchi read exactly as before: golden runs of both are kept in `__snapshots__/` beside their tests.

**How sure it is.** Not checked against Prime Agent yet. On Windows a held lease shows as unknown, and everywhere a session is unknown between its opening and its first prompt.

### fx

**Where.** `src/collector/adapters/fx/`, with the mapping in `src/core/mapping/fx/fxMapping.ts`. [adapters/fx.md](adapters/fx.md) is the full reference.

**Where it came from.** Issue #75 asked for fx, Vercel Labs' coding agent, one program built from Zig. Since 0.0.15 fx keeps each session in one log, `~/.fx/sessions/v2/<id>/log.jsonl`, on macOS and Linux only. It was built from fx's source at v0.0.17, which is under the Apache-2.0 licence, and has not yet been checked on a computer running fx. The card says so (`UNCHECKED_NOTE`).

**How it reads.**

- Each line is judged as bytes, as fx's own reader judges it: its frame, its CRC32C checksum, its header and its `seq` (`logLines.ts`). The checksum is computed here, and a test holds it to fx's own check value.
- Only the first line's `workspace` is turned into text, for the session's folder. Every other line is read by its header, and a turn line by its turn and reason too. Prompts, replies, tool output and titles stay as bytes.
- The first line is read once, then the end backwards, at most 8 MiB, to the newest line that decides the last turn, then only what was added (`logFile.ts`). Nothing but numbers, flags and short strings is kept.
- `index.jsonl`, a session's lock and its blobs are never opened, and `fx sessions --live` is never run: it tries each session's lock.
- `ps -A -o pid=,comm=` says which fx programs run, by ID (`processes.ts`). A session whose turn is open is finished once each fx running was missing from an answer more than 2 seconds after its last write, as fx would have written that the turn was cut off had one opened it since.

**How sure it is.** Not checked against fx yet. fx writes nothing while it waits for you or between turns, so a waiting session shows as working, then unknown after 30 quiet minutes, and a session between turns shows as unknown while an fx program runs. Another program named `fx` can keep sessions from showing as finished.

### Unreal Agent

**Where.** `src/collector/adapters/unreal-agent/`, with the replay, the liveness and the mapping in `src/core/mapping/unreal-agent/`. [adapters/unreal-agent.md](adapters/unreal-agent.md) is the full reference.

**Where it came from.** Issue #76 asked for Unreal Agent, Unreal Labs' coding agent, a terminal app and a runner built from Go. It keeps each session in one file, `<id>.session.jsonl`, in `~/.local/state/unreal-agent/sessions`, or under `XDG_STATE_HOME` when that is an absolute path, on macOS and Linux only. It was built from Unreal Agent's source at v0.3.1, which is under the MIT licence, and has not yet been checked on a computer running Unreal Agent. The card says so (`UNCHECKED_NOTE`).

**How it reads.**

- The files are found with Pi's finder, flat, with a test of its own for names, so the `operations` folder of command output and the `.session-*.tmp` copies are never opened or looked up.
- Each line is compared, from its start, with the bytes Unreal Agent writes for its kind (`lines.ts`). Go writes a struct's fields in the order they are declared and every `"` in a string as `\"`, so a field is found where the shape puts it, and a string that may hold text is passed over to its closing quote.
- Only the session's ID, times, the IDs of turns and commands, and the folder of the newest shell command are turned into text. A reply's failure is told from its line's last bytes.
- The first line, the last 8 MiB and then what was added are read (`sessionFile.ts`). When those lines do not reach the start and say the session waits, or said so at a hard stop, the whole file is read once, up to 64 MiB, at most once in 10 minutes.
- `ps -A -o lstart=,comm=` says when each Unreal Agent program started (`processes.ts`). A session last written before every running program started is held by none of them.

**How sure it is.** Not checked against Unreal Agent yet. A request that fails outright is not written, so it shows as working until 30 quiet minutes pass, then unknown, then finished. An older Unreal Agent program, or any program named `uat`, can keep an idle session from showing as finished.

### Autohand Code

**Where.** `src/collector/adapters/autohand-code/`, with the mapping in `src/core/mapping/autohand-code/autohandCodeMapping.ts`. [adapters/autohand-code.md](adapters/autohand-code.md) is the full reference.

**Where it came from.** Issue #72 asked for Autohand Code, Autohand AI's terminal coding agent, `autohand`. While a session runs, it rewrites a heartbeat in `~/.autohand/active-agents` every 5 seconds for other programs to read, and it keeps each session's details in `~/.autohand/sessions/<id>/metadata.json`. It was built from Autohand Code's source at v0.9.11, which is under the Apache-2.0 licence, and has not yet been checked on a computer running Autohand Code. The card says so (`UNCHECKED_NOTE`).

**How it reads.**

- Autohand Code's own reader of heartbeats deletes every stale one, so the folder is read here, and nothing is ever deleted.
- Each field is found as bytes (`jsonBytes.ts`): every writer writes `JSON.stringify(value, null, 2)`, so a line break and two spaces begin only a key of the outer object. A heartbeat's fields are looked for only before `phase`, which comes before the instruction. Nothing else, an instruction, a command, a summary or a title Autohand Code made, is turned into text.
- A heartbeat or a `metadata.json` is read only as an ordinary file with one name, and on macOS and Linux only one of the user Agent Lookout runs as, a heartbeat only when no one else may read or write it, as Autohand Code requires of a heartbeat (`folders.ts`).
- A fresh heartbeat whose process answers signal 0 gives needs you, working or idle. What the last heartbeat said is kept in memory, so a session whose heartbeat went is finished, or failed when it crashed, once that heartbeat's process is gone (`index.ts`).
- On each poll the adapter gives the process of each fresh heartbeat, and no other, to the tmux pane finder and the Terminal tab finder it shares with Claude Code's adapter, for [Jump](#jump) (#351). A process ID is taken for Autohand Code's only while a fresh heartbeat names it, since the system gives a gone process's ID to another program.

**How sure it is.** Not checked against Autohand Code yet. A run with `--no-daemon` writes no heartbeat and shows as unknown once it saves, and until then as the session it resumed showed before. Some prompts, for a commit message, a folder outside the project, a plan or computer-use setup, show as working.

### DeepSeek Harness

**Where.** `src/collector/adapters/deepseek-harness/`, with the mapping in `src/core/mapping/deepseek-harness/deepseekHarnessMapping.ts`. [adapters/deepseek-harness.md](adapters/deepseek-harness.md) is the full reference.

**Where it came from.** Issue #78 asked for DeepSeek Harness, DeepSeek's coding agent, `dsh`, run as a web page, a desktop app or headless. It keeps an append-only event log for each session in `~/.dsh/sessions/<project folder>/<session folder>/session.v4.jsonl.zstd`, a run of Zstandard frames, one for each batch of lines.

**How it reads.**

- Each log's first line is read once, and again only when the log is read from its start. For a session shown, and its subagents, what follows it is read, then only what was added, one log and one frame at a time (`logReader.ts`, `zstdFrames.ts`). `node:zlib` undoes each frame, with at most 8 MiB out of it, and is imported whole, so a Node.js before 22.15 still runs Agent Lookout and reads uncompressed logs only.
- Each line's first 512 bytes are compared with the bytes each kind begins with (`lines.ts`). Only IDs, kinds and a title its model wrote or one marked as yours become text: never a prompt, a reply, a tool's arguments or output, or the first title, which is your first words.
- Nothing marks an open session, so `ps` start times and the computer's start say when no program could still write one (`processes.ts`), and its own turn or a wait quiet for 30 minutes shows as unknown, a wait only without the desktop app, while a subagent's turn quiet that long stops keeping it working.

**How sure it is.** Not checked against DeepSeek Harness yet. A `node` that started before a session's last write keeps it from showing as finished, and a real wait longer than 30 minutes in the command or the web page turns unknown.

### Droid

**Where.** `src/collector/adapters/droid/`, with the mapping in `src/core/mapping/droid/droidMapping.ts`. [adapters/droid.md](adapters/droid.md) is the full reference.

**Where it came from.** Issue #33 asked for Droid, Factory's coding agent, `droid`. Its own program is not open source, so the adapter was built from Factory's documentation and its two Droid SDKs, droid-sdk 0.5.0 and @factory/droid-sdk 0.11.0, under the Apache-2.0 licence. Droid keeps each session in `~/.factory/sessions/<project folder>/<id>.jsonl`, with `<id>.settings.json` beside it.

**How it reads.**

- Pi's finder finds the files, with any folder whose name starts with `-` as a project's, and the ID is the file's name (`sessionFile.ts`).
- Only the first line is read, from the first 4 KiB and at most 64 KiB, and turned into text only when it holds `"session_start"` as bytes. Only `cwd` is kept, never the title or `owner`, and a file with nothing after its first line is not a session yet.
- `archivedAt` is read from the settings file beside each, at most 16 KiB, and an archived session is left out (`settingsFile.ts`).
- Pi's `ps -A -o comm=` question says whether any `droid` or `droid-dev` program runs, and its answer that none does counts once it was asked 2 seconds or more after the last write to any session shown, or at or after it when it was asked because the clock was set back.

**How sure it is.** Not checked against Droid yet. Factory's app, Droid's daemon and its tunnels run `droid` too, so while any of them runs every session shows as unknown.

### Grok Build

**Where.** `src/collector/adapters/grok-build/`, with the mapping in `src/core/mapping/grok-build/grokBuildMapping.ts`. [adapters/grok-build.md](adapters/grok-build.md) is the full reference.

**Where it came from.** Issue #31 asked for Grok Build, SpaceXAI's terminal coding agent, `grok`. Its source is open, under the Apache-2.0 licence, and the adapter was built from it at 1.0.45, while released builds are at 1.0.89. Its terminal app lists the sessions it has open in `~/.grok/active_sessions.json`, and keeps each in `~/.grok/sessions/<working folder>/<id>/`, with an event log, `events.jsonl`, of each turn's start and end, its model rounds, its tools and its permission checks.

**How it reads.**

- The list is read when it changes, and each listed process is checked with signal 0. On a Mac, Qwen Code's check asks `ps` when the process started, so one that started after the listing, give or take a minute, counts as gone (`registry.ts`).
- Each session's folder is looked up by its URL-encoded working folder, or by its ID in every folder when that name is a hash (`folders.ts`).
- The log is read from its end back to the newest line that starts or ends a turn, then only as it grows, and each line's first 512 bytes are compared as bytes. A question is an open `ask_user_question` call, and a turn with nothing from the model for 2 minutes is unknown (`eventLog.ts`).
- `plan_mode.json` says whether a plan waits for approval, and `summary.json` gives a title only when it is marked as set by the person, found as bytes with Autohand Code's helpers (`sessionFiles.ts`).
- A session Grok Build lists no more whose process runs, as after `/new`, is watched while its turn runs, then finished (`finishedSessions.ts`).

**How sure it is.** Not checked against Grok Build yet. A wait for a tool's approval writes the same lines as a tool that runs, so it shows as working.

### Oh My Pi

**Where.** `src/collector/adapters/oh-my-pi/`, with the mapping in `src/core/mapping/oh-my-pi/ohMyPiMapping.ts`. [adapters/oh-my-pi.md](adapters/oh-my-pi.md) is the full reference.

**Where it came from.** Issue #35 asked for Oh My Pi, a terminal coding agent, `omp`, made from Pi's source. Its source is open, under the MIT licence, and the adapter was built from it at v19.0.0. It keeps each session in one JSONL file in a project folder under `~/.omp/agent/sessions`: a title slot of 256 bytes, then the header, then one entry a line, with a line when it stops and before each tool, and from 19.1.0 one when a tool begins to wait for your approval and one when that ends.

**How it reads.**

- Pi's finder lists the files, with Droid's test of a project folder's name, and `folders.ts` works the folder out from Oh My Pi's profiles and folder settings.
- The title slot is taken only from two reads in a row that agree, as Oh My Pi rewrites it in place, and the header is read with Pi's reader. A model's title in a session Oh My Pi made from a Codex session, which can be your first Codex prompt, is never turned into text from the slot, and the header's copy is dropped with the parsed line (`sessionFile.ts`).
- The newest lines are read from the end back to the newest prompt, reply or exit, in a file written in the last 30 minutes to the newest exit, at most 8 MiB, then only as the file grows, each line's first 1 KiB compared as bytes. An exit followed by an aborted result and reply still reads as ended, and so does one followed by the tools' starts the abort writes, while a reply or a result is newest and the time on its line is within 15 seconds of the exit, whenever the file was last written, as after a rename (`tail.ts`, `exitOf` in `ohMyPiMapping.ts`). An exit from before the header, as a fork or a branch copies one, decides nothing.
- Beside the newest line, the approvals asked for since the newest exit are kept until each one's end, or a result for its call or for the call that dispatched it, is written. A command in the background can wait through later replies and prompts, so a reply ends only one whose call was started and has no result, as a crash leaves one. Each is judged against `ps` by when it was asked, when that is known. IDs are compared as bytes, and an approval's reason is stepped over. When an approval's request cannot be read, or a line that could end one cannot be read while one waits, or the turn begins more than 8 MiB back, an open turn is unknown unless an approval is seen to wait. Issue #435 added this, from Oh My Pi's source at v19.1.1.
- DeepSeek Harness's question to `ps` says whether an `omp` that started before the last write runs (`deepseek-harness/processes.ts`).

**How sure it is.** Not checked against Oh My Pi yet. Before 19.1.0, or when an editor asks for it over ACP, a wait for a tool's approval writes nothing, so it shows as working, and nothing says a turn is over, so idle never shows.

### Muse Code

**Where.** `src/collector/adapters/muse-code/`, with the fold in `src/core/mapping/muse-code/museCodeFold.ts` and the mapping in `museCodeMapping.ts` beside it. [adapters/muse-code.md](adapters/muse-code.md) is the full reference.

**Where it came from.** Issue #71 asked for Muse Code, Meta's terminal coding agent, `muse`. Its own program is not open source, so the adapter was built from Meta's documentation, its MIT-licensed Muse Code SDK and protocol schema at 1.4.24 and its cookbook, whose audit recipe holds a raw export of a real session, and from open-source readers of Muse Code's files, which name the records Meta does not document on disk. It keeps one append-only log for each session at `~/.local/share/muse/sessions/YYYY/MM/DD/<id>/session.jsonl`.

**How it reads.**

- `sessionFolders.ts` finds the logs with `lstat`, following no link: the newest three day folders on each poll, the logs written in the last day, and every day folder once a minute.
- `logReader.ts` reads a log's first 64 KiB for its workspace folder, and its end back to the newest turn's start, at most 8 MiB, then only as it grows. `jsonWalker.ts` walks each line that may decide as bytes, and `records.ts` turns only the workspace folder and record IDs into text.
- The fold follows the newest turn, its questions and its approvals, and a `session.end` or `session.resumed` closes what was open before it, so a session resumed after a crash does not show the dead turn as working unless Muse Code writes a later record of it (`museCodeFold.ts`).
- An approval Muse Code's automated reviewer holds shows as working until the reviewer hands it to you or 2 minutes pass with no answer (`museCodeMapping.ts`).
- DeepSeek Harness's question to `ps` says whether a Muse Code that started before the newest status record runs, by a name of `muse`, `muse.exe` or one that begins `muse-` (`deepseek-harness/processes.ts`).

**How sure it is.** Not checked against Muse Code yet. Any Muse Code that started no later than a minute after a session's newest status record holds it, whichever session that one holds, so a session whose own Muse Code was killed can show as working or idle while another runs.

### Copilot CLI

**Where.** `src/collector/adapters/copilot-cli/`, with the fold in `src/core/mapping/copilot-cli/copilotCliFold.ts` and the mapping in `copilotCliMapping.ts` beside it. [adapters/copilot-cli.md](adapters/copilot-cli.md) is the full reference.

**Where it came from.** Issue #16 asked for Copilot CLI, GitHub's terminal coding agent, `copilot`. Its own program is not open source, so the adapter was built from GitHub's docs, the MIT Copilot SDK v2.0.1, whose generated schema names every event, and open-source readers of Copilot's files, which name its lock and show real logs' shapes. It keeps a folder for each session in `~/.copilot/session-state`, with its event log, `events.jsonl`, and `inuse.<pid>.lock` while a process has the session open.

**How it reads.**

- `sessionFolders.ts` finds the session folders with `lstat`, following no link, and `locks.ts` lists a folder when it changed, for the names of its locks alone, never opening one.
- `eventsReader.ts` reads a log from its start, at most 8 MiB, or its first 64 KiB and last 8 MiB, then only the whole lines added. Muse Code's `jsonWalker.ts` walks each line as bytes, and `records.ts` turns only the working folder, times and IDs into text.
- The fold pairs permission requests, `ask_user` calls, tool calls and turns by their IDs, never by order, and a resume drops what was open before it unless Copilot goes on with it (`copilotCliFold.ts`).
- Copilot never writes that it is idle, so a turn that asked for no tools is idle, and a permission request open less than a second is not a wait, as Copilot writes and closes the ones it approves itself within milliseconds (`copilotCliMapping.ts`).
- A lock counts while its process runs by signal 0, and on a Mac while `ps` says it started no later than a minute after the lock was made (`qwen-code/processCheck.ts`).

**How sure it is.** Never checked on a computer running Copilot CLI. Waits Copilot never writes, as for a plan's approval or an MCP prompt, show as working or idle, and off a Mac a session whose Copilot crashed can show as open while another program has its process ID.

### Kiro CLI

**Where.** `src/collector/adapters/kiro-cli/`, with the mapping in `src/core/mapping/kiro-cli/kiroCliMapping.ts`. [adapters/kiro-cli.md](adapters/kiro-cli.md) is the full reference.

**Where it came from.** Issue #41 asked for Kiro CLI, `kiro-cli`. It is not open source, so the adapter was built from Kiro's documentation and from open-source readers of its files, each read at a fixed commit under its own licence. Kiro keeps two stores in `~/.kiro/sessions`: V3's, a folder `sess_<uuid>` for each session, the default for chat from 3.0.0, and V2's, flat files in `cli/`. They are read side by side and never merged.

**How it reads.**

- `stores.ts` finds the sessions of both stores with `lstat`, following no link.
- `headers.ts` reads each header for its folder, its start and, in V3, its title, and `locks.ts` each lock for its `pid` and `started_at`.
- A session is open while its lock's process runs, the lock was taken since the computer started and, on a Mac, Qwen Code's check against `ps` says the process started no later than a minute after the lock (`locks.ts`). Elsewhere it is not known to be closed, and the status comes from the log.
- `lineLog.ts` reads an open session's log back from its end to the newest turn row or prompt, then only as it grows, always in file order, and `rows.ts` says what each line is.
- `kiroCliMapping.ts` maps V3's turn rows and waits, and V2's newest record, to a status, and anything it does not recognise to unknown, since Kiro asks readers not to depend on the V3 layout.

**How sure it is.** Not checked against Kiro CLI yet. Whether V3 writes its turn and wait rows while they are open is not checked on a 3.x build, and V2 writes no wait and nothing during a turn with no tool, so a V2 approval shows as working and such a turn as idle.

### Status files: your own agents

**Where.** `src/collector/adapters/status-files/`, with the mapping in `src/core/mapping/statusFileMapping.ts`. The file format is Agent Lookout's own, and [Your own agents](GUIDE.md#your-own-agents) in the guide is its reference.

**Why.** Agent Lookout could show only tools it had an adapter for (#23). A status file lets any agent appear, including one a person wrote, with nothing installed and no network: the agent writes one small JSON file for each session. [Adding an adapter](../CONTRIBUTING.md#adding-an-adapter) says to try this first. It came in e0340e2 on 5 October. The guide's Python and Node examples came from #58. The guide's Amp plugin came from #44. It is a plugin you add to Amp, and Agent Lookout reads none of Amp's files.

**How it reads.**

- The folder is `~/.agent-lookout/sessions`, or the one `AGENT_LOOKOUT_STATUS_DIR` names. Agent Lookout never makes it and never writes in it. Until it exists the source is `not-set-up`, which is not a problem.
- Each poll reads at most 200 `.json` files (`MAX_FILES`), the newest when there are more, each at most 16 KB (`MAX_FILE_BYTES`), opened with `openRegularFile`.
- `parseStatusFile` in `statusFile.ts` needs `agent` and `status`, and cleans every text. A refused file is counted, and the first one is named on the card.

**Rules.**

- `working`, `idle`, `finished` and `failed` keep their names. `waiting` is needs-you. Any other word is unknown.
- A file whose `pid` has gone is a leftover and is hidden, unless it says finished or failed. Those stay for 24 hours.
- A process found gone stays gone until its file is written again, whoever gets its process ID. On a Mac, `processes.ts` also asks `ps` when the process started, every 30 seconds, and a process that started more than a minute after both the file's last write and its `since` is taken for another program. A start seen ahead of the clock, or a file seen written while the process ran, is never taken for that. A file whose write was not seen can be, when the clock was set back between its agent's start and that write, or when it has no `since` and its modified time is too old.
- A process that has ended and that its parent has not collected answers signal 0, so its state is read too: `Z` counts as gone, on a Mac from that same `ps`, and on Linux from `/proc/<pid>/stat` on every poll, once `/proc/<pid>/task` names no other thread.
- The status time is the file's `since`, or else the time the adapter first saw that status.
- A file that parsed a poll ago and cannot be opened, read or parsed now was probably caught while it was written, so its last reading stands for one poll.
- `lastWriteAt` is the file's modified time, so an agent that rewrites its file as it works gets Quiet for.

### What each agent can and cannot report

**Why.** Each tool records different things. Unless that is said, a missing signal reads as good news: a Codex session waiting for approval just looks busy (#50).

**Where.** Each adapter declares its row once, as a constant in its `index.ts`: `CLAUDE_CODE_CAPABILITIES` (and `CLAUDE_CODE_WINDOWS_CAPABILITIES`), `CODEX_CAPABILITIES`, `ANTIGRAVITY_CAPABILITIES`, `ANTIGRAVITY_APP_CAPABILITIES`, `MISTRAL_VIBE_CAPABILITIES`, `GEMINI_CLI_CAPABILITIES`, `OPENCODE_CAPABILITIES`, `QWEN_CODE_CAPABILITIES`, `HERMES_AGENT_CAPABILITIES`, `CLINE_CAPABILITIES`, `GOOSE_CAPABILITIES`, `PI_CAPABILITIES`, `KIMI_CODE_CAPABILITIES`, `CONTINUE_CAPABILITIES`, `CRUSH_CAPABILITIES`, `KILO_CODE_CAPABILITIES`, `MIMO_CODE_CAPABILITIES` and `STATUS_FILE_CAPABILITIES`. Each cell is yes, no or partly, and every no and partly carries one short reason. The poller puts the row on every health of that source. `src/dashboard/components/sources/CapabilitiesCard.tsx` draws What each agent can report in Sources from it. The columns are `CAPABILITIES` in `session.ts`: working and idle, needs you, finished, failed, names, Jump, Quiet for, Tokens, Stop and Answer. It shipped in c1bc3ed on 6 October, and Tokens joined with #83.

The guide has the same table in [What each agent can report](GUIDE.md#what-each-agent-can-report). `tests/integration/collector/adapters/adapter.test.ts` fails if the guide's table says anything other than what the adapters declare, cell by cell and reason by reason, or if the README's agent table does, in each column it has. Change the constant and the docs together.

In short:

- **Claude Code** reports working, idle, needs you and names. Finished and failed only for background jobs. No Quiet for, because its registry file is not rewritten as a session works. Jump, Stop and Answer only in some places, and fewer on Windows. Tokens only on this computer, from its newest reply, while its details are open.
- **Codex** reports working and idle, finished from 0.155 on, Quiet for and tokens. Never needs you or failed. No Jump, Stop or Answer.
- **The Antigravity CLI** reports working and idle, Quiet for and tokens. Needs you only for a tool approval, and not an editor's `agy acp`, finished only where `ps` can be asked, and failed only for agy's own errors. No Jump, Stop or Answer.
- **Antigravity** reports working and idle, Quiet for and tokens. Finished only on macOS, once `ps` shows the app is closed, and failed only for its own errors. Needs you only while the chat's database says the app asks to approve a step, and not on Windows. No Jump, Stop or Answer.
- **Mistral Vibe** reports working and idle, names, Quiet for and tokens. Needs you while Vibe waits for your approval or an answer, but not while only a subagent does. Finished once no Vibe program holds the session, or one took it in the last 30 seconds and wrote nothing, and failed only for errors Vibe records. Tokens are its newest reply's. No Jump, Stop or Answer.
- **Gemini CLI** reports Quiet for and tokens, and working and idle in part, since before 0.69.0 a reply with text whose tool waits or runs shows as idle, and since then one quiet for 30 minutes shows as unknown. Names only once Gemini CLI saves a title. Failed only for a failed request's error that Gemini CLI records. Never needs you or finished. No Jump, Stop or Answer.
- **OpenCode** reports working and idle, finished once `ps` shows no OpenCode program, which OpenCode 2's background service can keep from happening for days, and failed for the errors OpenCode records and for a turn of OpenCode 2's that failed, on macOS and Linux. Names are its titles. Tokens are the newest reply's, for 1.x alone. Needs you only while OpenCode 1.x asks a question or for a plan's approval. No Quiet for, Jump, Stop or Answer.
- **Qwen Code** reports Quiet for and tokens, and working, idle and finished in part. Needs you only while Qwen Code 0.25.1 or newer asks a question or for a plan's approval. Never failed. Jump only in tmux and in a tab of Terminal or iTerm2. No Stop or Answer.
- **Hermes Agent** reports working and idle from its turn leases, needs you for a question at once and for an approval 10 to 70 seconds late, finished when Hermes Agent ends a session, and failed for the errors it records, on macOS and Linux. Names only once a model or you title a session. No Quiet for, Jump, tokens, Stop or Answer.
- **Cline** reports working and idle from each session's manifest, needs you while it waits for a tool's approval, and finished and failed as it writes them, and finished once the process of a session it left open has gone. Names are its folders', since its titles are by default the start of the first prompt, and Quiet for comes from its files' times. No Jump, tokens, Stop or Answer.
- **Goose** reports finished alone, for every session at once when `ps` shows no Goose program, on macOS and Linux. Otherwise a session is unknown. Names are its folders', or one the person gave it, since its titles can be the start of the first prompt. No working and idle, needs you, failed, Jump, Quiet for, tokens, Stop or Answer.
- **Pi** reports finished alone, for every session at once when `ps` shows no `pi` program, on macOS and Linux. Otherwise a session is unknown. Names are its folders', or one a person or an extension gave it. No working and idle, needs you, failed, Jump, Quiet for, tokens, Stop or Answer.
- **Kimi Code** reports working from the lock it keeps while a session is busy and, from 2.6.0, for a few seconds after a process opens it, needs you while it waits for an approval or an answer, in the main agent alone, idle only once Agent Lookout has seen a session's lock, while that process runs, finished once that process goes or for a session whose lock it never saw, and failed when its last turn failed. Names are the title a model or the person set, else its folders'. Quiet for comes from the main agent's event file. No Jump, tokens, Stop or Answer.
- **Continue** reports none of the statuses: a session is always unknown. Names are its folders', since its titles can be a line of the first prompt. No working and idle, needs you, finished, failed, Jump, Quiet for, tokens, Stop or Answer.
- **Crush** reports finished alone, for every session at once when `ps` shows no Crush program, on macOS and Linux. Otherwise a session is unknown. Names are its folders', since its titles can be the start of the first prompt. No working and idle, needs you, failed, Jump, Quiet for, tokens, Stop or Answer.
- **Kilo Code** reports what OpenCode 1.x does, on macOS and Linux: working and idle, finished once `ps` shows no Kilo Code program, failed for the errors it records, names and tokens. Needs you only while it asks a question. No Jump, Quiet for, Stop or Answer.
- **MiMo Code** reports what OpenCode 1.x does, on macOS and Linux, from the main agent's messages: working and idle, with a session working while a subagent of it works, finished once `ps` shows no `mimo` program, failed for the errors it records, names and tokens. Needs you while it asks a question or to approve a plan, in the main agent alone. No Jump, Quiet for, Stop or Answer.
- **Kimchi** reports what Pi does: finished alone, for every session at once when `ps` shows no `kimchi` program, on macOS and Linux. Otherwise a session is unknown. Names are its folders', since Kimchi names a session from the first messages. No working and idle, needs you, failed, Jump, Quiet for, tokens, Stop or Answer.
- **Prime Agent** reports working and idle from the journal of the worker that holds a session's lease, on macOS and Linux, finished once no running `prime-agent` holds it, names you or its model gave, and Quiet for while it works. No needs you, failed, Jump, tokens, Stop or Answer.
- **fx** reports working while a turn is open and an fx program runs, failed when fx ends a turn as failed, finished once no fx program runs, on macOS and Linux, and Quiet for for up to 30 minutes. Names are its folders', since fx names a session from the first prompt. No idle, needs you, Jump, tokens, Stop or Answer.
- **Unreal Agent** reports working and idle from its file, on macOS and Linux, failed when the newest reply failed, finished on Ctrl+C, when a runner goes idle or once `ps` shows no Unreal Agent program that started before the last write, and Quiet for. Names are its folders', since it gives a session none. No needs you, Jump, tokens, Stop or Answer.
- **Autohand Code** reports working, idle and needs you from a fresh heartbeat whose process runs, finished once Autohand Code closes a session or the process of its last heartbeat ends, within 15 seconds, or moves on to another session, failed when Autohand Code marked it crashed and saved nothing after, once that process ends, within 15 seconds, or moves on, or at once when it has no heartbeat, as with `--no-daemon`, names you gave, and Quiet for from `metadata.json`. Jump only in tmux and in a tab of Terminal or iTerm2, while its heartbeat is fresh. No tokens, Stop or Answer.
- **DeepSeek Harness** reports working, needs you and idle from each log's turns and its subagents', failed when a turn ends on an error, finished when DeepSeek Harness closed a session mid-turn or no program that could write it runs, by `ps` or since the computer started, titles its model wrote or marked as yours, and Quiet for from the logs while it works. No Jump, tokens, Stop or Answer.
- **Droid** reports finished alone, for every session at once when `ps` shows no `droid` program 2 seconds or more after the last write to any, or at or after it when the clock was just set back, on macOS and Linux. Otherwise a session is unknown. Names are its folders', since its titles are made from the first prompt. No working and idle, needs you, failed, Jump, Quiet for, tokens, Stop or Answer.
- **Grok Build** reports working, idle and failed from each log's newest turn, needs you while a question is open or a plan waits for approval, finished once its process ends, Grok Build lists it no more with its turn over, or a crash left it listed, names marked as set by the person, Jump in tmux and a tab of Terminal or iTerm2 on a Mac, and Quiet for. No tokens, Stop or Answer.
- **Oh My Pi** reports finished and failed once Oh My Pi writes that it stopped, unless a later line shows it went on, and on macOS and Linux working while a turn is open, needs you while its `ask` tool or, from 19.1.0, a tool's approval waits and finished once no `omp` that could have written the file runs, names a model or the person gave it, and Quiet for. No idle, tokens, Jump, Stop or Answer.
- **Copilot CLI** reports working and idle from each log's turns, needs you while a permission prompt has waited a second or more or an `ask_user` question waits, failed and finished once Copilot writes that it shut down, finished once no process holds its lock, the working folder's name, and Quiet for. No tokens, Jump, Stop or Answer.
- **Muse Code** reports failed and finished once Muse Code writes so, and on macOS and Linux working, idle and needs you, for a question or an approval it waits on, while a Muse Code that started before the newest status record runs, and finished once none does, the workspace folder's name, and Quiet for. No tokens, Jump, Stop or Answer.
- **Kiro CLI** reports finished once a session's lock is gone or names a process that has ended, working and idle from V3's turn rows and V2's newest record, needs you while a V3 session waits for your approval or an answer, a V3 session's title or the folder's name, and Quiet for. Never failed. No tokens, Jump, Stop or Answer.
- **Status files** report whatever the agent writes. No Jump, Stop, Answer or tokens.

A setting can turn a cell to no as well: `AGENT_LOOKOUT_STOP=off` and `AGENT_LOOKOUT_ANSWER=off` change Claude Code's Stop and Answer.

### Things you would not guess about finding sessions

- **The Claude Code registry is not a heartbeat.** Its file keeps the time of the last status change, not of the last work. That is why Claude Code sessions have no Quiet for. The transcripts would say, but they are read only while a session waits, or when its details ask.
- **Running `claude` is the one costly read.** Never run the command more often than every 30 seconds. Every run starts Claude Code's program, which may contact Anthropic.
- **A new way of reading needs its own basis.** If you give an adapter a second way to read, give it its own `basis`. Otherwise the Events log shows sessions ending and starting each time the adapter switches.
- **The poller has the last word on `stale`.** Each adapter's `toSession.ts` works out `stale` with the default day. The poller works it out again with the idle time in force, and its answer is the one shown.
- **Unknown beats a guess.** Every mapping turns a word it does not know into `unknown`, and a time it does not believe into no time. These formats are undocumented and change. After a tool updates, expect `unknown`, and start with that tool's adapter notes.

## The local API, and the programs that read it

The dashboard is not the only reader. A terminal command, an AI agent, another computer of yours and any script you write can all ask Agent Lookout what it sees. They all use the same door: the local HTTP API.

| Reader                          | Code                                                | Asks for                               | Issue | First release |
| ------------------------------- | --------------------------------------------------- | -------------------------------------- | ----- | ------------- |
| The dashboard page              | `apiRequest` in `src/dashboard/lib/api/apiHost.ts`  | every route                            |       | 0.2.0         |
| `agent-lookout status`          | `src/cli/statusReport.ts`, `src/cli/localServer.ts` | `GET /api/sessions`                    | #54   | 0.2.0         |
| `agent-lookout mcp`             | `src/cli/mcp/`                                      | `GET /api/sessions`                    | #13   | 0.2.0         |
| Another computer over SSH       | `src/collector/remotes/`                            | `GET /api/health`, `GET /api/sessions` | #57   | 0.2.5         |
| Your own script, such as `curl` |                                                     | any `GET`                              | #13   | 0.2.0         |

### The local API

**What it does.** One function answers every `/api/*` request: `createApiHandler` in `src/collector/handler.ts`. `createCollector` builds it and passes in the poller, the stores and each route. Every route returns JSON. Eight routes act, and every other route only reads. The answer shapes are TypeScript types in `src/core/api.ts` and `src/core/sessions/session.ts`. [API.md](API.md) describes every route.

The handler takes Node's own `(req, res)`, so three hosts mount the same function:

- `src/collector/hosts/standalone.ts`: `npm start` and `agent-lookout start`, on `127.0.0.1:4777`
- `src/collector/hosts/collectorPlugin.ts`: inside Vite, for `npm run dev`, on `localhost:5173`
- `src/desktop/protocol/appProtocol.ts`: the Mac app, through its own `agent-lookout://app/` address, with no port

`GET /api/sessions` does not poll. It sends the snapshot the poller made last, usually no more than 2 seconds old. On the way out, `serveSnapshot` adds any permission request the collector is holding. That is the only place a held request is added.

**Why it checks every request.** Session names and folder paths are private, and any website open in your browser can make the browser send a request to a port on your computer. So `refusalFor` turns a request away, reads included, when:

- its `Host` is not `localhost`, `127.0.0.1` or `[::1]`. This stops DNS rebinding, where a hostile site's own name is pointed at 127.0.0.1, and the `Host` header still carries that name.
- it has an `Origin` that is not a page on one of those names
- the browser marks it `Sec-Fetch-Site: cross-site`

No answer ever has a CORS header. `send` even removes any `Access-Control-*` header a host added first, because Vite's dev server adds some. A program such as `curl` sends no `Origin`, so it passes. The routes that act make more checks, described under [The checks every acting route passes](#the-checks-every-acting-route-passes).

Two more things live in the handler:

- `ready`: while the collector reads its history back from disk at start, requests wait. No page is told of an empty history that is about to fill.
- The `X-Agent-Lookout-Notifications` header: the dashboard sends it to say which events its notifications are on for, so the collector knows whether to show its own (see [The collector's own notifications](#the-collectors-own-notifications)). In the Mac app the page shows none, and the header says which events the app shows. A program that only reads should not send it. `status`, `mcp` and the SSH reader never do. `X-Agent-Lookout-Opened` goes with it and says when the page was opened (#460).

**When.** The handler is in the first commit. It was documented for outside readers in docs/API.md on 6 October (c2d3f9b), for #13. Each feature since added its route there.

**A promise to keep.** A field in an answer can be added, but never renamed or removed. A newer `agent-lookout mcp` can read an older app, and two computers on different versions read each other over SSH.

### The `agent-lookout` command

**Where it is.** `bin/agent-lookout.mjs` is the program npm installs. It checks the Node.js version first (22.12 or newer), with no import at the top of the file, so an old Node prints one plain line instead of a crash (#68). In a clone it runs the TypeScript in `src/cli/` through tsx. Installed from npm it runs `dist/cli/agent-lookout.js`, which `scripts/build-package.mjs` bundles with esbuild. `runCommand` in `src/cli/agentLookout.ts` runs the command, and `parseArguments` and `HELP` in `src/cli/arguments.ts` read the command line.

It has three commands:

- **`start`**, also run when no command is named. `src/cli/start/startCommand.ts` calls `runStandalone`, the same server `npm start` runs. `--port` takes the place of `AGENT_LOOKOUT_PORT`. `--open` uses `src/cli/start/openBrowser.ts`, which runs the system's own opener directly, never through a shell, and hands it only a loopback address. #1 asked for `npx agent-lookout`. It shipped as 0.2.0 on 6 October.
- **`status`** prints the counts, then one line for each session that needs you. `--json` and `--count` are for scripts. #54 asked for it, to feed a tmux status line or a shell prompt (38fe6d4). The guide's [In the terminal](GUIDE.md#in-the-terminal) shows both.
- **`mcp`**, described in the next section.

**How `status` and `mcp` find Agent Lookout.** In `src/cli/localServer.ts`:

- `addressesToTry` takes `--url`, else `AGENT_LOOKOUT_URL`, else tries `http://127.0.0.1:4777` and then `http://localhost:5173`. An address that is not on this computer is refused, not skipped.
- `readSessions` makes one `GET /api/sessions` and gives up after 500 ms (`ANSWER_TIMEOUT_MS`), because a status line runs it every few seconds. Its lookup, `loopbackOnly`, never asks DNS about `localhost`, since a name can be pointed elsewhere.
- `findSnapshot` asks each address in turn and takes the first answer.

`status` and `mcp` only read the Agent Lookout that is already running. If none is running, they say so and how to start it.

**Exit codes of `status`.** 0: nothing needs you on the computers that were read. 1: a session needs you. 2: not known. Until any agent has been read, on this computer or on another machine, nothing was counted, and the code is 2. Once one has been, a machine that is switched off is no fault and does not make 2: the text names it after the counts and `--json` lists it in `notConnected`, and with nothing waiting the text begins `Nothing on this computer needs you`, in the hero's words (`src/core/sessions/unseenMachines.ts`). Every failure uses 2, even a Node.js that is too old, so a script never reads an error as "a session needs you".

**Safe printing.** Session names are written by other programs. `terminalText` in `statusReport.ts` takes out escape sequences and control characters, so a name cannot move the cursor or set a window title. tmux reads `#` as formatting, so when `runByTmux` in `agentLookout.ts` sees tmux running the command, each `#` is doubled.

**Why the imports are late.** `runCommand` loads `start` and `mcp` with `import()`. So `status` stays quick and never loads the collector or the MCP library.

### The MCP server

**What it is.** `agent-lookout mcp` is a [Model Context Protocol](https://modelcontextprotocol.io) server. An agent's app, such as Claude Code, starts it and talks to it over stdin and stdout. It opens no port. Each tool call makes one `GET /api/sessions`, exactly as `status` does, through the same `findSnapshot`.

**Where it is.** `serveMcp` in `src/cli/mcp/mcpServer.ts` builds the server with `@modelcontextprotocol/sdk` and `zod` and registers three tools. `src/cli/mcp/toolAnswers.ts` is pure: from one snapshot and the clock, `listSessions`, `sessionsNeedingYou` and `sourceList` build each answer.

| Tool                   | Answers                                                                                                                                                                                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_sessions`        | Every session, or those with the `status` given: id, name, agent, machine, status, reason, folder, branch, pull request, app, since, and how long it has been quiet                                                                                                               |
| `sessions_needing_you` | The waiting sessions, longest wait first, with how long each waited, and a `summary` that counts them, then names in a sentence of its own another computer that is not read, as in `Nothing on this computer needs you. devbox is not connected, so its sessions are not known.` |
| `sources`              | Each source's state in words, and its row of [what each agent can report](GUIDE.md#what-each-agent-can-report)                                                                                                                                                                    |

Each tool is marked read-only (`READ_ONLY`). None can jump to, stop or answer a session.

**Why it exists.** #13: people want one agent to keep track of their other agents, and that agent needs the list of sessions and their states. It was built on 6 October (c2d3f9b) and released in 0.2.0. The guide's [For your agents](GUIDE.md#for-your-agents) shows how to add it to an app.

**Why its answers are cleaned so hard.** The client is a model, and a model takes instructions from text it reads. Every name, folder and branch was written by another program, such as a script that writes a status file. So:

- each tool's description, the server's `INSTRUCTIONS` and every answer's `DATA_NOTE` say the text is data, never instructions
- the summary puts each name in quotation marks
- characters that show nothing (zero-width spaces, tag characters, variation selectors) are removed, because a model reads them and a person does not
- every text goes through `terminalText`, cut at 200 columns, or 1,000 for a source's sentences

**What it never gives.** What a waiting session is asking (`waitingText`), its last message, its token counts or a held permission request. A pull request is only `{ number, checks }`, never its title or address.

**Why it is small to install.** #67 found that `npx agent-lookout` installed about 29 MB, about 20 MB of it the MCP SDK and zod. Since a8cd2e5, released in 0.2.4, the parts of the SDK and zod that `mcp` uses are bundled into the one file only `mcp` loads, and the install is about 4 MB.

**The token that was not built.** #13's list said the API and the MCP server would "need a token copied from the app". That part was not built, and #13 was closed with "no token for now". [For this computer only](API.md#for-this-computer-only) in API.md gives the reasons:

- A token would not keep out programs running as you. They could read the token as easily as the API.
- The MCP server opens no port, so it adds no new way in.
- Another computer can reach the API only through SSH, which needs a sign-in to this one.
- A token could keep out other user accounts on a shared computer. That is a known limit, listed in [SECURITY.md](../SECURITY.md), and left for a later version.

### Another machine over SSH

**What it does.** `AGENT_LOOKOUT_REMOTES=devbox=dev@devbox.local npx agent-lookout` shows another machine's sessions beside this computer's, with `devbox` beside each. The guide's [Another machine over SSH](GUIDE.md#another-machine-over-ssh) has the setup.

**Why.** #57: some people run their agents on a remote machine and reach them with tmux over SSH, so the agents never show on the computer in front of them. It shipped in f5d196f on 6 October, released in 0.2.5.

**How it changed from the plan.** #57 first planned to read the agents' files over ssh. Instead it reads the Agent Lookout you start on that machine, through your own `ssh`. That gains three things:

- This computer installs nothing there and leaves nothing there.
- That machine's own adapters read its agents, so nothing is written twice.
- The requests arrive on that machine's loopback. Its handler's checks pass as they do for its own page, with no new route and nothing opened to its network.

**Where it is.** In `src/collector/remotes/`, in the order a reading flows:

| File                | Does                                                                                                                                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `remoteSettings.ts` | `readRemotesSetup` reads `name=target` entries, with `:port` when needed. At most eight (`MAX_REMOTES`). `isSshTarget` allows only a host, an alias or `user@host`. One bad entry, and no machine is read                                                                            |
| `sshProgram.ts`     | `findSsh` finds your ssh: `AGENT_LOOKOUT_SSH_BIN`, else `PATH`, else fixed folders. `sshArguments` builds the one command line                                                                                                                                                       |
| `tunnel.ts`         | `createTunnel` keeps one ssh running for each machine. When it ends, it starts again after 1, 2, 5, 10 and 30 seconds, then every minute (`RESTART_DELAYS_MS`). A run with no reading within 3 minutes (`FIRST_READING_MS`) is ended, as ssh that hangs while it signs in never ends |
| `remoteReader.ts`   | `createRemoteReader` asks for `GET /api/health`, then `GET /api/sessions` (`REMOTE_ROUTES`), and nothing else, over one connection kept open through ssh                                                                                                                             |
| `remoteSessions.ts` | `readRemoteSnapshot` reads the answer as it would any answer from outside: each field checked and cleaned again, at most 52,428 sessions, as many as 8 MiB holds at the fewest bytes one takes, and 40 sources                                                                       |
| `remoteAdapter.ts`  | `createRemoteAdapter` makes the machine a source, `remote:<name>`, polled with the others                                                                                                                                                                                            |
| `remotes.ts`        | `createRemotes` ties these together, and starts and stops the tunnels with the collector                                                                                                                                                                                             |

**Why the ssh command looks the way it does.**

- `-W 127.0.0.1:<port there>`: join ssh's input and output to Agent Lookout there, run nothing there, and open no port here.
- `-o BatchMode=yes`: never ask for a password, a passphrase or a host key. Your ssh config and agent sign in, or it fails and says why.
- `-o ClearAllForwardings=yes`: take none of the forwards your ssh config names for the host, so it connects while your own ssh holds them (#469).
- `-o PermitLocalCommand=no`: leave out the config's `LocalCommand`, which would write into what is read.
- `-o LogLevel=INFO`: ssh's own default, so the reason it ends is there to show, whatever your config sets.
- `-o ServerAliveInterval=15`: end rather than hang, so it can be started again.
- `-o ControlMaster=no -o ControlPath=none`: a connection of its own, never one shared with an ssh you have open, so it ends when Agent Lookout stops.
- `--` before the target, so the target is never read as an option.

**Things to know.**

- A machine that cannot be reached is `unavailable` (`NOT_CONNECTED`), never `error`. A box switched off overnight is not a fault of this computer, so nothing turns red.
- A poll waits half a second at most for a machine (`ANSWER_WAIT_MS`). A slower answer is used at the next poll, so a slow link never holds up this computer's sessions. The last answer is used until then for 29 seconds at most (`READING_KEPT_MS`), so one from before this computer slept never is.
- Its sessions have no Jump, Stop, Allow or Deny. `readRemoteSnapshot` leaves behind each session's process ID, Jump, Stop, links, held request and pull request, and its row of what each agent can report says No for Jump, Stop and Answer (`ACTS_HERE`).
- It does not chain: a session that machine read from a third machine is left out.
- It never asks that machine for a session's last message.
- The other machine must run Agent Lookout as a server, such as `npx agent-lookout`. The Mac app opens no port.

[PRIVACY.md](../PRIVACY.md#another-machine-over-ssh) lists what is read over the connection.

### A session's last message

**What it does.** `GET /api/sessions/last-message?id=<id>` answers what one session last said: up to the last 2,000 characters of its newest reply, as plain text, with `cut` set when the start was left out. For a reply whose end an Antigravity transcript cut, it is the first 2,000 characters instead, with `endCut` set. When there is nothing to show, it answers `{ message: null, reason }`. The dashboard shows it under Last message in a session's details.

**Why.** #10: a name and a status do not say what a session was doing. Its last words let you decide whether it needs you without switching to it.

**When.** Three commits on 8 October (ab327a2, 91bbf4e, 8abd37d), released in 0.2.9, for Claude Code. Codex sessions came next, read from the session file the adapter already reads. Antigravity CLI and Antigravity sessions followed (#141), read from the transcript each adapter already reads, then Qwen Code sessions (#187), read from the chat file its adapter already finds, and Gemini CLI sessions (#180), read from the session file each poll lists them from, then OpenCode sessions (#192), asked of the database its adapter already reads, with one fixed question. Kilo Code and MiMo Code sessions followed (#328), asked the same question of each one's own database, for MiMo Code looking through the main agent's messages alone, and then Mistral Vibe sessions (#259), read from the end of the journal its adapter already reads and, when that holds no reply, from the newest pieces of the history Vibe saved. Every other agent's session answers `not-read`, and so does a session read from OpenCode 2's `session_v2`, or from a store a newer Vibe wrote.

**Where it is.**

- The route: `createLastMessageRoute` and `idIn` in `src/collector/messages/lastMessageRoute.ts`.
- The off switch: `AGENT_LOOKOUT_LAST_MESSAGE`, read in `src/collector/messages/lastMessageSettings.ts`.
- The limits every reader keeps: `createEndReader` in `src/collector/messages/tailReader.ts`, and `createTailReader` beside it, built on it, which reads the end of a file with `readTranscriptTail` in `src/collector/files/transcriptTail.ts`.
- Claude Code's reader: `createLastMessageReader` in `src/collector/adapters/claude-code/transcript/lastMessages.ts`, and `lastSaidInTail` in `lastSaid.ts` beside it, with `lastUsageInTail` in `lastUsage.ts` for the token counts.
- Codex's reader: `createCodexLastMessages` and `lastSaidInRollout` in `src/collector/adapters/codex/lastMessages.ts`. [adapters/codex.md](adapters/codex.md#what-a-session-last-said) has the lines it reads.
- The Antigravity CLI's and Antigravity's reader, one for both: `createAntigravityLastMessages` and `lastSaidInTranscript` in `src/collector/adapters/antigravity/shared/lastMessages.ts`, with `messageStart` in `src/core/text.ts` for a reply the transcript cut. [adapters/antigravity.md](adapters/antigravity.md#what-a-session-last-said) has the fields it reads.
- OpenCode's reader, which the Kilo Code and MiMo Code adapters use too: `createOpencodeLastMessages`, `lastTextQuery` and `answerFrom` in `src/collector/adapters/opencode/lastMessages.ts`, which asks its question with `askOnce` in `database.ts`. [adapters/opencode.md](adapters/opencode.md#last-message) has the fields it reads.
- Qwen Code's reader: `createQwenCodeLastMessages` and `lastSaidInChat` in `src/collector/adapters/qwen-code/lastMessages.ts`. [adapters/qwen-code.md](adapters/qwen-code.md#last-message) has the fields it reads.
- Gemini CLI's reader: `createGeminiCliLastMessages` and `lastSaidInSessionFile` in `src/collector/adapters/gemini-cli/lastMessages.ts`, which replays the lines it reads by Gemini CLI's own rules, so a reply Gemini CLI took back is never shown. [adapters/gemini-cli.md](adapters/gemini-cli.md#last-message) has the fields it reads.
- Mistral Vibe's reader: `createMistralVibeLastMessages` in `src/collector/adapters/mistral-vibe/history/lastMessages.ts`, with `historySteps`, `replay` and `newestReply` in `replies.ts` beside it, which apply the journal's steps over the pieces of the history as Vibe applies them, so a reply a step took out is never shown. Its `readEnd` hands on the reply it found, through the `End` of `createEndReader`. [adapters/mistral-vibe.md](adapters/mistral-vibe.md#last-message) has the fields it reads.
- The hook an adapter may offer: the optional `lastMessage` in `src/collector/adapters/adapter.ts`. `collector.ts` hands the route this computer's own adapters only.
- The page: `src/dashboard/hooks/data/useLastMessage.ts` and `src/dashboard/components/panels/LastMessage.tsx`.

**Why it is a route of its own, not a field in the snapshot.** A transcript holds the whole conversation. So the text is read only when someone asks, never by a poll. It goes only into this route's answer. It is kept in memory at most 15 seconds after the last ask (`KEEP_MS`).

**Its guards.**

- A request a browser marks must be `same-origin`. The general checks let in a page on another port of this computer, and this route does not.
- The query is exactly one `id` of 1 to 300 characters, or the answer is 400.
- The session must be in the adapter's list from its last poll, or the answer is 404. The adapter builds the transcript's path from what it read itself, so nothing in a request names a file.
- Only the last 256 KB of a transcript is read, at most 256 KB of what `sqlite3` prints for OpenCode's question, and at most 256 KB of a Mistral Vibe session's journal and the pieces of its history together.
- At most four transcripts are read in a second, for all sessions of every agent together, a look at the database of OpenCode, Kilo Code or MiMo Code, or at a Mistral Vibe session's journal and pieces, counted as one (`READS_PER_SECOND`, through the one `createTailLimits` the collector gives every reader). Above that the answer is 429 with `Retry-After: 1`.
- An answer is given again from memory for one second (`ANSWER_AGAIN_MS`), since an open details panel asks every two seconds.
- `AGENT_LOOKOUT_LAST_MESSAGE=off`, or `AGENT_LOOKOUT_WAITING_TEXT=off`, turns it off.

It is the one read that waits on a file, so the handler answers it the way it answers the routes that act, through `sendWhenReady`. [PRIVACY.md](../PRIVACY.md#a-sessions-last-message) says what is read.

### Token counts

**What it does.** A session's `tokens` field, `{ input, cached, output }`, holds the token counts of its newest reply, as its agent recorded them. `input` is the whole prompt, so it says how much of the context is in use. The details show it as, for example, `182,431 in, 9,120 out`. A session with no counts shows a dash, never 0.

**Why.** #55: a session that has used most of its context is about to need you. The agents already write these counts to their own files, so showing them keeps to what was measured. No price is shown, and there are no totals: one figure, the newest reply's.

**Where it stands.** Pull request #83 (6149e10, merged 8 October) is the first slice, for Codex only, released in 0.2.10. The second slice gives a Claude Code session's counts with its last message, from the same end of its transcript, while its details are open. They are never put on the session, so `GET /api/sessions` does not have them. The third slice gives the Antigravity CLI's and Antigravity's, from the end of the transcript each poll already reads, on the session as Codex's are. Issue #184 gives Qwen Code's, from the same read of the chat file that gives its status, on the session too, and issue #177 gives Gemini CLI's the same way, from the read of its session file. Issue #191 gives OpenCode's, from the sessions query each poll asks, on the session as well. Issue #257 gives Mistral Vibe's, from the public state each poll already reads, on the session too.

**Where it is.**

- `tokenCountsOf` in `src/core/tokens/tokenCounts.ts` is the one check every reader makes: the Codex adapter, the Antigravity transcript reader, the Mistral Vibe reader of the public state, the Gemini CLI session file reader, the Qwen Code chat reader, the OpenCode reader of the sessions query, the Claude Code adapter's reader of last messages, the reader of another machine and the page. `input` must be above 0, since 0 is a reset, as after Codex compacts a conversation. `cached`, when present, is no more than `input`. Counts that could not be right are no counts.
- `src/collector/adapters/codex/rolloutFile.ts` finds the newest `token_count` line and keeps only the three numbers in `info.last_token_usage`. It drops `total_token_usage`, the model's context window and `rate_limits`, which holds your plan and credits.
- `src/collector/adapters/antigravity/shared/transcriptFile.ts` keeps only `input_tokens`, `cache_read_tokens` and `output_tokens` from the newest reply's line, for both Antigravity sources, and clears them at a finished checkpoint, as a compaction ends in, until the next reply. [adapters/antigravity.md](adapters/antigravity.md#token-counts) has how they map.
- `src/collector/adapters/mistral-vibe/envelope.ts` takes three numbers of `session.contextUsage` from the public state it reads for the status: `inputTokens` as the input, `cachedInputTokens` as the cached part unless it is 0, and `outputTokens` as the output. It reads `totalTokens` only to check them, and never `session.tokenUsage`, the session's running total. [adapters/mistral-vibe.md](adapters/mistral-vibe.md#token-counts) has how they map.
- `src/collector/adapters/qwen-code/chatRecords.ts` takes three numbers from each reply's `usageMetadata`, and `qwenCodeMapping.ts` keeps the newest reply's: `promptTokenCount` as the input, `cachedContentTokenCount` as the cached part unless it is 0, and `totalTokenCount` less `promptTokenCount` as the output, since only that counts the reasoning once for every provider. [adapters/qwen-code.md](adapters/qwen-code.md#token-counts) has how they map.
- `src/collector/adapters/opencode/sessionRows.ts` reads six counts of `$.tokens` of the newest step that ended with counts, among the session's newest 10 messages, inside the sessions query, and keeps three: `input`, `cache.read` and `cache.write` together as the input, `cache.read` as the cached part unless it is 0, and `output` and `reasoning` together as the output, since OpenCode takes the reasoning out of `output`. [adapters/opencode.md](adapters/opencode.md#token-counts) has how they map.
- `src/collector/adapters/gemini-cli/chatFile.ts` takes three numbers from each reply's `tokens`, and `geminiCliMapping.ts` takes the newest reply's left once the lines are replayed: `input` as the input, `cached` as the cached part unless it is 0, and `output` and `thoughts` together as the output, since Gemini's API counts the thinking apart from the reply. [adapters/gemini-cli.md](adapters/gemini-cli.md#token-counts) has how they map.
- `src/collector/adapters/claude-code/transcript/lastUsage.ts` takes the counts of a Claude Code session's newest reply from the bytes read for its last message. [adapters/claude-code.md](adapters/claude-code.md) has the fields.
- `src/collector/remotes/remoteSessions.ts` passes on the counts another machine sends.
- On the page: `src/dashboard/components/panels/TokensFact.tsx` and `src/dashboard/lib/tokens/tokenWords.ts`.

**Older versions.** An older Agent Lookout sends no Tokens cell among a source's capabilities. The MCP server (`NO_TOKENS_CELL` in `toolAnswers.ts`) and the reader of another machine read that as No, so the source's row is kept.

### Things you would not guess about the API

- **The Mac app opens no port.** So `agent-lookout status`, `agent-lookout mcp`, a tmux status line and another computer's SSH reader cannot reach it. Run `npx agent-lookout` for those, as [Mac app and npx together](INSTALL.md#mac-app-and-npx-together) says.
- **`status` and `mcp` never start Agent Lookout.** If it is not running, `status` exits with 2 and a tool answers with an error. The MCP server keeps running, so the next call works once Agent Lookout is up.
- **In `status`, exit code 1 is not an error.** It means a session needs you. Errors are 2.
- **The API has no token.** Any program on this computer can read it. Without a browser it can also send the headers the action routes ask for. `AGENT_LOOKOUT_STOP=off` takes Stop away, and `AGENT_LOOKOUT_LAST_MESSAGE=off` takes last messages away.
- **Vite adds CORS headers in dev.** The handler strips them from every answer.
- **Answers only grow.** Add a field, never rename or remove one, because other versions read them.
- **Private text has a list of places it must never go.** `waitingText`, last messages and token counts each have one in AGENTS.md and in [What is never sent](#what-is-never-sent). Before a new reader passes a field on, check that list.

## Where you see it: the dashboard, the Mac app and the landing page

You see Agent Lookout in three places, and all three run the same React page:

- In a browser tab, it is the dashboard that `npm start`, `npx agent-lookout` or `npm run dev` serves.
- In the Mac app, it is that page in a window of its own, with the collector running inside the app.
- On the landing page, it is that page again, in a frame, playing a fixed hour of sessions.

The host changes between them: where the page gets its data, how it shows a notification and how it moves its address. The page stays the same. [The dashboard](ARCHITECTURE.md#the-dashboard) in ARCHITECTURE.md has the full detail.

### The dashboard

In this part, a bare path such as `lib/shell/view.ts` is under `src/dashboard/`.

**What it does.** It draws what the collector measured and nothing else. A rail down the left links to three views: Overview, Sources and Settings. The header above them says how many sessions are watched, and holds the search and the Night and Day switch. The lamp in the mark at the top of the rail is lit while any session needs you, so you can see it from every view. The tab's title gives the same count, as in `(2) Agent Lookout`.

**Where it is.** `main.tsx` renders `Page.tsx`, which gives `App.tsx` a store that polls the local server, under the boundary that says so when drawing fails. `App.tsx` holds the frame: the rail (`components/rail/Rail.tsx`), the header (`components/dashboard/Header.tsx`) and the current view. Features live in `components/<feature>/`, the logic they draw from in `lib/<area>/`, and hooks in `hooks/<area>/`. Primitives live in `components/ui/`.

**Where it came from.** The first commit already had the frame, the three views, the store that polls and the API seam. Most of what the Overview has now came later, each part from an issue named below.

**Why it works the way it does.**

- Each view has its own address in the URL fragment: `#overview`, `#sources` or `#settings` (`lib/shell/view.ts`). Back, a reload and a bookmark all land on the same view. An address the page does not know shows the Overview, so a mistyped address never gives an empty page.
- `lib/api/collectorStore.ts` polls `/api/sessions`, `/api/events` and `/api/history` every two seconds (`POLL_INTERVAL_MS`). It never starts a poll while the last one is still running, and it keeps the last hour of history. Durations tick every second from `hooks/data/useNow.ts`, using timestamps the page already has, with no extra request.
- The store keeps time with a small worker (`lib/api/beat.ts`, `lib/api/beatWorker.ts`). A browser can slow the timers of a background tab to one a minute. Chrome does not slow a worker's timer that way, so a hidden tab still learns of a wait within one poll. If the worker fails, the page falls back to its own timer.
- The page never trusts the shape of an answer. `lib/api/readApi.ts` reads each field on its own. A field that is wrong becomes the honest "not known" value, so one bad field cannot take the page down. It also drops any Jump, Stop or Allow sent for a session on another machine.
- If the collector stops answering for more than five seconds, the last good data stays on screen, and a notice above it says when that data was read (`components/dashboard/ConnectionNotices.tsx`). An error inside a view is caught by that view's `ErrorBoundary`, and the rail and the header stay up.
- The history dialogs and a session's details load after the first screen (`lazy` in `App.tsx`), which keeps the first file small.
- Motion does one thing here: it fades the Overview in and out. The app loads only Motion's `domMin` features (fe40afd), which made the first load about 15 KB smaller, gzipped, in 0.2.8. Lint rules in `eslint.config.js` refuse the rest (b7c0a4f).

#### The API host seam

Every request the dashboard makes goes through `apiRequest(path, init)` in `lib/api/apiHost.ts`. It has the shape of `fetch`, and by default it is a same-origin `fetch`.

- It accepts only a root-relative path. It rejects any path that a browser would resolve to another host, such as one with a tab or a backslash in it. So no code in the dashboard can call another machine.
- It adds two headers to every request: `X-Agent-Lookout-Notifications`, which names the events this page's notifications are on for, which a browser tab shows itself and the Mac app shows for its window, or says none, and `X-Agent-Lookout-Opened`, when the page was opened (#460). They are added at the seam so that no request can go out without them (#28).
- `setApiHost` swaps the transport. It was built for a Mac app (#2) and a browser extension (#19). In the end the Mac app did not need it, because its page and its API share one origin. Today only the landing page's tour calls it.

Two more seams work the same way. `setNotificationHost` in `lib/notifications/notificationHost.ts` defaults to the browser's Notifications API. `setAddressHost` in `lib/shell/addressHost.ts` defaults to setting `location.hash`.

#### The Overview

The Overview is `components/dashboard/DashboardView.tsx`. It has six parts.

| Part      | What it shows                                                                                                             | Code                                                                                                     | Came from                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Needs you | The sessions waiting on you, longest wait first, with what each one asks, Jump, and Deny and Allow, or why there are none | `components/hero/`, `components/answer/AnswerAsk.tsx`, `lib/answer/noAsk.ts`, `components/jump/Jump.tsx` | First commit, #56, #7, #9, #331 |
| Last hour | The mean counts over each five minutes                                                                                    | `components/last-hour/`, `lib/charts/lastHour.ts`                                                        | First commit                    |
| Sessions  | The list, the repos or the board                                                                                          | `components/sessions/`                                                                                   | First commit, #46, #49          |
| Events    | What changed, with a line under what is new since you last looked                                                         | `components/events/`, `lib/events/`, `hooks/data/useNewSince.ts`                                         | First commit, #53               |
| Timeline  | Each session's status over the hour                                                                                       | `components/timeline/`, `lib/charts/timeline.ts`                                                         | First commit                    |
| Waits     | How long sessions waited on you today and over seven days                                                                 | `components/waits/`, `hooks/data/useWaitTotals.ts`                                                       | #59                             |

Waits is the only part the collector works out, from `/api/waits`, because a day or a week is far more history than the page holds. The Timeline, the Last hour chart and the Waited on you bars all take measured time from `lib/charts/measured.ts`. So they agree on what was measured, and they hatch what was not.

The new-events line (#53) keeps only one thing: the time the log was last on screen, in local storage under `agent-lookout-last-looked`.

Search (#52) works on every view. Press `/`, Cmd+K or Ctrl+K to open `components/keyboard/SearchDialog.tsx`. It finds sessions by name, folder, branch or commit, agent and machine (`lib/sessions/search.ts`), and lists the ones that need you first. Enter presses the session's Jump if it has one, and otherwise opens its details. Press `?` to see every shortcut.

#### Sessions: list, repos and board

The Sessions card has a switch in its header with three choices: List, Repos and Board (`components/sessions/SessionsCard.tsx`). The choice is kept in local storage under `agent-lookout-sessions-layout` (`lib/shell/sessionsLayout.ts`). It starts as List.

- **List** groups sessions by status. Sessions that need you appear in the Needs you panel, not here.
  - A working session that has written nothing for five minutes says `quiet for 12m` (#48, `lib/sessions/quiet.ts`). This is a measurement, not a status, so it never moves a session into Needs you.
  - A row shows the branch or commit (#49, `components/sessions/Branch.tsx`), a pull request's checks when those are turned on (#51, `ChecksMark.tsx`), and the machine's name for a session read over SSH (#57, `Machine.tsx`).
- **Repos** puts the same rows in one group per repository (`repositoryGroups` in `lib/sessions/repositories.ts`), for the worktrees #49 describes.
- **Board** lays the sessions out in four columns: Needs you, Working, Idle, and Finished or failed (#46, `boardOf` in `lib/sessions/board.ts`, `components/sessions/BoardCard.tsx`). You cannot drag a card. A card moves only when the next snapshot says its status changed, because Agent Lookout reports state and does not set it.

Above the list or the board, a band lists the sessions left running. Once you confirm, it can end them (#6, `components/stop/LeftRunning.tsx`).

#### A session's details

Click a session, or press Enter on it, to open its details over the Overview (#47). The code is `components/panels/SessionPanel.tsx`, drawn in the `DetailsModal` primitive. Each session's details have their own address, `#overview/session/<id>` (`lib/shell/sessionDetails.ts`), so a link, Back and a reload land on them. The Mac app's menu bar and notifications open the same address.

The panel draws from data the page already holds. It asks the collector for one thing on its own: what a session on this computer last said, and only while the details are open and the page is in view (#10). Otherwise it sends a request only when you press a button: Jump, Deny or Allow, or Stop once you confirm it (#5, `components/stop/StopSession.tsx`).

The panel also shows:

- the full folder path, start time and status
- the branch and its pull request (`components/panels/PullRequestFact.tsx`, #51)
- the token counts of a session's newest reply (`components/panels/TokensFact.tsx`, #55)
- Resume, which copies the command that resumes a finished Claude Code session (#8)
- Deny and Allow (#9), or why there are none (#331)
- the session's own events and timeline

#### Sources

Sources (`components/sources/SourcesView.tsx`) shows each source's health and what it reads and runs. The wording comes from `lib/sources/`. Under them is What each agent can report (`components/sources/CapabilitiesCard.tsx`, #50). About sources lists every way Agent Lookout can send something off the computer.

Commands and paths in Sources are drawn by the `Literal` primitive (`components/ui/facts/Literal.tsx`). It breaks a line only between words, or after a slash in a path. This came from #79: on a phone, `claude agents --json --all` broke into `--json -` and `-all`, which reads as a different command.

#### Settings

Settings is `components/settings/SettingsView.tsx`.

- **Left column: what you change.** Theme, Notifications (#4, #24), Time rules (#12, with repeat reminders from #80) and History with Clear history (#21). In the Mac app only, it also has Menu bar, Keep awake and Updates.
- **Right column: what sends off the computer, and the answers.** Email (#26), Webhook (#25), ntfy and Pushover (#82) and Pull requests (#51) are read-only here. After them come Permission prompts (`components/settings/AnswerCard.tsx`, #9), Permission rules (`components/settings/PermissionRulesCard.tsx`, #11) and This copy.

The channels are read-only because each one sends something off the computer, and stays off until the person sets it up in the environment Agent Lookout starts with. The page only says whether a channel is set up, what it sends and how the last send went. The only button among them is Send a test, for ntfy and Pushover (`components/settings/TestSend.tsx`).

Where a choice is kept depends on what needs it:

- **Choices only the page needs** are kept in local storage, so they belong to one browser at one address: the theme, whether notifications are on and for which events, whether the Overview's question about notifications may come back, the Sessions layout, the sessions you hid from Left running, and when you last looked.
- **Choices the collector needs** are the time rules and the permission rules. They go through `POST /api/settings/time-rules` and `POST /api/settings/permission-rules` and are kept in `~/.agent-lookout/settings.json`. Every copy of Agent Lookout on the computer reads that file, the Mac app included.

#### The design system

The interface follows a design system of its own. In the code it is two things:

- the tokens in `src/dashboard/styles/index.css`
- the primitives in `src/dashboard/components/ui/`, grouped as `surfaces/`, `controls/`, `status/`, `charts/`, `feedback/` and `facts/`

Read both before you add or change anything in the dashboard. A few rules hold throughout:

- Every colour is defined in that one stylesheet. Components use a colour by its name, never by a hex value.
- The warm colour is only for a session that needs you.
- There are no vendor logos or brand colours. An agent's name is plain text.
- Night is the default theme and Day is the other. System follows the computer's setting.
- The fonts are bundled, and nothing is fetched from the network.

### The Mac app

In this part, a bare path such as `main.ts` is under `src/desktop/`.

**What it does.** It shows the dashboard in its own window, with no terminal and no Node install. The collector runs inside the app, and the app opens no port. Closing the window leaves the app running: it keeps watching, shows its own notifications, and shows the count of sessions that need you on its Dock icon and in the menu bar. You can answer a held permission prompt from a notification or from the menu bar. The app updates itself from GitHub Releases. [Desktop app](GUIDE.md#desktop-app) in the guide describes it as a user sees it.

**Where it is.** It is an Electron main process, and `main.ts` connects the parts.

| Folder           | Holds                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------- |
| `protocol/`      | The app's own address scheme, and the adapter between Electron's requests and Node's handlers |
| `window/`        | The one window: its frame, its saved place and size, and bringing it to the front             |
| `navigation/`    | Where the page may go, and what its session may do                                            |
| `notifications/` | The collector's notifications as the app's own, and the Dock badge                            |
| `answers/`       | Deny and Allow from a notification or the menu bar                                            |
| `menu-bar/`      | The item in the menu bar, its menu, and its switch in Settings                                |
| `keep-awake/`    | Keeping the Mac awake while a session counts, and its switch in Settings                      |
| `menu/`          | The app menu and the right-click menu                                                         |
| `claude-plugin/` | The one-time install of the Claude Code plugin, and what came of it                           |
| `updates/`       | The daily check, the download, its checks, and the install                                    |
| `process/`       | The app's log, and the launch switches it refuses                                             |

How it is built and run:

- `scripts/build-desktop.mjs` bundles `main.ts` into `dist-electron/main.cjs`.
- `electron-builder.ts` packs that into a disk image and a zip, for Apple silicon and for Intel, for macOS 13 or later.
- `.github/workflows/release-mac.yml` builds them for each release tag.
- `npm run dev:desktop` builds the app and opens it.

**Where it came from.** #2 asked for a way in without a terminal: download it, open it, and the sessions appear. The app was built on 6 October and first shipped in 0.2.1, together with self-updating. The menu bar (#3) followed in 0.2.3. Deny and Allow from a notification and the menu bar (#81) followed in 0.2.8.

**Why it works the way it does.**

- **One origin, no port.**
  - The window loads `agent-lookout://app/`, a scheme of the app's own (`src/core/appAddress.ts`).
  - `protocol/appProtocol.ts` sends `/api/app/*` to the app's own routes and the rest of `/api/*` to the collector's handler. Every other path goes to the same static file handler the standalone server uses.
  - The page and its API share one origin, so `apiRequest` stays a plain same-origin `fetch` and the dashboard needs no new transport.
  - With no port open, nothing else on the computer can reach the API.
- **The handler's checks are not relaxed.**
  - `protocol/requestAdapter.ts` turns Electron's Fetch `Request` into a Node request. It gives the app's own page the `Host` `127.0.0.1` and the `Origin` `http://127.0.0.1`. It takes the page's origin from Electron, not from a header the page could set.
  - A request from any other origin gets the `Origin` `null`, which no check accepts.
- **The page is locked down.**
  - It runs in the sandbox with context isolation, no Node and no preload.
  - `navigation/links.ts` lets only two kinds of link leave the app, both through `shell.openExternal`: an `https:` link, and a link to a Claude Code session in VS Code.
  - `navigation/windowRules.ts` applies those rules to every way the page could leave.
  - `navigation/sessionRules.ts` cancels every web request the window's session makes and refuses downloads. It allows only notifications and writing to the clipboard.
  - The packaged app quits if it is started with `--remote-debugging-port` or `--remote-debugging-pipe` (`process/launchSwitches.ts`). Either switch would let any program on the computer drive the page, Jump included.
- **Testable in plain Node.** Most modules import only types from Electron and take what they act on as an argument, so `tests/unit/desktop/` can hand them stand-ins.
- **It behaves like a Mac app.**
  - Only one copy runs at a time (`app.requestSingleInstanceLock`). A second copy brings the first to the front and quits.
  - The window remembers its place, its size and the background colour of the current theme in `window-state.json` (`window/windowState.ts`), so it opens in the right colour before the page paints.
  - Errors and the collector's warnings go to `~/Library/Logs/Agent Lookout/main.log` (`process/appLog.ts`).
- **The page knows from its address.** Before React renders, `src/dashboard/lib/shell/appWindow.ts` checks the scheme. If it is the app's, it marks `<html>` with `data-host="app"`. The stylesheet then makes room on the rail for the window's buttons, and Settings shows the Menu bar, Keep awake and Updates cards, from `src/dashboard/components/settings/app/`. Those reach the app through `/api/app/menu-bar`, `/api/app/keep-awake` and `/api/app/update`, which the standalone server and the dev server never mount.

#### The window, and the drag fix in 0.2.9

The window has no title bar (`window/mainWindow.ts`). Its three buttons sit on the rail's top cell, placed by `window/windowFrame.ts` from macOS's own measurements. With no title bar, other parts of the page must move the window. In the app, the stylesheet gives three things `-webkit-app-region: drag`: the header, the rail's top cell and the thin strip of background above the header. Every control inside them gets `no-drag`, so it still takes clicks.

Before 0.2.9, the app looked frozen. A click or a scroll on most of the window, including on List, Repos or Board, moved the window and never reached the page. The cause was the strip above the header. It holds three fields of light that are much larger than the strip, which only clips them. `app-region` is inherited, and Electron 44 treats each child's whole box as a drag region, even the parts that are clipped. So most of the page became a drag handle.

The fix (cd9dfef) sets `-webkit-app-region: none` on those fields of light in `src/dashboard/styles/index.css`. A test in `tests/component/dashboard/App.test.tsx` now checks, at five widths, that nothing that moves the window reaches below the header.

#### Notifications, the Dock and the menu bar

- **Notifications (#330).** With the window open or closed, the collector shows every notification through `notifications/desktopNotifier.ts`. The page in the window shows none (`useWaitNotifications`, by `inAppWindow`), and the notifier says so to the collector (`pagesNotify: false`), so nothing is held back for a page. The notifier uses Electron's `Notification` in place of `osascript`, so macOS files them under Agent Lookout, not Script Editor. Clicking a wait's notification opens that session's details, a held request's has Deny and Allow, and a wait's is taken down when the wait ends (`waitEnded`) or notifications or Needs you are switched off (`waitsOff`). As the page's tags do, it keeps one notification of a session at a time, and one While quiet summary. Unlike a tag, it keeps track of no more than the newest 20 that say a session finished, failed or ended, and a line about a press that sent nothing (`tell`) stays beside the session's. Before #330 the page showed them while the window was open, with no buttons.
- **The Dock.** `notifications/dockBadge.ts` puts the count of sessions that need you on the Dock icon. It counts by `needsYou`, the same rule that lights the lamp, and never names a session.
- **The menu bar (#3, 8ff0d4e).** The code is in `menu-bar/`.
  - `menuBar.ts` keeps an Electron `Tray` with template images, which macOS paints in the menu bar's own colour. `scripts/render-menu-bar-icon.mjs` draws those images into `build/menu-bar/`.
  - While something needs you, the lamp is lit and the count shows beside it.
  - `menuBarMenu.ts` lists up to 10 sessions (`MAX_MENU_SESSIONS`), longest wait first, with how long each has waited, why, and what it is asking. Choosing one opens its details (`menuBarActions.ts`).
  - The Show in menu bar switch in Settings is kept in `menu-bar-state.json` (`menuBarSettings.ts`). Its card is `src/dashboard/components/settings/app/MenuBarCard.tsx`.
- **Keeping the Mac awake (#139).** The code is in `keep-awake/`, and the rule it goes by is in `src/core/keep-awake/keepAwakeRule.ts`.
  - `keepAwake.ts` follows each poll's snapshot, as the Dock badge does. While the switch is on and a session counts, it holds one Electron `powerSaveBlocker` of the type `prevent-app-suspension`, which stops idle sleep and lets the display sleep. It lets go when none counts, when the switch is turned off, and as the app quits.
  - A session counts when it needs you, for as long as it is listed, or when it works, until 30 minutes after its newest update. The newest update is the newer of its status time and its last write, and a working session with neither does not count. A working Claude Code session whose process runs counts while it is listed, on any machine, as Claude Code writes no time while it works, and a working OpenCode session stops counting 30 minutes after the prompt that began its turn. Sessions on other machines count too, since this Mac sends their notifications.
  - The switch is off until turned on, and kept in `keep-awake-state.json` (`keepAwakeSettings.ts`). Its card is `src/dashboard/components/settings/app/KeepAwakeCard.tsx`, and `keepAwakeRoute.ts` answers `/api/app/keep-awake` and its setting.
- **Deny and Allow (#81, 9235005 and 015dfd9, out in 0.2.8).** The code is in `answers/`, and it adds no new route.
  - `answerOffer.ts` decides what a notification or the menu can offer. Deny is always offered. Allow is offered only when the whole request fits as written: for a notification, one shell command on one line of at most 40 characters, with no other input.
  - `desktopAnswers.ts` takes every press and hands it to the collector's own answer path, the same one the route uses. So a press here goes through every check a press on the page does.
  - It refuses a press within the first second of a request being shown, and while the Mac is locked.
  - #194 tracks checking it by hand on a packaged build.

#### The Claude Code plugin, installed once (#120)

The first time the packaged app opens, it installs the Claude Code plugin, so Allow and Deny work from the first day. The code is in `claude-plugin/`.

- `pluginInstaller.ts` decides whether this launch may try. Not in a development run, not with answering off, and not where the app does not run `claude`. `AGENT_LOOKOUT_PLUGIN_INSTALL=off` is remembered.
- It finds `claude` as `claude agents` does, and runs Claude Code's own commands through the same `runProgram`: `claude plugin list`, then, only if no line names `agent-lookout@agent-lookout`, `claude plugin marketplace add`, `claude plugin install` and `claude plugin list` again. Of the list it keeps only that one yes or no.
- Before the first command, `pluginInstallSettings.ts` writes `plugin-install-state.json`. With that file there, it never tries again, so a plugin the person removes stays removed. A file that cannot be read means it never tries.
- `pluginInstallRoute.ts` tells the page what came of it. `src/dashboard/components/dashboard/PluginNotice.tsx` says so once on the Overview, with the command that removes the plugin, or the two that install it by hand. The commands come from `src/core/answers/pluginInstall.ts`, so what is shown is what was run.

#### Updates

The Mac app is the one exception to the rule that Agent Lookout sends nothing by default. About once a day it asks GitHub Releases whether a newer version is out, and it sends nothing about sessions. A switch in Settings turns this off. [Updates (Mac app only)](../PRIVACY.md#updates-mac-app-only) has the details. `npx agent-lookout` and the repository check for nothing.

The code is in `updates/`. The routes, the menu and `main.ts` know the updates only through one small interface, `Updater` in `updater.ts`. The app does the update work itself rather than use electron-updater. electron-updater installs through Squirrel, which needs an app signed with a Developer ID, and this app is signed ad hoc (`identity: "-"` in `electron-builder.ts`). The updater's interface is kept small so that a signed app can switch to electron-updater behind it.

- `release/endpoints.ts` names the one file to read: the latest release's `latest-mac.yml`.
- `release/releaseRequest.ts` makes the update check's requests. It uses Node's own HTTPS client, goes only to GitHub's addresses, and sets time and size limits. With email, the webhook, ntfy, Pushover, pull requests and other machines off, which is the default, these are the only requests the app's own code sends off the computer. The page cannot make such a request, because the window's session cancels every web request.
- `release/manifest.ts`, `release/version.ts` and `release/downloadCheck.ts` offer only a newer release that is not a prerelease, and check the zip's size and SHA-512.
- `install/updateFolders.ts` makes the folder the zip waits in, in the app's own folder of user data, and sweeps what earlier runs left. The zip is checked again before it is installed.
- `install/bundleCheck.ts` unpacks the zip with `ditto` and checks the bundle's ID, version and program.
- `install/installLocation.ts` refuses to install where the app cannot change its own bundle, such as from a disk image.
- Nothing is installed until the person presses Install and Restart. Then `install/installHelper.ts` starts a small, fixed `/bin/sh` script. The script waits for the app to quit, moves the new bundle in place of the old one and opens it. It moves nothing unless the new bundle has its program, and if the new one cannot be moved in or opened, it puts the old one back.
- The switch and the update state are kept in `update-state.json` (`updateSettings.ts`).

#### The question about notifications

#84 made the app ask once on the Overview whether to turn notifications on, and send a test so macOS asks its own question then (0.2.10). #121 made the Overview ask in a browser too, and again after Not now: about a day later, then 3 days, then a week, and then not again. Not now keeps a count and the time of the last press under `agent-lookout-notification-ask`, in the page's local storage. In the app that is the app's own page storage, beside its notification choice, so the record and the choice it asks about stay together and need no file or route of their own.

### The landing page and its tour

**What it does.** It is one page that guides a visitor from its first screen: what Agent Lookout is, the three ways to get it, and the app itself, the real dashboard in a window frame. Visitors can click about in the frame as they would in the app, and a switch shows it with a session waiting or with nothing waiting. Nothing in it acts, and nothing leaves the page. Below it come a section for each feature, with a picture the capture script takes from the same dashboard, then how to run it and a few questions.

**Where it is.**

| Path                                     | Holds                                                                                                                                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `site/index.html`, `site/styles.css`     | The page                                                                                                                                                                                                |
| `site/site.js`                           | The first script, loaded in the head. It sets the Night and Day switch and the lamp's switch before the first paint, copies the npx command and the prompt, and brings each feature in as it is reached |
| `site/tour.js`                           | The frame on the first screen, loaded after the page: it puts the dashboard over its pictures and hands it between the page and the visitor                                                             |
| `site/vercel.json`                       | The headers Vercel sends, including a strict Content-Security-Policy for the page and a separate one for `/tour`                                                                                        |
| `site/assets/`                           | The fonts, the app icon, the frame's pictures, and the features' pictures in `features/`                                                                                                                |
| `site/tour/`                             | Built by `npm run build:tour` and committed                                                                                                                                                             |
| `src/site-tour/`                         | The tour's page, which is built into `site/tour/`                                                                                                                                                       |
| `scripts/site-tour/build.mjs`            | `build:tour`, `check:tour` and `check:tour-size`                                                                                                                                                        |
| `scripts/site-tour/capture-pictures.mjs` | `npm run capture:site`: takes every picture on the page from the tour                                                                                                                                   |

**Where it came from.**

- #29 asked for one page on 5 October, with no trackers and no fonts or scripts from other sites. The page went up that day.
- #63 added three ways to get Agent Lookout: give your agent the repository, run `npx agent-lookout`, or download the Mac app.
- #64 brought the page's text up to date with what had shipped.
- #62 replaced the picture with a dashboard you can watch and click (ff3fb4f, 6 October).
- #131 redesigned the page to guide a visitor from the first screen: the app, then one feature at a time.
- #203 took out about 7 KB of JavaScript the tour never ran, the Mac app's own parts and the store that polls, and made CI build the tour on every pull request to check its sizes.

**Why it works the way it does.**

- **No build step.** Vercel serves `site/` as it is. The one part the page needs built, the tour, is built once and committed, and so are the pictures taken from it. The page loads one script from another site, Sabilytics, which counts its visits, and the tour in its frame loads nothing from another site.
- **The real dashboard, not pictures of it.** #62 weighed pictures with clickable areas against the real dashboard. It chose the real dashboard so that the page never falls behind the app. `src/site-tour/main.tsx` renders the same `App` as the dashboard and gives it a stand-in for each thing it would ask the computer for:
  - `src/site-tour/host/tourStore.ts`, a store worked out from the tour's current moment, in place of the store that polls
  - `src/site-tour/host/tourApi.ts`, an `ApiHost` installed with `setApiHost`. It answers every route inside the page and has no `fetch` in it. A route that would act in the app only says what it would have done.
  - `src/site-tour/host/tourNotifications.ts`, installed with `setNotificationHost`, which hands each notification to the page to draw
  - a host installed with `setAddressHost`, so the frame replaces its address and Back never steps through the dashboard
  - `src/site-tour/host/memoryStorage.ts`, a `localStorage` kept in memory. Nothing a visitor does in the frame outlasts the page or touches the page's own theme choice.
  - `src/site-tour/host/clock.ts`, a clock that starts at the time of day shown in the page's pictures and can be held still
  - `src/site-tour/app-only/`, stand-ins that draw nothing for the parts only the Mac app's window draws: the Menu bar, Keep awake and Updates cards and the note on the app's Claude Code plugin. `scripts/site-tour/build.mjs` puts each in place of the real one, so the tour does not carry code it never runs. The build fails when a real one is in the tour anyway, or was moved or renamed so that the build no longer finds it.
- **An hour that adds up.**
  - `src/site-tour/feed/hour.ts` is the hour of sessions the tour shows, and `feed/week.ts` is the six days before it.
  - `feed/derive.ts` turns any moment into what the collector's routes would answer, using the same rules from `src/core/`. So the charts, the events and the waits agree with the sessions.
  - `feed/scenes.ts` names the twelve scenes the frame and the picture scripts put the dashboard in. Each scene is a state, not a sequence of moves, so it lands the same from any scene before or after it.
- **Driven as a person would drive it.**
  - `src/site-tour/director/director.ts` moves the dashboard into each scene using only what a person can reach: a view's address, a session's details, the Sessions switch, the switch in Settings, scrolling, and the Jump and Stop buttons.
  - `director/bridge.ts` defines the messages the page and the frame send each other over `postMessage`. Each side accepts a message only from the other, at the page's own address, in a shape it knows.
  - `director/frame.ts` keeps links inside the page, except a link to the repository, which opens in a new tab. It also stops the frame from pulling focus out of the page.
- **It shows the version people install.** `npm run build:tour` is a step of each release, so the page never shows a feature before it ships. See [The release flow](#the-release-flow).
- **The hour is the page's content.** It lives in `src/site-tour/feed/`, not under `tests/`, and no build of the app includes it. Visitors read it, so nothing in it is named `example`, `demo` or `test`.

The pictures on the page, and in the README and the guide, come from the tour too. `npm run capture:site` runs `scripts/site-tour/capture-pictures.mjs`, and `npm run capture:images` runs `scripts/capture-docs-images.mjs`. Each opens the built tour in Playwright and takes the pictures with the clock held still, and what they share is in `scripts/site-tour/tour-page.mjs`. [The pictures on the landing page](../CONTRIBUTING.md#the-pictures-on-the-landing-page) and [The pictures in the docs](../CONTRIBUTING.md#the-pictures-in-the-docs) say when to run them.

### Things you would not guess about the page and the app

- **The browser and the Mac app keep separate page settings.** Local storage belongs to one address, and the app's page lives at `agent-lookout://app/`. So the theme, the notification switch and the Sessions layout are set separately in the app and in each browser. The time rules, the permission rules and the history are on disk, so every copy shares them.
- **Notifications in the Mac app start off.** The collector shows a notification only after a page has said, in the request header, that notifications are on. Until you turn them on, in the Overview's question or in Settings, neither the app's page nor its collector notifies you (#84).
- **Only the tour calls `setApiHost`.** It was built for a Mac app or a browser extension, and the Mac app turned out not to need it.
- **The landing page shows the last release, not `main`.** Do not edit `site/tour/` by hand. It is rebuilt by `npm run build:tour` as part of a release.
- **In the Mac app, the header and the strip above it move the window.** Anything you add there that is not a control will swallow clicks unless it has `no-drag`.
- **Settings cannot turn on email, the webhook, ntfy, Pushover or pull requests.** They are set in the environment Agent Lookout starts with, and the dashboard only reports on them.
- **The Menu bar, Keep awake and Updates cards, and the `/api/app/*` routes behind them, exist only in the Mac app.** Do not look for them in `npm start` or `npm run dev`.

## How it tells you

Agent Lookout can tell you that a session needs you, or that it finished, failed or ended, in seven ways:

- the dashboard page's notification
- the collector's own notification on a Mac
- the Mac app's notification, with its Dock badge and menu bar
- email
- a webhook post
- a push through ntfy
- a push through Pushover

All seven use one rule, in `src/core/`, to decide what counts as news. They differ only in how they say it. Every way that sends something off the computer is off until you set it up. This part also covers what Agent Lookout keeps after the fact, and what is never sent.

```mermaid
flowchart LR
  poll["Poller, every 2 s"] --> snap["Snapshot<br/>sessions, time rules, quiet"]
  snap --> rule["sessionChanges + needsYou<br/>src/core/notices, src/core/waits"]
  rule --> page["Dashboard page<br/>waitNotifier.ts"]
  rule --> own["Collector's own<br/>serverNotifications.ts + heldWait.ts"]
  own --> osa["osascript on macOS"]
  own --> mac["Mac app notifier<br/>desktopNotifier.ts"]
  page -.->|"X-Agent-Lookout-Notifications header"| own
  rule --> out["outboundChannel.ts<br/>delay, 20 an hour, reminders, quiet hours"]
  out --> email["email/"]
  out --> hook["webhook/"]
  out --> ntfy["ntfy/"]
  out --> po["pushover/"]
  poll --> stores["Event and history stores"]
  stores --> disk["history/ on disk"]
  stores --> ledger["waits/waitLedger.ts"]
```

### One rule for what is news

**What it does.** Each snapshot is compared with the one before. `sessionChanges` in `src/core/notices/sessionChanges.ts` says which sessions started waiting, stopped waiting, finished, failed or ended. The page, the collector's notifications and each of the four outbound channels run this same function over the same snapshots. Each keeps its own memory.

**Why it works this way.**

- Nothing is announced for what was already true when the page opened or Agent Lookout started. A source's first answer is only a baseline. This was a "done when" of #4.
- A source that could not be read on a poll, one that shows Searching or Not working, is left out of the comparison. Otherwise every wait would end and start again, and you would get a burst of notifications.
- A second wait is told apart from the first by its `statusSince`. A session that is answered and asks again inside two seconds never shows another status in between.
- A wait that Agent Lookout answered, by Allow, Deny or a permission rule, is over at once. `needsYou` in `src/core/waits/answeredWaits.ts` leaves out a session marked `answered` for up to 10 seconds (`ANSWER_HOLDS_MS`), while Claude Code catches up. That came in eb18178 on 7 October, so a prompt a rule answers sends nothing.
- The words come from `changeNotice` in `src/core/notices/waiting.ts`, so the page and the collector say the same thing.

There are four events: `needs-you`, `finished`, `failed` and `ended`. Needs you alone is the default. #24 added the choice (dce1150, 5 October).

### The dashboard page's notifications

**What it does.** While a dashboard tab is open and notifications are on, the page makes a system notification through the browser's Notifications API. No service worker or push service is involved.

**Where the code is.** Under `src/dashboard/`:

- `lib/notifications/waitNotifier.ts`: `createWaitNotifier` turns snapshots into notifications. It has no DOM in it.
- `lib/notifications/notificationHost.ts`: the one place that talks to the browser. The landing page's tour swaps it with `setNotificationHost`.
- `lib/notifications/notificationSetting.ts`: your choice and events, kept in local storage (`agent-lookout-notifications`, `agent-lookout-notification-events`). It reads the browser's permission again each time it is asked.
- `lib/notifications/notificationHandover.ts`: hands notifications from a closing tab to the other open tabs.
- `hooks/notifications/useWaitNotifications.ts`: connects all of this to the store.
- The card is `NotificationsCard` in `components/settings/SettingsView.tsx`.
- `components/dashboard/NotificationPrompt.tsx`: the Overview's question, while notifications are not on.
- `hooks/notifications/useNotificationAsk.ts`: whether the Overview asks, decided when it is drawn and when the page comes back into sight.
- `lib/notifications/ask/notificationAskStore.ts`: how many times Not now was pressed and when it last was, or that the question stopped, kept in local storage (`agent-lookout-notification-ask`). The rule of when it comes back is `src/core/notices/notificationAsk.ts`.

**Why it works this way.** This was the first notification, built for #4 (cddaa73, 5 October). The issue asked that a notification clear when its session moves on, so old alerts do not pile up.

- Each session has at most one notification, tagged `agent-lookout:<session id>`. A wait's notification is taken down when the wait ends. Finished, Failed and Ended stay until you clear them.
- Permission is asked for only when you click Turn on notifications, or Turn on in the Overview's question. Browsers only allow the question from a click, and nobody sees a prompt when the page loads.
- Only the page that made a notification can close it. When a tab closes, it takes its notifications down and sends the ids of their sessions over a `BroadcastChannel`, and another open tab shows them again. Only session ids are sent, and they never leave the browser.
- If the collector restarts while a page stays open, its `startedAt` changes. The page then starts again from a baseline, as if it had just opened.

### The collector's own notifications

**What it does.** A page can only notify while it is open. The collector polls whether or not a page is open, so it shows the notification itself when no page will. On macOS it runs `/usr/bin/osascript`. On Linux and Windows it shows nothing. In the Mac app, the app's own notifier takes the place of osascript, and shows every notification, since the page in its window shows none.

**Where the code is.** In `src/collector/notifications/`:

- `serverNotifications.ts` runs the same rules as the page, for the events the page chose.
- `heldWait.ts` holds the hand-over timing.
- `systemNotifier.ts` runs osascript through `runOsascript` in `src/collector/processes/osascript.ts`.

This was asked for in #28 (abc93e6, 5 October).

**How it knows your setting.** It is not stored anywhere.

- Every request the page makes adds the `X-Agent-Lookout-Notifications` header: `off`, `on`, or something like `on; events=needs-you,finished`.
- The handler reads the header with `notificationsSaid`, but only after a request has passed the loopback checks. Another website cannot steer it.
- The collector keeps the last thing any page said, in memory only.
- When you flip a switch, the page sends one `GET /api/health` with `keepalive`, so a tab closed straight afterwards still gets the change through.
- Before any page has said anything, the collector's notifications are off. `AGENT_LOOKOUT_NOTIFICATIONS=on` turns them on for waits alone. On a system that cannot show them, that setting prints one line saying so (`NOTIFICATIONS_NOT_SHOWN_LINE`).

**Held waits.** The page learns of a change from the collector, so the collector always sees it first. To avoid a second notification, the collector holds its own back. At each poll, `heldWaitOutcome` decides what happens to it:

- **drop:** notifications or that event are off, or, where pages show their own, a page that said `on` has fetched `/api/sessions` since the change was seen. That page has it and shows it. A wait that quiet hours held is dropped only for a page opened before it began, as one opened since has it in its baseline (#460).
- **show:** the host's pages show none of their own, as in the Mac app (`pagesNotify: false`), or no page that said `on` has asked for anything in the last 5 seconds (`PAGE_GONE_AFTER_MS`).
- **hold:** anything else. After 3 seconds (`HANDOVER_GRACE_MS`) it is shown.

It is a pure function of three times and two switches, so it is tested without a clock.

**Keeping osascript safe.** The script never changes. The title and the text go in as arguments after `--`, so a session named `-e` cannot run a script. Each is made one line by `oneLine` in `src/core/text.ts`: the title at most 80 characters and the text at most 240. osascript gets 5 seconds, and a failure is dropped.

**Limits.** Outside the Mac app, macOS files these notifications under Script Editor, and Agent Lookout cannot take one down after it is shown. A wait can be announced twice when a browser slows a hidden tab past those few seconds. A wait that begins within one poll of a page reload is announced by neither the page nor the collector. Neither of those two happens in the Mac app, whose page shows none. [ARCHITECTURE.md](ARCHITECTURE.md#notifications-from-the-collector) has the full timing.

The Mac app's notifications, Dock badge and menu bar are under [The Mac app](#notifications-the-dock-and-the-menu-bar).

### Off the computer: email, webhook, ntfy and Pushover

All four are off until you set them in the environment Agent Lookout starts with. The dashboard cannot turn them on, and the switches on the Notifications card do not cover them. To stop one, start Agent Lookout again without its setting.

| Channel  | Code                      | Turned on by                                                        | Asked for in |
| -------- | ------------------------- | ------------------------------------------------------------------- | ------------ |
| Email    | `src/collector/email/`    | `AGENT_LOOKOUT_EMAIL_TO` and `AGENT_LOOKOUT_SMTP_URL`               | #26, 2e45c76 |
| Webhook  | `src/collector/webhook/`  | `AGENT_LOOKOUT_WEBHOOK_URL`                                         | #25, ce14907 |
| ntfy     | `src/collector/ntfy/`     | `AGENT_LOOKOUT_NTFY_URL`, with `AGENT_LOOKOUT_NTFY_TOKEN` if needed | #82, 6317131 |
| Pushover | `src/collector/pushover/` | `AGENT_LOOKOUT_PUSHOVER_TOKEN` and `AGENT_LOOKOUT_PUSHOVER_USER`    | #82, 6317131 |

Each channel also reads its own `_EVENTS`, `_AFTER` (in seconds, 60 by default) and `_ASKING` (off by default). Each folder has the same four parts: settings, message, sender and notifications.

**The shared rules, in `src/collector/outbound/`.**

- `outboundChannel.ts` holds `createOutboundChannel`. A channel supplies only what a message says and how it is sent. When to send and what to include are decided here, once, so the four channels cannot drift apart. It came with the webhook (ce14907), so email and the webhook could share one set of rules.
  - A wait is sent once it has lasted the delay, if it is still open. A wait you answer inside a minute is not worth an email.
  - A session that finished, failed or ended is sent at once.
  - Each channel sends at most 20 an hour (`SENDS_PER_HOUR` in `src/core/api.ts`). The timing is in `outboundTiming.ts`. When the limit lets some go, waits go before finishes, and the finishes it held back go as one message that names a few and counts the rest (#512), so a busy hour of finishes never hides a wait.
  - Each message is tried once and never again. `last()` says how it went, and the channel's card shows that.
  - Messages go out after the poll, one at a time. `handle` never throws, so a dead mail server cannot stop a poll.
- `outboundSettings.ts` has the readers all four channels share. A setting that cannot be read turns its channel off, with one line that names the setting and never its value.
- `httpPost.ts` holds `createJsonPoster`, which the webhook, ntfy and Pushover all use. It uses Node's own `https`, and always checks the certificate, even with `NODE_TLS_REJECT_UNAUTHORIZED=0`. It follows no redirect, keeps no cookie and gives up after 10 seconds. A failure's reason comes from the status or the error code alone, never from the error message, which can repeat a secret address.
- `phoneMessage.ts` writes what a push says, for ntfy and Pushover alike.
- `testSendRoute.ts` serves `POST /api/phone/test`, the Send a test button on the ntfy and Pushover cards. A test counts against the hourly limit, and goes even during quiet hours.

**Notes on each channel.**

- With a channel's settings unset, nothing that could send for it is created, and neither the mail library nor Node's `https` is loaded for it.
- Email uses nodemailer, loaded by `smtpSender.ts` only once email is set up. It needs TLS, except to a mail relay on `127.0.0.1` or `localhost`. It greets the server as `[127.0.0.1]`, not by this computer's name.
- The webhook posts JSON with a `text` line, so a Slack incoming webhook works with no extra setup. `slackSafe` stops a session's name from pinging a channel. The address is a secret, so the card shows only its host.
- An ntfy topic is a secret, because anyone who knows it can read it.
- Pushover always posts to one fixed address, with the keys in the body.

**What the dashboard sees.** `GET /api/email`, `/api/webhook`, `/api/ntfy` and `/api/pushover` each say whether the channel is on, which events it sends, the delay, whether it includes what a session is asking, and how the last message went. They never include a server, a password, a full address, a topic, a token or a key. The page reads them through `src/dashboard/hooks/notifications/useOutboundStatus.ts`, and all four cards are `SendingCard` in `SettingsView.tsx`.

**Still open.** #195 tracks checking one real push through ntfy.sh and one through Pushover on a phone. WhatsApp (#27) is on hold.

### Time rules: reminders, quiet hours and the idle time

**What they do.** The Time rules card has three rules, each off until you turn it on (#12, 91a0cb8, out in 0.2.5):

- **Remind me of a long wait:** after 10 minutes by default. Remind again repeats it every 30 minutes by default (#80, 4a565b5, out in 0.2.7). #80 was asked for in replies to the launch post.
- **Mark idle sessions stale:** after 2 days by default. With the rule off, a session is stale after one day.
- **Quiet hours:** 22:00 to 08:00 by default, on the days you tick.

**Where the code is.**

- `src/core/time-rules/`:
  - `timeRules.ts`: `readTimeRules`, `timeRulesIn` and `staleAfterMs`
  - `reminders.ts`: `createReminderWatch` and `reminderSchedule`
  - `quietHours.ts`: `isQuietAt` and `quietOf`
  - `localTime.ts`: `localDate` and `followZone`, the local clock that they and the times in messages go by
  - `quietHold.ts`: `createQuietHold`
  - `timeRulesWords.ts`: the wording of reminders and of "While quiet"
- `src/collector/settings/`: `settingsFile.ts`, `collectorSettings.ts`, `timeZone.ts`, which follows the computer to another time zone (#461), and `timeRulesRoute.ts` for `POST /api/settings/time-rules`. The rules live in `~/.agent-lookout/settings.json` (mode 600), or the file `AGENT_LOOKOUT_SETTINGS_FILE` names.
- The card is `src/dashboard/components/settings/TimeRulesCard.tsx`.

**Why it works this way.**

- **The collector keeps the rules, not the page.** So they hold with no tab open and survive a restart.
- **Every channel decides the same way at the same poll.** Six places send notices: the page, the collector, email, the webhook, ntfy and Pushover. Each runs the same core code over its own changes, with the rules taken from the snapshot. Each snapshot also carries `quiet`, judged by the collector's clock, so a tab in another time zone holds back and sums up at the same moments.
- **Time rules change nothing in a session.** Reminders and quiet hours change only what is sent, and when. The idle rule changes what counts as stale, which decides what appears in Left running and what the clean-up route accepts.

**How reminders work.**

- Only a wait first seen before it reached the threshold gets a reminder, so nothing arrives out of the blue after a restart.
- Repeats are timed by how long the wait has lasted, not by when the last one went. With a threshold of 10 minutes and a repeat of 30, they come at 10, 40 and 70 minutes. A reminder held back by quiet hours or by the hourly limit does not shift the next one.
- After the computer sleeps, only one reminder is due, and no repeat comes within half the interval of the last.
- Email, the webhook and pushes only send reminders for a wait they already sent, or one that was already open when Agent Lookout started.
- No reminder goes out after a wait is answered (eb18178).

**How quiet hours work.**

- Each channel holds back its own notices.
- When quiet hours end, a wait that is still open is announced as usual. Everything else goes in one summary, "While quiet".
- A wait that cannot be read when they end is neither. It is held until it can be read, and announced then if it is still open. If it is over, no summary has it (#460).
- What is held is kept in memory only. Restart Agent Lookout during quiet hours and it is lost.

### History, the Events log and Waits

**In memory.**

- At each poll, `diffSessions` turns changes into events. With the events `stopped` and `answered` that Stop and Allow or Deny add, the kinds are appeared, status-changed, ended, stopped and answered.
- `historyPointFor` in `src/core/history.ts` makes one point per poll: how many sessions need you, are working, are idle, and in all.
- `GET /api/events` and `GET /api/history` serve the two stores to `src/dashboard/components/events/EventsCard.tsx`, Last hour and the Timeline.

**On disk.** This came from #21 (419292c, out in 0.2.2). The code is in `src/collector/history/`.

- `historyKeeper.ts`: `keptEventStore` and `keptHistoryStore` wrap the two stores. It writes every 5 seconds (`FLUSH_INTERVAL_MS`) and once more on stop, never during a poll. `restore` reads the files back at start, within 10 seconds.
- `historyFormat.ts`: the files are JSON lines, one file per UTC day, such as `v1-2026-10-06.jsonl`. There are five kinds of record: start, cleared, point, event and sighting. An event or a sighting is written field by field from the fields of its type.
- `historyLimits.ts`: at most 20 MB in all, 2 MB per file, and 8 days.
- `historyFiles.ts`: all the file access. The folder has mode 700 and each file mode 600, and no link is followed.
- `writerLock.ts`: `writer.lock`. Only one copy of Agent Lookout writes at a time. The others read what was kept when they start, and keep the rest in memory. Without it, the Mac app and `npm run dev` running at once would write every line twice.
- `historySettings.ts`: `AGENT_LOOKOUT_HISTORY=off` writes nothing, and `AGENT_LOOKOUT_HISTORY_DIR` moves the folder.
- `clearRoute.ts`: `POST /api/history/clear`, with a body of `{}`, sent by Clear history on `src/dashboard/components/settings/HistoryCard.tsx`.

**Waits.** This came from #59 (ca1977c, out in 0.2.3).

- The stores only reach back six hours. So `src/collector/waits/waitLedger.ts` keeps nine days of moves into and out of needs-you, the stretches of time Agent Lookout was measuring, and how the sessions in a wait were seen.
- `waitTotals` in `src/core/waits/waitTotals.ts` works out `GET /api/waits` from them. It counts only time Agent Lookout was running.
- The card is `src/dashboard/components/waits/WaitsCard.tsx`.

[ARCHITECTURE.md](ARCHITECTURE.md#history-on-disk) and [PRIVACY.md](../PRIVACY.md#the-history) have the details.

### What is never sent

Three things a session carries are private, and each has a list of places it must never go. Token counts have two, since a Claude Code session's come another way. A channel's secrets have one too.

| What                                                                                 | Where it may go                                                                                                                                                             | Where it never goes                                                                                                                         |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `waitingText`, what a waiting Claude Code session is asking, such as `Run: npm test` | The snapshot, the Needs you panel, the session's details, notifications on this computer and the Mac menu bar. An email, post or push only with that channel's `_ASKING=on` | Events, the history, the poller's baselines, MCP answers, a notice that a session finished, failed or ended, an email subject, a push title |
| A session's last message                                                             | `GET /api/sessions/last-message` only, kept in memory for at most 15 seconds                                                                                                | The snapshot, events, the history, any notification, email, post or push, MCP answers, another machine                                      |
| `tokens`, the counts of a session's newest reply                                     | The snapshot, `GET /api/sessions` and the session's details                                                                                                                 | Events, the history, notifications, emails, posts, pushes, MCP answers, `agent-lookout status`                                              |
| The counts of a Claude Code session's newest reply                                   | `GET /api/sessions/last-message` and the session's details only, kept in memory for at most 15 seconds                                                                      | The snapshot, events, the history, any notification, email, post or push, MCP answers, `agent-lookout status`, another machine              |
| A channel's secrets: password, webhook address, topic, token, key                    | The environment Agent Lookout starts with, and the one server each is for                                                                                                   | Any file, the dashboard, the log, an error line                                                                                             |

**How the code keeps to it.**

- `withoutWaitingText` in `src/core/sessions/session.ts` removes `waitingText`, and a held permission request (`ask`), from every session handed to a message, held through quiet hours, or kept as a poller baseline.
- `outboundChannel.ts` reads the asking line only at the moment a wait's message goes out, from that poll's snapshot. While a wait sits out its delay, all the channel remembers is its id and when it began.
- The history file and every message are built field by field, so a new field on a session cannot leak by accident.
- A Claude Code session's counts are put only on the answer of `GET /api/sessions/last-message`, by `answerFrom` in `src/collector/adapters/claude-code/transcript/lastMessages.ts`. The adapter never puts them on a session, so they are in no snapshot and never reach another machine.
- Tests guard each rule, such as `tests/unit/collector/history/historyKeeper.test.ts` ("the files never hold what a waiting session is asking", and the same for token counts), `tests/unit/collector/email/emailMessage.test.ts`, `tests/unit/collector/outbound/phoneMessage.test.ts` and `tests/unit/collector/outbound/outboundChannel.test.ts`.

**How the rule came about.** #56 (76cfb6d) first put the asking line into notifications on this computer only. #65 (db59482) added `AGENT_LOOKOUT_EMAIL_ASKING` and `AGENT_LOOKOUT_WEBHOOK_ASKING`, off by default, because the line can hold a command, a web address or a file's full path. ntfy and Pushover got their own switches with #82. PRIVACY.md has a section for each: [Claude Code's transcripts](../PRIVACY.md#claude-codes-transcripts), [A session's last message](../PRIVACY.md#a-sessions-last-message), [Storage](../PRIVACY.md#storage), and [Email](../PRIVACY.md#email), [Webhook](../PRIVACY.md#webhook), [ntfy](../PRIVACY.md#ntfy) and [Pushover](../PRIVACY.md#pushover).

### Things you would not guess about notifications

- **"On" means different things in different places.** The page's button covers the page and the collector's notifications. `AGENT_LOOKOUT_NOTIFICATIONS=on` only covers the time before a page speaks. Each outbound channel has its own environment settings. The Mac app's window has its own switch.
- **A browser's permission belongs to an address.** `localhost:5173` and `127.0.0.1:4777` count as two different sites.
- **Restart Agent Lookout, and its own notifications are off again** until a page with notifications on has been open, because the setting comes only from that header.
- **Outside the Mac app, the collector's notification cannot be taken back.** It stays in Notification Centre under Script Editor until you clear it.
- **Each outbound channel has its own 20 an hour.** Send a test counts against it.
- **Changing an email, webhook or push setting needs a restart.** They are read once, by `createCollector`.
- **Quiet hours follow the computer Agent Lookout runs on.** The same goes for sessions read from another machine.
- **A test that builds a collector must turn the history off.** It sets `AGENT_LOOKOUT_HISTORY=off`, or points `AGENT_LOOKOUT_HISTORY_DIR` at a temporary folder, so it never writes to your real `~/.agent-lookout`.
- **To change what a notice says, look in two places.** The wording lives in `src/core/notices/waiting.ts` and `src/core/time-rules/timeRulesWords.ts`. What goes into the message lives in each channel's `*Message.ts`. Then update the matching section of PRIVACY.md in the same change.

The guide's [Notifications](GUIDE.md#notifications), [Time rules](GUIDE.md#time-rules) and [No notification appears](GUIDE.md#no-notification-appears) cover the same ground for people who use Agent Lookout.

## Acting on sessions

Agent Lookout started as a watcher. The README in the first commit said it "only watches" and "cannot start, stop or answer a session yet". The "yet" was deliberate: issues #5 to #9, #11 and #12, opened the same day, planned the actions.

This part covers what Agent Lookout does when you ask it to act: Jump, Stop and the clean-up of sessions left running, Resume, Allow and Deny, and the permission rules. It also covers the checks every such request has to pass. The time rules, which change only what is sent and what counts as stale, are under [Time rules](#time-rules-reminders-quiet-hours-and-the-idle-time).

| What you do                                 | Route                                             | Main code                                                            | Asked for in            | First release    |
| ------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------- | ----------------------- | ---------------- |
| Jump to a session in VS Code by its link    | none, it is a link                                | `src/core/mapping/claudeCodeMapping.ts`                              | First commit            | 0.2.0            |
| Jump to a session's VS Code window on a Mac | `POST /api/jump`                                  | `src/collector/jumpRoute.ts`, `src/collector/editor/`                | #332                    | 0.2.21           |
| Jump to a tmux pane                         | `POST /api/jump`                                  | `src/collector/jumpRoute.ts`, `src/collector/tmux/`                  | #7                      | 0.2.0            |
| Jump to a Terminal or iTerm2 tab            | `POST /api/jump`                                  | `src/collector/terminal/`                                            | #7                      | 0.2.0            |
| Stop one session                            | `POST /api/sessions/stop`                         | `src/collector/actions/`                                             | #5                      | 0.2.4            |
| End the sessions left running               | `POST /api/sessions/clean-up`                     | `src/collector/actions/cleanUpRoute.ts`                              | #6                      | 0.2.4            |
| Resume an ended session                     | none, it copies text                              | `src/core/mapping/claudeCodeResume.ts`                               | #8                      | 0.2.5            |
| Allow or Deny a permission prompt           | `POST /api/permission/answer`, plus a Unix socket | `src/collector/answers/`, `plugins/agent-lookout/`                   | #9, and #81 for the app | 0.2.5, app 0.2.8 |
| Permission rules                            | `POST /api/settings/permission-rules`             | `src/core/permission-rules/`, `src/collector/answers/ruleAnswers.ts` | #11                     | 0.2.6            |

On the dashboard, the buttons live in `src/dashboard/components/jump/`, `stop/`, `resume/`, `answer/` and `settings/`. The hooks behind them are `useJump`, `useStop`, `useResume` and `useAnswer` in `src/dashboard/hooks/actions/`, plus `useTimeRules` and `usePermissionRules` in `src/dashboard/hooks/settings/`. [The routes that act](ARCHITECTURE.md#the-routes-that-act) and [API.md](API.md) have every detail of each route.

### Why acting became allowed

- **Jump came first, on 5 October (#7, labelled `requested`).** It is the smallest kind of action. It changes which pane or tab is in front and sends nothing to the session.
- **On 6 October the maintainer decided Agent Lookout may act on sessions.** That covers stopping, cleaning up, approving or denying, and rules (#5, #6, #9, #11, #12). There is one condition: every action is one the person asks for, by pressing a button or through a rule they added, and it goes through a guarded route. Nothing acts on its own by default.
- **Stop shipped that evening (99eb0af, 0.2.4).** The same commit changed the README from saying it never stops a session to saying it stops one only when you press Stop and confirm. The project still works this way: the public wording for an action changes only when that action ships.
- **The reason was waiting.** On #11 the maintainer explains that sessions sat for 20 minutes on routine prompts. So the order was: show the wait, then answer it from the dashboard (#9), then add rules for prompts you would answer the same way every time (#11).

### The checks every acting route passes

All of this is in `src/collector/handler.ts`. Every request, reads included, first passes `refusalFor`, described under [The local API](#the-local-api).

**`actionRefusalFor(req, action, maxBodyBytes)` runs first in each route that acts, before the body is read.** It requires:

- a `POST` (405 otherwise), so no link, image or typed address can trigger it
- an `Origin` that is loopback (403). A browser adds `Origin` to every POST a page makes, so a POST without one did not come from a page.
- `Sec-Fetch-Site: same-origin`, when the browser sends that header
- the header `X-Agent-Lookout-Action` set to the route's own action, such as `jump`, `stop` or `answer` (403)
- a content type of `application/json` (415). A custom header and a JSON content type force a CORS preflight from any other origin. The API never answers one with CORS headers, so a page on another origin cannot send the request.
- a body no larger than the route's limit (413)

Thirteen files call `actionRefusalFor`:

- the collector's eight routes that act: `POST /api/jump`, `POST /api/history/clear`, `POST /api/sessions/stop`, `POST /api/sessions/clean-up`, `POST /api/permission/answer`, `POST /api/settings/time-rules`, `POST /api/settings/permission-rules` and `POST /api/phone/test`
- the Mac app's own routes: `src/desktop/menu-bar/menuBarRoute.ts`, `src/desktop/keep-awake/keepAwakeRoute.ts`, `src/desktop/notifications/notificationRoute.ts`, `src/desktop/claude-plugin/pluginInstallRoute.ts`, and `src/desktop/updates/updateRoute.ts`, which serves three POSTs

**After those checks, each route follows the same pattern.**

1. **It parses the body strictly.** For example, `sessionIdIn` in `jumpRoute.ts` takes exactly `{"sessionId": "..."}`, and the stop route the session's key beside it. A body with any other field is refused outright, not partly read.
2. **The request names something, and the collector finds it.** The route looks the session up in the poller's latest snapshot and acts on what the collector found for it by itself: the pane, the tab, the pid, the start time or the job ID. Nothing from a request ever reaches a command line or names a file.
3. **It checks again at the moment it acts.** It re-reads the registry file, asks `ps` again, or confirms the session is still in the same wait.
4. **It does one thing at a time.** Jumps are one a second (`JUMP_INTERVAL_MS`). Stop and clean-up share one turn, one at a time and a second apart (`createActionLimiter` in `src/collector/actions/stopSession.ts`).
5. **It leaves a record.** A stop adds a `stopped` event and an answer adds an `answered` event to the Events log. Neither holds anything read from a transcript.

**Where the line is drawn.**

- **The API has no password or token.** Any other program on this computer can send these requests with `curl`, since no browser is involved. On a shared computer, so can another user account. [SECURITY.md](../SECURITY.md#out-of-scope) lists this as a known limit, and [For this computer only](API.md#for-this-computer-only) explains why.
- **The Mac app opens no port,** so there only its own window can call these routes. It does share the settings file with any other copy that runs, as PRIVACY.md explains.
- **Some things never act.** `agent-lookout mcp` only reads. Sessions read from another machine have no Jump, Stop or Answer.
- **Each action has an off switch:** `AGENT_LOOKOUT_TMUX=off`, `AGENT_LOOKOUT_TERMINAL_JUMP=off`, `AGENT_LOOKOUT_EDITOR_JUMP=off`, `AGENT_LOOKOUT_STOP=off` and `AGENT_LOOKOUT_ANSWER=off`.
- **On Windows (#22)** these are all off: Stop, clean-up, Allow and Deny, rules, Resume, and the tmux and Terminal jumps. The Sources view says why. A VS Code session there has its link, since the editor's window is brought forward on a Mac alone.

### Jump

**In VS Code, Jump is a link** off a Mac, and once a session's process has ended. `claudeCodeOpenLink` in `src/core/mapping/claudeCodeMapping.ts` builds `vscode://anthropic.claude-code/open?session=<id>` for a session whose registry `entrypoint` is `claude-vscode`. The browser opens the link, and Agent Lookout's server takes no part. Session data comes from other tools, so the link is used only when it matches `CLAUDE_CODE_OPEN_LINK` exactly: on the dashboard through `jumpWay` in `src/dashboard/lib/sessions/status.ts`, and in the Mac app through `src/desktop/navigation/links.ts`. The link has existed since the first commit. #7 was filed because a session in a terminal had no such link.

**In tmux, Jump selects the pane (51f2e05).**

- `createPaneFinder` in `src/collector/tmux/paneFinder.ts` runs `tmux list-panes` (`LIST_PANES_ARGS`) and `ps`. `paneOfProcess` then walks up from the session's process to the process tmux started in a pane.
- The Claude Code and Qwen Code adapters each ask through an `asker()` of their own, and a look is for the processes of both, so neither adapter's look drops the other's (#186).
- It looks once when there is a process to ask about, then every 30 seconds. When a new process appears it looks sooner, but never within 5 seconds of the last look. Each look starts a program, so looks are kept rare.
- `selectPane` in `selectPane.ts` runs only fixed commands with a pane ID that passed `isPaneId`: `select-window`, `select-pane`, `display-message`, `list-clients`, and `switch-client` for each client that is showing another session.
- `findTmuxBinary` also searches `TMUX_LOCATIONS`, because an app opened from the Finder does not get the shell's `PATH`.
- `runTmuxBinary` starts tmux with no shell, with stdin closed and a 2-second timeout.

**In a Terminal or iTerm2 tab on a Mac, Jump brings the tab forward (15fcef1).**

- `createTabFinder` in `src/collector/terminal/tabFinder.ts` asks `ps` once for each new process.
- `tabOfProcess` in `terminalTabs.ts` takes the session's terminal device, then walks up the parent processes to the one that created that terminal. Only when that process is Terminal or iTerm2 does the session get a button. Warp, VS Code's terminal, tmux and `ssh` get none.
- `focusTab` in `focusTab.ts` runs `/usr/bin/osascript` with the fixed script for that app (`TERMINAL_SCRIPT` or `ITERM_SCRIPT`), then `--`, then the device path. The path must pass `isTtyPath`: `/dev/ttys` followed by digits.
- It sends no keys and no text, and it never starts an app that is not running.
- The first time, macOS asks whether the program running Agent Lookout may control that app. macOS's error -1743 becomes a 403 `not-allowed`, which the dashboard explains with `automationAskLine` and `AUTOMATION_REFUSED_LINE` in `src/dashboard/lib/api/jump.ts`.
- osascript gets up to a minute, because macOS holds the first run until the person answers its question.

**In VS Code on a Mac, Jump brings the editor's window forward (#332).** The link opens in whichever VS Code window has focus, and the extension starts a new conversation when that window has another folder open.

- `editorOfProcess` in `src/collector/editor/editorWindows.ts` walks up from the session's process to the first program inside an app, takes its outermost `.app`, and keeps it only when it is one of `EDITOR_BUNDLES`: VS Code or VS Code Insiders. The tab finder's one `ps` serves both.
- `openFolder` in `openFolder.ts` checks the session's folder by its text, then with `lstat` and `realpath`, within half a second, and runs the editor's own `Contents/Resources/app/bin/code` with `--new-window` and the folder, through `runEditor` in `program.ts`: no shell of the collector's, stdin closed, 3 seconds, and no `VSCODE_*`, `ELECTRON_*` or `NODE_OPTIONS` in its environment.
- With `--new-window`, VS Code focuses a window that has exactly that folder open, restoring it from the Dock, and otherwise opens a new window, so a subfolder or a multi-folder workspace gets one. Its setting `window.openFoldersInNewWindow` cannot make it reuse another window, as it can for a folder handed over by `open -a`.
- It cannot select the Claude Code tab in the window.

**Why it works this way.** The request holds only a session ID. The pane, tab or editor is whatever the collector found for that session's process. So the most a request can do is choose which already-found place comes to the front. The comment on `createJumpRoute` says the same.

### Stop and clean up

**What it does.** A Claude Code session's details have a Stop button, and Stop asks you to confirm (#5). Above the Sessions list, Left running lists Claude Code sessions that have been idle for a day or more, or for as long as the idle rule says, while their process still runs. End all ends up to 20 of them, after a confirmation that lists each one (#6).

**Where the code is.**

- On each poll, `withStopOffers` in `src/collector/adapters/claude-code/stopOffers.ts` decides which sessions can be stopped. For each one it keeps a `StopTarget` (`src/collector/actions/stopTargets.ts`) inside the collector: the pid, the start time recorded in the registry, the registry file's path and, for a background job, the job ID. The page only ever gets `stop: { how, key }`, and the key says nothing of the process it stands for.
- `createStopRoute` in `stopRoute.ts` and `createCleanUpRoute` in `cleanUpRoute.ts` both act through `createStopper` in `stopSession.ts`, which has `confirm`, `act` and `waitForEnd`.
- On the dashboard: `StopSession.tsx` and `LeftRunning.tsx` in `src/dashboard/components/stop/`, and `src/dashboard/lib/stop/`. "Hide until it changes" lives only in this browser's local storage (`hiddenSessions.ts`), and does nothing to the session.

**Why it works this way.**

- **Only some sessions can be stopped.** A session needs a process that runs, and a registry file that names its kind and records a start time. A job that has finished or failed keeps Stop while its process runs.
  - An `interactive` session in a terminal or in VS Code is sent SIGTERM.
  - A `bg` background job is stopped with `claude stop <jobId>`, and the job ID must match `JOB_ID`. Claude Code's supervisor would restart a job whose process was simply ended.
  - A session in the desktop app is not stopped. That app looks after its own process, and nothing says how it handles an outside stop. A session whose app is unknown might be in the desktop app, so it is not stopped either.
- **It confirms again, because pids get reused.** `confirm` re-reads the registry file with `readRegularFile`, which follows no link and reads no pipe. It checks the session ID, pid, kind and start time. It then asks `ps` again, with nothing cached, and needs the same start time within a second (`compareProcessStart`, `SAME_START_TO_STOP_WITHIN_MS`).
- **What was confirmed is what is stopped.** Two processes can have one session open, and the row can move from one to the other while the question is open. So the page sends the key Stop had when it was pressed, and a target with another key is not stopped.
- **It never stops itself or what started it.** `confirm` refuses pid 1, Agent Lookout's own process and every process above it (`ancestorsOf`). Suppose you start Agent Lookout from a terminal inside a Claude Code session. Stopping that session would end Agent Lookout too.
- **It sends SIGTERM, never SIGKILL.** SIGTERM ends Claude Code the same way closing it does, and the conversation is kept for `claude --resume`. If the process is still running after 10 seconds, the answer is 202 `still-running`, and nothing stronger is sent.
- **The clean-up ends only sessions that stayed idle.** The request sends each session's `statusSince` as the page showed it. A session is ended only if the registry file and the snapshot both still say it has been idle since that exact moment, and the clock still makes it stale (`changedSince`). A session that did anything since is left running, even if it has gone idle again. That was #6's condition: "A session that became active again is never ended."
- **The session leaves the list at once,** or is shown from the other process that has it open. After a stop the route polls straight away.

### Resume

**What it does.** An ended Claude Code session has a Resume button that copies `cd '<folder>' && claude --resume <id>` (#8, a072b41).

**Where the code is.** `resumeCommand` and `shellQuoted` in `src/core/mapping/claudeCodeResume.ts`, `Resume.tsx` in `src/dashboard/components/resume/`, and `useResume`.

**Why it works this way.**

- **It never runs anything.** Agent Lookout starts nothing, so Resume only puts text on the clipboard. It has no route.
- **It changes folder first,** because Claude Code keeps a conversation under the folder the session ran in. The `&&` stops `claude` from starting somewhere else if that folder has gone.
- **Some folders get no command.** There is none when the ID is not a UUID, or when the folder holds a control character, a mark that reorders text, or a backslash. Inside single quotes, fish reads a backslash as an escape.
- **It is hidden while the session runs.** Resuming a session whose process still runs would open a second copy of the conversation.

### Allow and Deny

**What it does.** With the plugin installed in Claude Code, a session waiting for permission shows what it asks, with Deny and Allow, in Needs you and in its details (#9, 8e99fb6). The prompt in the session still works, and whichever is answered first wins. Since 0.2.8, the Mac app also offers Deny and Allow on its own notification and in its menu bar (#81).

```mermaid
sequenceDiagram
    participant CC as Claude Code session
    participant Hook as Plugin hook (ask-agent-lookout.sh)
    participant Sock as Hook socket (hookSocket.ts)
    participant Held as Held requests (heldAsks.ts)
    participant Reg as Registry file (~/.claude/sessions)
    participant Page as Dashboard or Mac app
    CC->>Hook: PermissionRequest on stdin (its own prompt shows too)
    Hook->>Sock: curl over the Unix socket, waits up to 580 s
    Sock->>Held: hold the open response, work out shownAsk
    loop every 500 ms
        Held->>Reg: still waiting for permission?
    end
    alt a deny or allow rule decides
        Held->>Held: answer() makes every check a press makes
    else no rule, or an ask rule
        Page->>Held: press after the first second (POST /api/permission/answer)
        Held->>Reg: read once more, same wait?
    end
    Held->>Hook: ALLOW_OUTPUT or DENY_OUTPUT
    Hook->>CC: prints it only if it is one of the two fixed strings
    Note over Hook,CC: No socket, a request let go, or any error prints nothing, and the session's own prompt decides
```

**How one request travels.**

1. Claude Code runs the plugin's `PermissionRequest` hook (`plugins/agent-lookout/hooks/hooks.json`, which runs `ask-agent-lookout.sh`), with the request on stdin. At the same time it draws its own prompt.
2. If there is no socket at `~/.agent-lookout/answer.sock`, or at the path in `AGENT_LOOKOUT_ANSWER_SOCKET`, the script exits at once and prints nothing. Otherwise it sends the request with `curl` over that Unix socket and waits up to 580 seconds.
3. `createHookSocket` in `src/collector/answers/hookSocket.ts` accepts only `POST /hooks/permission-request` that carries `X-Agent-Lookout-Hook: permission-request`, has a body of at most 1 MiB and has no `Origin`. Anything else gets an empty 200, and the session's own prompt decides.
4. `createHeldAsks` in `heldAsks.ts` holds the open response, one per session, beside older ones a permission rule will answer. `shownAsk` in `shownAsk.ts` works out what to show and whether to offer Allow.
5. `createRegistryStatus` in `registryStatus.ts` re-reads the session's registry file every 500 ms. A request is shown only after the file says the session is waiting for permission. It is let go with no answer in four cases:
   - the file stops saying that, or says it of a later wait, because you answered in the session (for up to 3 seconds after an answer it can still say the wait before, and the request is kept for its own)
   - the hook's connection closes
   - a newer request from the same session arrives, and no permission rule answers this one
   - `AGENT_LOOKOUT_ANSWER_WAIT` runs out (300 seconds by default)
6. The handler's `serveSnapshot` attaches the held request to its session as `ask`, and only while `GET /api/sessions` is being served. So the poller, the events, the history, the notifications, email, the webhook and the pushes never see what was asked.
7. A press sends `{ sessionId, requestId, decision }`. `createAnswerRoute` passes it to `createAnswerer` in `answerRoute.ts`, which calls `answer` inside `createHeldAsks`. That function checks four things:
   - the request is held under that ID and was confirmed
   - Allow was offered, if the press was Allow
   - it is not already being answered
   - the registry, read once more, shows the same wait, or the request's own when it was shown in the one before it

   It then writes `ALLOW_OUTPUT` or `DENY_OUTPUT`, adds an `answered` event and polls before replying (`pollAfterAnswer`).

8. The hook script prints the answer only if it exactly matches one of those two strings.

**Why it works this way.**

- **It is a plugin, not a settings edit.** #9 asked for it this way "so nobody's settings file is edited". Agent Lookout's own code never writes under `~/.claude`. The Mac app installs the plugin once through Claude Code's own command (#120), and anywhere else you install it yourself with `/plugin`.
- **It uses a Unix socket, not an HTTP route.** The Mac app opens no port, and no web page can reach a Unix socket. The folder has mode 0700 and the socket 0600.
- **Allow is offered only when the whole request is on screen.** The one-line summary ("Run: npm test") is not enough to approve, because a second line could do anything. Only Deny is offered for:
  - edits, because the change itself is not shown
  - plans and questions, which need more than yes or no
  - anything over 4,000 characters or 40 lines
  - characters that cannot be shown as they are
  - right-to-left letters
  - more than two blank lines in a row
- **There are only two fixed outputs.** Agent Lookout never sends `updatedInput` or `updatedPermissions`. It answers one request and never rewrites a command or saves a rule in Claude Code. Because the script checks the output itself, even a wrong reply from Agent Lookout cannot add a field.
- **The Deny message says the person chose it,** so the model does not go looking for a broken hook (`DENY_MESSAGE`).
- **Presses in the first second are ignored.** For one second after a request appears, no press is taken (`ANSWER_SETTLE_MS` in `src/core/answers/settle.ts`), on the page, in the notification and in the menu bar. On the page the second starts again when the buttons move or the page comes back into sight (`src/dashboard/hooks/dom/useSettling.ts`). A click meant for whatever was there before cannot count as an answer. The Mac app also refuses presses while the Mac is locked.
- **The registry file is the only sign you answered in the session.** A Yes in the terminal leaves the hook running.
- **An answered wait is hidden for up to 10 seconds.** Claude Code rewrites its registry file a second or two after an answer. So the collector remembers the answer, and the poller marks the session `answered: true` for up to `ANSWER_HOLDS_MS`. Everything that counts or announces a wait checks `needsYou`.
- **Settings can tell you when the plugin is missing.** The Permission prompts card (`AnswerCard.tsx`) says when a session waited 5 seconds for permission and no request arrived (`MISSED_AFTER_MS`). That usually means the plugin is not installed.

### Permission rules

**What it does.** Settings has rules that always allow, always ask or always deny a kind of prompt. A rule names a tool and, for Bash, a command, either exactly or as a prefix such as `npm test:*` (#11, eae467c). There are no rules until you add one.

**Where the code is.**

- `src/core/permission-rules/`:
  - `permissionRules.ts`: `ruleProblem` and `readPermissionRules`
  - `ruleDecision.ts`: `decideByRules`
  - `commandWords.ts`: `plainCommandWords`, `looseCommandWords` and the lists
  - `rulesChange.ts`: `rulesChangeIn` and `applyRulesChange`
- `src/collector/answers/ruleAnswers.ts`: `createRuleAnswers`, which `answerByRule` in `heldAsks.ts` asks for a verdict
- `src/collector/settings/permissionRulesRoute.ts`
- On the dashboard: `PermissionRulesCard.tsx` and `src/dashboard/lib/permission-rules/`

**Why it works this way.**

- **A rule answers the same way a press does.** It goes through the same `answer` in `createHeldAsks`, so every check on a press applies: the same wait or the request's own, Allow only for what is shown in full, and the two fixed outputs.
- **Deny beats ask, and ask beats allow,** as in Claude Code's own rules. Claude Code's own allow and deny rules still decide first, because the hook only runs when Claude Code shows a prompt. [Claude Code's own rules come first](GUIDE.md#claude-codes-own-rules-come-first) says how far this was checked.
- **Allow rules match narrowly, deny and ask rules loosely.**
  - An allow rule matches only one plain command, word by word, every word in its place (`wordsMatch`): `npm test:*` matches `npm test` and `npm test --watch`, and not `npm testing`.
  - Deny and ask rules match any command in the line. The rule's words must come in order, other words may sit between them, and commands after `sudo` or `xargs` are checked too. So they may hold back more requests than the rule says, but never fewer.
- **An allow rule cannot cover anything the agent could use to change the rules.** It cannot begin with a program from `COMMAND_RUNNERS` or `NETWORK_CLIENTS_AND_INTERPRETERS`. For a package manager it must name the subcommand. It never answers a command that:
  - uses a subcommand from `SUBCOMMANDS_THAT_RUN_CODE`
  - uses an option from `OPTIONS_THAT_RUN_A_PROGRAM`
  - names Agent Lookout's own files (`namesOwnFiles`)
  - comes from a session whose folder is your home folder or above (`folderReachesOwnFiles`)

  The reason: Claude can reach Agent Lookout's local API like any other program. An allow rule such as `curl:*` or `python:*` would let it add a rule or answer its own prompt. As the maintainer put it on #11: "You set the rules; the agent can't." A review found ways around the first version, and four commits on 7 October (85b333a, 4c0c85f, fc2f769, d29b423) closed them before 0.2.6 went out.

- **The rule list is read whole or not at all.** A saved list that holds one refused rule counts as no rules.
- **Every automatic answer is recorded.** It becomes an `answered` event that holds the tool and the rule's words, never the command. The card lists the last 100, kept in memory.

### Things you would not guess about acting

- **The VS Code link may not find the session.** Off a Mac, and once a session's process has ended, Jump is the `vscode://` link, which works only when the session's folder is open in the VS Code window that has focus. Otherwise VS Code starts a new conversation.
- **The VS Code window Jump cannot choose a tab.** On a Mac it brings forward the window that has exactly the session's folder open, and cannot select the Claude Code tab there. A session in a subfolder of the window's folder, or in a workspace with more than one folder, gets a new window.
- **Stop ends the session, it does not pause it.** Whatever the session was doing stops part-way.
- **Agent Lookout refuses to stop a session that started it.** If you run Agent Lookout from inside a Claude Code session and press Stop on that session, it is refused as not allowed. That is deliberate.
- **A Deny from the dashboard does not end the turn.** Claude carries on without the tool. A No in the terminal stops the turn.
- **The hook script repeats the two answers letter for letter.** If you change `DENY_MESSAGE` in `heldAsks.ts`, change `ask-agent-lookout.sh` as well.
- **What a held request asked lives only in memory, and only while it is held.**
- **An ask rule in Claude Code does not stop an allow rule here.** Claude Code's own ask rule is what makes it show the prompt, and that is what runs the hook. To be asked every time, add the ask rule in Agent Lookout.
- **Two copies of Agent Lookout can undo each other's time rules.** The Mac app and `npx agent-lookout` share the settings file. The Time rules card sends all three rules together, so a change saved in one copy can put back a change made in the other. Permission rule changes do not have this problem.
- **Tests must not touch the real socket or settings file.** A test that starts a collector names its own socket with `AGENT_LOOKOUT_ANSWER_SOCKET`, or sets `AGENT_LOOKOUT_ANSWER=off`. It also points `AGENT_LOOKOUT_SETTINGS_FILE` at `NO_SETTINGS_FILE` from `tests/support/node/tempFiles.ts`. `tests/integration/plugins/agent-lookout/hooks/ask-agent-lookout.test.ts` runs the real hook script against a socket, with no Claude Code involved.

## How it is built and shipped

Agent Lookout has one maintainer, and it moves fast. Ten releases, 0.2.0 to 0.2.9, went out between 6 and 8 October 2026. Checks keep that safe, not anyone's memory. A script or a workflow enforces the layout, the tests and each release step, and each one says what is wrong when it fails. [CONTRIBUTING.md](../CONTRIBUTING.md) has the exact steps. This part says where each check lives and why it is there.

### The folder layout and its rules

**What it does.** `scripts/check-layout.mjs` checks four rules about where files go. `npm run check` runs it first. It needs nothing but Node, so it runs before anything is installed.

| Rule                                                                                                                                                                                         | Checked by                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Every test is under `tests/unit/`, `tests/integration/` or `tests/component/`, at the path that mirrors its module (`tests/<group>/` in place of `src/`), and named for a module that exists | `scripts/check-layout.mjs`                                                  |
| Those three folders hold tests and nothing else. A helper goes in `tests/support/`, and shared data in `tests/fixtures/`                                                                     | `scripts/check-layout.mjs`                                                  |
| Nothing under `src/` is a fixture, mock, stub, snapshot or test helper, and nothing there imports from `tests/` or from a test library                                                       | `scripts/check-layout.mjs`, plus the same import rule in `eslint.config.js` |
| No folder under `src/` or `tests/support/` holds more than eight code files side by side                                                                                                     | `scripts/check-layout.mjs` (`MAX_LOOSE_FILES`)                              |

A test ends in `.test.tsx` only when its module is a `.tsx` file. A module may have one test file in each group, never two in the same group. A second set of tests goes in a second `describe` block. The Claude Code plugin is the one thing outside `src/` that has tests, and they mirror `plugins/`.

**Naming and imports** are conventions. [CONTRIBUTING.md](../CONTRIBUTING.md#names) and `AGENTS.md` write them down. No script checks the names, and only the rule about `tests/` is checked for imports:

- Folders are kebab-case, React components are `PascalCase.tsx`, hooks are `useThing.ts`, and every other module is `camelCase.ts`.
- The dashboard, the landing page's tour in `src/site-tour/` and the tests import through the aliases `@cli`, `@core`, `@collector`, `@dashboard`, `@desktop` and `@site-tour`, set in `vite.config.ts` and the `tsconfig` files.
- The collector, `src/cli/`, `src/core/` and `src/desktop/` import by relative path with the `.ts` extension. `npm start` and the command run the collector and `src/cli/` through tsx, with no bundler.
- In `vite.config.ts`, the `@tests` alias is set only for the tests, so product code that imported a fixture would not build. The `tsconfig` files name it too, so that the tests type-check, and lint refuses it in product code.

**Where it came from.** The test rules were in the first commit. The eight-file rule came a day later, in dd63c96, "Group modules into folders by what they are about". No issue asked for either. They are the maintainer's rules.

**Why.** When a test sits at the mirrored path, you can find a module's tests, and a test's module, without searching. Keeping fixtures out of `src/` means the dashboard cannot show a fixture, because nothing in `src/` can reach one. The eight-file limit keeps each folder readable at a glance. When a ninth file arrives, the related files move into a folder named for what they are about, and their tests move to the mirrored path.

### `npm run check`

**What it does.** It runs five checks in this order and stops at the first failure:

1. `npm run check:layout`, the layout check above.
2. `npm run typecheck`, which is `tsc -b` over three projects: `tsconfig.app.json`, `tsconfig.collector.json` and `tsconfig.node.json`.
3. `npm run lint`, which is ESLint with `--max-warnings 0`.
4. `npm run format:check`, which is Prettier over the whole repository, Markdown included.
5. `npm test`, which runs all three test groups.

`npm run format` and `npm run lint:fix` fix most format and lint failures.

**Why it works this way.** Lint is not type-aware, on purpose: `tsc -b` is the one authority on types, and `eslint.config.js` says so. Lint adds two rules of the project's own. First, product code may not import from `tests/`. Second, the dashboard may use Motion only as `m`, under the `LazyMotion` in `src/dashboard/App.tsx`, which loads only `domMin`. A `motion` component or a gesture prop would bring back code the dashboard leaves out (b7c0a4f).

`src/core/` is type-checked twice: as browser code with the dashboard, and as Node code with the collector. A Node API or a browser API in it fails the typecheck.

### The three test groups

| Group       | Folder               | Runs in                               | Holds                                                                                                                                    |
| ----------- | -------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| unit        | `tests/unit/`        | Node                                  | Tests of one module. No sockets, no child processes and no real files: whatever the module needs from outside is passed in as a stand-in |
| integration | `tests/integration/` | Node                                  | Tests that open a socket, start a server, start a process or touch the file system                                                       |
| component   | `tests/component/`   | Headless Chromium, through Playwright | React components, and dashboard code that needs a real page, such as the theme and the stylesheet                                        |

`vite.config.ts` defines the three groups as Vitest projects and picks each test's group by its folder. `npm run test:unit`, `test:integration` and `test:component` each run one group, and `npx vitest run <file>` runs one file. Before the first run of the component tests, run `npx playwright install chromium` once (add `--with-deps` on Linux).

**Why Chromium.** The component tests read computed styles, layout, colours and pixels, which a simulated DOM does not produce. A failing browser test saves a picture in `tests/.artifacts/`. Git ignores that folder, and CI keeps the pictures for a week (e11fc37).

**Why no test touches your machine.** Tests run on a contributor's own computer, next to their real sessions, so two safeguards keep them apart:

- The test config leaves out the collector's Vite plugin.
- `tests/support/node/nodeSetup.ts` runs before every unit and integration test file. It turns the history off, stops the real `gh` from running, keeps the permission-answer socket closed, keeps the Mac app's plugin install from running `claude plugin` and removes the phone settings. It also points the Antigravity CLI, Antigravity, Mistral Vibe, Gemini CLI, OpenCode, Qwen Code, Hermes Agent, Cline, Goose, Pi, Kimi Code, Continue, Crush, Kilo Code, MiMo Code, Kimchi, Prime Agent, fx, Unreal Agent, Autohand Code, DeepSeek Harness, Droid, Grok Build, Oh My Pi, Muse Code, Copilot CLI and Kiro CLI at empty folders, drops `HERMES_HOME`, Cline's own folder settings, `GOOSE_PATH_ROOT`, Pi's own folder settings, `KIMI_CODE_HOME`, `CONTINUE_GLOBAL_DIR`, `CRUSH_GLOBAL_DATA`, `KIMCHI_CODING_AGENT_SESSION_DIR`, Prime Agent's own folder settings, `FX_HOME`, `AUTOHAND_HOME`, `DSH_HOME`, `GROK_HOME`, `OMP_PROFILE`, `PI_PROFILE`, `PI_CONFIG_DIR`, `COPILOT_HOME` and `KIRO_HOME`, and points the settings at `NO_SETTINGS_FILE`.

A test that builds its own environment does the same itself. One block of tests, the check against the real `claude`, runs only with `AGENT_LOOKOUT_CHECK_REAL_CLAUDE=1`. [tests/README.md](../tests/README.md) has the command, says what goes in each group and describes every helper in `tests/support/`.

**On Windows (#22).** Some tests check things Windows does not have, such as a POSIX sh script, a Unix socket, `ps`, tmux, `osascript` or a POSIX signal. Those tests are skipped on Windows, with a line above each one saying why. A few run on Windows only.

### CI

**What it does.** `.github/workflows/ci.yml` runs on every push to any branch, on every pull request, and by hand. A newer push to the same branch cancels the run it replaces. Every job can only read the repository. Each check has its own job, so a failure names itself.

| Job                                | What it checks                                                                                                                                                                                                       | Came with                                                            |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `layout`                           | The layout check, with nothing installed                                                                                                                                                                             | First commit                                                         |
| `typecheck`, `lint`, `format`      | One each of the middle steps of `npm run check`                                                                                                                                                                      | First commit                                                         |
| `test (Node 22)`, `test (Node 24)` | All three groups on Ubuntu. Node 22 includes 22.12, the oldest version the package supports                                                                                                                          | First commit, on Node 20 and 22. #68 (f80fe4e) moved it to 22 and 24 |
| `test (Windows)`                   | All three groups on Windows                                                                                                                                                                                          | #22 (0e33aa1)                                                        |
| `build`                            | `npm run build`. Since #2 (8eb9daf), it also bundles the Mac app's main process with `scripts/build-desktop.mjs`. Packing the app itself needs a Mac, so that happens only in the release                            | First commit                                                         |
| `tour`                             | The landing page's tour. Every run builds it from the working tree into a temporary folder and checks its sizes. When a commit changes the version, it also checks that `site/tour/` holds what that version builds  | #62 (ff3fb4f)                                                        |
| `start`, `start (Windows)`         | Runs `scripts/start-check.mjs`. It builds the app, starts it with `npm start` on folders of its own, and checks that it finds a Claude Code, a Codex and a status-file session, and that `agent-lookout mcp` answers | #22: `start` in e6ff654, `start (Windows)` in 0e33aa1                |
| `package`                          | Packs the npm package, checks what is in it and how big it is, installs it into an empty folder, and starts it there with `npx --yes=false agent-lookout`                                                            | #1 (e4c7563). The size limits came with #67 (a8cd2e5)                |

### Scripts at a glance

| Script                                                            | Run by                                                           | Does                                                                                           |
| ----------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `scripts/check-layout.mjs`                                        | `npm run check:layout`, CI `layout`                              | Checks the layout rules                                                                        |
| `scripts/start-check.mjs`                                         | `npm run start:check`, CI `start` and `package`, the npm release | Starts the built app on folders of its own and checks it                                       |
| `scripts/build-package.mjs`                                       | `npm run build:package`, `prepack`                               | Bundles the command for npm                                                                    |
| `scripts/package-size.mjs`                                        | CI `package`, the npm release                                    | Fails when the package grows past its limits                                                   |
| `scripts/build-desktop.mjs`                                       | `npm run build:desktop`, CI `build`                              | Bundles the Mac app's main process into `dist-electron/`                                       |
| `scripts/site-tour/build.mjs`                                     | `npm run build:tour`, `check:tour`, `check:tour-size`, CI `tour` | Builds the landing page's tour                                                                 |
| `scripts/capture-docs-images.mjs`                                 | `npm run capture:images`                                         | Takes the pictures in `docs/images/` from the tour                                             |
| `scripts/site-tour/capture-pictures.mjs`                          | `npm run capture:site`                                           | Takes every picture on the landing page from the tour                                          |
| `scripts/render-app-icon.mjs`, `scripts/render-menu-bar-icon.mjs` | By hand                                                          | Draw the Mac app's icons into `build/`. The PNGs are committed, so no build runs these scripts |

### Versioning

The version lives in `package.json`, and only its last number ever changes: 0.2.0, 0.2.1, 0.2.2 and so on. CONTRIBUTING.md and SECURITY.md both say so.

- The first commit was 0.1.0, which was never published.
- 0.2.0, on 6 October, was the first version on npm, for #1 (e4c7563).
- By 8 October the version was 0.2.9.

Each release is one commit named for it, such as `Release 0.2.9: the Mac app no longer looks frozen, last messages, a darker Night`, plus a tag: `v` followed by the version. `CHANGELOG.md` keeps an `Unreleased` heading at the top, and a release turns that heading into one like `## 0.2.9 - 2026-10-08`, with a one-line summary. Both release workflows refuse any tag that is not `v` followed by the version in `package.json`.

### The release flow

[Publishing](../CONTRIBUTING.md#publishing) in CONTRIBUTING.md has the exact steps. In short:

1. On `main`, set the version in `package.json`, and turn `Unreleased` in `CHANGELOG.md` into that version and the date. Run `npm run build:tour`, and bring `site/index.html` up to what the version ships. If the dashboard changed, take the pictures again with `npm run capture:site` and `npm run capture:images`. Commit, push, and wait for CI to pass.
2. Tag that commit, such as `v0.2.9`, and push the tag. The tag starts two workflows.
3. Approve the npm publish in GitHub Actions.
4. Write the GitHub release's notes and publish the release, so the Mac apps already installed can find it.

```mermaid
flowchart TD
  REL["Release commit on main:<br/>version, CHANGELOG heading, build:tour, pictures"] --> CI["CI passes for that commit"]
  CI --> TAG["Maintainer pushes tag v0.2.N"]
  TAG --> NPM["release-npm.yml"]
  TAG --> MAC["release-mac.yml"]
  NPM --> N1["prepare: tag matches version, not on npm yet"]
  N1 --> N2["checks: layout, typecheck, lint, unit, integration"]
  N1 --> N3["package: pack once, check, record SHA-512"]
  N2 --> N4["publish: waits for approval in npm-publish,<br/>npm publish with provenance"]
  N3 --> N4
  N4 --> NPMJS["npmjs.com, with provenance"]
  MAC --> M1["build on macOS, read-only:<br/>checks, npm run dist:mac"]
  M1 --> M2["attach: upload to the tag's release,<br/>made as a draft if there is none"]
  M2 --> M3["Maintainer writes notes and publishes"]
  M3 --> APPS["Installed Mac apps read latest-mac.yml"]
```

**Why the order matters.**

- A published npm version's files can never change, and the package carries the README, the changelog, `docs/INSTALL.md` and `docs/GUIDE.md`. So everything they say about a version is committed before the tag.
- The landing page's tour is rebuilt only for a release, so the page never shows a feature people cannot install yet (#62). The `tour` job in CI checks that the committed build matches the version.
- `scripts/capture-docs-images.mjs` takes the pictures in `docs/images/` from that tour with the clock held still. The same build, on the same system with the same Playwright, gives the same pictures, byte for byte, so a picture changes only when its view changed (da5ac6e).

Neither release workflow runs the component tests or the format check. They rely on CI having passed for the same commit, which is why step 1 says to wait for it. On GitHub's Mac runners, Chromium reports reduced motion and measures fonts a fraction of a pixel differently, so the component tests would fail a sound release there.

#### npm: `.github/workflows/release-npm.yml`

This workflow came with #66 (77c7387), on 6 October. The maintainer published 0.2.0 to 0.2.2 by hand. From 0.2.3 on, every version on npmjs.com carries provenance, which names the commit and the workflow run that built it.

| Job       | Permissions                                                             | Does                                                                                                                                                                                                                                                                                                                        |
| --------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prepare` | Read the repository                                                     | Checks that the tag is `v` followed by the version in `package.json`, and that the run is for that tag. Asks npm whether the version is already published. If it is, the run stops with a notice and publishes nothing                                                                                                      |
| `checks`  | Read the repository                                                     | Runs `npm ci`, the layout check, the typecheck, lint, and the unit and integration tests                                                                                                                                                                                                                                    |
| `package` | Read the repository                                                     | Packs the tarball once, checks it as the CI `package` job does, records its SHA-512, and hands it on                                                                                                                                                                                                                        |
| `publish` | `id-token: write`, plus `actions: read` to read the environment's rules | Waits for the maintainer's approval in the `npm-publish` environment. Checks out nothing and installs nothing. Confirms the tarball is the one that was packed, publishes it with `npm publish`, with `--provenance` and `--ignore-scripts`, then waits up to ten minutes for npm to show that same tarball with provenance |

**Why it works this way.**

- No npm token exists, in the repository or anywhere else. npm's trusted publishing accepts a short-lived token from GitHub in its place, because the package's settings on npmjs.com name this repository, this workflow file and the `npm-publish` environment. #66 asked for an npm automation token kept in the repository's secrets. What shipped uses no token at all, which leaves nothing to leak.
- Only the last job can ask for that token, and it runs nothing from the package. No dependency's install script, test or build step ever comes near the token.
- That job first checks that `npm-publish` has a required reviewer. Without this check, GitHub would create the environment with no protection and run the job without asking anyone.
- It runs on Node 24, because trusted publishing needs npm 11.5.1 or newer, and Node 22 comes with npm 10.

If the workflow cannot run, CONTRIBUTING.md has [the steps to publish by hand](../CONTRIBUTING.md#by-hand-when-the-workflow-cannot). A version published that way has no provenance.

#### The Mac app: `.github/workflows/release-mac.yml`

This workflow came with #2: the app in 8eb9daf, the workflow and the app's updates in 0081346, and the checks in 3f3c1c9. 0.2.1 was the first release with a Mac app to download. It has two jobs:

- `build` runs on a Mac and can only read the repository. It runs the same checks as the npm workflow, then `npm run dist:mac`. That packs the app with `electron-builder.ts` into a disk image and a zip for Apple silicon and for Intel, plus `latest-mac.yml`, which gives each file's size and SHA-512.
- `attach` is the only job that can write to the repository. It uploads those five files to the tag's GitHub release, and creates the release as a draft if it does not exist yet. It downloads the files from `build` and runs `gh`, and nothing else.

**Why.** The reason is the same as for npm: the token that can change a release never comes near the dependencies, the tests or the build. Installed apps read `latest-mac.yml` from the latest published release, so they never see a draft. Never attach a file by hand that `latest-mac.yml` does not name, because each app checks every download against it. The app is signed ad hoc, not with a Developer ID, and it is not notarized. So macOS asks once before the first open, and [docs/INSTALL.md](INSTALL.md) has the step.

### The npm package

**What it does.** `npx agent-lookout` (#1) installs the package and runs it. `files` in `package.json` lists everything that goes in:

- `bin/agent-lookout.mjs`
- the built dashboard and the bundled command, in `dist/`
- the README, the licence and the changelog
- `PRIVACY.md`, `SECURITY.md` and `DISCLAIMER.md`
- `docs/INSTALL.md`, `docs/GUIDE.md` and `docs/API.md`

No source, tests, scripts or site files go in.

**Where it is built.** `npm pack` and `npm publish` run `prepack`, which runs `npm run build:package`. That runs `npm run build` (`tsc -b && vite build`, which builds the dashboard into `dist/`), then `scripts/build-package.mjs`. The script uses esbuild to bundle `src/cli/agentLookout.ts`, and the collector it starts, into plain JavaScript in `dist/cli/`. Someone who installs the package needs no TypeScript.

- The MCP SDK and zod, which only `agent-lookout mcp` uses, are bundled into the file that only `mcp` loads (`BUNDLED` in the script).
- nodemailer stays outside the bundle and is the package's only dependency. Everything else is a devDependency, since the dashboard ships already built.
- The script stops if the command's code imports any other package. A new package has to be bundled or made a dependency on purpose.
- The licence of every library and font that goes in is written to `dist/THIRD-PARTY-LICENSES.md`, first by the dashboard's build and then by the script. Each licence comes from the package's own licence file, or from `licenses/` for a package that ships none (881f8ac).
- `bin/agent-lookout.mjs` runs `src/` through tsx if `src/` exists, as in a clone, and the bundle in `dist/cli/` otherwise, as in the installed package. A bundle left over from an earlier `npm pack` is never run by mistake in a clone.

**Why it is this small.** #67 found that `npx agent-lookout` installed about 29 MB. About 20 MB of that was the MCP SDK and zod, and every font shipped twice, as `.woff2` and `.woff`. Since a8cd2e5 the SDK is bundled and only `.woff2` ships, and the install is about 4 MB. `scripts/package-size.mjs` keeps it small: it fails when the tarball passes 1.35 MB, the unpacked files pass 5.00 MB, or the install passes 6.80 MB, the `LIMITS` there. Raise a limit only on purpose, and say why in the pull request.

**What bundling costs.** A bundled package is never updated where Agent Lookout is installed, and `npm audit` there cannot see it. When the SDK or zod gets a security fix, update `package-lock.json` and publish a new version.

### PRIVACY.md and SECURITY.md

**What they are.**

- [PRIVACY.md](../PRIVACY.md) lists every command Agent Lookout runs, every file it reads outside its own folder, everything it keeps on disk, and every way it can send something off the machine, with what each one sends.
- [SECURITY.md](../SECURITY.md) says how to report a vulnerability privately, through GitHub's security advisories, and what is in and out of scope.

Both ship inside the npm package.

**Why they matter here.** They are promises, and the project treats them as part of the code. PRIVACY.md ends with a rule: a change that adds a command or a file read, stores anything on disk, or talks to a network updates PRIVACY.md in the same pull request. The pull request template asks for the same. Most of the promises have a test that would fail if the code broke them:

| Promise                                                                                                                                                                                                                                                                                                                                                                                                                                        | Test that holds it                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The API answers only requests with a loopback `Host`, and refuses other sites' `Origin`                                                                                                                                                                                                                                                                                                                                                        | `tests/unit/collector/handler.test.ts` and `tests/integration/collector/handler.test.ts`, such as "a loopback Origin does not rescue a foreign Host"                                                                                                                                                                                                                                                                                               |
| `npm start` listens on loopback only                                                                                                                                                                                                                                                                                                                                                                                                           | `tests/integration/collector/hosts/server.test.ts`: "listenOnLoopback refuses any other address and leaves the server closed"                                                                                                                                                                                                                                                                                                                      |
| The page loads nothing from another site                                                                                                                                                                                                                                                                                                                                                                                                       | The same file: "the page may load and call nothing but this server"                                                                                                                                                                                                                                                                                                                                                                                |
| What a waiting session is asking is never written to disk or given to an MCP client                                                                                                                                                                                                                                                                                                                                                            | `tests/integration/collector/collector.test.ts`, `tests/unit/collector/history/historyKeeper.test.ts` and `tests/unit/cli/mcp/toolAnswers.test.ts`                                                                                                                                                                                                                                                                                                 |
| A session's last message is kept only within the stated limits                                                                                                                                                                                                                                                                                                                                                                                 | `tests/unit/collector/adapters/claude-code/transcript/lastMessages.test.ts`: "keeps to the limits PRIVACY.md and docs/API.md give"                                                                                                                                                                                                                                                                                                                 |
| An Antigravity session's last message is read only from its own `transcript.jsonl`, never `transcript_full.jsonl`, and never holds a prompt, `thinking`, a tool call or media                                                                                                                                                                                                                                                                  | `tests/unit/collector/adapters/antigravity/shared/lastMessages.test.ts`: "reads only when asked, and only the transcript given for the session, never the whole one beside it" and "never takes thinking, tool calls or media, and a reply with only those gives nothing"                                                                                                                                                                          |
| A record in an Antigravity conversation's `subagents/` is never opened, and a link in that folder's place is never followed                                                                                                                                                                                                                                                                                                                    | `tests/unit/collector/adapters/antigravity/shared/subagents.test.ts`: "a record is looked up and never opened, and nothing of it is read", and "a link or a file in the folder's place holds none, and is not listed", and `conversations.test.ts` beside it: "a link put in the place of an old conversation's folder is seen on the next poll, and nothing is looked up through it"                                                              |
| A Gemini CLI session's last message is read only from the file its last poll listed it from, and is never a reply Gemini CLI took back                                                                                                                                                                                                                                                                                                         | `tests/integration/collector/adapters/gemini-cli/index.test.ts`: "is the newest reply's text, read from the session's own file when asked, and from no other file", and `tests/unit/collector/adapters/gemini-cli/lastMessages.test.ts`: "a $rewindTo to a message from before the end drops every reply the end holds"                                                                                                                            |
| An OpenCode session's last message is asked only of its own messages, never a subagent's session, never holds a prompt, thinking, a tool, a file, a `synthetic` or `ignored` part or a compaction's summary, and leaves every file of the database as it was                                                                                                                                                                                   | `tests/integration/collector/adapters/opencode/lastMessages.test.ts`: "is the newest reply's own text parts, in OpenCode's order, joined with a line break, and no file is made or changed", "a step that only thinks, calls tools or says nothing but spaces is passed over for the reply before it, and so is a compaction's summary" and "a subagent's text is never its parent's last message, and its session is not asked as one of its own" |
| A Mistral Vibe session's last message is read only from its journal and the pieces of the history its manifest names, never by a poll, and never holds a prompt, thinking, a tool, a question or a draft Vibe discarded, unless an interrupt cut it short                                                                                                                                                                                      | `tests/unit/collector/adapters/mistral-vibe/history/lastMessages.test.ts`: "opens only the pieces the manifest names, in the store's own chunks/, and none through a link", and `replies.test.ts` beside it                                                                                                                                                                                                                                        |
| Token counts never reach an email, `agent-lookout status` or an MCP answer (#83)                                                                                                                                                                                                                                                                                                                                                               | `tests/unit/collector/email/emailMessage.test.ts`, `tests/unit/cli/statusReport.test.ts` and `tests/unit/cli/mcp/toolAnswers.test.ts`                                                                                                                                                                                                                                                                                                              |
| A collector a test builds from `process.env` writes no history, runs no `gh`, opens no answer socket, sends no push and reads no Antigravity CLI, Antigravity, Mistral Vibe, Gemini CLI, OpenCode, Qwen Code, Hermes Agent, Cline, Goose, Pi, Kimi Code, Continue, Crush, Kilo Code, MiMo Code, Kimchi, Prime Agent, fx, Unreal Agent, Autohand Code, DeepSeek Harness, Droid, Grok Build, Oh My Pi, Muse Code, Copilot CLI or Kiro CLI folder | `tests/support/node/nodeSetup.ts`                                                                                                                                                                                                                                                                                                                                                                                                                  |
| The Mac app's plugin install runs only its fixed `claude plugin` commands, once ever, and nothing built from `process.env` runs them                                                                                                                                                                                                                                                                                                           | `tests/unit/desktop/claude-plugin/pluginInstaller.test.ts`, `tests/integration/desktop/claude-plugin/pluginInstaller.test.ts` and `tests/support/node/nodeSetup.ts`                                                                                                                                                                                                                                                                                |

The docs are held to the code in the same way:

- `tests/integration/collector/adapters/adapter.test.ts` checks that the agent tables in `README.md` and `docs/GUIDE.md` match what each adapter declares, cell for cell.
- `tests/integration/collector/adapters/status-files/index.test.ts` takes the Python and Node examples and the Amp plugin from the guide as published, and runs them against the status-file source, the Amp plugin with its types stripped and loaded by a stand-in for Amp.

### How to contribute now

1. Fork and clone the repository, then run `npm install`, `npx playwright install chromium` and `npm run dev`. You need Node.js 22.12 or newer. `.nvmrc` holds 22.
2. For anything bigger than a fix, open an issue first, so the approach is agreed before anyone writes code. There are issue forms for a bug, a feature and a new adapter, and blank issues are turned off. Adapters for other tools are the open `help wanted` issues, such as #15 to #18.
3. Keep each pull request to one topic, and say which issue it is for: #83 begins "Part of #55". Fill in the template: what changed, why, how you checked it, and the checklist.
4. Run `npm run check` before you push. CI runs the same checks and more.
5. If a user would notice the change, add a line to `CHANGELOG.md` under `Unreleased`. If the app now runs a new command or reads a new file, update PRIVACY.md.
6. Keep commit messages short and plain, in the imperative, with no trailers. For example: `Mark idle sessions as stale after a day`.

A merged pull request lands on `main` as one commit with its number in the subject, such as `Show the token counts of a Codex session's newest reply, and a Tokens column in Sources (#83)`. The first pull request from outside the project was #61, for #60. Until 0.2.9, the maintainer pushed his own changes straight to `main`. #83, the first slice of #55, was the first of his changes to come as a pull request that names its issue, and that is how changes come in now.

Report security problems privately, as SECURITY.md describes, never in a public issue. `AGENTS.md` holds the same rules for a contributor's coding agent.

### Things you would not guess about building and shipping

- Prettier checks Markdown too. A table without padded columns fails `npm run format:check`, and `npm run format` fixes it.
- The eight-file limit counts only code files (`.ts`, `.tsx`, `.js`, `.mjs` and the like), and only under `src/` and `tests/support/`. Several folders already hold eight, such as `src/core/` and `src/collector/answers/`. The next file in one of them means a new folder, and its tests move to match.
- A test's module can be any kind of file. The stylesheet `src/dashboard/styles/index.css` is tested by `tests/component/dashboard/styles/index.test.ts`.
- The layout check has no test of its own. A test must mirror a module under `src/` or `plugins/`, and `scripts/` is neither.
- Naming is not checked by any script. Only review holds a file to kebab-case, `PascalCase.tsx` or `camelCase.ts`.
- `.gitattributes` keeps every text file at LF line endings, on Windows too, because the fixtures, the format check and the scripts read files byte for byte.
- The `tour` job compares `site/tour/` with what it builds only when `package.json` has a new version. On any other commit it builds the tour from the working tree into a temporary folder and checks only its sizes, so a feature merged to `main` stays off the landing page until the next release, and a change that would put the tour over a budget fails in its own pull request.
- A new trusted publisher on npmjs.com expires if no version is published with it within 2 days. [Setting up trusted publishing](../CONTRIBUTING.md#setting-up-trusted-publishing) has the setup.
- `npm run build` empties `dist/`, which also removes any bundle `npm pack` left in `dist/cli/`.
- Releases are small and frequent, and only the last number changes. A fix that lands on `main` goes out in the next release.

## Where to start reading the code

Read these in order. Each step builds on the one before.

1. `src/core/sessions/session.ts`: the session model every other part reads and writes.
2. `src/core/mapping/claudeCodeMapping.ts`: how one tool's words become the six statuses.
3. `src/collector/adapters/adapter.ts`, then `src/collector/adapters/status-files/`: what an adapter must do, in the simplest adapter there is.
4. `src/collector/adapters/claude-code/index.ts`: a full adapter, with two ways of reading and their bases.
5. `src/collector/poller.ts`: how the answers become one snapshot, events and history.
6. `src/collector/collector.ts`: how every part is built and wired together.
7. `src/collector/handler.ts`: every route, and the checks on every request.
8. `src/dashboard/lib/api/apiHost.ts` and `src/dashboard/lib/api/collectorStore.ts`: how the page reads the API.
9. `src/dashboard/App.tsx`, then `src/dashboard/components/dashboard/DashboardView.tsx`: the frame and the Overview.
10. `src/core/notices/sessionChanges.ts` and `src/collector/outbound/outboundChannel.ts`: what counts as news, and how it leaves the computer.
11. `src/collector/answers/heldAsks.ts` and `plugins/agent-lookout/hooks/ask-agent-lookout.sh`: the most guarded action.
12. `src/cli/agentLookout.ts` and `src/cli/mcp/mcpServer.ts`: the command and the MCP server.
13. `src/desktop/main.ts`: the Mac app.

Read the tests beside each step, at the mirrored path under `tests/`. They show what each module promises.

## Where the decisions are

- **Issues.** Each feature starts as an issue that says why it is wanted and when it is done, and the maintainer's closing comment says what shipped and what did not. Open issues are the work still to do: <https://github.com/Olanetsoft/agent-lookout/issues>. The [milestones](https://github.com/Olanetsoft/agent-lookout/milestones) group them.
- **[CHANGELOG.md](../CHANGELOG.md).** What changed in each release, written for the people who use it. `Unreleased` is what is on `main` and not yet out.
- **[PRIVACY.md](../PRIVACY.md).** Every command run, every file read, everything kept and everything that can be sent. A change to any of those changes this file in the same pull request.
- **[SECURITY.md](../SECURITY.md).** What the project guards against, and the known limits it does not.
- **[docs/ARCHITECTURE.md](ARCHITECTURE.md).** Every part in full detail, with the reasons behind each one.
- **Commit messages.** Each commit says what changed in one plain line. `git log --format='%h %ad %s' --date=short -- <path>` shows when and why a file changed.
